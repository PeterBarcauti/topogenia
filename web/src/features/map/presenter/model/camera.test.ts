// camera.test.ts
// The camera of a presentation: boxes framed in the screen less its bands, the zoom within its bounds, a view that shows everything already kept, a travel timed by its length; the exact trace of a flow for the light; the room read on the screen, the step shown kept in it and clear of the bands (F-252).

import { describe, expect, it } from 'vitest';
import type { Rect } from '../../model/geometry/grid.ts';
import type { Extent, View } from '../../model/geometry/viewport.ts';
import { clearOfBands, frameOf, insetsOf, insideMap, keptOrFramed, travelMs, type EdgeBands, type Insets } from './camera.ts';
import { pointOn, traceOf } from './route.ts';

const SCREEN = { width: 1200, height: 800 };
const INSETS: Insets = { top: 0, right: 0, bottom: 200, left: 200 };

describe('the frame of the camera', () => {
  it('centres the boxes in the screen less its bands, at the zoom that fits them with their margin', () => {
    // 1000 × 600 of room, less 2 × 50 of margin: 900 × 500 for a box of 450 × 100, zoom 2 by the width, kept at 1.5 the most.
    const view = frameOf([{ x: 0, y: 0, width: 450, height: 100 }], SCREEN, INSETS, { min: 0.5, max: 1.5 }) ?? { x: 0, y: 0, zoom: 0 };
    expect(view.zoom).toBe(1.5);
    // Its centre (225, 50) at the centre of the room (700, 300).
    expect({ x: 225 * view.zoom + view.x, y: 50 * view.zoom + view.y }).toEqual({ x: 700, y: 300 });
  });

  it('takes the union of the boxes and zooms out down to its floor for a wide one', () => {
    const view = frameOf([{ x: 0, y: 0, width: 100, height: 50 }, { x: 4000, y: 300, width: 100, height: 50 }], SCREEN, INSETS, { min: 0.5, max: 1.5 }) ?? { x: 0, y: 0, zoom: 0 };
    expect(view.zoom).toBe(0.5);
    expect(frameOf([], SCREEN, INSETS, { min: 0.5, max: 1.5 })).toBeNull();
  });

  it('keeps the view of now when it already shows the boxes at a zoom close to the frame, else takes the frame', () => {
    const boxes = [{ x: 0, y: 0, width: 450, height: 100 }];
    const frame = frameOf(boxes, SCREEN, INSETS, { min: 0.5, max: 1.5 });
    const near = { x: (frame?.x ?? 0) + 40, y: (frame?.y ?? 0) - 20, zoom: 1.4 };
    expect(keptOrFramed(near, boxes, SCREEN, INSETS, { min: 0.5, max: 1.5 })).toEqual(near);
    const far = { x: -3000, y: 0, zoom: 1.5 };
    expect(keptOrFramed(far, boxes, SCREEN, INSETS, { min: 0.5, max: 1.5 })).toEqual(frame);
    const small = { x: frame?.x ?? 0, y: frame?.y ?? 0, zoom: 0.6 };
    expect(keptOrFramed(small, boxes, SCREEN, INSETS, { min: 0.5, max: 1.5 })).toEqual(frame);
  });

  it('travels longer for a longer way, in pan and in zoom, between its floor and its ceiling', () => {
    const at = { x: 0, y: 0, zoom: 1 };
    expect(travelMs(at, at, SCREEN)).toBe(0);
    const short = travelMs(at, { x: -200, y: 0, zoom: 1 }, SCREEN);
    const long = travelMs(at, { x: -2400, y: 0, zoom: 1 }, SCREEN);
    expect(short).toBeGreaterThanOrEqual(600);
    expect(long).toBeGreaterThan(short);
    expect(travelMs(at, { x: -90000, y: 0, zoom: 0.2 }, SCREEN)).toBe(1800);
    expect(travelMs(at, { x: 0, y: 0, zoom: 2 }, SCREEN)).toBeGreaterThan(600);
  });
});

