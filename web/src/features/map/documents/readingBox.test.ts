// readingBox.test.ts
// The box of the reading window of the documents (3.7, lot A, decision D2): half the screen at least at its first opening, beside the step read; moved and sized by the pointer and by the keys within the screen, its bar always in reach; the room it leaves the view of the map.

import { BAR_HEIGHT, BOX_MIN, coveredBy, fullBox, heldIn, movedBox, openingBox, otherSide, sizedBox, stageOf, steppedBox } from './readingBox.ts';

const screen = { width: 1600, height: 900 };
const canvas = { x: 0, y: 140, width: 1600, height: 640 };

describe('the first opening', () => {
  it('takes half the screen at least, as high as the canvas, on the side the step read is not', () => {
    expect(openingBox(screen, canvas, true)).toEqual({ x: 792, y: 148, w: 800, h: 624 });
    expect(openingBox(screen, canvas, false)).toEqual({ x: 8, y: 148, w: 800, h: 624 });
    expect(openingBox({ width: 1367, height: 700 }, { x: 0, y: 120, width: 1367, height: 460 }, true).w).toBe(684);
  });

  it('stands beside a side panel that narrows the canvas, and never under its smallest size', () => {
    expect(openingBox(screen, { ...canvas, width: 1160 }, true).x).toBe(352);
    expect(openingBox({ width: 600, height: 400 }, { x: 0, y: 100, width: 600, height: 180 }, true)).toEqual({ x: 232, y: 108, w: BOX_MIN.width, h: BOX_MIN.height });
  });

  it('a canvas not measured yet leaves the screen to place it', () => {
    expect(openingBox(screen, { x: 0, y: 0, width: 0, height: 0 }, true)).toEqual({ x: 792, y: 8, w: 800, h: 884 });
  });
});

describe('beside a panel docked at the right of the canvas (relecture A.7, M1)', () => {
  const beside = { x: 0, y: 100, width: 1160, height: 700 };
  const stage = stageOf(screen, beside);

  it('the stage of the window ends where the panel starts; the screen is its stage without a panel, or while nothing is measured', () => {
    expect(stage).toEqual({ width: 1160, height: 900, shut: true });
    expect(stageOf(screen, canvas)).toEqual({ width: 1600, height: 900, shut: false });
    expect(stageOf(screen, { x: 0, y: 0, width: 0, height: 0 })).toEqual({ width: 1600, height: 900, shut: false });
  });

  it('the window is held whole at the left of the panel: kept, moved, sized, over the whole stage, sent to the other side', () => {
    expect(heldIn({ x: 900, y: 100, w: 600, h: 400 }, stage)).toEqual({ x: 560, y: 100, w: 600, h: 400 });
    expect(heldIn({ x: 900, y: 100, w: 2000, h: 400 }, stage)).toEqual({ x: 16, y: 100, w: 1144, h: 400 });
    expect(movedBox({ x: 300, y: 100, w: 800, h: 600 }, 5000, 0, stage)).toEqual({ x: 360, y: 100, w: 800, h: 600 });
    expect(sizedBox({ x: 300, y: 100, w: 800, h: 600 }, 'e', 5000, 0, stage)).toEqual({ x: 300, y: 100, w: 860, h: 600 });
    expect(fullBox(stage)).toEqual({ x: 6, y: 6, w: 1148, h: 888 });
    expect(otherSide({ x: 560, y: 100, w: 600, h: 400 }, stage, beside).x).toBe(8);
    expect(otherSide({ x: 8, y: 100, w: 600, h: 400 }, stage, beside).x).toBe(552);
  });

  it('at its first opening it takes half the screen, no more than the room the panel leaves', () => {
    expect(openingBox(screen, beside, true)).toEqual({ x: 352, y: 108, w: 800, h: 684 });
    expect(openingBox(screen, { ...beside, width: 700 }, true)).toEqual({ x: 8, y: 108, w: 684, h: 684 });
  });
});

