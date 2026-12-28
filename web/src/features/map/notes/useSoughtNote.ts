// useSoughtNote.ts
// The note a result of the search leads to (3.6, lot 13): marked while the search shows that result, until another one, a new text or its panel closed.

import { useStore } from 'zustand';
import { searchStore } from '../search/searchStore.ts';
import { useMapState } from '../state/EditorContext.tsx';
import type { SoughtNote } from '../state/mapStore.ts';

/** The lead to this note, a new one each time it is asked; null when it is not the one sought. */
export function useSoughtNote(noteId: string): SoughtNote | null {
  const searching = useStore(searchStore, (state) => state.open && state.index >= 0);
  const sought = useMapState((state) => (state.soughtNote?.id === noteId ? state.soughtNote : null));
  return searching ? sought : null;
}
