// readingFollow.test.ts
// The map beside the reading window (3.7, lot A, point 5 of the design): the view that keeps the step read and the next one in the room the window leaves, and the glide that leads there, cut at once under reduced motion.

import { followedView, glide } from './readingFollow.ts';

const step = (column: number, row = 0) => ({ x: 30 + column * 220, y: 28 + row * 120, width: 170, height: 64 });
/** A canvas of 1600 by 640 whose right half the window covers: the room goes from the headers of the lanes to the window. */
const room = { left: 184, right: 792, top: 0, bottom: 640 };
const start = { x: 192, y: 16, zoom: 1 };

describe('the view that follows a step', () => {
  it('stays where it is when the step and the column after it are already in the room', () => {
    expect(followedView(start, step(0), [], room)).toEqual(start);
  });

  it('brings a step hidden by the window into the room, the next column with it', () => {
    const view = followedView(start, step(4), [], room);
    const left = view.x + step(4).x;
    expect(left).toBeGreaterThanOrEqual(room.left);
    expect(left + 170 + 220 + 8).toBeLessThanOrEqual(room.right);
    expect(view.zoom).toBe(1);
  });

  it('comes back for a step left behind, the column before it shown while there is room', () => {
    const away = { x: -1500, y: 16, zoom: 1 };
    const view = followedView(away, step(1), [], room);
    // 608 px of room: the step (170), the column after it (228), and what is left of the column before it (210).
    expect(view.x + step(1).x).toBe(room.left + 210);
  });

  it('in a room too narrow for two columns, shows the step whole first', () => {
    const narrow = { ...room, right: 184 + 260 };
    const view = followedView(start, step(3), [], narrow);
    expect(view.x + step(3).x).toBeGreaterThanOrEqual(narrow.left);
    expect(view.x + step(3).x + 170).toBeLessThanOrEqual(narrow.right);
  });

  it('in a room narrower than the step, the start of the step is what stays in sight', () => {
    const narrow = { ...room, right: room.left + 120 };
    const view = followedView(start, step(4), [], narrow);
    expect(view.x + step(4).x).toBeGreaterThanOrEqual(narrow.left);
    expect(view.x + step(4).x).toBeLessThan(narrow.right);
  });

  it('goes down to a step under the room, with the step its flow leads to when both fit', () => {
    const view = followedView(start, step(0, 6), [step(1, 7)], room);
    expect(view.y + step(0, 6).y - 14).toBeGreaterThanOrEqual(room.top);
    expect(view.y + step(1, 7).y + 64 + 14).toBeLessThanOrEqual(room.bottom);
    const alone = followedView(start, step(0, 6), [step(1, 30)], room);
    expect(alone.y + step(0, 6).y + 64 + 14).toBe(room.bottom);
  });

  it('counts in pixels of the screen at any zoom', () => {
    const view = followedView({ x: 192, y: 16, zoom: 0.5 }, step(9), [], room);
    expect(view.x + (step(9).x + 170 + 220) * 0.5 + 8).toBeLessThanOrEqual(room.right);
  });

  it('a room without height leaves the view where it is, up and down', () => {
    expect(followedView(start, step(0, 9), [], { ...room, bottom: 0 }).y).toBe(16);
  });
});

describe('the glide', () => {
  const frames = () => {
    const waiting: ((time: number) => void)[] = [];
    vi.stubGlobal('requestAnimationFrame', (run: (time: number) => void) => waiting.push(run));
    vi.stubGlobal('cancelAnimationFrame', (id: number) => { waiting[id - 1] = () => undefined; });
    return (time: number) => { waiting.splice(0).forEach((run) => { run(time); }); };
  };
  afterEach(() => { vi.unstubAllGlobals(); });

  it('leads the view to its place in a quarter of a second, each frame nearer', () => {
    const tick = frames();
    const seen: number[] = [];
    glide(start, { x: -208, y: 16, zoom: 1 }, (view) => seen.push(view.x), false, () => 0);
    tick(60);
    tick(120);
    tick(240);
    expect(seen).toHaveLength(3);
    expect(seen[0]).toBeLessThan(192);
    expect(seen[1]).toBeLessThan(seen[0] as number);
    expect(seen[2]).toBe(-208);
    tick(300);
    expect(seen).toHaveLength(3);
  });

  it('under reduced motion, the view is there at once', () => {
    const tick = frames();
    const seen: number[] = [];
    glide(start, { x: -208, y: 16, zoom: 1 }, (view) => seen.push(view.x), true, () => 0);
    expect(seen).toEqual([-208]);
    tick(60);
    expect(seen).toEqual([-208]);
  });

  it('a view already there is not moved; a glide stopped moves no more', () => {
    const tick = frames();
    const seen: number[] = [];
    glide(start, start, (view) => seen.push(view.x), false, () => 0);
    const stop = glide(start, { x: 0, y: 16, zoom: 1 }, (view) => seen.push(view.x), false, () => 0);
    stop();
    tick(60);
    expect(seen).toEqual([]);
  });
});