describe('the trace of a flow', () => {
  it('follows an orthogonal line around its rounded corners, from its first point to its last', () => {
    const trace = traceOf({ points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }], curve: null });
    expect(pointOn(trace, 0)).toEqual({ x: 0, y: 0 });
    expect(pointOn(trace, 1)).toEqual({ x: 100, y: 100 });
    // The corner is cut by its rounding of 10: a little shorter than the 200 of the two sides.
    expect(trace.total).toBeGreaterThan(195);
    expect(trace.total).toBeLessThan(200);
    const middle = pointOn(trace, 0.5);
    expect(Math.hypot(middle.x - 100, middle.y)).toBeLessThan(10);
  });

  it('follows the curve of a loop, below its two ends, and moves on at a steady pace', () => {
    const trace = traceOf({ points: [{ x: 300, y: 50 }, { x: 0, y: 50 }], curve: { start: { x: 300, y: 50 }, end: { x: 0, y: 50 }, low: 200 } });
    expect(pointOn(trace, 0)).toEqual({ x: 300, y: 50 });
    expect(pointOn(trace, 1)).toEqual({ x: 0, y: 50 });
    expect(pointOn(trace, 0.5).y).toBeGreaterThan(150);
    const steps = [0, 0.25, 0.5, 0.75, 1].map((fraction) => pointOn(trace, fraction));
    const gaps = steps.slice(1).map((point, index) => Math.hypot(point.x - (steps[index]?.x ?? 0), point.y - (steps[index]?.y ?? 0)));
    expect(Math.max(...gaps) / Math.min(...gaps)).toBeLessThan(1.15);
  });

  it('stays at its one point for a flow of a single point, and reads a fraction outside 0..1 as its end', () => {
    const trace = traceOf({ points: [{ x: 5, y: 5 }], curve: null });
    expect(pointOn(trace, 0.5)).toEqual({ x: 5, y: 5 });
    const line = traceOf({ points: [{ x: 0, y: 0 }, { x: 10, y: 0 }], curve: null });
    expect([pointOn(line, -1), pointOn(line, 2)]).toEqual([{ x: 0, y: 0 }, { x: 10, y: 0 }]);
  });
});

describe('the camera kept on the map', () => {
  const MAP = { x: 0, y: 0, width: 3000, height: 1500 };

  it('never shows the void past an edge of a map larger than the room, its boxes still in view', () => {
    // A box near the top left of the map, framed at the centre of the room: the map would start inside the room.
    const boxes = [{ x: 40, y: 30, width: 170, height: 64 }];
    const frame = frameOf(boxes, SCREEN, INSETS, { min: 0.5, max: 1.25 }) ?? { x: 0, y: 0, zoom: 1 };
    const kept = insideMap(frame, MAP, boxes, SCREEN, INSETS);
    expect([kept.x, kept.y, kept.zoom]).toEqual([INSETS.left, INSETS.top, frame.zoom]);
  });

  it('gives the boxes the edge of the room before the edge of the map: a box at the very corner keeps a small margin', () => {
    const boxes = [{ x: 0, y: 0, width: 170, height: 64 }];
    const kept = insideMap({ x: 600, y: 300, zoom: 1 }, MAP, boxes, SCREEN, INSETS);
    expect([kept.x, kept.y]).toEqual([INSETS.left + 12, INSETS.top + 12]);
  });

  it('leaves a map smaller than the room where its frame put it', () => {
    const small = { x: 0, y: 0, width: 400, height: 200 };
    const view = { x: 500, y: 150, zoom: 1 };
    expect(insideMap(view, small, [small], SCREEN, INSETS)).toEqual(view);
  });

  it('keeps the boxes in view before the edges of the map', () => {
    const boxes = [{ x: 2900, y: 1400, width: 100, height: 100 }];
    const view = { x: -2700, y: -1200, zoom: 1 };
    const kept = insideMap(view, MAP, boxes, SCREEN, INSETS);
    const room = { right: SCREEN.width - INSETS.right, bottom: SCREEN.height - INSETS.bottom };
    expect(3000 * kept.zoom + kept.x).toBeLessThanOrEqual(room.right - 12);
    expect(1500 * kept.zoom + kept.y).toBeLessThanOrEqual(room.bottom - 12);
  });
});

