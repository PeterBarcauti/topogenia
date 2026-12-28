// usePresenterCamera.test.ts
// The camera of a presentation moved by its scenes alone (relecture 6: R6-03): the stage drawn again (a move of the mouse, a sentence, the bar hidden) does not start its travel again, a change of speed neither, and the map moved by hand in pause stays where it was put until the scene changes; the bands of the stage read on the screen at each scene, and the label of a decision kept with its shape (F-252).

import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Rect } from '../model/geometry/grid.ts';
import type { MapEditor } from '../state/editor.ts';
import { createPresenterStore } from './presenterStore.ts';
import type { Presentation } from './usePresentation.ts';
import { boxesOf, stepOf, usePresenterCamera } from './usePresenterCamera.ts';

interface View {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
}

/** The view of a React Flow that travels: a travel asked leaves the view where it is, on its way, until the test lets it arrive; a cut moves it at once. */
const flow = vi.hoisted(() => {
  const state: { view: View; asked: { view: View; duration: number }[] } = { view: { x: 0, y: 0, zoom: 1 }, asked: [] };
  return {
    state,
    getViewport: () => state.view,
    setViewport: (view: View, options: { duration: number }) => {
      state.asked.push({ view, duration: options.duration });
      if (options.duration === 0) state.view = view;
      return Promise.resolve(true);
    },
  };
});

/** The pane of React Flow: its size, and its element in the stage once drawn (none by default: no band read). */
const pane = vi.hoisted(() => ({ width: 1200, height: 800, domNode: null as HTMLElement | null }));

vi.mock('@xyflow/react', () => ({
  useReactFlow: () => flow,
  useStore: (selector: (state: typeof pane) => unknown) => selector(pane),
}));

afterEach(() => {
  flow.state.view = { x: 0, y: 0, zoom: 1 };
  flow.state.asked = [];
  pane.domNode?.closest('.presenter')?.remove();
  Object.assign(pane, { width: 1200, height: 800, domNode: null });
  vi.restoreAllMocks();
});

/** A stage of the given size whose bands stand where the measure 0.15 read them (lot 0, resultats-*.json), the map drawn over the whole of it. */
function stageOf(width: number, height: number, bands: Record<string, Rect>): void {
  const stage = document.createElement('div');
  stage.className = 'presenter';
  const map = document.createElement('div');
  stage.append(map);
  vi.spyOn(map, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, width, height));
  for (const [name, box] of Object.entries(bands)) {
    const band = document.createElement('div');
    band.className = name;
    stage.append(band);
    vi.spyOn(band, 'getBoundingClientRect').mockReturnValue(new DOMRect(box.x, box.y, box.width, box.height));
  }
  document.body.append(stage);
  Object.assign(pane, { width, height, domNode: map });
}

/**
 * The node of a step drawn on the map, with the parts the drawing hangs out of its box (the code above a gateway, its label
 * under it): each where the view of now puts it on the screen, as React Flow draws them.
 */
function drawnNode(id: string, shape: Rect, parts: readonly Rect[]): void {
  const node = document.createElement('div');
  node.className = 'react-flow__node';
  node.dataset.id = id;
  const shown = (rect: Rect) => () => {
    const { x, y, zoom } = flow.state.view;
    return new DOMRect(rect.x * zoom + x, rect.y * zoom + y, rect.width * zoom, rect.height * zoom);
  };
  vi.spyOn(node, 'getBoundingClientRect').mockImplementation(shown(shape));
  for (const part of parts) {
    const drawn = document.createElement('span');
    node.append(drawn);
    vi.spyOn(drawn, 'getBoundingClientRect').mockImplementation(shown(part));
  }
  pane.domNode?.closest('.presenter')?.append(node);
}

const box = (x: number) => ({ x, y: 100, width: 160, height: 64 });

/** Two steps far from each other, the second out of the view that frames the first: each scene has its own frame. */
const presentationOf = (notes: Rect | null = null): Presentation => ({
  scenes: [{ kind: 'opening' }, { kind: 'step', stop: 0 }, { kind: 'passage', stop: 0 }, { kind: 'step', stop: 1 }, { kind: 'closing' }],
  layout: { steps: [{ step: { id: 'a' }, box: box(200) }, { step: { id: 'b' }, box: box(4200) }], width: 4600, height: 400 },
  tour: { stops: [{ stepId: 'a', next: { flows: [], to: 'b' } }, { stepId: 'b', next: null }] },
  map: { flows: [] },
  traces: new Map(),
  notes: notes === null ? null : { figures: [], bounds: notes, crossing: new Set() },
}) as unknown as Presentation;

/** A view that shows none of the two steps: the camera on its way, or the map dragged aside by hand. */
const ELSEWHERE: View = { x: -9000, y: -300, zoom: 1 };

