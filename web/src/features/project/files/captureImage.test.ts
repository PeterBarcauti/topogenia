// captureImage.test.ts
// An image made ready before it is sent: its format by its bytes, a HEIC photo known by its name or its bytes, the dimensions read in the header of a JPEG, a PNG and the three writings of a WebP, the bound of pixels held before anything is decoded, a header that does not say its dimensions refused, the size sent, the picture decoded always freed; an image joined to a map kept in its format, its transparency and its dimensions (M-13.22-2). Every picture is a header written in the test (capture directe, lot 13).

import { fakeImages, fileOf, heic, jpeg, jpegWithExif, jpegWithoutFrame, png, webpExtended, webpLossless, webpLossy, WRITTEN } from '../../../test/capturePhotos.ts';
import { base64Of, isHeic, kindOf, PHOTO_BYTES_MAX, PHOTO_PIXELS_MAX, PHOTO_SIDE, PHOTO_SIDE_MAX, prepareImage, sentSize, sizeOf, type ImageEnv, type Writing } from './captureImage.ts';

const preparePhoto = (file: File, env: ImageEnv) => prepareImage(file, 'capture', env);

describe('the format of a file, by its bytes', () => {
  it('a JPEG, a PNG and a WebP are known by their first bytes, any other content is none', () => {
    expect([kindOf(jpeg(4, 3)), kindOf(png(4, 3)), kindOf(webpLossy(4, 3)), kindOf(webpExtended(4, 3))]).toEqual(['jpeg', 'png', 'webp', 'webp']);
    expect([kindOf(heic()), kindOf(new TextEncoder().encode('GIF89a....')), kindOf(new TextEncoder().encode('%PDF-1.7')), kindOf(new Uint8Array())]).toEqual([null, null, null, null]);
  });

  it('a HEIC or HEIF photo is known by its name, and by its bytes whatever its name says', () => {
    expect([isHeic('IMG_0001.HEIC', new Uint8Array()), isHeic('tableau.heif', jpeg(4, 3)), isHeic('tableau.jpg', heic()), isHeic('tableau.jpg', heic('mif1')), isHeic('tableau.png', heic('heix'))])
      .toEqual([true, true, true, true, true]);
    // Another ISO container (a video), and a picture the product reads, are not.
    expect([isHeic('film.mp4', heic('isom')), isHeic('tableau.jpg', jpeg(4, 3)), isHeic('heic.png', png(4, 3))]).toEqual([false, false, false]);
  });
});

describe('the dimensions a header announces, read without decoding', () => {
  it('a PNG says them in its first chunk', () => {
    expect(sizeOf(png(4032, 3024), 'png')).toEqual({ width: 4032, height: 3024 });
    expect(sizeOf(png(100_000, 70_000), 'png')).toEqual({ width: 100_000, height: 70_000 });
    expect(sizeOf(png(4, 3).subarray(0, 20), 'png')).toBeNull();
  });

  it('a JPEG says them in its first frame, baseline or progressive, after the segments before it', () => {
    expect(sizeOf(jpeg(8064, 6048), 'jpeg')).toEqual({ width: 8064, height: 6048 });
    expect(sizeOf(jpeg(640, 480, 0xC2), 'jpeg')).toEqual({ width: 640, height: 480 });
    // The thumbnail of the segment EXIF, a JPEG of 160 x 120 with its own frame, is jumped over with its segment, and the
    // frame of the photo is found past 90 KB of segments, baseline or progressive.
    expect(jpegWithExif(8064, 6048).length).toBeGreaterThan(90_000);
    expect(sizeOf(jpegWithExif(8064, 6048), 'jpeg')).toEqual({ width: 8064, height: 6048 });
    expect(sizeOf(jpegWithExif(4032, 3024, 0xC2), 'jpeg')).toEqual({ width: 4032, height: 3024 });
    // A table of Huffman (C4) is no frame; a header cut before its frame, or that reaches the scan without one, says nothing.
    expect(sizeOf(jpeg(640, 480, 0xC4), 'jpeg')).toBeNull();
    expect(sizeOf(jpegWithoutFrame(), 'jpeg')).toBeNull();
    expect(sizeOf(jpeg(640, 480).subarray(0, 22), 'jpeg')).toBeNull();
  });

  it('a WebP says them in each of its three writings', () => {
    expect(sizeOf(webpLossy(4000, 3000), 'webp')).toEqual({ width: 4000, height: 3000 });
    expect(sizeOf(webpLossless(4000, 3000), 'webp')).toEqual({ width: 4000, height: 3000 });
    expect(sizeOf(webpLossless(16384, 16384), 'webp')).toEqual({ width: 16384, height: 16384 });
    expect(sizeOf(webpExtended(16_000_000, 9), 'webp')).toEqual({ width: 16_000_000, height: 9 });
    expect(sizeOf(webpLossy(4000, 3000).subarray(0, 24), 'webp')).toBeNull();
  });
});

