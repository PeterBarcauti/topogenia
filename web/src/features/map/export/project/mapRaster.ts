// mapRaster.ts
// A map drawn as an image for the PDF of the project and for the sheet « Carte » of the workbook: the window is the whole viewBox of its image SVG, its pixels the room of the image on an A3 landscape page at 150 dpi, the proportions kept; the painter, injected, is asked once per map (ADR 113).

import { EXPORT_MAXIMUM } from '../capture.ts';
import { imagePlacement, type MapImage } from '../pdf.ts';
import type { WindowPainter } from '../wallPdf.ts';
import { PAPERS, pixelsOf, type Box, type WallPage } from '../wallPrint.ts';

/** The viewBox of an image SVG: its window on the map, in the units of the map, its origin kept even when negative. */
export function viewBoxOf(svg: string): Box {
  const root = /<svg\b[^>]*>/.exec(svg)?.[0] ?? '';
  const values = (/\sviewBox="([^"]*)"/.exec(root)?.[1] ?? '').trim().split(/[\s,]+/).map(Number);
  const [x, y, width, height] = values;
  if (values.length !== 4 || x === undefined || y === undefined || width === undefined || height === undefined || values.some((value) => !Number.isFinite(value)) || width <= 0 || height <= 0) {
    throw new Error('The image has no window.');
  }
  return { x, y, width, height };
}

/**
 * The single page a whole map is drawn on: its window the whole viewBox, its area the room of the image on an A3 landscape
 * page, its pixels that room at the resolution of the print; no cut mark. It is the page the painter of the poster is asked.
 */
export function rasterPage(svg: string): WallPage {
  const window = viewBoxOf(svg);
  const area = imagePlacement(PAPERS.a3, window);
  const pixels = { width: pixelsOf(area.width), height: pixelsOf(area.height) };
  return { name: 'A1', row: 0, column: 0, number: 1, window, area: { ...area }, pixels, marks: [] };
}

/** The image of a map: the picture the painter gives for its whole window, and the size of the map for the fit on the page. */
export async function mapRaster(svg: string, paint: WindowPainter): Promise<MapImage> {
  const page = rasterPage(svg);
  return { dataUrl: await paint(page), width: page.window.width, height: page.window.height };
}

/**
 * The page the picture of the sheet « Carte » is drawn on: the whole viewBox, one pixel to a unit of the map at most (never
 * an enlargement) and the longest side at most `maximum`, the maximum of the image of an export (B7); no cut mark.
 */
export function sheetPage(svg: string, maximum = EXPORT_MAXIMUM): WallPage {
  const window = viewBoxOf(svg);
  const scale = Math.min(1, maximum / Math.max(window.width, window.height));
  const pixels = { width: Math.max(1, Math.round(window.width * scale)), height: Math.max(1, Math.round(window.height * scale)) };
  return { name: 'A1', row: 0, column: 0, number: 1, window, area: { x: 0, y: 0, width: window.width, height: window.height }, pixels, marks: [] };
}

/** The picture of the sheet « Carte »: what the painter gave for the whole map, and its size in pixels. */
export interface SheetPicture {
  readonly dataUrl: string;
  readonly width: number;
  readonly height: number;
}

/** What a canvas of a size of none gives instead of a picture (`data:,`) is not a JPEG: only a JPEG address is a picture. */
export const isJpegAddress = (address: string): boolean => /^data:image\/jpeg;base64,./.test(address);

/**
 * What a page keeps of the sheet « Carte »: the last picture drawn, with the image SVG text and the maximum it comes from.
 * It belongs to the editor of the map (the caller holds it), so it is given back with the editor when the map is closed.
 */
export interface SheetMemory {
  last: { readonly svg: string; readonly maximum: number; readonly picture: SheetPicture } | null;
}

/** A memory that has drawn nothing. */
export const newSheetMemory = (): SheetMemory => ({ last: null });

/**
 * The picture of the sheet « Carte » for an image SVG: drawn by the painter once for the whole map, or the last one again
 * while the SVG text, byte for byte, and the maximum are the same (the text carries the map, its version, the language, the
 * classification, the preferences and the layers). A painter that fails keeps nothing (the memory is left as it was).
 */
export async function sheetRaster(svg: string, paint: WindowPainter, memory: SheetMemory, maximum = EXPORT_MAXIMUM): Promise<SheetPicture> {
  const { last } = memory;
  if (last !== null && last.svg === svg && last.maximum === maximum) return last.picture;
  const page = sheetPage(svg, maximum);
  const picture = { dataUrl: await paint(page), width: page.pixels.width, height: page.pixels.height };
  // Only a good picture is kept: the next export of the same text draws again rather than take a bad one.
  if (isJpegAddress(picture.dataUrl)) memory.last = { svg, maximum, picture };
  return picture;
}