/** The camera of a presentation started, and the stage drawn again as `usePresentation` gives it: a new object, the same map, layout and tour. */
function camera(presentation: Presentation = presentationOf()) {
  const editor = { presenter: createPresenterStore() } as unknown as MapEditor;
  editor.presenter.getState().start(null);
  const { rerender } = renderHook((props: { presentation: Presentation }) => {
    usePresenterCamera(editor, props.presentation);
  }, { initialProps: { presentation } });
  const drawnAgain = () => {
    rerender({ presentation: { ...presentation } });
  };
  const moveTo = (stop: number) => {
    act(() => {
      editor.presenter.getState().move({ stop }, presentation.scenes);
    });
  };
  return { editor, drawnAgain, moveTo };
}

describe('the camera of a presentation moved by its scenes alone (relecture 6: R6-03)', () => {
  it('frames the opening at once, travels to a scene once, and does not start its travel again when the stage is drawn again or the speed changes', () => {
    const { editor, drawnAgain, moveTo } = camera();
    expect(flow.state.asked.map((asked) => asked.duration)).toEqual([0]);
    moveTo(1);
    expect([flow.state.asked.length, (flow.state.asked[1]?.duration ?? 0) > 0]).toEqual([2, true]);
    // The camera is on its way: the view shows the step of the scene not yet.
    flow.state.view = ELSEWHERE;
    drawnAgain();
    drawnAgain();
    act(() => {
      editor.presenter.getState().faster();
    });
    expect(flow.state.asked.length).toBe(2);
  });

  it('leaves the map where a hand moved it in pause until the scene changes, then frames the new scene', () => {
    const { editor, drawnAgain, moveTo } = camera();
    act(() => {
      editor.presenter.getState().toggle();
    });
    moveTo(0);
    flow.state.view = flow.state.asked.at(-1)?.view ?? flow.state.view;
    const asked = flow.state.asked.length;
    // The presenter drags the map to show another place of it.
    flow.state.view = ELSEWHERE;
    drawnAgain();
    expect([flow.state.asked.length, flow.state.view]).toEqual([asked, ELSEWHERE]);
    moveTo(1);
    expect(flow.state.asked.length).toBe(asked + 1);
  });
});

describe('what each scene frames on a tour that jumps (lot J10, independent review, S2)', () => {
  /** The end of a branch `x`, whose flow closes on `j` beside it; the story then comes back to the decision `d`, far away, and jumps to `far`. */
  const jumping = (): Presentation => ({
    scenes: [
      { kind: 'opening' }, { kind: 'step', stop: 0 }, { kind: 'passage', stop: 0 }, { kind: 'step', stop: 1 }, { kind: 'passage', stop: 1 }, { kind: 'step', stop: 2 },
      { kind: 'closing' },
    ],
    layout: { steps: [{ step: { id: 'x' }, box: box(200) }, { step: { id: 'j' }, box: box(500) }, { step: { id: 'd' }, box: box(4200) }, { step: { id: 'far' }, box: box(8000) }], width: 8400, height: 400 },
    tour: { stops: [{ stepId: 'x', next: { flows: ['c'], to: 'd' } }, { stepId: 'd', next: { flows: [], to: 'far' }, again: true }, { stepId: 'far', next: null }] },
    map: { flows: [{ id: 'c', source_step_id: 'x', target_step_id: 'j' }] },
    traces: new Map([['c', { points: [{ x: 360, y: 132 }, { x: 500, y: 132 }], lengths: [0, 140], total: 140 }]]),
  }) as unknown as Presentation;

  const framed = (scene: number) => boxesOf(jumping(), scene).map((rect) => rect.x).sort((a, b) => a - b);

  it('frames a step with the flow that leaves it and the step that flow leads to, never the stop the story jumps to next', () => {
    // The step, the end of its flow and the trace of that flow; the decision the story comes back to is not in the frame.
    expect(framed(1)).toEqual([200, 360, 500]);
    expect(framed(3)).toEqual([4200]);
    expect(framed(5)).toEqual([8000]);
  });

  it('frames a passage by its flows and their ends, and a jump without a flow by where it lands', () => {
    expect(framed(2)).toEqual([200, 360, 500]);
    expect(framed(4)).toEqual([8000]);
    // The whole map at the opening and the closing.
    expect([framed(0), framed(6)]).toEqual([[200, 500, 4200, 8000], [200, 500, 4200, 8000]]);
  });

  it('keeps in the room the step of the stop, through its passage too, or where a jump lands; none at the opening and the closing (F-252)', () => {
    expect([0, 1, 2, 3, 4, 5, 6].map((scene) => stepOf(jumping(), scene)?.x ?? null)).toEqual([null, 200, 200, 4200, 8000, 8000, null]);
  });
});

describe('the workshop notes round the map in the frame of the camera (C5-01)', () => {
  // A band of notes over the map, as the notes of the map itself stand: past the edge the camera kept to.
  const OVER: Rect = { x: 0, y: -260, width: 900, height: 240 };

  it('frames the whole map with its notes at the opening and the closing, and a step as before', () => {
    const presentation = presentationOf(OVER);
    expect([0, 4].map((scene) => boxesOf(presentation, scene))).toEqual([[box(200), box(4200), OVER], [box(200), box(4200), OVER]]);
    expect(boxesOf(presentation, 1)).toEqual(boxesOf(presentationOf(), 1));
  });

  it('lets a step near the top of a high map show what stands over it, where the edge of the map stopped the view', () => {
    const high = (notes: Rect | null) => ({ ...presentationOf(notes), layout: { ...presentationOf().layout, height: 1400 } }) as unknown as Presentation;
    const topOfMap = (notes: Rect | null): number => {
      flow.state.view = { x: 0, y: 0, zoom: 1 };
      flow.state.asked = [];
      camera(high(notes)).moveTo(0);
      return flow.state.asked.at(-1)?.view.y ?? 0;
    };
    // The top of the room is at 100: the map is held against it, unless notes stand over the map.
    expect(topOfMap(null)).toBe(100);
    expect(topOfMap(OVER)).toBeGreaterThan(150);
  });
});