/** The slots of the stage (usePresenterCamera.ts): the margins of the camera before F-252. */
const SLOTS: Insets = { top: 100, right: 28, bottom: 224, left: 196 };
const CLOSE = { min: 0.35, max: 1.25 };

/** A stage and its bands as the measure 0.15 read them on a screen (lot 0, resultats-*.json); the names of the lanes on the left, their column the whole height. */
function stageOf(screen: Extent, bands: { title: Rect; counters?: Rect; caption?: Rect; bar: Rect; minimap?: Rect }): { screen: Extent; edges: EdgeBands; all: Rect[] } {
  const top = bands.counters === undefined ? [bands.title] : [bands.title, bands.counters];
  const bottom = bands.caption === undefined ? [bands.bar] : [bands.caption, bands.bar];
  const left = [{ x: 0, y: 0, width: 184, height: screen.height }];
  return { screen, edges: { top, right: [], bottom, left }, all: [...top, ...bottom, ...left, ...(bands.minimap === undefined ? [] : [bands.minimap])] };
}

const at1920 = (bands: { counters?: Rect; caption?: Rect }) => stageOf({ width: 1920, height: 1080 }, {
  title: { x: 18, y: 18, width: 200.9, height: 36 }, bar: { x: 492.7, y: 996, width: 934.6, height: 64 }, minimap: { x: 1702, y: 832, width: 200, height: 152 }, ...bands,
});
const COUNTERS_1920 = { x: 827, y: 18, width: 266, height: 60.9 };
const at960 = (caption: Rect) => stageOf({ width: 960, height: 540 }, {
  title: { x: 18, y: 18, width: 200.9, height: 36 }, counters: { x: 347, y: 18, width: 266, height: 60.9 }, caption,
  bar: { x: 20, y: 456, width: 920, height: 64 }, minimap: { x: 742, y: 292, width: 200, height: 152 },
});
const at683 = (caption: Rect) => stageOf({ width: 683, height: 384 }, {
  title: { x: 18, y: 18, width: 160, height: 36 }, counters: { x: 208.5, y: 18, width: 266, height: 60.9 }, caption,
  bar: { x: 20, y: 300, width: 643, height: 64 }, minimap: { x: 465, y: 136, width: 200, height: 152 },
});
/** The caption on a screen of 683 by 384: a sentence on two lines, three, five (the stops 4, 3 and 2 of the measure). */
const LINES_683 = { two: { x: 240, y: 168.4, width: 203, height: 91.6 }, three: { x: 240, y: 134.6, width: 203, height: 125.4 }, five: { x: 240, y: 67, width: 203, height: 193 } };

/** A box of the map where a view puts it on the screen. */
const onScreen = (box: Rect, view: View): Rect => ({ x: box.x * view.zoom + view.x, y: box.y * view.zoom + view.y, width: box.width * view.zoom, height: box.height * view.zoom });
const covered = (box: Rect, band: Rect): boolean => box.x < band.x + band.width && band.x < box.x + box.width && box.y < band.y + band.height && band.y < box.y + box.height;

/** The step shown under every band along the top and over every band along the bottom, in the room between the lanes and the right edge. */
function expectBetweenTheBands(step: Rect, stage: { screen: Extent; edges: EdgeBands }, insets: Insets) {
  expect(Math.min(...stage.edges.top.map((band) => step.y - (band.y + band.height)))).toBeGreaterThanOrEqual(0);
  expect(Math.min(...stage.edges.bottom.map((band) => band.y - (step.y + step.height)))).toBeGreaterThanOrEqual(0);
  expect([step.x >= insets.left, step.x + step.width <= stage.screen.width - insets.right]).toEqual([true, true]);
}

