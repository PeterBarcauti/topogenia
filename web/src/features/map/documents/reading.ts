// reading.ts
// The image the reading window shows (3.7, lot A): the hook the strip of the documents calls at a click on a thumbnail and reads to mark that thumbnail and the lot of its step. The window itself comes with the task A.7, which draws what this store names; until then a click only marks the thumbnail.

import { createStore, type StoreApi } from 'zustand/vanilla';

/** An image read: the map it is of, the image (null for a step that has none, which the window says), and the step it is read under (null for an image of the map). */
export interface Reading {
  readonly mapId: string;
  readonly imageId: string | null;
  readonly stepId: string | null;
}

export interface ReadingState {
  /** What the reading window shows; null while it is closed. */
  readonly reading: Reading | null;
  /** Opens the window on an image, changes the image it shows, or closes it (null). */
  readonly read: (reading: Reading | null) => void;
}

/** One reading window for the application: a map left closes it. */
export const documentReading: StoreApi<ReadingState> = createStore<ReadingState>((set) => ({
  reading: null,
  read: (reading) => { set({ reading }); },
}));
