// sheetMarks.ts
// The mark of a sheet whose typing was lost (ADR 144): held per step by the editor of the map and never kept, set by the sheet panel that closed on a typing its last send left unsaved, dropped by a successful send of that sheet or by the closing of a panel that showed the editable form; and the gate of a sheet, the one order of a request aimed at a sheet: wait for the writes, then read the mark.

import { createStore, type StoreApi } from 'zustand/vanilla';
import { sendPendingWrites } from '../../../shared/state/pendingWrites.ts';

export interface SheetMarksState {
  /** The steps marked, each once, in the order they were marked. */
  readonly steps: readonly string[];
  readonly mark: (stepId: string) => void;
  readonly drop: (stepId: string) => void;
}

/** The marks of the sheets of one map: they live with its editor, as the thread of the assistant does. */
export type SheetMarks = StoreApi<SheetMarksState>;

export function createSheetMarks(): SheetMarks {
  return createStore<SheetMarksState>((set) => ({
    steps: [],
    mark: (stepId) => {
      set((state) => (state.steps.includes(stepId) ? state : { steps: [...state.steps, stepId] }));
    },
    drop: (stepId) => {
      set((state) => (state.steps.includes(stepId) ? { steps: state.steps.filter((id) => id !== stepId) } : state));
    },
  }));
}

/** The step is marked; a sheet that stands alone, without the marks of a map, never is. */
export function isMarked(marks: SheetMarks | undefined, stepId: string): boolean {
  return marks?.getState().steps.includes(stepId) ?? false;
}

/**
 * What a request aimed at a sheet may do: `ready`; `unsaved`, a typing of a sheet still off the host once the writes were
 * sent; `lost`, the step marked, which says more than `unsaved` when both hold: the typing of its closed sheet is lost.
 */
export type SheetGate = 'ready' | 'unsaved' | 'lost';

/**
 * The gate of a sheet (ADR 144 point 3), called by every request aimed at a sheet and by the application of a review card,
 * none of them writing the order again: the writes of the sheets sent and answered first, then the mark of the step
 * read, so that the failure of a send on its way, answered during the wait, marks the step before the mark is read.
 */
export async function sheetReady(marks: SheetMarks, stepId: string): Promise<SheetGate> {
  const sent = await sendPendingWrites();
  if (isMarked(marks, stepId)) return 'lost';
  return sent ? 'ready' : 'unsaved';
}
