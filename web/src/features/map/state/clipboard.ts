// clipboard.ts
// The clipboard of the editor: a store of the module, not the one of the system, shared by the maps and lost at a reload (B-2.7-01 to B-2.7-03, B-7-12); whether the text of its steps reached the clipboard of the system, which says what Ctrl+V finds there is older (3.7, lot A, cadrage R10).

import { createStore } from 'zustand/vanilla';
import type { ClipboardContent } from '../model/clipboard.ts';

/**
 * What is copied or cut: the block, its mode, its project and its map; null when empty. `unwritten`: the text of the block
 * is not in the clipboard of the system, where an older capture may still lie: its writing is still under way, or it
 * failed; the copy of the editor then wins over it while the window keeps the hand.
 */
export const clipboard = createStore<{ content: ClipboardContent | null; unwritten?: boolean }>()(() => ({ content: null }));

/** Keeps a block; `writing` when its text is being written to the clipboard of the system, which holds it only once `clipboardWritten` is told. */
export function setClipboard(content: ClipboardContent | null, writing = false): void {
  clipboard.setState({ content, unwritten: content !== null && writing });
}

/** The text of the block reached the clipboard of the system: said of the block still held only. */
export function clipboardWritten(content: ClipboardContent): void {
  if (clipboard.getState().content === content) clipboard.setState({ unwritten: false });
}

/** The window lost the hand: what the clipboard of the system holds when it comes back may be newer than the block. */
export function trustSystemClipboard(): void {
  if (clipboard.getState().unwritten === true) clipboard.setState({ unwritten: false });
}

/** The steps of a map shown cut, greyed until the paste (B-2.7-09). */
export function cutSteps(content: ClipboardContent | null, mapId: string | undefined): ReadonlySet<string> {
  return new Set(content?.mode === 'cut' && content.mapId === mapId ? content.steps.map((step) => step.key) : []);
}
