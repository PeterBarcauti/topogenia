// sheetNotes.ts
// The notes of a step sorted into the sections of its sheet by the AI (3.6, lot 6 bis; ADR 143, ADR 144 point 1): asked from the button beside the notes, the state of the panel read first, every typing of the sheet saved, and only then the panel opened and the request sent, aimed at the step.

import { i18next } from '../../../../shared/i18n/i18n.ts';
import type { AutoSave } from '../../../sheet/state/autoSave.ts';
import type { MapEditor } from '../editor.ts';

/**
 * Asks the AI to sort the notes of a step, in this order (ADR 144 point 1): the state of the panel read when it never was,
 * so that without a connector the prompt is copied rather than refused; every typing of the sheet saved, a keystroke during
 * the wait included; nothing more when the saving failed, the sheet staying open with its typing under the eyes; then the
 * panel opened, which closes the sheet, and the request sent on the map of the step, aimed at it. The reverse of the
 * comments (`askComments`): opened first, the panel would close the sheet while a typing could still be lost.
 */
export async function sortNotes(editor: MapEditor, stepId: string, save: Pick<AutoSave, 'flush' | 'unsaved' | 'failed'>): Promise<void> {
  const map = editor.store.getState().map;
  if (map === null) return;
  const panel = editor.assistant.getState();
  if (panel.status === null) await panel.loadStatus();
  while (save.unsaved()) {
    await save.flush();
    if (save.failed()) return;
  }
  if (save.failed()) return;
  editor.assistant.getState().setOpen(true);
  await editor.assistant.getState().send(i18next.t('assistant.notes.request'), 'notes', [], { mapId: map.id, stepId });
}