describe('the box kept, on a screen that changed', () => {
  it('is reduced to the screen and keeps its bar in reach', () => {
    expect(heldIn({ x: 900, y: 100, w: 2000, h: 1200 }, screen)).toEqual({ x: 900, y: 100, w: 1584, h: 884 });
    expect(heldIn({ x: 3000, y: 2000, w: 500, h: 400 }, screen)).toEqual({ x: 1480, y: 900 - BAR_HEIGHT, w: 500, h: 400 });
    expect(heldIn({ x: 40, y: 60, w: 500, h: 400 }, screen)).toEqual({ x: 40, y: 60, w: 500, h: 400 });
  });

  it('whole screen: a margin of 6 px around', () => {
    expect(fullBox(screen)).toEqual({ x: 6, y: 6, w: 1588, h: 888 });
  });
});

describe('moved and sized', () => {
  const start = { x: 700, y: 100, w: 800, h: 600 };

  it('moves with the pointer, 120 px of its bar left on the screen at least', () => {
    expect(movedBox(start, -50, 30, screen)).toEqual({ x: 650, y: 130, w: 800, h: 600 });
    expect(movedBox(start, 5000, 5000, screen)).toEqual({ x: 1480, y: 854, w: 800, h: 600 });
    expect(movedBox(start, -5000, -5000, screen)).toEqual({ x: -680, y: 0, w: 800, h: 600 });
  });

  it('each side and each corner sizes it, the opposite one held, never under 360 by 260 nor past the screen', () => {
    expect(sizedBox(start, 'e', 60, 999, screen)).toEqual({ ...start, w: 860 });
    expect(sizedBox(start, 's', 999, -100, screen)).toEqual({ ...start, h: 500 });
    expect(sizedBox(start, 'w', -200, 0, screen)).toEqual({ x: 500, y: 100, w: 1000, h: 600 });
    expect(sizedBox(start, 'n', 0, 50, screen)).toEqual({ x: 700, y: 150, w: 800, h: 550 });
    expect(sizedBox(start, 'se', 5000, 5000, screen)).toEqual({ ...start, w: 900, h: 800 });
    expect(sizedBox(start, 'nw', 5000, 5000, screen)).toEqual({ x: 1140, y: 440, w: 360, h: 260 });
    expect(sizedBox(start, 'nw', -5000, -5000, screen)).toEqual({ x: 0, y: 0, w: 1500, h: 700 });
    expect(sizedBox(start, 'se', -5000, -5000, screen)).toEqual({ ...start, w: 360, h: 260 });
  });

  it('the arrows move it or size it by steps of 24 px; another key does nothing', () => {
    expect(steppedBox(start, 'move', 'ArrowLeft', screen)).toEqual({ ...start, x: 676 });
    expect(steppedBox(start, 'move', 'ArrowDown', screen)).toEqual({ ...start, y: 124 });
    expect(steppedBox(start, 'size', 'ArrowRight', screen)).toEqual({ ...start, w: 824 });
    expect(steppedBox(start, 'size', 'ArrowUp', screen)).toEqual({ ...start, h: 576 });
    expect(steppedBox(start, 'size', 'Enter', screen)).toBeNull();
  });

  it('goes to the other side of the canvas at one press, its size kept', () => {
    expect(otherSide(start, screen, canvas)).toEqual({ ...start, x: 8 });
    expect(otherSide({ ...start, x: 8 }, screen, canvas)).toEqual({ ...start, x: 792 });
  });
});

describe('the room the window leaves the view', () => {
  it('covers the right of the canvas, or its left, by where it leaves the most room', () => {
    expect(coveredBy({ x: 792, y: 148, w: 800, h: 624 }, canvas, 184, 194)).toEqual({ left: 0, right: 808 });
    expect(coveredBy({ x: 8, y: 148, w: 800, h: 624 }, canvas, 184, 194)).toEqual({ left: 808, right: 0 });
    expect(coveredBy({ x: 792, y: 148, w: 800, h: 624 }, { ...canvas, x: 100 }, 184, 194)).toEqual({ left: 0, right: 908 });
  });

  it('covers nothing when no step would fit beside it, nor when it is away from the canvas', () => {
    expect(coveredBy(fullBox(screen), canvas, 184, 194)).toEqual({ left: 0, right: 0 });
    expect(coveredBy({ x: 300, y: 148, w: 1150, h: 624 }, canvas, 184, 194)).toEqual({ left: 0, right: 0 });
    expect(coveredBy({ x: 1700, y: 148, w: 400, h: 624 }, canvas, 184, 194)).toEqual({ left: 0, right: 0 });
  });
});
