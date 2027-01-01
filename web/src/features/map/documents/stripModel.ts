// stripModel.ts
// The strip of the documents computed, without React (3.7, lot A, cadrage C10): the columns of the steps a view draws, the images under each step and those of the map alone, the cell of a column on the screen at a view, and what a cell shows at its width, thumbnails side by side then a pile with its count.

import type { Schema } from '../../../api/client.ts';
import { COLUMN_WIDTH } from '../model/geometry/constants.ts';
import type { View } from '../model/geometry/viewport.ts';
import { tintNumber } from '../model/stepFacts.ts';
import type { PlacedStep } from '../state/viewHandover.ts';
import { isFreeImage, type LinkedImage } from './imageApi.ts';

type MapView = Schema<'MapView'>;
type StepView = Schema<'StepView'>;

/** The height of a thumbnail of the strip at its full size, in pixels of the screen, and the one of the tray of a pile. */
export const THUMB_HEIGHT = 86;
export const TRAY_HEIGHT = 120;

/** The room between two thumbnails, the room a cell keeps at its sides, and the width a pile takes. */
const THUMB_GAP = 6;
const CELL_PADDING = 14;
const PILE_WIDTH = 46;

/** The smallest scale of the thumbnails of a cell: under it they go to the pile, the last ones first. */
const SCALE_MIN = 0.6;

/** The proportions a thumbnail is drawn in: a strip of paper or a banner is cut, not shrunk to a line. */
const RATIO_MIN = 0.45;
const RATIO_MAX = 2.1;

/** A column of a view: where it starts and how wide it is, in the units of the drawing, and the codes of its steps, from the top. */
export interface StripColumn {
  readonly x: number;
  readonly width: number;
  readonly codes: readonly string[];
}

/**
 * The columns of the steps a view draws, the leftmost first: the steps whose boxes share their axis stand in one column,
 * as wide as a column of the grid and centred on that axis, whatever the form of each (a task, a diamond, an event).
 */
export function columnsOf(steps: readonly PlacedStep[]): StripColumn[] {
  const byAxis = new Map<number, PlacedStep[]>();
  for (const step of steps) {
    const axis = Math.round(step.box.x + step.box.width / 2);
    byAxis.set(axis, [...(byAxis.get(axis) ?? []), step]);
  }
  return [...byAxis].sort(([a], [b]) => a - b).map(([axis, among]) => ({
    x: axis - COLUMN_WIDTH / 2, width: COLUMN_WIDTH, codes: [...among].sort((a, b) => a.box.y - b.box.y).map((step) => step.code),
  }));
}

/** Where a column stands in the track of the strip, in pixels of the screen: the track starts `head` pixels right of the left of the view. */
export function spanOf(column: StripColumn, view: View, head: number): { readonly left: number; readonly width: number } {
  return { left: view.x + column.x * view.zoom - head, width: column.width * view.zoom };
}

/** An image where the strip shows it: under a step, or alone for an image of the map. */
export interface StripItem {
  /** One image shown under two steps is two items. */
  readonly key: string;
  readonly image: LinkedImage;
  readonly step: StepView | null;
  /** The tint of the lane of its step (1 to 8); 0 for an image of the map. */
  readonly tint: number;
  /** An image no step shows that names a document: the one of a document waiting in the remainder of a dissolution, not a free image of the map. */
  readonly held: boolean;
}

/**
 * The images a step shows: those linked to it, and those of a document it produces or receives, once each. An image is
 * shown under a step only while it names a step (the host names none while the step cited lies in the trash).
 */
export const showsUnder = (image: LinkedImage, step: StepView): boolean =>
  image.step_id != null && (image.step_id === step.id || (image.document_id != null && step.markers.documents.some((document) => document.document_id === image.document_id)));

/** The images of the map that no step shows: joined to the map, or left by a step that is no longer drawn. */
export function mapItems(map: MapView, images: readonly LinkedImage[]): StripItem[] {
  return images.filter((image) => !map.steps.some((step) => showsUnder(image, step))).map((image) => ({ key: image.id, image, step: null, tint: 0, held: !isFreeImage(image) }));
}

/** The images of a column, step after step from the top, in the order the map gives them. */
export function columnItems(map: MapView, images: readonly LinkedImage[], column: StripColumn): StripItem[] {
  const tints = new Map(map.lanes.map((lane) => [lane.id, tintNumber(lane.color)]));
  return column.codes.flatMap((code) => {
    const step = map.steps.find((candidate) => candidate.code === code);
    return step === undefined ? []
      : images.filter((image) => showsUnder(image, step)).map((image) => ({ key: `${image.id}:${step.id}`, image, step, tint: tints.get(step.lane_id) ?? 1, held: false }));
  });
}

/** The width of a thumbnail for a height, by the proportions of its image. */
export function thumbWidth(image: Pick<LinkedImage, 'width_px' | 'height_px'>, height: number): number {
  const ratio = image.height_px > 0 ? image.width_px / image.height_px : 1;
  return Math.round(Math.min(RATIO_MAX, Math.max(RATIO_MIN, ratio)) * height);
}

/** What a cell shows of its images: the first `shown` side by side at a scale, the others in a pile. */
export interface Packing {
  readonly shown: number;
  readonly scale: number;
}

/**
 * The packing of the images of a cell at its width: all of them at their full size when they fit, smaller down to
 * {@link SCALE_MIN}; then the last ones leave for a pile, one by one, until those left fit beside it. A cell too narrow
 * for one thumbnail shows the pile alone.
 */
export function packOf(images: readonly Pick<LinkedImage, 'width_px' | 'height_px'>[], cellWidth: number, height: number = THUMB_HEIGHT): Packing {
  const scaleOf = (count: number, room: number): number => {
    const wide = images.slice(0, count).reduce((sum, image) => sum + thumbWidth(image, height), 0);
    return Math.min(1, (room - THUMB_GAP * (count - 1)) / wide);
  };
  const room = cellWidth - CELL_PADDING;
  let shown = images.length;
  let scale = shown === 0 ? 1 : scaleOf(shown, room);
  while (shown > 0 && scale < SCALE_MIN) {
    shown -= 1;
    scale = shown === 0 ? 1 : scaleOf(shown, room - PILE_WIDTH - THUMB_GAP);
  }
  return { shown, scale };
}

/** The room the button « + » of a cell takes at its right: its 24 px, the 6 px to the edge, 4 px of air. */
const ADD_ROOM = 34;

/**
 * Whether the button « + » of a cell covers nothing: what the cell draws is centred, and leaves the room of the button at
 * its right. A cell its images or its pile fill has no button: the step keeps its menu, the drop and Alt+I.
 */
export function addFits(images: readonly Pick<LinkedImage, 'width_px' | 'height_px'>[], cellWidth: number, height: number = THUMB_HEIGHT): boolean {
  if (images.length === 0) return true;
  const { shown, scale } = packOf(images, cellWidth, height);
  const thumbs = images.slice(0, shown).reduce((sum, image) => sum + thumbWidth(image, height) * scale, 0) + THUMB_GAP * Math.max(0, shown - 1);
  const pile = shown < images.length ? PILE_WIDTH + (shown > 0 ? THUMB_GAP : 0) : 0;
  return (cellWidth - thumbs - pile) / 2 >= ADD_ROOM;
}

/** The items of a cell by step, each lot in the order of the cell; the images of the map are one lot. */
export function lotsOf(items: readonly StripItem[]): StripItem[][] {
  const lots = new Map<string, StripItem[]>();
  for (const item of items) lots.set(item.step?.id ?? '', [...(lots.get(item.step?.id ?? '') ?? []), item]);
  return [...lots.values()];
}
