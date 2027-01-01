// stripPlace.ts
// Where the view shown draws the columns of its steps, told to the strip of the documents at each move (3.7, lot A, cadrage C10): the canvas of the map and the view in BPMN 2.0 are two canvases, each tells its own with the same hook, and the strip reads one place.

import { useEffect, useMemo, useState } from 'react';
import { createStore, type StoreApi } from 'zustand/vanilla';
import type { View } from '../model/geometry/viewport.ts';
import type { PlacedStep } from '../state/viewHandover.ts';
import { columnsOf, type StripColumn } from './stripModel.ts';

/** The view shown, as the strip needs it. */
export interface StripPlace {
  readonly mapId: string;
  /** The columns of the steps, in the units of the drawing. */
  readonly columns: readonly StripColumn[];
  readonly view: View;
  /** The width of the screen of the view, in pixels. */
  readonly width: number;
  /** The width of what the view keeps fixed at its left, over its drawing: the headers of the lanes of the map; nothing in BPMN 2.0, whose bands move with the drawing. */
  readonly head: number;
  /** Moves the view to the right by as many pixels of the screen (the wheel over the strip); null when the view cannot be moved. */
  readonly move: ((pixels: number) => void) | null;
  /** The steps as the view draws them, and the way to give it another view: the map glides beside the reading window (task A.7). */
  readonly steps?: readonly PlacedStep[];
  readonly change?: (view: View) => void;
  /** The surface the view is drawn on: the same at each of its moves, another one for a view drawn anew, so that who follows the view knows when another one took the place (review 1526). */
  readonly surface?: number;
}

export interface StripPlaceState {
  readonly place: StripPlace | null;
}

/** The place of the view shown; null while none is. */
export const stripPlace: StoreApi<StripPlaceState> = createStore<StripPlaceState>(() => ({ place: null }));

/** The surfaces told so far: each view drawn takes the next number. */
let surfaces = 0;

/**
 * The adapter of a view: tells the strip where the steps stand at each move of the view, and takes its place back when the
 * view leaves. `change` takes the view moved, bounded by the view itself.
 */
export function useStripPlace(mapId: string, steps: readonly PlacedStep[], view: View, width: number, head: number, change: (view: View) => void): void {
  const columns = useMemo(() => columnsOf(steps), [steps]);
  const [surface] = useState(() => {
    surfaces += 1;
    return surfaces;
  });
  useEffect(() => {
    stripPlace.setState({ place: { mapId, columns, view, width, head, move: (pixels) => { change({ ...view, x: view.x - pixels }); }, steps, change, surface } });
  }, [mapId, columns, steps, view, width, head, change, surface]);
  useEffect(() => () => {
    if (stripPlace.getState().place?.mapId === mapId) stripPlace.setState({ place: null });
  }, [mapId]);
}
