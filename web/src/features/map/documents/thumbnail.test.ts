// thumbnail.test.ts
// The thumbnail of an image made in the page (3.7, lot A, cadrage C8 and R8): a WebP of 520 pixels at most a side, its quality then its size brought down under 65 536 bytes, a JPEG over the paper where the browser writes no WebP, nothing when nothing passes; the picture decoded always freed.

import type { Bitmap, ImageEnv, Writing } from '../../project/files/captureImage.ts';
import { makeThumbnail, THUMBNAIL_BYTES_MAX, THUMBNAIL_SIDE_MAX } from './thumbnail.ts';

const SOURCE = new Blob(['image'], { type: 'image/png' });

/** A browser that decodes a picture of a size and writes what `weigh` says: the bytes of a writing, or the format it writes instead. */
function browserOf(width: number, height: number, weigh: (writing: Writing) => number | { readonly type: string } | null) {
  const asked: Writing[] = [];
  let closed = 0;
  const env: ImageEnv = {
    decode: () => Promise.resolve<Bitmap>({ width, height, close: () => { closed += 1; } }),
    encode: (_bitmap, writing) => {
      asked.push(writing);
      const weight = weigh(writing);
      if (weight === null) return Promise.resolve(null);
      const blob = new Blob(['x'], { type: typeof weight === 'number' ? `image/${writing.kind}` : weight.type });
      Object.defineProperty(blob, 'size', { value: typeof weight === 'number' ? weight : 10 });
      return Promise.resolve(blob);
    },
  };
  return { env, asked, closed: () => closed };
}

describe('the bounds of a thumbnail, those of the host', () => {
  it('are 520 pixels a side and 65 536 bytes', () => {
    expect([THUMBNAIL_SIDE_MAX, THUMBNAIL_BYTES_MAX]).toEqual([520, 65_536]);
  });
});

describe('the thumbnail of an image', () => {
  it('is a WebP whose longest side is 520, the proportions kept, at the first quality when it passes; never larger than its image', async () => {
    const wide = browserOf(1600, 1200, () => 30_000);
    const thumbnail = await makeThumbnail(SOURCE, wide.env);
    expect([thumbnail?.type, thumbnail?.size]).toEqual(['image/webp', 30_000]);
    expect(wide.asked).toEqual([{ width: 520, height: 390, kind: 'webp', quality: 0.8, onPaper: false }]);
    expect(wide.closed()).toBe(1);
    const tall = browserOf(600, 2400, () => 100);
    await makeThumbnail(SOURCE, tall.env);
    expect([tall.asked[0]?.width, tall.asked[0]?.height]).toEqual([130, 520]);
    const small = browserOf(200, 100, () => 100);
    await makeThumbnail(SOURCE, small.env);
    expect([small.asked[0]?.width, small.asked[0]?.height]).toEqual([200, 100]);
  });

  it('too heavy, loses its quality first, at the same size, down to the one that passes at 65 536 bytes exactly', async () => {
    const browser = browserOf(1040, 520, ({ quality }) => (quality > 0.5 ? THUMBNAIL_BYTES_MAX + 1 : THUMBNAIL_BYTES_MAX));
    const thumbnail = await makeThumbnail(SOURCE, browser.env);
    expect(thumbnail?.size).toBe(THUMBNAIL_BYTES_MAX);
    expect(browser.asked.map((writing) => [writing.width, writing.height, writing.quality])).toEqual([[520, 260, 0.8], [520, 260, 0.65], [520, 260, 0.5]]);
  });

  it('too heavy at every quality, loses its size then, the best quality first again', async () => {
    const browser = browserOf(2000, 2000, ({ width }) => (width > 300 ? 90_000 : 40_000));
    const thumbnail = await makeThumbnail(SOURCE, browser.env);
    expect(thumbnail?.size).toBe(40_000);
    const sides = [...new Set(browser.asked.map((writing) => writing.width))];
    expect(sides).toEqual([520, 390, 292]);
    expect(browser.asked).toHaveLength(9);
    expect(browser.asked.at(-1)).toEqual({ width: 292, height: 292, kind: 'webp', quality: 0.8, onPaper: false });
    expect(browser.asked.every((writing) => writing.width <= THUMBNAIL_SIDE_MAX && writing.height <= THUMBNAIL_SIDE_MAX)).toBe(true);
  });

  it('is a JPEG over the paper of the product where the browser writes no WebP, which the type of what it writes says', async () => {
    const browser = browserOf(800, 600, ({ kind }) => (kind === 'webp' ? { type: 'image/png' } : 20_000));
    const thumbnail = await makeThumbnail(SOURCE, browser.env);
    expect(thumbnail?.type).toBe('image/jpeg');
    expect(browser.asked).toEqual([
      { width: 520, height: 390, kind: 'webp', quality: 0.8, onPaper: false }, { width: 520, height: 390, kind: 'jpeg', quality: 0.8, onPaper: true },
    ]);
  });

  it('is none, and never a PNG, when the browser writes neither, when nothing passes under the bound, when the image is not decoded; the picture is freed each time', async () => {
    const png = browserOf(800, 600, () => ({ type: 'image/png' }));
    expect(await makeThumbnail(SOURCE, png.env)).toBeNull();
    expect(png.asked.map((writing) => writing.kind)).toEqual(['webp', 'jpeg']);
    const none = browserOf(800, 600, () => null);
    expect(await makeThumbnail(SOURCE, none.env)).toBeNull();
    const heavy = browserOf(800, 600, () => THUMBNAIL_BYTES_MAX + 1);
    expect(await makeThumbnail(SOURCE, heavy.env)).toBeNull();
    // The WebP was written, too heavy at every size: no JPEG, heavier, is asked after it.
    expect(heavy.asked.every((writing) => writing.kind === 'webp')).toBe(true);
    expect(Math.min(...heavy.asked.map((writing) => writing.width))).toBeGreaterThanOrEqual(48);
    expect([png.closed(), none.closed(), heavy.closed()]).toEqual([1, 1, 1]);
    const unread: ImageEnv = { decode: () => Promise.reject(new Error('unreadable')), encode: () => Promise.resolve(null) };
    expect(await makeThumbnail(SOURCE, unread)).toBeNull();
    const thrown = browserOf(800, 600, () => { throw new Error('canvas'); });
    expect(await makeThumbnail(SOURCE, thrown.env)).toBeNull();
    expect(thrown.closed()).toBe(1);
  });
});
