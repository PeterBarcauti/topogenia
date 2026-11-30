// tourPlacement.test.ts
// Geometry of the guided tour card: anchored sides, automatic flip, clamping inside the viewport, arrow offset, spotlight and centered fallback.

import { computePlacement, type Rect } from './tourPlacement.ts';

const CARD = { width: 340, height: 180 };
const DESKTOP = { width: 1280, height: 800 };

describe('centered fallback without anchor arrow', () => {
  it('centers the card when there is no target or when the target has zero dimensions', () => {
    const none = computePlacement(null, CARD, DESKTOP, 'center');
    expect(none).toEqual({
      anchored: false,
      side: 'center',
      left: (1280 - 340) / 2,
      top: (800 - 180) / 2,
      arrowOffset: null,
      spotlight: null,
    });
    const zero = computePlacement({ left: 100, top: 100, width: 0, height: 0 }, CARD, DESKTOP, 'bottom');
    expect(zero.anchored).toBe(false);
    expect(zero.arrowOffset).toBeNull();
    expect(zero.spotlight).toBeNull();
  });

  it('falls back to centered card on small viewports or when the target is outside the viewport', () => {
    const target: Rect = { left: 200, top: 60, width: 120, height: 32 };
    const narrow = computePlacement(target, CARD, { width: 480, height: 700 }, 'bottom');
    expect([narrow.anchored, narrow.side, narrow.arrowOffset]).toEqual([false, 'center', null]);

    const short = computePlacement(target, CARD, { width: 1024, height: 320 }, 'bottom');
    expect([short.anchored, short.side, short.arrowOffset]).toEqual([false, 'center', null]);

    const offscreen = computePlacement({ left: 1400, top: 60, width: 100, height: 30 }, CARD, DESKTOP, 'bottom');
    expect([offscreen.anchored, offscreen.side, offscreen.spotlight]).toEqual([false, 'center', null]);
  });

  it('falls back to centered card when the target fills almost the whole viewport', () => {
    const huge: Rect = { left: 0, top: 48, width: 1280, height: 752 };
    const placed = computePlacement(huge, CARD, DESKTOP, 'bottom');
    expect([placed.anchored, placed.side, placed.arrowOffset]).toEqual([false, 'center', null]);
  });
});

describe('anchored placement and edge clamping', () => {
  it('anchors below a top header button and clamps left inside the viewport with an accurate arrow offset', () => {
    const headerFile: Rect = { left: 140, top: 9, width: 88, height: 30 };
    const placed = computePlacement(headerFile, CARD, DESKTOP, 'bottom');
    expect(placed.anchored).toBe(true);
    expect(placed.side).toBe('bottom');
    expect(placed.left).toBeGreaterThanOrEqual(16);
    expect(placed.top).toBeGreaterThan(headerFile.top + headerFile.height);
    expect(placed.spotlight).not.toBeNull();
    expect(placed.arrowOffset).toBe(Math.round(headerFile.left + headerFile.width / 2 - placed.left));
  });

  it('clamps right-aligned targets like header-help inside the viewport and shifts the arrow toward the right', () => {
    const headerHelp: Rect = { left: 1120, top: 9, width: 72, height: 30 };
    const placed = computePlacement(headerHelp, CARD, DESKTOP, 'bottom');
    expect(placed.anchored).toBe(true);
    expect(placed.side).toBe('bottom');
    expect(placed.left + CARD.width).toBeLessThanOrEqual(DESKTOP.width - 16);
    expect(placed.arrowOffset).not.toBeNull();
    expect(placed.arrowOffset ?? 0).toBeGreaterThan(CARD.width / 2);
  });

  it('flips to top when there is not enough room below the target', () => {
    const lowTarget: Rect = { left: 400, top: 700, width: 140, height: 40 };
    const placed = computePlacement(lowTarget, CARD, DESKTOP, 'bottom');
    expect(placed.anchored).toBe(true);
    expect(placed.side).toBe('top');
    expect(placed.top + CARD.height).toBeLessThan(lowTarget.top);
  });

  it('anchors to the left of an open right side dock', () => {
    const dock: Rect = { left: 840, top: 48, width: 440, height: 752 };
    const placed = computePlacement(dock, CARD, DESKTOP, 'left');
    expect(placed.anchored).toBe(true);
    expect(placed.side).toBe('left');
    expect(placed.left + CARD.width).toBeLessThan(dock.left);
    expect(placed.arrowOffset).not.toBeNull();
  });
});