describe('the size a photo is sent at', () => {
  it('its long side is brought down to the bound, its proportions kept, a small photo never enlarged', () => {
    expect(sentSize({ width: 4032, height: 3024 })).toEqual({ width: PHOTO_SIDE, height: 1536 });
    expect(sentSize({ width: 3024, height: 4032 })).toEqual({ width: 1536, height: PHOTO_SIDE });
    expect(sentSize({ width: 800, height: 600 })).toEqual({ width: 800, height: 600 });
    expect(sentSize({ width: 30_000, height: 2 })).toEqual({ width: PHOTO_SIDE, height: 1 });
  });
});

describe('a file chosen made ready', () => {
  it('a photo of a phone is decoded once, written again as a JPEG at the size sent, and freed', async () => {
    const images = fakeImages({ width: 4032, height: 3024 });
    const result = await preparePhoto(fileOf('IMG_0001.jpg', jpeg(4032, 3024), 'image/jpeg'), images);
    expect(result).toMatchObject({ width: 2048, height: 1536 });
    expect('blob' in result && [result.blob.type, await result.blob.text()]).toEqual(['image/jpeg', `${WRITTEN} 2048x1536`]);
    expect(images.counts).toEqual({ decoded: 1, closed: 1 });
  });

  it('nothing of the file chosen is sent, whatever it carries: a photo that says its device, a PNG, a WebP are written again whole', async () => {
    const chosen = [fileOf('tableau.jpg', jpegWithExif(4032, 3024), 'image/jpeg'), fileOf('plan.png', png(4032, 3024)), fileOf('plan.webp', webpExtended(4032, 3024))];
    expect(await chosen[0]?.text()).toContain('Exif');
    for (const file of chosen) {
      const result = await preparePhoto(file, fakeImages({ width: 4032, height: 3024 }));
      expect('blob' in result && [file.name, result.blob.type, await result.blob.text()]).toEqual([file.name, 'image/jpeg', `${WRITTEN} 2048x1536`]);
    }
  });

  it('a picture that announces more pixels than the bound is refused before anything is decoded', async () => {
    const images = fakeImages({ width: 10, height: 10 });
    // A file of a few bytes that announces 7 thousand million pixels; then one just beyond the bound, and one at the bound.
    expect(await preparePhoto(fileOf('bombe.png', png(100_000, 70_000)), images)).toEqual({ refusal: 'too_large' });
    expect(await preparePhoto(fileOf('grande.jpg', jpeg(10_000, 10_001)), images)).toEqual({ refusal: 'too_large' });
    expect(await preparePhoto(fileOf('grande.jpg', jpegWithExif(30_000, 30_000)), images)).toEqual({ refusal: 'too_large' });
    // A side longer than the bound, the pixels few: an extended WebP, a JPEG one pixel past the side.
    expect(await preparePhoto(fileOf('longue.webp', webpExtended(16_000_000, 9)), images)).toEqual({ refusal: 'too_large' });
    expect(await preparePhoto(fileOf('longue.jpg', jpeg(PHOTO_SIDE_MAX + 1, 100)), images)).toEqual({ refusal: 'too_large' });
    expect(images.counts.decoded).toBe(0);
    expect([10_000 * 10_000, PHOTO_SIDE_MAX]).toEqual([PHOTO_PIXELS_MAX, 16_384]);
    expect(await preparePhoto(fileOf('limite.jpg', jpeg(10_000, 10_000)), images)).toMatchObject({ width: 10, height: 10 });
    expect(await preparePhoto(fileOf('limite.jpg', jpeg(PHOTO_SIDE_MAX, 100)), images)).toMatchObject({ width: 10, height: 10 });
    // The sensor of 64 megapixels of a phone fits.
    expect(await preparePhoto(fileOf('capteur.jpg', jpegWithExif(9248, 6936)), images)).toMatchObject({ width: 10, height: 10 });
    expect(images.counts.decoded).toBe(3);
  });

  it('a header that does not say its dimensions, or says none, is refused before anything is decoded', async () => {
    const images = fakeImages({ width: 10, height: 10 });
    expect(await preparePhoto(fileOf('sans-cadre.jpg', jpegWithoutFrame()), images)).toEqual({ refusal: 'unreadable' });
    expect(await preparePhoto(fileOf('coupe.png', png(4, 3).subarray(0, 20)), images)).toEqual({ refusal: 'unreadable' });
    expect(await preparePhoto(fileOf('nul.png', png(0, 3)), images)).toEqual({ refusal: 'unreadable' });
    expect(await preparePhoto(fileOf('vide.jpg', new Uint8Array()), images)).toEqual({ refusal: 'unreadable' });
    expect(images.counts.decoded).toBe(0);
  });

  it('a HEIC photo, another format and a file too heavy are refused before anything is decoded', async () => {
    const images = fakeImages({ width: 10, height: 10 });
    expect(await preparePhoto(fileOf('IMG_0002.HEIC', heic()), images)).toEqual({ refusal: 'heic' });
    expect(await preparePhoto(fileOf('renommee.jpg', heic()), images)).toEqual({ refusal: 'heic' });
    expect(await preparePhoto(fileOf('notes.pdf', new TextEncoder().encode('%PDF-1.7 ...')), images)).toEqual({ refusal: 'format' });
    const heavy = fileOf('lourde.jpg', jpeg(4, 3));
    Object.defineProperty(heavy, 'size', { value: PHOTO_BYTES_MAX + 1 });
    expect(await preparePhoto(heavy, images)).toEqual({ refusal: 'too_large' });
    expect(images.counts.decoded).toBe(0);
  });

  it('a picture the browser cannot decode, or decodes larger than its header said, is refused and what was decoded is freed', async () => {
    const failing = { decode: () => Promise.reject(new Error('undecodable')), encode: () => Promise.resolve(null) };
    expect(await preparePhoto(fileOf('abimee.jpg', jpeg(4, 3)), failing)).toEqual({ refusal: 'unreadable' });
    const lying = fakeImages({ width: 10_000, height: 10_001 });
    expect(await preparePhoto(fileOf('menteuse.jpg', jpeg(4, 3)), lying)).toEqual({ refusal: 'too_large' });
    expect(lying.counts).toEqual({ decoded: 1, closed: 1 });
    const mute = { ...fakeImages({ width: 4, height: 3 }), encode: () => Promise.resolve(null) };
    expect(await preparePhoto(fileOf('muette.jpg', jpeg(4, 3)), mute)).toEqual({ refusal: 'unreadable' });
    expect(mute.counts).toEqual({ decoded: 1, closed: 1 });
  });

  it('the photo of the capture is a JPEG laid on the paper, whatever the format chosen', async () => {
    const images = fakeImages({ width: 4032, height: 3024 });
    const result = await preparePhoto(fileOf('plan.png', png(4032, 3024)), images);
    expect(images.writings).toEqual([{ width: 2048, height: 1536, kind: 'jpeg', quality: 0.88, onPaper: true }]);
    // The name of the file may say a place or a person: it is given back for an image joined to a map alone.
    expect(result).not.toHaveProperty('name');
  });

  it('the bytes of a photo are written in base64 as the host takes them', async () => {
    expect(await base64Of(new Blob([new Uint8Array([0xFF, 0xD8, 0xFF, 0x00])]))).toBe('/9j/AA==');
  });
});