/** A map larger than every screen of the measure at the floor of the zoom. */
const LARGE_MAP = { x: 0, y: 0, width: 6000, height: 3000 };

describe('the room read on the screen (F-252, measure 0.15)', () => {
  it('reads the margins of the bands on the screen, never less than their slots: on a screen of 1920 by 1080 they are the margins of before, to the pixel', () => {
    // A stop with its counters and a sentence of one line, the first step before any figure, a stop without a sentence.
    for (const stage of [at1920({ counters: COUNTERS_1920, caption: { x: 659.5, y: 898.2, width: 601.1, height: 57.8 } }), at1920({ caption: { x: 754.5, y: 898.2, width: 411, height: 57.8 } }), at1920({ counters: COUNTERS_1920 })]) {
      expect(insetsOf(stage.screen, SLOTS, stage.edges)).toEqual(SLOTS);
    }
  });

  it('widens a margin where a band is deeper than its slot: a sentence of three lines on a screen of 960 by 540, of five on one of 683 by 384', () => {
    const three = at960({ x: 240, y: 290.6, width: 480, height: 125.4 });
    const wide = insetsOf(three.screen, SLOTS, three.edges);
    expect([wide.top, wide.right, wide.left]).toEqual([100, 28, 196]);
    expect(wide.bottom).toBeCloseTo(540 - 290.6, 6);
    const five = at683(LINES_683.five);
    expect(insetsOf(five.screen, SLOTS, five.edges).bottom).toBeCloseTo(384 - 67, 6);
  });
});

describe('the step shown held in the room and clear of the bands (F-252, measure 0.15)', () => {
  it('on a screen of 683 by 384, the step shown stays in the room, under the top band and over the bottom band, when the frame of its scene cannot fit', () => {
    const stage = at683(LINES_683.three);
    const insets = insetsOf(stage.screen, SLOTS, stage.edges);
    // The step and the step its flow leads to, far on its right: no zoom of the bounds holds both in the room.
    const step = { x: 1000, y: 400, width: 170, height: 64 };
    const boxes = [step, { x: 4000, y: 400, width: 170, height: 64 }];
    const frame = frameOf(boxes, stage.screen, insets, CLOSE) ?? { x: 0, y: 0, zoom: 1 };
    expect(frame.zoom).toBe(CLOSE.min);
    expectBetweenTheBands(onScreen(step, insideMap(frame, LARGE_MAP, boxes, stage.screen, insets, step)), stage, insets);
  });

  it('on a screen of 960 by 540, the step shown stays in the room, under the top band and over the bottom band, when the frame of its scene cannot fit', () => {
    const stage = at960({ x: 240, y: 324.4, width: 480, height: 91.6 });
    const insets = insetsOf(stage.screen, SLOTS, stage.edges);
    const step = { x: 1000, y: 300, width: 170, height: 64 };
    const boxes = [step, { x: 4000, y: 1900, width: 170, height: 64 }];
    const frame = frameOf(boxes, stage.screen, insets, CLOSE) ?? { x: 0, y: 0, zoom: 1 };
    expect(frame.zoom).toBe(CLOSE.min);
    const shown = onScreen(step, insideMap(frame, LARGE_MAP, boxes, stage.screen, insets, step));
    expectBetweenTheBands(shown, stage, insets);
    expect(stage.all.filter((band) => covered(shown, band))).toEqual([]);
  });

  it('moves the step shown the least out of a band in a corner of the room: the small map, on a screen of 683 by 384', () => {
    const stage = at683(LINES_683.two);
    // Where the camera of before put the step at the stop 4 of the measure: under the small map.
    const step = { x: 1000, y: 400, width: 170, height: 64 };
    const view = { x: 472.8 - 350, y: 137.4 - 140, zoom: 0.35 };
    const shown = onScreen(step, clearOfBands(view, step, stage.screen, SLOTS, stage.all));
    expect(stage.all.filter((band) => covered(shown, band))).toEqual([]);
    // Lifted above the small map, its column kept: a shorter way than to its left.
    expect(shown.x).toBeCloseTo(472.8, 6);
    expect(shown.y + shown.height).toBeLessThan(136);
    expect(shown.y).toBeGreaterThanOrEqual(SLOTS.top);
  });

  it('puts the step shown beside a sentence deeper than the whole room, of five lines on a screen of 683 by 384, never under the slot of the counters', () => {
    const stage = at683(LINES_683.five);
    const insets = insetsOf(stage.screen, SLOTS, stage.edges);
    const step = { x: 1000, y: 400, width: 170, height: 64 };
    const boxes = [step, { x: 1400, y: 400, width: 170, height: 64 }];
    const frame = frameOf(boxes, stage.screen, insets, CLOSE) ?? { x: 0, y: 0, zoom: 1 };
    const placed = insideMap(frame, LARGE_MAP, boxes, stage.screen, insets, step);
    expect(stage.all.filter((band) => covered(onScreen(step, placed), band))).toEqual([LINES_683.five]);
    const shown = onScreen(step, clearOfBands(placed, step, stage.screen, SLOTS, stage.all));
    expect(stage.all.filter((band) => covered(shown, band))).toEqual([]);
    expect([shown.x >= LINES_683.five.x + LINES_683.five.width, shown.y >= SLOTS.top, shown.y + shown.height <= 384 - SLOTS.bottom]).toEqual([true, true, true]);
  });
});

