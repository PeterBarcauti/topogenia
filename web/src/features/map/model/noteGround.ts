// noteGround.ts
// What the workshop notes are kept off, on the canvas and in the images (3.6): the room of the steps, the paths of the flows, the boxes already taken, found by their place so that five hundred notes are placed at once.

import { traceOf } from '../presenter/model/route.ts';
import { STREAM_CARD, UNDER_STEP } from './geometry/constants.ts';
import type { Point, Rect } from './geometry/grid.ts';
import { isGateway, type RoutedFlow } from './geometry/routing/model.ts';
import type { StepFigure } from './mapLayout.ts';

export const centreOf = (box: Rect): Point => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
export const meet = (a: Rect, b: Rect): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
export const grown = (box: Rect, by: number): Rect => ({ x: box.x - by, y: box.y - by, width: box.width + 2 * by, height: box.height + 2 * by });

/** The box round boxes. */
export function around(boxes: readonly Rect[]): Rect {
  const [left, top] = [Math.min(...boxes.map((box) => box.x)), Math.min(...boxes.map((box) => box.y))];
  return { x: left, y: top, width: Math.max(...boxes.map((box) => box.x + box.width)) - left, height: Math.max(...boxes.map((box) => box.y + box.height)) - top };
}

/** Whether the path of a flow is drawn: one of no finite number is left out of every image. */
export const isDrawn = (route: RoutedFlow): boolean => !/NaN|Infinity/.test(route.path);

/** The path of a flow in thin boxes, one a piece: what a note is kept off, or meets. */
export function linesOf(route: RoutedFlow): Rect[] {
  const points = route.curve === null ? route.points : traceOf(route).points;
  return points.slice(1).map((point, index) => around([{ ...(points[index] ?? point), width: 0, height: 0 }, { ...point, width: 0, height: 0 }])).map((box) => grown(box, 1));
}

/** The room a step takes with what stands over it (its code or its badge) and hangs under it: the label of a gateway, its frequency, a row of RACI badges, its cartouche. */
export function roomOf(figure: StepFigure): Rect {
  const { box } = figure;
  const badges = figure.raci === null ? 0 : figure.raciTop + 18;
  const under = Math.max(figure.raciTop - UNDER_STEP.gap, badges, figure.stream === null ? 0 : figure.streamTop + STREAM_CARD.height);
  const [wider, above] = isGateway(figure.step) ? [15, 13] : [0, 9];
  return { x: box.x - wider, y: box.y - above, width: box.width + 2 * wider, height: box.height + under + above };
}

/** Boxes found by their place: each one kept in the squares it covers, so that five hundred notes are placed at once. */
export interface Ground {
  readonly add: (box: Rect) => void;
  readonly free: (box: Rect) => boolean;
}

const SQUARE = 120;

export function groundOf(boxes: readonly Rect[]): Ground {
  const squares = new Map<string, Rect[]>();
  const keysOf = (box: Rect): string[] => {
    const keys: string[] = [];
    for (let column = Math.floor(box.x / SQUARE); column <= Math.floor((box.x + box.width) / SQUARE); column++)
      for (let row = Math.floor(box.y / SQUARE); row <= Math.floor((box.y + box.height) / SQUARE); row++) keys.push(`${String(column)}:${String(row)}`);
    return keys;
  };
  const add = (box: Rect): void => {
    for (const key of keysOf(box)) {
      const held = squares.get(key);
      if (held === undefined) squares.set(key, [box]);
      else held.push(box);
    }
  };
  boxes.forEach(add);
  return { add, free: (box) => keysOf(box).every((key) => (squares.get(key) ?? []).every((held) => !meet(held, box))) };
}
