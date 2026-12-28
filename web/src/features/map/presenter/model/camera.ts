// camera.ts
// The camera of a presentation (ADR 097): the view that frames boxes in the screen less its bands, read on the screen, the view of now kept when it already shows them, the step shown kept in the room and clear of the bands (F-252), the time of a travel; the way itself is the smooth zoom of van Wijk and Nuij that React Flow draws.

import type { Rect } from '../../model/geometry/grid.ts';
import type { Extent, View } from '../../model/geometry/viewport.ts';

/** The bands of the screen the presentation covers: the lanes on the left, the banner, the subtitles and the bar below. */
export interface Insets {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

/** The bands the stage lays along each edge of the screen, read on it: their boxes, in pixels of the screen. */
export interface EdgeBands {
  readonly top: readonly Rect[];
  readonly right: readonly Rect[];
  readonly bottom: readonly Rect[];
  readonly left: readonly Rect[];
}

/** The zooms a frame keeps to: never so close that a step fills the screen (Prezi: a small object zoomed is a jolt), never past the floor. */
export interface ZoomBounds {
  readonly min: number;
  readonly max: number;
}

/** The room left around the boxes framed, in pixels of the screen. */
const MARGIN = 50;

/** The room a box keeps from the edge of the room when the map is held on the screen. */
const EDGE_MARGIN = 12;

/** The room the step shown keeps from a band it is moved out of. */
const BAND_MARGIN = 8;

/** The overlap a step may have with a band before it is said under it: the rounding of a sum of pixels. */
const TOUCH = 1e-6;

/** A view of now that shows the boxes is kept if its zoom is within this ratio of the frame: no move for nothing (smart camera). */
const KEPT_ZOOM_RATIO = 1.2;

/** A travel lasts at least this, at most that, and grows with the way, as d3 and Mapbox time a flight. */
const TRAVEL_FLOOR_MS = 600;
const TRAVEL_CEILING_MS = 1800;
const TRAVEL_MS_A_SCREEN = 450;

const unionOf = (boxes: readonly Rect[]): Rect | null => {
  if (boxes.length === 0) return null;
  const left = Math.min(...boxes.map((box) => box.x));
  const top = Math.min(...boxes.map((box) => box.y));
  const right = Math.max(...boxes.map((box) => box.x + box.width));
  const bottom = Math.max(...boxes.map((box) => box.y + box.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
};

/** The room of the screen the map is seen in. */
const roomOf = (screen: Extent, insets: Insets): Rect => ({
  x: insets.left, y: insets.top, width: Math.max(1, screen.width - insets.left - insets.right), height: Math.max(1, screen.height - insets.top - insets.bottom),
});

/**
 * The margins of the room, read on the screen (F-252): on each edge, the depth of the bands laid along it, never less
 * than the slot the stage keeps there for what comes during a scene (the counters come in with their first figure, the
 * next sentence may be longer), since the camera moves only when the scene changes. A sentence of more lines than its
 * slot holds, on a narrow screen, widens its margin; where the bands fit in their slots, the margins are the slots.
 */
export function insetsOf(screen: Extent, slots: Insets, bands: EdgeBands): Insets {
  return {
    top: Math.max(slots.top, ...bands.top.map((band) => band.y + band.height)),
    right: Math.max(slots.right, ...bands.right.map((band) => screen.width - band.x)),
    bottom: Math.max(slots.bottom, ...bands.bottom.map((band) => screen.height - band.y)),
    left: Math.max(slots.left, ...bands.left.map((band) => band.x + band.width)),
  };
}

/** The view that frames the boxes at the centre of the room, at the zoom that fits them with their margin, within its bounds; null without boxes. */
export function frameOf(boxes: readonly Rect[], screen: Extent, insets: Insets, bounds: ZoomBounds): View | null {
  const union = unionOf(boxes);
  if (union === null) return null;
  const room = roomOf(screen, insets);
  const fit = Math.min((room.width - 2 * MARGIN) / Math.max(1, union.width), (room.height - 2 * MARGIN) / Math.max(1, union.height));
  const zoom = Math.min(bounds.max, Math.max(bounds.min, fit));
  return {
    x: room.x + room.width / 2 - (union.x + union.width / 2) * zoom,
    y: room.y + room.height / 2 - (union.y + union.height / 2) * zoom,
    zoom,
  };
}

/** Whether the view shows the whole union of the boxes inside the room. */
function shows(view: View, boxes: readonly Rect[], screen: Extent, insets: Insets): boolean {
  const union = unionOf(boxes);
  if (union === null) return true;
  const room = roomOf(screen, insets);
  const left = union.x * view.zoom + view.x;
  const top = union.y * view.zoom + view.y;
  return left >= room.x && top >= room.y && left + union.width * view.zoom <= room.x + room.width && top + union.height * view.zoom <= room.y + room.height;
}

/** The view of now when it already shows the boxes at a zoom close to their frame, else the frame: the camera moves only when it must. */
export function keptOrFramed(view: View, boxes: readonly Rect[], screen: Extent, insets: Insets, bounds: ZoomBounds): View | null {
  const frame = frameOf(boxes, screen, insets, bounds);
  if (frame === null) return null;
  const ratio = Math.max(view.zoom / frame.zoom, frame.zoom / view.zoom);
  return ratio <= KEPT_ZOOM_RATIO && shows(view, boxes, screen, insets) ? view : frame;
}

/** A span of an axis: where it starts and how long it is. */
type Span = readonly [start: number, length: number];

/**
 * The view moved so that a map larger than the room never shows the void past one of its edges, on each axis; the boxes
 * framed stay in view first, with their margin. A map smaller than the room is left where its frame put it. When the
 * room cannot hold the boxes even at the floor of the zoom, the step shown is held in it, its suites may go out (F-252,
 * as `fitBounds` keeps the point aimed at); a step larger than the room is centred in it.
 */
export function insideMap(view: View, map: Rect, boxes: readonly Rect[], screen: Extent, insets: Insets, step: Rect | null = null): View {
  const room = roomOf(screen, insets);
  const union = unionOf(boxes) ?? map;
  const axis = (at: number, [start, length]: Span, [mapStart, mapLength]: Span, [boxStart, boxLength]: Span, held: Span | null): number => {
    let kept = at;
    if (mapLength * view.zoom >= length) kept = Math.min(start - mapStart * view.zoom, Math.max(start + length - (mapStart + mapLength) * view.zoom, kept));
    // A span inside the room: its start after the start of the room, its end before its end, each with a small margin.
    const within = (from: number, size: number) => [start + EDGE_MARGIN - from * view.zoom, start + length - EDGE_MARGIN - (from + size) * view.zoom] as const;
    const [low, high] = within(boxStart, boxLength);
    if (low <= high) return Math.min(high, Math.max(low, kept));
    if (held === null) return kept;
    const [stepLow, stepHigh] = within(...held);
    return stepLow <= stepHigh ? Math.min(stepHigh, Math.max(stepLow, kept)) : (stepLow + stepHigh) / 2;
  };
  return {
    x: axis(view.x, [room.x, room.width], [map.x, map.width], [union.x, union.width], step === null ? null : [step.x, step.width]),
    y: axis(view.y, [room.y, room.height], [map.y, map.height], [union.y, union.height], step === null ? null : [step.y, step.height]),
    zoom: view.zoom,
  };
}

/** Whether a box covers a band, kept from it by a margin. */
const under = (box: Rect, band: Rect, margin: number): boolean =>
  box.x < band.x + band.width + margin - TOUCH && band.x - margin < box.x + box.width - TOUCH
  && box.y < band.y + band.height + margin - TOUCH && band.y - margin < box.y + box.height - TOUCH;

/** The places of a side of a box in an area, along one axis: where it is, at the ends of the area, and just beside each band. */
function placesAlong(at: number, size: number, [start, length]: Span, bands: readonly Span[]): number[] {
  const places = [at, start, start + length - size, ...bands.flatMap(([from, extent]) => [from - BAND_MARGIN - size, from + extent + BAND_MARGIN])];
  return places.filter((place) => place >= start - TOUCH && place + size <= start + length + TOUCH);
}

/** The nearest place of a box in an area where it covers no band; null when the area has none. */
function nearestClear(box: Rect, area: Rect, bands: readonly Rect[]): { x: number; y: number } | null {
  const xs = placesAlong(box.x, box.width, [area.x, area.width], bands.map((band) => [band.x, band.width]));
  const ys = placesAlong(box.y, box.height, [area.y, area.height], bands.map((band) => [band.y, band.height]));
  let best: { x: number; y: number; way: number } | null = null;
  for (const x of xs) {
    for (const y of ys) {
      const way = Math.hypot(x - box.x, y - box.y);
      if ((best === null || way < best.way) && bands.every((band) => !under({ ...box, x, y }, band, BAND_MARGIN))) best = { x, y, way };
    }
  }
  return best;
}

/**
 * The view moved the least so that the step shown is under no band of the stage (F-252): a band in a corner of the room
 * (the small map), or one deeper than the room (a long sentence on a narrow screen), may cover it where the room put
 * it. The step goes to the nearest place of the room the slots leave, beside or above the band, the slots being kept
 * for what comes during the scene; to the nearest place of the screen if that room has none; it stays where it was if
 * the screen has none either. A step under no band is left where it is.
 */
export function clearOfBands(view: View, step: Rect | null, screen: Extent, slots: Insets, bands: readonly Rect[]): View {
  if (step === null) return view;
  const box = { x: step.x * view.zoom + view.x, y: step.y * view.zoom + view.y, width: step.width * view.zoom, height: step.height * view.zoom };
  if (bands.every((band) => !under(box, band, 0))) return view;
  for (const area of [roomOf(screen, slots), { x: 0, y: 0, width: screen.width, height: screen.height }]) {
    const place = nearestClear(box, area, bands);
    if (place !== null) return { x: view.x + place.x - box.x, y: view.y + place.y - box.y, zoom: view.zoom };
  }
  return view;
}

/** The time of a travel between two views: by the way in screens, in pan and in zoom, within its floor and its ceiling; none for no way. */
export function travelMs(from: View, to: View, screen: Extent): number {
  const zoom = Math.sqrt(from.zoom * to.zoom);
  // The centre of the screen, in units of the map, before and after: the pan counted in screens at the mean zoom.
  const centre = (view: View) => ({ x: (screen.width / 2 - view.x) / view.zoom, y: (screen.height / 2 - view.y) / view.zoom });
  const [a, b] = [centre(from), centre(to)];
  const pan = (Math.hypot(b.x - a.x, b.y - a.y) * zoom) / Math.max(1, Math.hypot(screen.width, screen.height));
  const way = pan + Math.abs(Math.log2(to.zoom / from.zoom));
  if (way < 1e-6) return 0;
  return Math.round(Math.min(TRAVEL_CEILING_MS, Math.max(TRAVEL_FLOOR_MS, TRAVEL_FLOOR_MS + way * TRAVEL_MS_A_SCREEN)));
}
