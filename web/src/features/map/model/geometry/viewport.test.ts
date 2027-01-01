// viewport.test.ts
// The view hooked to the top of the map: the zoom range and the four bounds, the zoom kept (annex B 2.2, AR-19).

import { BOTTOM_MARGIN, INITIAL_VIEW, MAX_ZOOM, MIN_ZOOM, RIGHT_MARGIN, TOP_MARGIN } from './constants.ts';
import { boundView, fitView } from './viewport.ts';

const screen = { width: 1000, height: 600 };
const small = { width: 500, height: 240 };
const large = { width: 3000, height: 1500 };

describe('the zoom (B-2.2-01)', () => {
  it('goes from 0.2 to 2: the bounds React Flow is given by the canvas', () => {
    expect([MIN_ZOOM, MAX_ZOOM]).toEqual([0.2, 2]);
  });
});

describe('the bounded view (B-2.2-04 to B-2.2-08)', () => {
  it('never lets the first lane go down under the top margin of 16 px', () => {
    expect(boundView({ x: INITIAL_VIEW.x, y: 300, zoom: 1 }, large, screen).y).toBe(TOP_MARGIN);
    expect(boundView({ x: INITIAL_VIEW.x, y: 300, zoom: 1 }, small, screen).y).toBe(16);
  });

  it('goes up past the last lane only when the map is taller than the screen, down to a bottom margin of 24 px', () => {
    expect(boundView({ x: INITIAL_VIEW.x, y: -500, zoom: 1 }, small, screen).y).toBe(TOP_MARGIN);
    expect(boundView({ x: INITIAL_VIEW.x, y: -5000, zoom: 1 }, large, screen).y).toBe(screen.height - large.height - BOTTOM_MARGIN);
    expect(boundView({ x: INITIAL_VIEW.x, y: -400, zoom: 1 }, large, screen).y).toBe(-400);
  });

  it('never goes left of the column 0: x at most 192 (AR-19)', () => {
    expect(boundView({ x: 700, y: 0, zoom: 1 }, large, screen).x).toBe(192);
    expect(boundView({ x: 700, y: 0, zoom: 1 }, small, screen).x).toBe(INITIAL_VIEW.x);
  });

  it('goes right up to the end of the map, free columns included, with a right margin of 40 px', () => {
    expect(boundView({ x: -9000, y: 0, zoom: 1 }, large, screen).x).toBe(screen.width - large.width - RIGHT_MARGIN);
    expect(boundView({ x: -9000, y: 0, zoom: 1 }, small, screen).x).toBe(INITIAL_VIEW.x);
    expect(boundView({ x: -1200, y: 0, zoom: 1 }, large, screen).x).toBe(-1200);
  });

  it('keeps the zoom, and bounds with the size of the map at that zoom', () => {
    const bounded = boundView({ x: -9000, y: -9000, zoom: 0.5 }, large, screen);
    expect(bounded.zoom).toBe(0.5);
    expect(bounded).toEqual({ x: screen.width - large.width * 0.5 - RIGHT_MARGIN, y: screen.height - large.height * 0.5 - BOTTOM_MARGIN, zoom: 0.5 });
  });

  it('leaves the view as it is while the screen is not measured', () => {
    expect(boundView({ x: 900, y: 900, zoom: 1.5 }, large, { width: 0, height: 0 })).toEqual({ x: 900, y: 900, zoom: 1.5 });
  });

  it('beside a window that covers the right of the screen, the last column comes up to the window, even on a map the screen holds whole (3.7, lot A)', () => {
    const covered = { left: 0, right: 500 };
    expect(boundView({ x: -9000, y: 0, zoom: 1 }, small, screen, covered).x).toBe(screen.width - 500 - small.width - RIGHT_MARGIN);
    expect(boundView({ x: -9000, y: 0, zoom: 1 }, large, screen, covered).x).toBe(screen.width - 500 - large.width - RIGHT_MARGIN);
    expect(boundView({ x: 700, y: 0, zoom: 1 }, small, screen, covered).x).toBe(INITIAL_VIEW.x);
  });

  it('beside a window that covers the left of the screen, the first column goes right up to the window, no further', () => {
    const covered = { left: 500, right: 0 };
    expect(boundView({ x: 700, y: 0, zoom: 1 }, large, screen, covered).x).toBe(500);
    expect(boundView({ x: 120, y: 0, zoom: 1 }, large, screen, covered).x).toBe(120);
    expect(boundView({ x: 700, y: 0, zoom: 1 }, large, screen, { left: 20, right: 0 }).x).toBe(INITIAL_VIEW.x);
  });
});

describe('the view that shows the whole map', () => {
  const free = { width: screen.width - INITIAL_VIEW.x - RIGHT_MARGIN, height: screen.height - TOP_MARGIN - BOTTOM_MARGIN };

  it('fitView keeps an empty map at its start at zoom 1', () => {
    expect(fitView({ width: 0, height: 0 }, screen)).toEqual(INITIAL_VIEW);
  });

  it('fitView keeps a small map at zoom 1, never larger', () => {
    expect(fitView(small, screen)).toEqual({ x: INITIAL_VIEW.x, y: TOP_MARGIN, zoom: 1 });
  });

  it('fitView holds a wide map by its width and a tall one by its height, under the headers and above the bottom margin', () => {
    const wide = { width: 2400, height: 300 };
    const tall = { width: 600, height: 1500 };
    expect(fitView(wide, screen)).toEqual({ x: INITIAL_VIEW.x, y: TOP_MARGIN, zoom: free.width / wide.width });
    expect(fitView(tall, screen)).toEqual({ x: INITIAL_VIEW.x, y: TOP_MARGIN, zoom: free.height / tall.height });
    for (const map of [wide, tall]) {
      const view = fitView(map, screen);
      expect(view.x + map.width * view.zoom).toBeLessThanOrEqual(screen.width - RIGHT_MARGIN + 1e-9);
      expect(view.y + map.height * view.zoom).toBeLessThanOrEqual(screen.height - BOTTOM_MARGIN + 1e-9);
    }
  });

  it('fitView gives a very large map the smallest zoom, from its start', () => {
    expect(fitView({ width: 30000, height: 9000 }, screen)).toEqual({ x: INITIAL_VIEW.x, y: TOP_MARGIN, zoom: MIN_ZOOM });
  });

  it('fitView leaves a screen not measured yet at the start of the map', () => {
    expect(fitView(large, { width: 0, height: 0 })).toEqual(INITIAL_VIEW);
  });
});
