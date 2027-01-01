// photoQuality.test.ts
// The quality of a photo measured in the page: each threshold from both sides (long side, mean luminance, sharpness), the measures of painted pixels (a plain surface, sharp strokes, strokes spread, a colour, a large picture measured on its reduction), one photo received at several sizes and judged alike, and a photo whose pixels the browser does not give, which is judged of nothing and raises no error (3.7, lot C).

import { fakeImages, painted, strokes, waves, withPixels } from '../../../test/capturePhotos.ts';
import {
  faultsOf, measuresOf, photoFaults, QUALITY_CONTRAST_MIN, QUALITY_GRAY_SIDE, QUALITY_LUMINANCE_MIN, QUALITY_SHARPNESS_MIN, QUALITY_SIDE_MIN,
} from './photoQuality.ts';

const LARGE = { width: QUALITY_SIDE_MIN, height: 900 };
const GOOD = { luminance: 200, sharpness: 2 };
const photo = (width: number, height: number) => ({ blob: new Blob(['written']), width, height });

describe('each threshold, from both sides', () => {
  it('the thresholds are those adopted', () => {
    expect([QUALITY_SIDE_MIN, QUALITY_LUMINANCE_MIN, QUALITY_SHARPNESS_MIN, QUALITY_GRAY_SIDE, QUALITY_CONTRAST_MIN]).toEqual([1200, 130, 0.92, 1024, 16]);
  });

  it('the threshold of the sharpness lies between the photos of the two test sets: the weakest sharp one above, the least blurred of the moved ones under', () => {
    // Measured by this module on the 26 photos, at the size sent and as copies of 1 600 and 1 280 pixels: sharp from 1.029, moved up to 0.887.
    const told = (sharpness: number) => faultsOf(LARGE, { ...GOOD, sharpness });
    expect([told(1.029), told(0.887)]).toEqual([[], ['blurred']]);
    // A sharp photo a browser brought down more softly than the tool of the measures, a tenth lower, is still told nothing.
    expect(told(1.029 * 0.9)).toEqual([]);
  });

  it.each([
    ['the long side at the threshold, across', { width: QUALITY_SIDE_MIN, height: 10 }, []],
    ['the long side at the threshold, upright', { width: 10, height: QUALITY_SIDE_MIN }, []],
    ['the long side one pixel under', { width: QUALITY_SIDE_MIN - 1, height: QUALITY_SIDE_MIN - 1 }, ['small']],
  ])('%s', (_, size, expected) => {
    expect(faultsOf(size, GOOD)).toEqual(expected);
  });

  it.each([
    ['the luminance at the threshold', { ...GOOD, luminance: QUALITY_LUMINANCE_MIN }, []],
    ['the luminance just under', { ...GOOD, luminance: QUALITY_LUMINANCE_MIN - 0.01 }, ['dark']],
    ['the sharpness at the threshold', { ...GOOD, sharpness: QUALITY_SHARPNESS_MIN }, []],
    ['the sharpness just under', { ...GOOD, sharpness: QUALITY_SHARPNESS_MIN - 0.001 }, ['blurred']],
    ['a sharpness not judged', { ...GOOD, sharpness: null }, []],
  ])('%s', (_, measures, expected) => {
    expect(faultsOf(LARGE, measures)).toEqual(expected);
  });

  it('the three faults of one photo are told in their order', () => {
    expect(faultsOf({ width: 640, height: 480 }, { luminance: 40, sharpness: 0.2 })).toEqual(['small', 'dark', 'blurred']);
  });
});

describe('the measures of painted pixels', () => {
  it('a plain surface has its luminance and no sharpness to judge', () => {
    expect(measuresOf(painted({ width: 64, height: 48 }, () => 200))).toEqual({ luminance: 200, sharpness: null });
    // A contrast just under the threshold is still a plain surface; at the threshold it is judged.
    const stepped = (gap: number) => measuresOf(painted({ width: 64, height: 48 }, (x) => (x < 32 ? 100 : 100 + gap)))?.sharpness;
    expect([stepped(QUALITY_CONTRAST_MIN - 1), stepped(QUALITY_CONTRAST_MIN)]).toEqual([null, 1]);
  });

  it('sharp strokes answer by twice the contrast, the same strokes spread by a small part of it', () => {
    const sharp = measuresOf(painted({ width: 64, height: 48 }, strokes()));
    expect([sharp?.luminance, sharp?.sharpness]).toEqual([203.75, 2]);
    const spread = measuresOf(painted({ width: 256, height: 48 }, waves()));
    expect(spread?.luminance).toBeCloseTo(180, 0);
    expect(spread?.sharpness).toBeLessThan(0.2);
  });

  it('the sharpness holds in a dim light, where the luminance falls', () => {
    const dim = measuresOf(painted({ width: 64, height: 48 }, strokes(92, 8)));
    expect([dim?.luminance, dim?.sharpness]).toEqual([81.5, 2]);
    expect(faultsOf(LARGE, dim ?? GOOD)).toEqual(['dark']);
  });

  it('the luminance weighs the three colours as the eye does', () => {
    const coloured = (red: number, green: number, blue: number) => {
      const pixels = painted({ width: 8, height: 8 }, () => 0);
      for (let at = 0; at < pixels.data.length; at += 4) pixels.data.set([red, green, blue], at);
      return measuresOf(pixels)?.luminance ?? Number.NaN;
    };
    expect([coloured(255, 0, 0), coloured(0, 255, 0), coloured(0, 0, 255)].map(Math.round)).toEqual([76, 150, 29]);
  });

  it('a large picture is measured on its reduction: columns that alternate at each pixel are one grey there', () => {
    const measures = measuresOf(painted({ width: QUALITY_GRAY_SIDE * 2, height: 8 }, (x) => (x % 2 === 0 ? 0 : 255)));
    expect(measures?.luminance).toBeCloseTo(127.5, 3);
    expect(measures?.sharpness).toBeNull();
    // At the size of the reduction the same columns are read as they are: strokes.
    expect(measuresOf(painted({ width: QUALITY_GRAY_SIDE, height: 8 }, (x) => (x % 2 === 0 ? 0 : 255)))?.sharpness).toBe(2);
  });

  it('pixels that are not those of the size said are not measured', () => {
    expect([measuresOf({ data: new Uint8Array(15), width: 2, height: 2 }), measuresOf({ data: new Uint8Array(0), width: 0, height: 0 })]).toEqual([null, null]);
  });
});

