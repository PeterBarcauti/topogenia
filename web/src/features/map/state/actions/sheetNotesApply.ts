// sheetNotesApply.ts
// The application of a sheet proposed from the notes of its step (3.6, lot 6 bis, ADR 143 and 144): the gate of the sheet first, the writes of the sheets waited for then the mark of the step read, by the one function that does it; then the sheet saved by its own route with the version of the reply, the map read again; a sheet changed since its reading refused, nothing written.

import { api, type Schema } from '../../../../api/client.ts';
import { isApiError } from '../../../../api/errors.ts';
import { messageOf } from '../../../../shared/i18n/errorMessage.ts';
import type { MapEditor } from '../editor.ts';
import type { SheetMarks } from '../sheetMarks.ts';

/** What the review applies: the step aimed, the version of its sheet the reply answers, the sheet to save whole. */
export interface SheetNotesWrite {
  readonly stepId: string;
  readonly version: number;
  readonly body: Schema<'SaveSheetBody'>;
}

/**
 * What became of an application: `applied`; `unsaved`, a typing of a sheet still off the host, nothing sent; `lost`, the
 * step marked, nothing sent; `changed`, the sheet changed since the reply read it, nothing written; `failed`, another
 * refusal, told.
 */
export type SheetNotesOutcome = 'applied' | 'unsaved' | 'lost' | 'changed' | 'failed';

/** What the review card of a map may do: read the marks of its sheets as they change, apply a sheet. */
export interface SheetNotesActions {
  readonly marks: SheetMarks;
  readonly apply: (write: SheetNotesWrite) => Promise<SheetNotesOutcome>;
}

/**
 * Applies a sheet proposed (ADR 143 point 9): nothing leaves while a typing of a sheet is not on the host or while the
 * step is marked (ADR 144 point 3), so that a typing saved after the reply moves the version and has the save refused
 * instead of overwritten. Sent with the version of the reply, never one kept by the page nor one read again now: a sheet
 * changed since is refused by its route. Saved, the map is read again, the sheet closed no longer holding its gauge.
 */
export async function applySheetNotes(editor: MapEditor, write: SheetNotesWrite): Promise<SheetNotesOutcome> {
  const gate = await editor.sheetReady(write.stepId);
  if (gate !== 'ready') return gate;
  try {
    await api.put('/api/steps/{id}/sheet', { path: { id: write.stepId }, body: write.body, version: write.version });
  } catch (failure) {
    if (isApiError(failure) && failure.status === 409) return 'changed';
    editor.notify(messageOf(failure), 'error');
    return 'failed';
  }
  await editor.reload();
  return 'applied';
}

/** The review of the sheets of the map of an editor, for the thread of its assistant. */
export function sheetNotesOf(editor: MapEditor): SheetNotesActions {
  return { marks: editor.sheetMarks, apply: (write) => applySheetNotes(editor, write) };
}
