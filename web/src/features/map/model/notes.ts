// notes.ts
// The workshop notes of a map (3.6, lot 13, task 13.26): the object each one hangs on, its order, its place counted from the centre of its object, and the notes a deletion carries away.

import type { Schema } from '../../../api/client.ts';
import { pointOn, traceOf } from '../presenter/model/route.ts';
import { STEP_HEIGHT, TOP_MARGIN } from './geometry/constants.ts';
import type { Point, Rect } from './geometry/grid.ts';
import { isGateway, type RoutedFlow } from './geometry/routing/model.ts';
import type { MapLayout } from './mapLayout.ts';
import { grown, groundOf, isDrawn, linesOf, roomOf, type Ground } from './noteGround.ts';

type MapView = Schema<'MapView'>;

export type MapNote = Schema<'NoteView'>;

/** The one object a note hangs on: a step, a flow, or the map itself, whose notes stand in its header (cadrage 2.7). */
export interface NoteAnchor {
  readonly kind: 'step' | 'flow' | 'map';
  readonly id: string;
}

/** The longest text of a note, in its language of origin and in a translation (cadrage 2.7). */
export const NOTE_MAX = 2000;
export const NOTE_TRANSLATED_MAX = 3000;

/** The card of a note on the canvas, in units of the drawing: two lines of text, low enough to stand between two rows of steps. */
export const NOTE_SIZE = { width: 150, height: 42 } as const;

/** The furthest a note goes from its object on each axis (cadrage 2.8): the host refuses more. */
export const NOTE_OFFSET_MAX = 600;

/** Half the size of a mark « to check » (`.review-badge`, 18 px). */
const MARK_RADIUS = 9;

/** The highest place of a note: the view shows nothing above the margin over the first lane. */
export const NOTES_TOP = 2 - TOP_MARGIN;

/** The usual place of a note without an offset of its own: above its object, on the right. Where no place is free round it, each next one of the same object stands aside of the one before. */
const GAP = 4;
const DEFAULT_PLACE: Readonly<Record<'step' | 'flow', Point>> = {
  step: { x: -45, y: -(STEP_HEIGHT / 2 + NOTE_SIZE.height + GAP) },
  flow: { x: GAP, y: -(NOTE_SIZE.height + GAP) },
};
const CASCADE: Point = { x: 16, y: -8 };

export const notesOf = (map: MapView): readonly MapNote[] => map.notes ?? [];

export function anchorOf(note: MapNote): NoteAnchor {
  if (note.step_id !== null) return { kind: 'step', id: note.step_id };
  return note.flow_id !== null ? { kind: 'flow', id: note.flow_id } : { kind: 'map', id: note.map_id ?? '' };
}

const inOrder = (notes: readonly MapNote[]): MapNote[] => [...notes].sort((a, b) => a.sort_order - b.sort_order);

/** The steps and the flows the map draws, as `layoutMap` keeps them: a step in a lane of the map, a flow between two of those steps. */
function drawnObjects({ lanes, steps, flows }: MapView): ReadonlySet<string> {
  const rows = new Set(lanes.map((lane) => lane.id));
  const drawn = new Set(steps.filter((step) => rows.has(step.lane_id)).map((step) => step.id));
  const lines = flows.filter((flow) => drawn.has(flow.source_step_id) && drawn.has(flow.target_step_id)).map((flow) => flow.id);
  return new Set([...drawn, ...lines]);
}

/** The notes of the header, in their order: those of the map itself, and those of an object the map does not draw, never lost (the rule of the exports). */
export function headerNotes(map: MapView): MapNote[] {
  const drawn = drawnObjects(map);
  return inOrder(notesOf(map).filter((note) => {
    const anchor = anchorOf(note);
    return anchor.kind === 'map' || !drawn.has(anchor.id);
  }));
}

/** The notes of the object of a note, itself among them, in their order: what its rank is counted in. */
export function neighboursOf(map: MapView, note: MapNote): MapNote[] {
  const { kind, id } = anchorOf(note);
  return inOrder(notesOf(map).filter((other) => {
    const anchor = anchorOf(other);
    return anchor.kind === kind && anchor.id === id;
  }));
}

/** A note where the canvas draws it: the point its offset is counted from, the box of its object, its own box. */
export interface PlacedNote {
  readonly note: MapNote;
  readonly origin: Point;
  readonly object: Rect;
  readonly box: Rect;
}

const between = (value: number, least: number, most: number): number => Math.min(Math.max(value, least), Math.max(least, most));

