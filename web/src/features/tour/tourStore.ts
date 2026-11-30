// tourStore.ts
// In-memory session state of the guided tour across Home and Map: automatic first-visit progression, session dismissal and Help menu replay, without browser storage.

import { createStore, type StoreApi } from 'zustand/vanilla';

export type TourMode = 'auto' | 'replay';

export interface TourState {
  /** Whether the guided tour dialog is currently shown. */
  readonly open: boolean;
  /** How the tour was opened: automatic first visit or manual replay from Help. */
  readonly mode: TourMode | null;
  /** Zero-based index of the active step in the current track. */
  readonly index: number;
  /** Keeps automatic opening off for the rest of the session after Skip, Close, Escape or Map completion. */
  readonly dismissed: boolean;
  /** Records that the user finished the Home tour with Done so the Map tour still auto-opens on the first map. */
  readonly homeSeen: boolean;
  readonly openAuto: () => void;
  readonly replay: () => void;
  readonly goTo: (index: number) => void;
  readonly completeHome: () => void;
  readonly dismiss: () => void;
  readonly closeReplay: () => void;
}

const INITIAL_STATE = {
  open: false,
  mode: null as TourMode | null,
  index: 0,
  dismissed: false,
  homeSeen: false,
};

/** Creates an isolated guided tour store (one for the application, fresh ones in tests if needed). */
export function createTourStore(): StoreApi<TourState> {
  return createStore<TourState>((set) => ({
    ...INITIAL_STATE,
    openAuto: () => {
      set({ open: true, mode: 'auto', index: 0 });
    },
    replay: () => {
      set({ open: true, mode: 'replay', index: 0 });
    },
    goTo: (index) => {
      set({ index: Math.max(0, index) });
    },
    completeHome: () => {
      set({ open: false, mode: null, index: 0, homeSeen: true });
    },
    dismiss: () => {
      set({ open: false, mode: null, index: 0, dismissed: true });
    },
    closeReplay: () => {
      set({ open: false, mode: null, index: 0 });
    },
  }));
}

/** The guided tour store shared by the Help menu and the tour overlay mounted in the shell. */
export const tourPanel: StoreApi<TourState> = createTourStore();

/** Resets the guided tour session store to its initial state (including homeSeen and dismissed). */
export function resetTourStore(store: StoreApi<TourState> = tourPanel): void {
  store.setState(INITIAL_STATE);
}

resetTourStore(tourPanel);
