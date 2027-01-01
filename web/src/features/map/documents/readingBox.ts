// readingBox.ts
// The box of the reading window of the documents, computed without React (3.7, lot A, decision D2): where it opens the first time, half the screen at least beside the step read; held on a screen that changed; moved and sized by the pointer or by the arrows, its bar always in reach; and what it covers of the canvas, so that the view of the map keeps its steps beside it.

import type { Rect } from '../model/geometry/grid.ts';
import { UNCOVERED, type Covered, type Extent } from '../model/geometry/viewport.ts';
import type { WindowBox } from '../state/preferences.ts';

/** The smallest window: its bar holds its buttons, its image is still read. */
export const BOX_MIN: Extent = { width: 360, height: 260 };

/** The height of the bar of the window, by which it is moved. */
export const BAR_HEIGHT = 46;

/** The room kept around the window where it is placed for the person, and around it when it takes the whole screen. */
const EDGE = 8;
const FULL_EDGE = 6;

/** What stays on the screen of a window moved past its side: enough of its bar to take it back. */
const REACH = 120;

/** The step of an arrow on a handle of the window, in pixels: a target of the pointer (WCAG 2.5.8). */
const KEY_STEP = 24;

/** The sides and the corners a window is sized by. */
export const BOX_SIDES = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'] as const;
export type BoxSide = (typeof BOX_SIDES)[number];

/** The handles the arrows act on: the one that moves the window, the one that sizes it. */
export type BoxHandle = 'move' | 'size';

/** A value held between two bounds; the lower one wins when they cross. */
const within = (low: number, high: number, value: number): number => Math.max(low, Math.min(high, value));

const measured = (canvas: Rect): boolean => canvas.width > 0 && canvas.height > 0;

/** The stage the window is held in: the screen, shut at its right where a panel docked beside the canvas starts. */
export interface Stage extends Extent {
  /** A panel stands at the right of the stage: the window never passes that side, where the edge of the screen lets it. */
  readonly shut?: boolean;
}

/** The stage of now: the screen up to the right of the canvas, which a panel docked at its right narrows. */
export function stageOf(screen: Extent, canvas: Rect): Stage {
  const width = measured(canvas) ? Math.min(screen.width, canvas.x + canvas.width) : screen.width;
  return { width, height: screen.height, shut: width < screen.width };
}

/** The left of a window of a width at a side of the canvas, on the screen. */
function atSide(width: number, onRight: boolean, screen: Stage, canvas: Rect): number {
  const [left, right] = measured(canvas) ? [canvas.x, canvas.x + canvas.width] : [0, screen.width];
  return within(EDGE, screen.width - width - EDGE, onRight ? right - width - EDGE : left + EDGE);
}

/**
 * The window at its first opening (decision D2): half the screen at least, as high as the canvas, on its right unless
 * the step read stands there; no wider than the room a panel docked at the right leaves. A canvas not measured yet
 * leaves the screen to place it.
 */
export function openingBox(screen: Extent, canvas: Rect, onRight: boolean): WindowBox {
  const stage = stageOf(screen, canvas);
  const w = Math.min(Math.max(BOX_MIN.width, Math.ceil(screen.width / 2)), Math.max(BOX_MIN.width, stage.width - 2 * EDGE));
  const high = measured(canvas) ? canvas.height : screen.height;
  const h = within(BOX_MIN.height, Math.max(BOX_MIN.height, screen.height - 2 * EDGE), high - 2 * EDGE);
  return { x: atSide(w, onRight, stage, canvas), y: within(EDGE, screen.height - h - EDGE, (measured(canvas) ? canvas.y : 0) + EDGE), w, h };
}

/**
 * A window where the pointer may always take its bar back: 120 px of it on the screen, never above it nor under it; and
 * whole at the left of a panel docked at the right, which it never covers.
 */
const reachable = (box: WindowBox, screen: Stage): WindowBox =>
  ({ ...box, x: within(REACH - box.w, screen.shut === true ? screen.width - box.w : screen.width - REACH, box.x), y: within(0, screen.height - BAR_HEIGHT, box.y) });

/** The box kept, on the screen of now: no larger than it, its bar in reach. */
export function heldIn(box: WindowBox, screen: Stage): WindowBox {
  const w = within(BOX_MIN.width, Math.max(BOX_MIN.width, screen.width - 2 * EDGE), box.w);
  const h = within(BOX_MIN.height, Math.max(BOX_MIN.height, screen.height - 2 * EDGE), box.h);
  return reachable({ ...box, w, h }, screen);
}

/** The window over the whole screen, up to a panel docked at the right. */
export const fullBox = (screen: Stage): WindowBox => ({ x: FULL_EDGE, y: FULL_EDGE, w: screen.width - 2 * FULL_EDGE, h: screen.height - 2 * FULL_EDGE });

/** The window moved by its bar, from where the gesture took it. */
export const movedBox = (start: WindowBox, dx: number, dy: number, screen: Stage): WindowBox => reachable({ ...start, x: start.x + dx, y: start.y + dy }, screen);

/** The window sized by a side or a corner, the opposite one held: never under its smallest size, never past the screen. */
export function sizedBox(start: WindowBox, side: BoxSide, dx: number, dy: number, screen: Stage): WindowBox {
  let { x, y, w, h } = start;
  if (side.includes('e')) w = within(BOX_MIN.width, screen.width - start.x, start.w + dx);
  if (side.includes('s')) h = within(BOX_MIN.height, screen.height - start.y, start.h + dy);
  if (side.includes('w')) {
    x = within(Math.min(0, start.x), start.x + start.w - BOX_MIN.width, start.x + dx);
    w = start.x + start.w - x;
  }
  if (side.includes('n')) {
    y = within(Math.min(0, start.y), start.y + start.h - BOX_MIN.height, start.y + dy);
    h = start.y + start.h - y;
  }
  return { x, y, w, h };
}

const ARROWS: Readonly<Record<string, readonly [number, number]>> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** The window after an arrow on one of its handles: moved, or sized by its bottom right corner; null for any other key. */
export function steppedBox(box: WindowBox, handle: BoxHandle, chord: string, screen: Stage): WindowBox | null {
  const arrow = ARROWS[chord];
  if (arrow === undefined) return null;
  const [dx, dy] = [arrow[0] * KEY_STEP, arrow[1] * KEY_STEP];
  return handle === 'move' ? movedBox(box, dx, dy, screen) : sizedBox(box, 'se', dx, dy, screen);
}

/** The window at the other side of the canvas, its size and its height kept: the move without any drag (WCAG 2.5.7). */
export const otherSide = (box: WindowBox, screen: Stage, canvas: Rect): WindowBox =>
  ({ ...box, x: atSide(box.w, box.x + box.w / 2 < screen.width / 2, screen, canvas) });

/**
 * What the window covers of the canvas, in its pixels: its right from the left of the window, or its left up to the
 * right of the window, by the side where it leaves the most room. Nothing when what it leaves is narrower than `need`,
 * a step and its margin: then no step can be kept beside it. `head` is what the view keeps fixed at its left.
 */
export function coveredBy(box: WindowBox, canvas: Rect, head: number, need: number): Covered {
  const atLeft = box.x - canvas.x - head;
  const atRight = canvas.x + canvas.width - (box.x + box.w);
  if (Math.max(atLeft, atRight) <= need) return UNCOVERED;
  const covered = atLeft >= atRight ? { left: 0, right: Math.max(0, canvas.x + canvas.width - box.x) } : { left: Math.max(0, box.x + box.w - canvas.x), right: 0 };
  return covered.left === 0 && covered.right === 0 ? UNCOVERED : covered;
}
