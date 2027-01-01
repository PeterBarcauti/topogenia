// readingView.test.ts
// The image in the reading window (3.7, lot A, decision D2): whole in the window at first, the wheel zooming on the point under the pointer, the drag held to its edges, the double click from the whole page to the whole width and back.

import { doubleClicked, FITTED, pannedBy, shownView, zoomedAt } from './readingView.ts';

const page = { width: 800, height: 1100 };
const wide = { width: 1600, height: 400 };
const room = { width: 798, height: 576 };

describe('the image fitted', () => {
  it('is whole in the window, 12 px around, at its middle; never past three times its size', () => {
    const view = shownView(FITTED, page, room);
    expect(view.scale).toBeCloseTo(552 / 1100, 6);
    expect([view.x, view.y].map(Math.round)).toEqual([Math.round((798 - 800 * view.scale) / 2), 12]);
    expect(shownView(FITTED, { width: 20, height: 20 }, room).scale).toBe(3);
  });

  it('follows the window sized again: computed at each drawing, kept nowhere', () => {
    expect(shownView(FITTED, page, { width: 500, height: 300 }).scale).toBeCloseTo(276 / 1100, 6);
  });

  it('an image without size is drawn as one of a pixel, without division by nothing', () => {
    expect(Number.isFinite(shownView(FITTED, { width: 0, height: 0 }, room).scale)).toBe(true);
  });
});

describe('the wheel', () => {
  it('zooms on the point under the pointer, which stays under it', () => {
    const before = shownView(FITTED, page, room);
    const at = { x: 400, y: 300 };
    const after = zoomedAt(before, 2, at, page, room);
    expect(after.mode).toBe('free');
    expect(after.scale).toBeCloseTo(before.scale * 2, 6);
    expect((at.y - after.y) / after.scale).toBeCloseTo((at.y - before.y) / before.scale, 6);
  });

  it('stops at 10 % and at 800 %', () => {
    const view = shownView(FITTED, page, room);
    expect(zoomedAt(view, 1000, { x: 0, y: 0 }, page, room).scale).toBe(8);
    expect(zoomedAt(view, 0.0001, { x: 0, y: 0 }, page, room).scale).toBe(0.1);
  });
});

describe('the drag', () => {
  it('moves an image larger than the window, held to its edges; a smaller one stays at the middle', () => {
    const zoomed = zoomedAt(shownView(FITTED, page, room), 4, { x: 399, y: 288 }, page, room);
    const moved = pannedBy(zoomed, -30, -40, page, room);
    expect(moved.x - zoomed.x).toBeCloseTo(-30, 6);
    expect(moved.y - zoomed.y).toBeCloseTo(-40, 6);
    const far = pannedBy(zoomed, 99999, 99999, page, room);
    expect([far.x, far.y]).toEqual([0, 0]);
    const fitted = shownView(FITTED, page, room);
    expect(pannedBy(fitted, 50, 0, page, room).x).toBeCloseTo(fitted.x, 6);
  });
});

describe('the double click', () => {
  it('goes from the whole page to the whole width, then back to the whole page', () => {
    const fitted = shownView(FITTED, page, room);
    const widened = doubleClicked(fitted, page, room);
    expect([widened.mode, widened.scale, widened.y]).toEqual(['wide', 790 / 800, 0]);
    expect(doubleClicked(widened, page, room).mode).toBe('fit');
  });

  it('an image as wide as the window already is doubled instead', () => {
    const fitted = shownView(FITTED, wide, room);
    const doubled = doubleClicked(fitted, wide, room);
    expect([doubled.mode, doubled.scale]).toEqual(['free', fitted.scale * 2]);
  });
});