const MIB = 1024 * 1024;

/** A browser of the tests whose files weigh what the rule says of their writing, in the format it says. */
const weighing = (decoded: { width: number; height: number }, bytes: (writing: Writing) => number, type?: string) => {
  const images = fakeImages(decoded);
  const encode: ImageEnv['encode'] = async (bitmap, writing) => {
    await images.encode(bitmap, writing);
    return new Blob([new Uint8Array(bytes(writing))], { type: type ?? `image/${writing.kind}` });
  };
  return { ...images, encode };
};

describe('an image joined to a map made ready (M-13.22-2)', () => {
  it('a diagram keeps its format, its transparency and its dimensions: a large PNG, a WebP, a JPEG', async () => {
    const chosen = [
      ['schema.png', png(12_000, 4000), 'png'], ['schema.webp', webpExtended(12_000, 4000), 'webp'], ['tableau.jpg', jpegWithExif(12_000, 4000), 'jpeg'],
    ] as const;
    for (const [name, bytes, kind] of chosen) {
      const images = fakeImages({ width: 12_000, height: 4000 });
      const result = await prepareImage(fileOf(name, bytes), 'attachment', images);
      expect(result).toMatchObject({ name, width: 12_000, height: 4000 });
      // Written again by the browser, never the bytes of the file: what it carried beside its picture stays here.
      expect('blob' in result && [result.blob.type, await result.blob.text()]).toEqual([`image/${kind}`, `${WRITTEN} 12000x4000`]);
      expect(images.writings).toEqual([{ width: 12_000, height: 4000, kind, quality: 0.92, onPaper: false }]);
      expect(images.counts).toEqual({ decoded: 1, closed: 1 });
    }
  });

  it('a small image is not enlarged, and a side longer than a canvas draws is brought down to it, up to the bound of the host', async () => {
    expect(await prepareImage(fileOf('icone.png', png(40, 30)), 'attachment', fakeImages({ width: 40, height: 30 }))).toMatchObject({ width: 40, height: 30 });
    expect(await prepareImage(fileOf('frise.png', png(20_000, 300)), 'attachment', fakeImages({ width: 20_000, height: 300 }))).toMatchObject({ width: PHOTO_SIDE_MAX, height: 246 });
    const images = fakeImages({ width: 10, height: 10 });
    expect(await prepareImage(fileOf('frise.png', png(32_769, 300)), 'attachment', images)).toEqual({ refusal: 'too_large' });
    expect(await prepareImage(fileOf('bombe.png', png(30_000, 30_000)), 'attachment', images)).toEqual({ refusal: 'too_large' });
    expect(await prepareImage(fileOf('IMG_0002.HEIC', heic()), 'attachment', images)).toEqual({ refusal: 'heic' });
    expect(images.counts.decoded).toBe(0);
  });

  it('it is brought down only when the file written passes what the host takes, its proportions kept', async () => {
    // At the bound, nothing is brought down.
    const atBound = weighing({ width: 6000, height: 3000 }, () => 10 * MIB);
    expect(await prepareImage(fileOf('schema.png', png(6000, 3000)), 'attachment', atBound)).toMatchObject({ width: 6000, height: 3000 });
    // One byte a pixel: 18 million bytes, brought under the bound at the second writing.
    const heavy = weighing({ width: 6000, height: 3000 }, (writing) => writing.width * writing.height);
    const result = await prepareImage(fileOf('schema.png', png(6000, 3000)), 'attachment', heavy);
    expect(heavy.writings).toHaveLength(2);
    expect('blob' in result && result.blob.size <= 10 * MIB && result.width > 4000 && Math.abs(result.width / result.height - 2) < 0.001).toBe(true);
    // A file that never comes under the bound is refused here, after a few writings, not by the host.
    const never = weighing({ width: 6000, height: 3000 }, () => 10 * MIB + 1);
    expect(await prepareImage(fileOf('schema.png', png(6000, 3000)), 'attachment', never)).toEqual({ refusal: 'too_large' });
    expect([never.writings.length, never.counts]).toEqual([6, { decoded: 1, closed: 1 }]);
  });

  it('its name says the format written: a browser without WebP writes a PNG, a file may lie by its extension', async () => {
    const named = async (name: string, bytes: Uint8Array, type?: string) => {
      const result = await prepareImage(fileOf(name, bytes), 'attachment', weighing({ width: 4, height: 3 }, () => 8, type));
      return 'blob' in result ? result.name : result.refusal;
    };
    expect([await named('plan.webp', webpLossy(4, 3)), await named('plan.webp', webpLossy(4, 3), 'image/png')]).toEqual(['plan.webp', 'plan.png']);
    expect([await named('PLAN.JPG', jpeg(4, 3)), await named('plan.jpeg', jpeg(4, 3)), await named('plan.jpg', png(4, 3)), await named('atelier v1.2', png(4, 3))])
      .toEqual(['PLAN.JPG', 'plan.jpeg', 'plan.png', 'atelier v1.2.png']);
    // A writing whose type is none of the three is not sent.
    expect(await named('plan.png', png(4, 3), 'image/avif')).toBe('unreadable');
  });
});

