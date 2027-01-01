// readingRoom.ts
// What the reading window of the documents covers of the canvas (3.7, lot A, point 5 of the design): told by the window, read by the canvas of the map, whose view then lets its first and its last columns stand beside the window.

import { useStore } from 'zustand';
import { createStore, type StoreApi } from 'zustand/vanilla';
import { UNCOVERED, type Covered } from '../model/geometry/viewport.ts';

/** Nothing while the window is closed, over the whole screen, or leaves no room for a step. */
export const readingRoom: StoreApi<Covered> = createStore<Covered>(() => UNCOVERED);

/** Tells what the window covers; the same again changes nothing. */
export function coverCanvas(covered: Covered): void {
  const told = readingRoom.getState();
  if (told.left !== covered.left || told.right !== covered.right) readingRoom.setState(covered, true);
}

/** What the window covers of the canvas, for the view that bounds itself by it. */
export const useReadingRoom = (): Covered => useStore(readingRoom);
