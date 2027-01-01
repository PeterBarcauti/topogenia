// readingFollow.ts
// The map beside the reading window of the documents, computed without React (3.7, lot A, point 5 of the design): the view that keeps the step read, the column after it and the step its flow leads to in the room the window leaves, and the glide that leads the view there, cut at once under reduced motion (WCAG 2.3.3).

import { AISLE, COLUMN_WIDTH } from '../model/geometry/constants.ts';
import type { Rect } from '../model/geometry/grid.ts';
import type { View } from '../model/geometry/viewport.ts';

/** The room the view has on its screen, in its pixels: between what it keeps fixed at its left and the window, from its top to its bottom. */
export interface FreeRoom {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/** The room kept after the column shown with the step, around a step in a narrow room, and over and under the steps kept in sight. */
const AFTER = 8;
const TIGHT = 4;
const ABOVE = 14;

/** The time of a glide, in milliseconds. */
const GLIDE_MS = 240;

/**
 * The view that shows a step in the room: the column after it with it, and the column before it when the step was cut
 * at its left and the room holds the three; up or down to the step, with the nearest of the steps its flows lead to
 * when both fit. A step already in the room leaves the view as it is.
 */
export function followedView(view: View, step: Rect, next: readonly Rect[], room: FreeRoom): View {
  const { zoom } = view;
  const width = step.width * zoom;
  const wide = room.right - room.left;
  const after = Math.max(TIGHT, Math.min(COLUMN_WIDTH * zoom + AFTER, wide - width - AFTER));
  const before = Math.max(TIGHT, Math.min(COLUMN_WIDTH * zoom, wide - width - after));
  let x = view.x;
  if (x + step.x * zoom + width + after > room.right) x = room.right - after - width - step.x * zoom;
  // The left edge last: in a room narrower than the step, the start of the step is what stays in sight.
  if (x + step.x * zoom - Math.min(AISLE * zoom, before) < room.left) x = room.left + before - step.x * zoom;
  let y = view.y;
  if (room.bottom - room.top > 0) {
    let [top, bottom] = [step.y, step.y + step.height];
    for (const other of [...next].sort((a, b) => Math.abs(a.y - step.y) - Math.abs(b.y - step.y))) {
      const [up, down] = [Math.min(top, other.y), Math.max(bottom, other.y + other.height)];
      if ((down - up) * zoom + 2 * ABOVE <= room.bottom - room.top) [top, bottom] = [up, down];
    }
    if (y + bottom * zoom + ABOVE > room.bottom) y = room.bottom - ABOVE - bottom * zoom;
    if (y + top * zoom - ABOVE < room.top) y = room.top + ABOVE - top * zoom;
  }
  return x === view.x && y === view.y ? view : { x, y, zoom };
}

/** Whether the person asked the system for less motion: the map is then put in its place at once. */
export const reducedMotion = (): boolean => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Leads a view to another one, each frame given to `apply`, slower as it arrives; at once when `calm`, and not at all
 * when it is there already. Gives the function that stops it.
 */
export function glide(from: View, to: View, apply: (view: View) => void, calm: boolean, now: () => number = () => performance.now()): () => void {
  if (from.x === to.x && from.y === to.y && from.zoom === to.zoom) return () => undefined;
  if (calm) {
    apply(to);
    return () => undefined;
  }
  const started = now();
  let frame = 0;
  const step = (time: number): void => {
    const share = Math.min(1, Math.max(0, (time - started) / GLIDE_MS));
    const eased = 1 - (1 - share) ** 3;
    apply(share >= 1 ? to : { x: from.x + (to.x - from.x) * eased, y: from.y + (to.y - from.y) * eased, zoom: to.zoom });
    if (share < 1) frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);
  return () => { cancelAnimationFrame(frame); };
}