describe('one schema made ready for its two uses (M-13.22-2)', () => {
  /** A browser that writes a true header of the format asked, as a canvas does: the image is known by its own bytes, not by what is said of it. */
  const writingHeaders = (width: number, height: number): ImageEnv => ({
    ...fakeImages({ width, height }),
    encode: (_, writing) => {
      const header = { jpeg, png, webp: webpExtended }[writing.kind](writing.width, writing.height);
      return Promise.resolve(new Blob([header.slice().buffer], { type: `image/${writing.kind}` }));
    },
  });

  it.each([
    ['a PNG of a screen', 'schema.png', png, 'png', { width: 1600, height: 900 }, { width: 1600, height: 900 }],
    ['a WebP of a screen', 'schema.webp', webpExtended, 'webp', { width: 1600, height: 900 }, { width: 1600, height: 900 }],
    ['a large PNG', 'schema.png', png, 'png', { width: 4000, height: 2250 }, { width: PHOTO_SIDE, height: 1152 }],
  ] as const)('%s leaves as a small JPEG for the capture, and joined to a map as it is: its format, its name, its dimensions, one for one', async (_, name, header, kind, size, small) => {
    const note = new TextEncoder().encode('tEXtAuthor: a person');
    const file = fileOf(name, new Uint8Array([...header(size.width, size.height), ...note]));
    const written = async (use: 'capture' | 'attachment') => {
      const result = await prepareImage(file, use, writingHeaders(size.width, size.height));
      if ('refusal' in result) return result;
      const bytes = new Uint8Array(await result.blob.arrayBuffer());
      const format = kindOf(bytes);
      return { type: result.blob.type, name: result.name, format, size: format === null ? null : sizeOf(bytes, format), author: new TextDecoder().decode(bytes).includes('Author') };
    };
    expect(await written('capture')).toEqual({ type: 'image/jpeg', name: undefined, format: 'jpeg', size: small, author: false });
    expect(await written('attachment')).toEqual({ type: `image/${kind}`, name, format: kind, size, author: false });
  });
});