describe('the framing of a large screen unchanged (F-252, measure 0.15)', () => {
  it('on a screen of 1920 by 1080, every scene is framed as before', () => {
    const stage = at1920({ counters: COUNTERS_1920, caption: { x: 659.5, y: 898.2, width: 601.1, height: 57.8 } });
    const insets = insetsOf(stage.screen, SLOTS, stage.edges);
    const map = { x: -184, y: 0, width: 3184, height: 1500 };
    // A step at the top left of the map, a step and the next one, a decision and its two exits, a step alone, a step near the bottom right.
    const scenes: Rect[][] = [
      [{ x: 40, y: 30, width: 170, height: 64 }],
      [{ x: 900, y: 500, width: 170, height: 64 }, { x: 1300, y: 500, width: 170, height: 64 }],
      [{ x: 1500, y: 300, width: 80, height: 80 }, { x: 1700, y: 100, width: 170, height: 64 }, { x: 1700, y: 700, width: 170, height: 64 }],
      [{ x: 1200, y: 800, width: 170, height: 64 }],
      [{ x: 2500, y: 1300, width: 170, height: 64 }],
    ];
    for (const boxes of scenes) {
      const before = insideMap(frameOf(boxes, stage.screen, SLOTS, CLOSE) ?? { x: 0, y: 0, zoom: 1 }, map, boxes, stage.screen, SLOTS);
      const step = boxes[0] ?? null;
      const now = clearOfBands(insideMap(frameOf(boxes, stage.screen, insets, CLOSE) ?? { x: 0, y: 0, zoom: 1 }, map, boxes, stage.screen, insets, step), step, stage.screen, SLOTS, stage.all);
      expect(now).toEqual(before);
    }
    // The opening: the whole map, from afar, no step kept.
    const whole = scenes.flat();
    const wide = { min: 0.08, max: 1 };
    expect(insideMap(frameOf(whole, stage.screen, insets, wide) ?? { x: 0, y: 0, zoom: 1 }, map, whole, stage.screen, insets, null))
      .toEqual(insideMap(frameOf(whole, stage.screen, SLOTS, wide) ?? { x: 0, y: 0, zoom: 1 }, map, whole, stage.screen, SLOTS));
  });
});
