// readingView.ts
// The image in the reading window of the documents, computed without React (3.7, lot A, decision D2): whole in the window at first, the wheel zooming on the point under the pointer, the drag held to the edges of the image, the double click from the whole page to the whole width and back.

import type { Point } from '../model/geometry/grid.ts';
import type { Extent } from '../model/geometry/viewport.ts';

/**
 * How the image is shown: fitted whole in the window, as wide as the window, or where the person put it. Fitted and
 * wide are computed at each drawing from the window of now; only the free one keeps its scale and its place.
 */
export interface ImageView {
  readonly mode: 'fit' | 'wide' | 'free';
  /** Pixels of the screen for a pixel of the image. */
  readonly scale: number;
  /** The top left corner of the image in the window. */
  readonly x: number;
  readonly y: number;
}

/** The image as a window opens it. */
export const FITTED: ImageView = { mode: 'fit', scale: 1, x: 0, y: 0 };

/** The room around an image fitted, and around one as wide as the window. */
const FIT_MARGIN = 12;
const WIDE_MARGIN = 4;

/** An image fitted is never drawn past three times its size; the wheel goes from 10 % to 800 %. */
const FIT_MAX = 3;
const SCALE_MIN = 0.1;
const SCALE_MAX = 8;

/** The step of a button of the zoom, and of the double click on an image already as wide as the window. */
export const ZOOM_STEP = 1.25;
const DOUBLE = 2;

/** An image with a size: one the host gives none is drawn as a pixel. */
const sized = (image: Extent): Extent => ({ width: Math.max(1, image.width), height: Math.max(1, image.height) });

const fitScale = (image: Extent, room: Extent): number =>
  Math.max(SCALE_MIN / 10, Math.min(FIT_MAX, (room.width - 2 * FIT_MARGIN) / sized(image).width, (room.height - 2 * FIT_MARGIN) / sized(image).height));

const wideScale = (image: Extent, room: Extent): number => Math.max(SCALE_MIN / 10, (room.width - 2 * WIDE_MARGIN) / sized(image).width);

/** Along one axis: an image smaller than the window stands at its middle, a larger one never shows what is past its edge. */
const held = (place: number, drawn: number, room: number): number => (drawn <= room ? (room - drawn) / 2 : Math.min(0, Math.max(room - drawn, place)));

const placed = (view: ImageView, image: Extent, room: Extent): ImageView =>
  ({ ...view, x: held(view.x, sized(image).width * view.scale, room.width), y: held(view.y, sized(image).height * view.scale, room.height) });

/** The view as the window of now draws it: fitted or wide computed again, the free one held to the edges. */
export function shownView(view: ImageView, image: Extent, room: Extent): ImageView {
  if (view.mode === 'fit') return placed({ mode: 'fit', scale: fitScale(image, room), x: 0, y: 0 }, image, room);
  if (view.mode === 'wide') return placed({ ...view, scale: wideScale(image, room) }, image, room);
  return placed(view, image, room);
}

/** The image zoomed by a factor on a point of the window, which stays under the pointer. */
export function zoomedAt(shown: ImageView, factor: number, at: Point, image: Extent, room: Extent): ImageView {
  const scale = Math.min(SCALE_MAX, Math.max(SCALE_MIN, shown.scale * factor));
  const ratio = scale / shown.scale;
  return placed({ mode: 'free', scale, x: at.x - (at.x - shown.x) * ratio, y: at.y - (at.y - shown.y) * ratio }, image, room);
}

/** The image moved by the drag, from the view the gesture took it at. */
export const pannedBy = (start: ImageView, dx: number, dy: number, image: Extent, room: Extent): ImageView =>
  placed({ ...start, mode: start.mode === 'fit' ? 'free' : start.mode, x: start.x + dx, y: start.y + dy }, image, room);

/**
 * The double click: an image as wide as the window comes back whole; any other one takes the whole width, from its top,
 * unless it would hardly grow, and then it is doubled at the middle of the window.
 */
export function doubleClicked(shown: ImageView, image: Extent, room: Extent): ImageView {
  if (shown.mode === 'wide') return shownView(FITTED, image, room);
  if (shown.mode === 'free' || wideScale(image, room) > shown.scale * 1.05) return shownView({ mode: 'wide', scale: 1, x: 0, y: 0 }, image, room);
  return zoomedAt(shown, DOUBLE, { x: room.width / 2, y: room.height / 2 }, image, room);
}