/** A board seen at any width: strokes at the same places of its width, each spread over the part `spread` of it, as one photo received at several sizes shows them. */
const board = (width: number, spread: number) => (x: number): number => {
  const place = (x + 0.5) / width;
  let level = 230;
  for (let stroke = 0; stroke < 37; stroke += 1) level -= 190 * Math.exp(-(((place - (stroke + 0.37) / 37) / spread) ** 2) / 2);
  return Math.max(0, Math.round(level));
};

describe('one photo received at several sizes', () => {
  // The long sides a photo comes at: the side of the reduction, one pixel more, a copy of a messaging application, the two sizes of the test sets.
  const RECEIVED = [QUALITY_GRAY_SIDE, QUALITY_GRAY_SIDE + 1, 1280, 1600, 2048];
  const sharpnessAt = (spread: number) => RECEIVED.map((width) => measuresOf(painted({ width, height: 12 }, board(width, spread)))?.sharpness ?? Number.NaN);
  const told = (measured: readonly number[]) => measured.map((sharpness) => faultsOf(LARGE, { luminance: 200, sharpness }));

  it('a photo much blurred is told blurred at each size, its sharpness measured the same within a twentieth', () => {
    const measured = sharpnessAt(0.0012);
    expect(told(measured)).toEqual(RECEIVED.map(() => ['blurred']));
    expect(Math.max(...measured) / Math.min(...measured)).toBeLessThan(1.05);
  });

  it('a sharp photo is told of nothing at each size', () => {
    expect(told(sharpnessAt(0.0006))).toEqual(RECEIVED.map(() => []));
  });

  it('the reduction, at a ratio that is not whole, keeps a plain surface plain and the light of a photo', () => {
    const plain = measuresOf(painted({ width: QUALITY_GRAY_SIDE * 1.5, height: 6 }, () => 200));
    expect(plain?.luminance).toBeCloseTo(200, 3);
    expect(plain?.sharpness).toBeNull();
    // Columns that alternate at each pixel are finer than the cells: one grey there, not strokes picked one pixel in three.
    expect(measuresOf(painted({ width: QUALITY_GRAY_SIDE * 1.5, height: 6 }, (x) => (x % 2 === 0 ? 0 : 255)))?.sharpness).toBeNull();
    // Half dark, half light: the mean is the one of the two halves.
    expect(measuresOf(painted({ width: QUALITY_GRAY_SIDE * 1.5, height: 6 }, (x) => (x < QUALITY_GRAY_SIDE * 0.75 ? 40 : 220)))?.luminance).toBeCloseTo(130, 1);
  });
});

describe('the faults of a photo ready to send', () => {
  const images = fakeImages({ width: 800, height: 600 });

  it('are those of its size and of its pixels', async () => {
    expect(await photoFaults(photo(800, 600), withPixels(images, strokes(92, 8)))).toEqual(['small', 'dark']);
    expect(await photoFaults(photo(1600, 1200), withPixels(images, waves()))).toEqual(['blurred']);
    expect(await photoFaults(photo(1600, 1200), withPixels(images, strokes()))).toEqual([]);
  });

  it.each([
    ['a browser that reads no pixels', images],
    ['a canvas that gives none', { ...images, pixels: () => Promise.resolve(null) }],
    ['a picture the canvas refuses', { ...images, pixels: () => Promise.reject(new Error('refused')) }],
    ['a canvas that fails at once', { ...images, pixels: () => { throw new Error('no canvas'); } }],
    ['pixels cut short', { ...images, pixels: () => Promise.resolve({ data: new Uint8Array(12), width: 800, height: 600 }) }],
  ])('%s: no fault, even for a small photo, and no error', async (_, env) => {
    expect(await photoFaults(photo(800, 600), env)).toEqual([]);
  });

  it('the browser itself, where the tests have no canvas, judges nothing and raises nothing', async () => {
    expect(await photoFaults(photo(800, 600))).toEqual([]);
  });
});
