// photoQuality.ts
// What may spoil the reading of a photo of a whiteboard, measured in the page before anything is sent: the long side of the photo as it will leave, its mean luminance, and the sharpness of its strongest edges against its contrast, on a reduction in grey levels that is the same part of the photo whatever the size it comes at; each measure under its named threshold is a fault told to the person, which holds nothing back. No call, no library; a photo the canvas does not give is not judged (3.7, lot C).

import { browserImages, type ImageEnv, type PhotoSize, type Pixels } from './captureImage.ts';

/** The long side, in pixels, under which the photo sent is told small: the writing of a board is then a few pixels high. */
export const QUALITY_SIDE_MIN = 1200;

/** The mean luminance (0 to 255) under which the photo is told dark. */
export const QUALITY_LUMINANCE_MIN = 130;

/**
 * The sharpness under which the photo is told blurred: the strongest edges, as a part of the contrast of the photo.
 * Set between the photos of the two test sets, measured at the size sent and as smaller copies: the moved ones reach
 * 0.887, the sharp ones begin at 1.029. It lies nearer the moved ones, a browser that brings a large photo down more
 * softly than the tool of the measures lowering the sharpness of a sharp photo by a tenth at most.
 */
export const QUALITY_SHARPNESS_MIN = 0.92;

/** The long side of the reduction in grey levels the measures are made on, in pixels: the photo is brought down to it, whatever its size, and never enlarged. */
export const QUALITY_GRAY_SIDE = 1024;

/** The lobes of the kernel the reduction reads the photo through, on each side of a cell. */
const KERNEL_LOBES = 3;

/** The contrast (grey levels between the first and the last hundredth) under which sharpness is not judged: a plain surface has no edge to be sharp. */
export const QUALITY_CONTRAST_MIN = 16;

/** The part of the edges, from the weakest, under which the strongest ones are read: the last thousandth. */
const EDGE_RANK = 0.999;

/** The faults told, in the order they are shown. */
export const QUALITY_FAULTS = ['small', 'dark', 'blurred'] as const;

export type QualityFault = (typeof QUALITY_FAULTS)[number];

/** What is measured of the pixels of a photo; `sharpness` is null when its contrast gives nothing to judge. */
export interface PhotoMeasures {
  readonly luminance: number;
  readonly sharpness: number | null;
}

interface Gray extends PhotoSize {
  readonly values: Float32Array;
}

/** The weight of the kernel of the reduction (Lanczos, {@link KERNEL_LOBES} lobes) at a distance counted in cells. */
function kernelAt(distance: number): number {
  if (distance === 0) return 1;
  if (Math.abs(distance) >= KERNEL_LOBES) return 0;
  const angle = Math.PI * distance;
  return (KERNEL_LOBES * Math.sin(angle) * Math.sin(angle / KERNEL_LOBES)) / (angle * angle);
}

/** For each cell of a reduction along one axis, the pixels it is read from: the first one, then `span` weights that sum to one. */
interface Taps {
  readonly first: Int32Array;
  readonly span: number;
  readonly weights: Float64Array;
}

/** The taps that bring `size` pixels down to `cells` cells: the kernel stretched to the cells, cut at the edges of the photo. */
function tapsOf(size: number, cells: number): Taps {
  const ratio = size / cells;
  const span = Math.ceil(2 * KERNEL_LOBES * ratio) + 1;
  const first = new Int32Array(cells);
  const weights = new Float64Array(cells * span);
  for (let cell = 0; cell < cells; cell += 1) {
    const centre = (cell + 0.5) * ratio;
    const from = Math.max(0, Math.floor(centre - KERNEL_LOBES * ratio));
    let sum = 0;
    for (let tap = 0; tap < span; tap += 1) {
      const weight = from + tap < size ? kernelAt((from + tap + 0.5 - centre) / ratio) : 0;
      weights[cell * span + tap] = weight;
      sum += weight;
    }
    for (let tap = 0; tap < span; tap += 1) weights[cell * span + tap] = (weights[cell * span + tap] ?? 0) / sum;
    first[cell] = from;
  }
  return { first, span, weights };
}

/** The luminance of each pixel of a photo (Rec. 601), row by row. */
function luminanceOf(pixels: Pixels): Float32Array {
  const values = new Float32Array(pixels.width * pixels.height);
  const { data } = pixels;
  for (let at = 0, from = 0; at < values.length; at += 1, from += 4) values[at] = 0.299 * (data[from] ?? 0) + 0.587 * (data[from + 1] ?? 0) + 0.114 * (data[from + 2] ?? 0);
  return values;
}

/** Rows of `width` values brought down to the cells of the taps, each row apart. */
function across(values: Float32Array, width: number, taps: Taps): Float32Array {
  const { first, span, weights } = taps;
  const cells = first.length;
  const rows = values.length / width;
  const reduced = new Float32Array(cells * rows);
  for (let y = 0; y < rows; y += 1) {
    for (let cell = 0; cell < cells; cell += 1) {
      const from = first[cell] ?? 0;
      const read = Math.min(span, width - from);
      let sum = 0;
      for (let tap = 0; tap < read; tap += 1) sum += (values[y * width + from + tap] ?? 0) * (weights[cell * span + tap] ?? 0);
      reduced[y * cells + cell] = sum;
    }
  }
  return reduced;
}