/** A top left corner kept where the view can go: a note is never out of reach, whatever its offset. */
export function reachable(corner: Point, layout: Pick<MapLayout, 'width' | 'height'>): Point {
  return { x: between(corner.x, 0, layout.width - NOTE_SIZE.width), y: between(corner.y, NOTES_TOP, layout.height - NOTE_SIZE.height) };
}

/** The offset that puts the top left corner of a note at a place: whole units, 600 at most on each side. */
export function noteOffset(origin: Point, corner: Point): Point {
  const bounded = (value: number) => between(Math.round(value), -NOTE_OFFSET_MAX, NOTE_OFFSET_MAX);
  return { x: bounded(corner.x - origin.x), y: bounded(corner.y - origin.y) };
}

/** The middle of the line of a flow as it is drawn, its rounded corners or its curve followed: the point the exports count from too; its start for a line of no length. */
export const flowMiddle = (route: RoutedFlow): Point => pointOn(traceOf(route), 0.5);

/** The middle of the mark « to check » of a flow: the middle of its line, or right over its label, which it never hides. */
export function flowMark(route: RoutedFlow): Point {
  const { label } = route;
  return label === null ? flowMiddle(route) : { x: label.x + label.width / 2, y: label.y - MARK_RADIUS };
}

/**
 * The middle of the mark « to check » of a step: on its right, the warning of the layout on its left, for the seven forms,
 * so that neither hides the other nor takes its pointer. The upper right corner of a card, right of its badges. A gateway
 * writes its code above its box and its warning on the upper left side of its diamond: its mark stands on the middle of
 * the upper right side, off its code whatever its length (3.7, E.3).
 */
export function stepMark(type: Schema<'StepView'>['type'], box: Rect): Point {
  return isGateway({ type }) ? { x: box.x + (3 * box.width) / 4, y: box.y + box.height / 4 } : { x: box.x + box.width, y: box.y };
}

/** Where the notes of a step are counted from, its centre; those of a flow, the middle of its line. Null for an object not drawn. */
function objectOf(anchor: NoteAnchor, layout: MapLayout): { readonly origin: Point; readonly object: Rect } | null {
  if (anchor.kind === 'step') {
    const box = layout.steps.find((figure) => figure.step.id === anchor.id)?.box;
    return box === undefined ? null : { origin: { x: box.x + box.width / 2, y: box.y + box.height / 2 }, object: box };
  }
  const route = layout.flows.find((flow) => flow.route.id === anchor.id)?.route;
  if (route === undefined) return null;
  const middle = flowMiddle(route);
  return { origin: middle, object: { ...middle, width: 0, height: 0 } };
}

/** The room left round a note when there is some within `NEAR` of its object; further, a narrow place near is better than a wide one far. */
const CLEAR = 3;
const NEAR = 150;

/** The places tried for the middle of a note round its object, the nearest first, under it before over it at the same distance; close together near it, further apart beyond. */
const around = (across: number, down: number, stepX: number, stepY: number, keep: (distance: number) => boolean): readonly Point[] => {
  const points: Point[] = [];
  for (let x = -across; x <= across; x += stepX) for (let y = -down; y <= down; y += stepY) if (keep(Math.hypot(x, y))) points.push({ x, y });
  return points.sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y) || b.y - a.y || b.x - a.x);
};
const TRIED_NEAR = around(140, 144, 20, 8, (distance) => distance <= NEAR);
const TRIED = [...TRIED_NEAR, ...around(360, 240, 40, 24, (distance) => distance > NEAR)];

/** What a note no person placed is kept off: the notes in place always; with them the steps, their marks, the labels and the paths of the flows; in a narrow place the boxes of the steps without their marks; at worst these boxes alone. */
interface Grounds {
  readonly notes: Ground;
  readonly wide: Ground;
  readonly narrow: Ground;
  readonly steps: Ground;
}

function groundsOf(layout: MapLayout, held: readonly Rect[]): Grounds {
  const flows = layout.flows.filter((figure) => isDrawn(figure.route)).flatMap(({ route }) => [...(route.label === null ? [] : [route.label]), ...linesOf(route)]);
  const steps = layout.steps.map((figure) => figure.box);
  return { notes: groundOf(held), wide: groundOf([...layout.steps.map(roomOf), ...flows]), narrow: groundOf([...steps, ...flows]), steps: groundOf(steps) };
}

/**
 * The place of a note no person placed: its usual one when it hides nothing there, else the nearest that hides neither a
 * step, nor a note, nor a line; with less room round it when the map is dense, then over a line; null when all is taken.
 */
