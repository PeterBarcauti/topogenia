// comparisonView.ts
// The comparison of two states open or not, over the map (ADR 130): a store of the module, as the view in BPMN, so that opening a menu or a dialog never closes it; its two sides and whether it is the « before and after » of a target state.

import { createStore, type StoreApi } from 'zustand/vanilla';
import type { StateRef } from './api/milestonesApi.ts';

/** A comparison of a milestone (or two), or the « before and after » of a target state: the title of the view says which. */
export type ComparisonMode = 'compare' | 'before_after';

/** The two states compared, of the project they were asked for: the view never applies them to the map of another project. */
export interface ComparisonRequest {
  readonly projectId: string;
  readonly before: StateRef;
  readonly after: StateRef;
  readonly mode: ComparisonMode;
}

export interface ComparisonViewState {
  /** The comparison shown, null while none is open. */
  readonly request: ComparisonRequest | null;
  /** Opens the view over the map. */
  readonly open: (request: ComparisonRequest) => void;
  /** Changes the two states compared, the view staying open; another pair than that of a « before and after » is a comparison. */
  readonly choose: (before: StateRef, after: StateRef) => void;
  readonly close: () => void;
}

/** The comparison of the application, whatever map is shown under it. */
export const comparisonView: StoreApi<ComparisonViewState> = createStore<ComparisonViewState>((set) => ({
  request: null,
  open: (request) => { set({ request }); },
  choose: (before, after) => {
    set((state) => {
      if (state.request === null) return {};
      const same = state.request.before === before && state.request.after === after;
      return { request: { ...state.request, before, after, mode: same ? state.request.mode : 'compare' } };
    });
  },
  close: () => { set({ request: null }); },
}));
