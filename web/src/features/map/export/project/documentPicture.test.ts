// documentPicture.test.ts
// The picture of an image made ready for the PDF (3.7, lot A, cadrage R10): a PNG and a plain JPEG given as they are with the size of their header; a WebP drawn again whole by the browser as a JPEG on paper; a JPEG that carries the record of its device drawn again too; bytes that are no picture, or that the browser cannot draw, refused; the picture decoded always freed.

import type { Bitmap, ImageEnv, Writing } from '../../../project/files/captureImage.ts';
import { PIXEL_JPEG, plainPng } from '../../../../test/pictures.ts';
import { documentPicture } from './documentPicture.ts';

/** A WebP by its first bytes, as the host keeps one: RIFF, its length, WEBP, then a lossy frame of 640 by 480. */
const webp = (): Uint8Array => {
  const bytes = new Uint8Array(40);
  bytes.set([0x52, 0x49, 0x46, 0x46, 32, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20], 0);
  bytes.set([0x80, 0x02, 0xE0, 0x01], 26);
  return bytes;
};

/** A JPEG whose first segment is the record of a device. */
const recorded = (): Uint8Array => {
  const record = [0xFF, 0xE1, 0x00, 0x10, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0x4D, 0x4D, 0x00, 0x2A, 0x00, 0x00, 0x00, 0x08];
  return new Uint8Array([0xFF, 0xD8, ...record, ...PIXEL_JPEG.subarray(2)]);
};

/** A browser of the test: it decodes at a size, writes what it is asked, and tells what it did. */
function browserOf(size: { readonly width: number; readonly height: number }, written: (writing: Writing) => Blob | null = (writing) => new Blob(['drawn'], { type: `image/${writing.kind}` })) {
  const seen = { decoded: 0, closed: 0, asked: [] as Writing[] };
  const bitmap: Bitmap = { ...size, close: () => { seen.closed += 1; } };
  const env: ImageEnv = {
    decode: () => { seen.decoded += 1; return Promise.resolve(bitmap); },
    encode: (_bitmap, writing) => { seen.asked.push(writing); return Promise.resolve(written(writing)); },
  };
  return { env, seen };
}
const never: ImageEnv = { decode: () => Promise.reject(new Error('never asked')), encode: () => Promise.reject(new Error('never asked')) };
const blobOf = (bytes: Uint8Array, type: string): Blob => new Blob([bytes as BlobPart], { type });

describe('the picture of an image for the PDF', () => {
  it('a PNG and a JPEG without record are given as they are, byte for byte, with the size their header says, the browser not asked', async () => {
    const png = plainPng(320, 200);
    expect(await documentPicture(blobOf(png, 'image/png'), never)).toEqual({ data: png, format: 'PNG', width: 320, height: 200 });
    expect(await documentPicture(blobOf(PIXEL_JPEG, 'image/jpeg'), never)).toEqual({ data: PIXEL_JPEG, format: 'JPEG', width: 1, height: 1 });
  });

  it('reads the format in the bytes, never in the type said: a PNG said a WebP is still given as a PNG', async () => {
    const png = plainPng(10, 10);
    expect((await documentPicture(blobOf(png, 'image/webp'), never)).format).toBe('PNG');
  });

  it('a WebP, which jsPDF does not write, is drawn again whole by the browser as a JPEG on paper, at its own size; the picture decoded is freed', async () => {
    const { env, seen } = browserOf({ width: 640, height: 480 });
    const picture = await documentPicture(blobOf(webp(), 'image/webp'), env);
    expect([picture.format, picture.width, picture.height, new TextDecoder().decode(picture.data)]).toEqual(['JPEG', 640, 480, 'drawn']);
    expect(seen.asked).toEqual([{ width: 640, height: 480, kind: 'jpeg', quality: 0.92, onPaper: true }]);
    expect([seen.decoded, seen.closed]).toEqual([1, 1]);
  });

  it('a JPEG that carries the record of its device is drawn again: the browser turns it upright and the record stays out of the document', async () => {
    const { env, seen } = browserOf({ width: 3, height: 4 });
    const picture = await documentPicture(blobOf(recorded(), 'image/jpeg'), env);
    expect([picture.format, picture.width, picture.height, seen.decoded]).toEqual(['JPEG', 3, 4, 1]);
    expect(new TextDecoder('latin1').decode(picture.data)).not.toContain('Exif');
  });

  it('a picture larger than a sheet prints is drawn again smaller, its proportions kept, as a JPEG on paper: sixty photos do not make a document nobody can open; at the bound it is given as it is', async () => {
    const { env, seen } = browserOf({ width: 4800, height: 3600 });
    const picture = await documentPicture(blobOf(plainPng(4800, 3600), 'image/png'), env);
    expect([picture.format, picture.width, picture.height]).toEqual(['JPEG', 4800, 3600]);
    expect(seen.asked).toEqual([{ width: 2400, height: 1800, kind: 'jpeg', quality: 0.92, onPaper: true }]);
    expect(seen.closed).toBe(1);
    const tall = browserOf({ width: 1000, height: 5000 });
    await documentPicture(blobOf(webp(), 'image/webp'), tall.env);
    expect(tall.seen.asked.map((writing) => [writing.width, writing.height])).toEqual([[480, 2400]]);
    expect((await documentPicture(blobOf(plainPng(2400, 1200), 'image/png'), never)).format).toBe('PNG');
  });

  it('refuses bytes that are no picture, a picture the browser cannot decode, and a browser that writes no JPEG; the picture decoded is freed all the same', async () => {
    await expect(documentPicture(blobOf(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]), 'image/png'), never)).rejects.toThrow();
    await expect(documentPicture(blobOf(webp(), 'image/webp'), never)).rejects.toThrow('never asked');
    for (const written of [() => null, () => new Blob(['x'], { type: 'image/png' }), () => new Blob([], { type: 'image/jpeg' })]) {
      const { env, seen } = browserOf({ width: 640, height: 480 }, written);
      await expect(documentPicture(blobOf(webp(), 'image/webp'), env)).rejects.toThrow();
      expect(seen.closed).toBe(1);
    }
  });
});