function freePlace(usual: Rect, origin: Point, layout: MapLayout, { notes, wide, narrow, steps }: Grounds): Rect | null {
  const free = (box: Rect, off: Ground, clear: number): boolean => {
    const room = clear === 0 ? box : grown(box, clear);
    return off.free(room) && notes.free(room);
  };
  if (free(usual, narrow, 0)) return usual;
  // One place after the other, the first that suits: the search stops there, on a map of five hundred notes too.
  const first = (points: readonly Point[], off: Ground, clear: number): Rect | null => {
    for (const point of points) {
      const box = { x: Math.round(origin.x + point.x - NOTE_SIZE.width / 2), y: Math.round(origin.y + point.y - NOTE_SIZE.height / 2), ...NOTE_SIZE };
      const inside = box.x >= 0 && box.y >= NOTES_TOP && box.x + box.width <= layout.width && box.y + box.height <= layout.height;
      if (inside && free(box, off, clear)) return box;
    }
    return null;
  };
  return first(TRIED_NEAR, wide, CLEAR) ?? first(TRIED, narrow, 0) ?? (free(usual, steps, 0) ? usual : first(TRIED, steps, 0));
}

/**
 * The notes of the steps and the flows drawn, each with its place: the one a person gave it, whatever it hides, else a free
 * one near its object ({@link freePlace}); those of an object not drawn stand in the header ({@link headerNotes}).
 */
export function placedNotes(map: MapView, layout: MapLayout): PlacedNote[] {
  const drawn = inOrder(notesOf(map)).flatMap((note) => {
    const anchor = anchorOf(note);
    const place = anchor.kind === 'map' ? null : objectOf(anchor, layout);
    return anchor.kind === 'map' || place === null ? [] : [{ note, anchor: { kind: anchor.kind, id: anchor.id }, place }];
  });
  const at = (origin: Point, x: number, y: number): Rect => ({ ...reachable({ x: origin.x + x, y: origin.y + y }, layout), ...NOTE_SIZE });
  const boxes = new Map(drawn.flatMap(({ note, place }): [string, Rect][] => (note.offset_x === null || note.offset_y === null ? [] : [[note.id, at(place.origin, note.offset_x, note.offset_y)]])));
  if (boxes.size < drawn.length) {
    const grounds = groundsOf(layout, [...boxes.values()]);
    const ranks = new Map<string, number>();
    for (const { note, anchor, place: { origin } } of drawn) {
      if (boxes.has(note.id)) continue;
      const rank = ranks.get(anchor.id) ?? 0;
      ranks.set(anchor.id, rank + 1);
      const usual = DEFAULT_PLACE[anchor.kind];
      const box = freePlace(at(origin, usual.x, usual.y), origin, layout, grounds) ?? at(origin, usual.x + rank * CASCADE.x, usual.y + rank * CASCADE.y);
      boxes.set(note.id, box);
      grounds.notes.add(box);
    }
  }
  return drawn.flatMap(({ note, place }) => {
    const box = boxes.get(note.id);
    return box === undefined ? [] : [{ note, ...place, box }];
  });
}

/** The line from the border of a note to the border of its object, the shortest straight one; none when the two touch. */
export function linkOf(note: Rect, object: Rect): { readonly from: Point; readonly to: Point } | null {
  const ends = (start: number, size: number, otherStart: number, otherSize: number): readonly [number, number] => {
    if (start + size < otherStart) return [start + size, otherStart];
    if (otherStart + otherSize < start) return [start, otherStart + otherSize];
    const middle = (Math.max(start, otherStart) + Math.min(start + size, otherStart + otherSize)) / 2;
    return [middle, middle];
  };
  const [fromX, toX] = ends(note.x, note.width, object.x, object.width);
  const [fromY, toY] = ends(note.y, note.height, object.y, object.height);
  return fromX === toX && fromY === toY ? null : { from: { x: fromX, y: fromY }, to: { x: toX, y: toY } };
}

/** The step drawn under a point, null on none. */
export const stepAt = (layout: MapLayout, point: Point): string | null =>
  layout.steps.find(({ box }) => point.x >= box.x && point.x <= box.x + box.width && point.y >= box.y && point.y <= box.y + box.height)?.step.id ?? null;

/** The notes a deletion takes to the trash with their object: those of the steps, of the flows, and of the flows of a step deleted. */
export function notesCarried(map: MapView, steps: readonly string[], flows: readonly string[]): number {
  const gone = new Set(steps);
  const cut = new Set([...flows, ...map.flows.filter((flow) => gone.has(flow.source_step_id) || gone.has(flow.target_step_id)).map((flow) => flow.id)]);
  return notesOf(map).filter((note) => (note.step_id !== null && gone.has(note.step_id)) || (note.flow_id !== null && cut.has(note.flow_id))).length;
}