/** Columns brought down to the cells of the taps, the rows being `width` values long; a level stays a level, from 0 to 255. */
function down(values: Float32Array, width: number, taps: Taps): Float32Array {
  const { first, span, weights } = taps;
  const rows = values.length / width;
  const reduced = new Float32Array(width * first.length);
  for (let cell = 0; cell < first.length; cell += 1) {
    const from = first[cell] ?? 0;
    const to = cell * width;
    for (let tap = 0; tap < Math.min(span, rows - from); tap += 1) {
      const weight = weights[cell * span + tap] ?? 0;
      const row = (from + tap) * width;
      for (let x = 0; x < width; x += 1) reduced[to + x] = (reduced[to + x] ?? 0) + (values[row + x] ?? 0) * weight;
    }
    for (let x = 0; x < width; x += 1) reduced[to + x] = Math.min(255, Math.max(0, reduced[to + x] ?? 0));
  }
  return reduced;
}

/**
 * The photo in grey levels, its long side brought down to {@link QUALITY_GRAY_SIDE} when it passes it. The reduction is
 * continuous: the grid of the measure is the same part of the photo whatever the size it was received at, so that one
 * photo sent at two sizes is judged alike; whole blocks, which halve the grid one pixel past the side, judged it twice
 * sharper there. The kernel keeps what the grid can show of the strokes: a plain mean of areas, tried, spreads them
 * unevenly from one ratio to the next. A photo within the side is read as it is, never enlarged.
 */
function grayOf(pixels: Pixels): Gray {
  const scale = Math.max(1, Math.max(pixels.width, pixels.height) / QUALITY_GRAY_SIDE);
  const levels = luminanceOf(pixels);
  if (scale === 1) return { values: levels, width: pixels.width, height: pixels.height };
  const width = Math.max(1, Math.round(pixels.width / scale));
  const height = Math.max(1, Math.round(pixels.height / scale));
  const narrowed = across(levels, pixels.width, tapsOf(pixels.width, width));
  return { values: down(narrowed, width, tapsOf(pixels.height, height)), width, height };
}

/** The value under which the part `rank` of a count of whole values lies. */
function rankOf(counts: Uint32Array, total: number, rank: number): number {
  const wanted = Math.min(total - 1, Math.floor(total * rank));
  let seen = 0;
  for (let value = 0; value < counts.length; value += 1) {
    seen += counts[value] ?? 0;
    if (seen > wanted) return value;
  }
  return counts.length - 1;
}

/**
 * The sharpness of a photo in grey levels: the response of a Laplacian (each pixel against its four neighbours) at the
 * rank {@link EDGE_RANK}, divided by the contrast of the photo. A stroke of a marker seen sharp answers by more than the
 * whole contrast; spread over several pixels by a blur or a move, by a part of it. Unlike the variance of the
 * Laplacian, the measure does not fall with the light nor with the number of strokes.
 */
function sharpnessOf(gray: Gray): number | null {
  const { values, width, height } = gray;
  if (width < 3 || height < 3) return null;
  const levels = new Uint32Array(256);
  for (const value of values) levels[Math.min(255, Math.round(value))] = (levels[Math.min(255, Math.round(value))] ?? 0) + 1;
  const contrast = rankOf(levels, values.length, 0.99) - rankOf(levels, values.length, 0.01);
  if (contrast < QUALITY_CONTRAST_MIN) return null;
  const edges = new Uint32Array(1021);
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const at = y * width + x;
      const edge = Math.round(Math.abs((values[at - 1] ?? 0) + (values[at + 1] ?? 0) + (values[at - width] ?? 0) + (values[at + width] ?? 0) - 4 * (values[at] ?? 0)));
      edges[edge] = (edges[edge] ?? 0) + 1;
    }
  }
  return rankOf(edges, (width - 2) * (height - 2), EDGE_RANK) / contrast;
}

/** The measures of the pixels of a photo (red, green, blue, alpha, row by row); null when they are not those of its size. */
export function measuresOf(pixels: Pixels): PhotoMeasures | null {
  if (pixels.width < 1 || pixels.height < 1 || pixels.data.length < pixels.width * pixels.height * 4) return null;
  const gray = grayOf(pixels);
  if (gray.values.length === 0) return null;
  let sum = 0;
  for (const value of gray.values) sum += value;
  return { luminance: sum / gray.values.length, sharpness: sharpnessOf(gray) };
}

/** The faults of a photo by its size and its measures: each measure strictly under its threshold. */
export function faultsOf(size: PhotoSize, measures: PhotoMeasures): readonly QualityFault[] {
  const found = {
    small: Math.max(size.width, size.height) < QUALITY_SIDE_MIN,
    dark: measures.luminance < QUALITY_LUMINANCE_MIN,
    blurred: measures.sharpness !== null && measures.sharpness < QUALITY_SHARPNESS_MIN,
  };
  return QUALITY_FAULTS.filter((fault) => found[fault]);
}

/**
 * The faults of a photo ready to send, measured on what will leave. A browser that does not give its pixels (no canvas,
 * a picture it cannot draw again, a refusal) judges nothing: no fault, and never an error, the sending being held by
 * nothing here.
 */
export async function photoFaults(photo: PhotoSize & { readonly blob: Blob }, env: ImageEnv = browserImages): Promise<readonly QualityFault[]> {
  try {
    const pixels = await env.pixels?.(photo.blob, { width: photo.width, height: photo.height });
    const measures = pixels === undefined || pixels === null ? null : measuresOf(pixels);
    return measures === null ? [] : faultsOf(photo, measures);
  } catch {
    return [];
  }
}
