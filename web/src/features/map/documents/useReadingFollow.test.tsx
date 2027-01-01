// useReadingFollow.test.tsx
// The map led beside the reading window when another view takes the place (3.7, review 1526, minor m1): once the surface of the view is measured and not before, whatever the sizes of the two views, by the way to move the view it tells then; never when the person moves the view by hand.

import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { editorOf } from '../../../test/editorStore.ts';
import { MAP_ID, sampleMap } from '../../../test/maps.ts';
import { LANE_HEADER_WIDTH } from '../model/geometry/constants.ts';
import type { Rect } from '../model/geometry/grid.ts';
import type { View } from '../model/geometry/viewport.ts';
import { EditorProvider } from '../state/EditorContext.tsx';
import type { MapEditor } from '../state/editor.ts';
import type { WindowBox } from '../state/preferences.ts';
import type { PlacedStep } from '../state/viewHandover.ts';
import type { Reading } from './reading.ts';
import { readingRoom } from './readingRoom.ts';
import { columnsOf } from './stripModel.ts';
import { stripPlace, useStripPlace, type StripPlace } from './stripPlace.ts';
import { useMapBeside } from './useReadingFollow.ts';

/** The four steps of the sample map, as a view places them: the task read is VIS-E002, at 250 in the drawing. */
const STEPS: PlacedStep[] = [0, 1, 2, 3].map((column) => ({ code: `VIS-E00${String(column + 1)}`, box: { x: 30 + column * 220, y: 30, width: 170, height: 64 } }));
const READ = 250;
const READING: Reading = { mapId: MAP_ID, imageId: 'a1', stepId: 's2' };
/** A canvas of 1000 px under a ribbon of 100, and the window at its right or at its left, 512 px wide. */
const CANVAS: Rect = { x: 0, y: 100, width: 1000, height: 500 };
const AT_RIGHT: WindowBox = { x: 480, y: 108, w: 512, h: 484 };
const AT_LEFT: WindowBox = { x: 8, y: 108, w: 512, h: 484 };

/** The views a place was asked to take. */
type Moves = View[];
const placeOf = (surface: number, head: number, width: number, x: number, moves: Moves): StripPlace =>
  ({ mapId: MAP_ID, columns: columnsOf(STEPS), steps: STEPS, view: { x, y: 0, zoom: 1 }, width, head, move: null, surface, change: (view) => { moves.push(view); } });
const tell = (place: StripPlace | null) => { act(() => { stripPlace.setState({ place }); }); };

let editor: MapEditor;

beforeEach(async () => {
  ({ editor } = await editorOf(sampleMap()));
  // Less motion asked: a glide is one move, made at once.
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  stripPlace.setState({ place: null });
});

afterEach(() => {
  stripPlace.setState({ place: null });
  vi.unstubAllGlobals();
});

const wrapper = ({ children }: { children: ReactNode }) => <EditorProvider editor={editor}>{children}</EditorProvider>;
const beside = (settled: WindowBox, canvas: Rect = CANVAS) =>
  renderHook((props: { canvas: Rect }) => { useMapBeside(READING, settled, props.canvas); }, { wrapper, initialProps: { canvas } });

describe('the map beside the window when another view takes the place (review 1526, minor m1)', () => {
  it('back from the view without headers to the map, the window at the right: the step read, left under the headers of the lanes, is brought out once the surface is measured, by the way to move the view told then, and never before', () => {
    const drawing: Moves = [];
    const early: Moves = [];
    const ready: Moves = [];
    // The view without headers shows the step read at 50 px: in sight there, nothing to move.
    tell(placeOf(1, 0, 1000, 50 - READ, drawing));
    const { rerender } = beside(AT_RIGHT);
    expect([readingRoom.getState(), drawing]).toEqual([{ left: 0, right: 520 }, []]);
    // The map takes the place where the other view stood: not measured yet, the height of its canvas known already.
    tell(null);
    tell(placeOf(2, LANE_HEADER_WIDTH, 0, 50 - READ, early));
    rerender({ canvas: { ...CANVAS, height: 550 } });
    expect(early).toEqual([]);
    // Measured: the step read comes right of the headers, once.
    tell(placeOf(2, LANE_HEADER_WIDTH, 1000, 50 - READ, ready));
    expect([early, ready.length]).toEqual([[], 1]);
    expect((ready[0]?.x ?? Number.NaN) + READ).toBeGreaterThanOrEqual(LANE_HEADER_WIDTH);
    expect((ready[0]?.x ?? Number.NaN) + READ + 170).toBeLessThanOrEqual(480);
  });

  it('two views of the same sizes: the one that takes the place is led beside the window all the same', () => {
    const first: Moves = [];
    const second: Moves = [];
    // The step read stands at 600 px, beside the window at the left: nothing to move.
    tell(placeOf(1, 0, 1000, 600 - READ, first));
    beside(AT_LEFT);
    expect([readingRoom.getState(), first]).toEqual([{ left: 520, right: 0 }, []]);
    // Another view, as wide and as high, shows the step read under the window.
    tell(null);
    tell(placeOf(2, 0, 1000, 300 - READ, second));
    expect([first, second.length]).toEqual([[], 1]);
    expect((second[0]?.x ?? Number.NaN) + READ).toBeGreaterThanOrEqual(520);
  });

  it('the view moved by hand is never brought back: the step read may be left under the window', () => {
    const moves: Moves = [];
    tell(placeOf(1, 0, 1000, 600 - READ, moves));
    beside(AT_LEFT);
    // The person pans, then zooms: the same surface tells its view moved, the step read under the window.
    tell(placeOf(1, 0, 1000, 300 - READ, moves));
    tell({ ...placeOf(1, 0, 1000, 100 - READ, moves), view: { x: 100 - READ, y: 0, zoom: 1.5 } });
    expect(moves).toEqual([]);
  });
});

describe('the surface a view tells with its place', () => {
  it('is the same at each move of one view, and another one for a view drawn anew', () => {
    const change = () => undefined;
    const drawn = (view: View) => renderHook((props: { view: View }) => { useStripPlace(MAP_ID, STEPS, props.view, 1000, 0, change); }, { initialProps: { view } });
    const one = drawn({ x: 0, y: 0, zoom: 1 });
    const first = stripPlace.getState().place?.surface;
    one.rerender({ view: { x: -120, y: 40, zoom: 0.5 } });
    expect([typeof first, stripPlace.getState().place?.view.x, stripPlace.getState().place?.surface]).toEqual(['number', -120, first]);
    one.unmount();
    expect(stripPlace.getState().place).toBeNull();
    drawn({ x: 0, y: 0, zoom: 1 });
    expect(stripPlace.getState().place?.surface).not.toBe(first);
  });
});
