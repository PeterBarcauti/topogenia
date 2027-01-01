// capturePhotos.ts
// Made-up pictures for the tests of the direct way of the capture: a few bytes of header written here, never a real photo; and a browser of the tests that decodes and writes them without a canvas.

import type { ImageEnv, PhotoSize, Pixels, Writing } from '../features/project/files/captureImage.ts';

const be16 = (value: number): number[] => [(value >> 8) & 0xFF, value & 0xFF];
const be32 = (value: number): number[] => [...be16(Math.floor(value / 0x10000)), ...be16(value % 0x10000)];
const le16 = (value: number): number[] => [value & 0xFF, (value >> 8) & 0xFF];
const le24 = (value: number): number[] => [...le16(value), (value >> 16) & 0xFF];
const ascii = (text: string): number[] => Array.from({ length: text.length }, (_, at) => text.charCodeAt(at));

/** The header of a PNG that announces the dimensions given. */
export const png = (width: number, height: number): Uint8Array =>
  new Uint8Array([0x89, ...ascii('PNG\r\n\x1A\n'), ...be32(13), ...ascii('IHDR'), ...be32(width), ...be32(height), 8, 6, 0, 0, 0]);

/** The header of a JPEG: its application segment, then the frame (of the marker given) that announces the dimensions. */
export const jpeg = (width: number, height: number, frame = 0xC0): Uint8Array =>
  new Uint8Array([0xFF, 0xD8, 0xFF, 0xE0, ...be16(16), ...ascii('JFIF\0'), 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xFF, frame, ...be16(17), 8, ...be16(height), ...be16(width), 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);

/**
 * The header of a photo of a phone: a segment EXIF that carries a thumbnail, itself a JPEG with its own frame of 160 x 120,
 * then segments that pass 64 KB together, and only then the frame of the photo.
 */
export function jpegWithExif(width: number, height: number, frame = 0xC0): Uint8Array {
  const thumbnail = [0xFF, 0xD8, 0xFF, 0xC0, ...be16(17), 8, ...be16(120), ...be16(160), 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0xFF, 0xD9];
  const exif = [...ascii('Exif\0\0'), ...thumbnail, ...Array.from({ length: 40_000 }, () => 0)];
  const profile = Array.from({ length: 50_000 }, () => 0);
  const segment = (marker: number, data: number[]) => [0xFF, marker, ...be16(data.length + 2), ...data];
  return new Uint8Array([0xFF, 0xD8, ...segment(0xE1, exif), ...segment(0xE2, profile), ...jpeg(width, height, frame).subarray(20)]);
}

/** A JPEG whose header ends before any frame: it does not say its dimensions. */
export const jpegWithoutFrame = (): Uint8Array => new Uint8Array([0xFF, 0xD8, 0xFF, 0xE0, ...be16(16), ...ascii('JFIF\0'), 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xFF, 0xDA, 0, 2, 0, 0, 0, 0, 0, 0, 0]);

const riff = (chunk: string, data: number[]): Uint8Array => new Uint8Array([...ascii('RIFF'), 0, 0, 0, 0, ...ascii('WEBP'), ...ascii(chunk), 0, 0, 0, 0, ...data]);

/** The header of a lossy WebP. */
export const webpLossy = (width: number, height: number): Uint8Array => riff('VP8 ', [0, 0, 0, 0x9D, 0x01, 0x2A, ...le16(width), ...le16(height)]);

/** The header of a lossless WebP: fourteen bits for each dimension less one. */
export function webpLossless(width: number, height: number): Uint8Array {
  const [w, h] = [width - 1, height - 1];
  return riff('VP8L', [0x2F, w & 0xFF, ((w >> 8) & 0x3F) | ((h & 0x03) << 6), (h >> 2) & 0xFF, (h >> 10) & 0x0F, 0, 0, 0, 0, 0]);
}

/** The header of an extended WebP: twenty-four bits for each dimension less one. */
export const webpExtended = (width: number, height: number): Uint8Array => riff('VP8X', [0, 0, 0, 0, ...le24(width - 1), ...le24(height - 1)]);

/** The first bytes of a HEIC photo: the box `ftyp` and its brand. */
export const heic = (brand = 'heic'): Uint8Array => new Uint8Array([0, 0, 0, 24, ...ascii('ftyp'), ...ascii(brand), 0, 0, 0, 0, ...ascii('mif1')]);

/** A file chosen, with the bytes given. */
export const fileOf = (name: string, bytes: Uint8Array, type = ''): File => new File([bytes.slice().buffer], name, { type });

/** What the browser of the tests wrote for an image: a few bytes that say its size, never those of the file chosen; its type says its format. */
export const WRITTEN = 'jpeg-ecrit';

/** A browser of the tests: decodes a picture at the dimensions given, writes « jpeg-ecrit » and the size asked, in the format asked; keeps how each was written, counts what it decoded and freed. */
export function fakeImages(decoded: { readonly width: number; readonly height: number }): ImageEnv & { readonly counts: { decoded: number; closed: number }; readonly writings: Writing[] } {
  const counts = { decoded: 0, closed: 0 };
  const writings: Writing[] = [];
  return {
    counts,
    writings,
    decode: () => {
      counts.decoded += 1;
      return Promise.resolve({ ...decoded, close: () => { counts.closed += 1; } });
    },
    encode: (_, writing) => {
      writings.push(writing);
      return Promise.resolve(new Blob([`${WRITTEN} ${String(writing.width)}x${String(writing.height)}`], { type: `image/${writing.kind}` }));
    },
  };
}

/** The pixels of a picture painted in grey levels, each column at the level `levelAt` gives, the same down every row: never those of a real photo. */
export function painted(size: PhotoSize, levelAt: (x: number) => number): Pixels {
  const row = new Uint8Array(size.width * 4);
  for (let x = 0; x < size.width; x += 1) row.set([levelAt(x), levelAt(x), levelAt(x), 255], x * 4);
  const data = new Uint8Array(size.width * size.height * 4);
  for (let y = 0; y < size.height; y += 1) data.set(row, y * row.length);
  return { data, ...size };
}

/** Sharp strokes: a board at the level `light`, and every eighth column a stroke one pixel wide at the level `dark`. */
export const strokes = (light = 230, dark = 20) => (x: number): number => (x % 8 === 0 ? dark : light);

/** Strokes spread by a blur: the level goes from `high` down to `low` and back over `period` columns, without any step. */
export const waves = (high = 255, low = 105, period = 64) => (x: number): number => Math.round(low + (high - low) * Math.abs((x % period) / (period / 2) - 1));

/** The browser of the tests that also gives the pixels of each picture written: those painted by the levels given, one after the other, the last one again past them. */
export function withPixels<Env extends ImageEnv>(images: Env, ...levels: ((x: number) => number)[]): Env {
  let given = 0;
  return {
    ...images,
    pixels: (_: Blob, size: PhotoSize) => {
      const levelAt = levels[Math.min(given, levels.length - 1)] ?? strokes();
      given += 1;
      return Promise.resolve(painted(size, levelAt));
    },
  };
}