describe('the bands of the stage read on the screen at each scene (F-252, measure 0.15)', () => {
  /** The bands of a screen of 960 by 540: the title and the counters above, a sentence of three lines and the bar below, the lanes, the small map. */
  const BANDS_960 = {
    'presenter-title': { x: 18, y: 18, width: 200.9, height: 36 }, 'presenter-counters': { x: 347, y: 18, width: 266, height: 60.9 },
    'presenter-line': { x: 240, y: 290.6, width: 480, height: 125.4 }, 'presenter-bar': { x: 20, y: 456, width: 920, height: 64 },
    'presenter-lanes': { x: 0, y: 0, width: 184, height: 540 }, 'presenter-minimap': { x: 742, y: 292, width: 200, height: 152 },
  };

  it('frames a step halfway between the slot of the counters and a sentence of three lines read on a screen of 960 by 540, not in the margins of before', () => {
    stageOf(960, 540, BANDS_960);
    const { moveTo } = camera();
    moveTo(1);
    const view = flow.state.asked[1]?.view ?? { x: 0, y: 0, zoom: 1 };
    // The step `a` (its centre 132 down the map) between the top of the room, 100, and the top of the sentence, 290.6.
    expect(132 * view.zoom + view.y).toBeCloseTo((100 + 290.6) / 2, 6);
  });

  it('keeps the label of a decision, written under its shape, out of a sentence of three lines on a screen of 683 by 384, and its code above it, as the shape (the stop 3 of the replay of the measure)', () => {
    const bands = {
      'presenter-title': { x: 18, y: 18, width: 160, height: 36 }, 'presenter-counters': { x: 208.5, y: 18, width: 266, height: 60.9 },
      'presenter-line': { x: 240, y: 134.6, width: 203, height: 125.4 }, 'presenter-bar': { x: 20, y: 300, width: 643, height: 64 },
      'presenter-lanes': { x: 0, y: 0, width: 184, height: 384 }, 'presenter-minimap': { x: 465, y: 136, width: 200, height: 152 },
    };
    stageOf(683, 384, bands);
    // The decision `a`: its diamond in its box, its code 1 px above it, its label of two lines 3 px under it.
    const shape = box(200);
    const code = { x: 200, y: 87, width: 66, height: 12 };
    const label = { x: 230, y: 167, width: 100, height: 30 };
    drawnNode('a', shape, [code, label]);
    const { moveTo } = camera();
    // The stop of the decision: its frame does not fit the room at the floor of the zoom, the step is held in it.
    moveTo(0);
    const view = flow.state.asked[1]?.view ?? { x: 0, y: 0, zoom: 1 };
    const onScreen = (rect: Rect) => ({ x: rect.x * view.zoom + view.x, y: rect.y * view.zoom + view.y, width: rect.width * view.zoom, height: rect.height * view.zoom });
    const covers = (part: Rect, band: Rect) => part.x < band.x + band.width && band.x < part.x + part.width && part.y < band.y + band.height && band.y < part.y + part.height;
    expect([shape, code, label].map((part) => Object.entries(bands).filter(([, band]) => covers(onScreen(part), band)).map(([name]) => name))).toEqual([[], [], []]);
  });

  it('frames every scene as before on a screen of 1920 by 1080, its bands read on it', () => {
    const scenes = (bands: Record<string, Rect> | null) => {
      if (bands !== null) stageOf(1920, 1080, bands);
      else Object.assign(pane, { width: 1920, height: 1080 });
      const { moveTo } = camera();
      for (const stop of [1, 0]) moveTo(stop);
      const asked = flow.state.asked.map((each) => each.view);
      Object.assign(flow.state, { view: { x: 0, y: 0, zoom: 1 }, asked: [] });
      pane.domNode?.closest('.presenter')?.remove();
      return asked;
    };
    const before = scenes(null);
    expect(scenes({
      'presenter-title': { x: 18, y: 18, width: 200.9, height: 36 }, 'presenter-counters': { x: 827, y: 18, width: 266, height: 60.9 },
      'presenter-line': { x: 659.5, y: 898.2, width: 601.1, height: 57.8 }, 'presenter-bar': { x: 492.7, y: 996, width: 934.6, height: 64 },
      'presenter-lanes': { x: 0, y: 0, width: 184, height: 1080 }, 'presenter-minimap': { x: 1702, y: 832, width: 200, height: 152 },
    })).toEqual(before);
    expect(before.length).toBe(3);
  });
});
