// selection.ts
// The selection of the editor and its deletion: choose, choose all, delete what is chosen, asking first when detailed steps are in it (annex B 2.3, 2.5). A deletion reads the rule set shown again; a write that may take steps away sends first what is typed (audit 3.5, FIAB-05).

import { api, type Schema } from '../../../../api/client.ts';
import { sendPendingWrites } from '../../../../shared/state/pendingWrites.ts';
import { rulesCitedChanged } from '../../../rules/rulesStore.ts';
import { notesCarried } from '../../model/notes.ts';
import { isMacro } from '../../model/stepFacts.ts';
import type { MapEditor, Write } from '../editor.ts';
import type { Selection } from '../mapStore.ts';

/**
 * A write that may take steps away (a deletion, an undo, a redo), at its turn after the writes asked before: what is typed
 * and not on the host yet (the sheet open, its documents) is sent first and answered, then the write leaves with the map of
 * then. The typing is kept when its step stays, and nothing is left to leave later for a step gone, which the host would
 * refuse with a message (audit 3.5, FIAB-05).
 */
export function writeAfterTyping(editor: MapEditor, send: Write): Promise<Schema<'StructureReply'> | null> {
  return editor.write(async (map) => {
    await sendPendingWrites();
    return send(editor.store.getState().map ?? map);
  });
}

export function select(editor: MapEditor, selection: Selection): void {
  editor.store.setState({ selection });
}

/** Every step of the map, no flow (B-2.5-10, B-2.4-40). */
export function selectAll(editor: MapEditor): void {
  select(editor, { steps: editor.store.getState().map?.steps.map((step) => step.id) ?? [], flows: [] });
}

/**
 * Deletes steps and flows: a detailed step alone asks what becomes of its map (B-2.3-39), a selection that holds detailed
 * steps asks to confirm that their maps go too (B-2.3-40), one that takes workshop notes away says how many (3.6, cadrage
 * Q10), the rest is sent at once (B-2.3-36).
 */
export function deleteChosen(editor: MapEditor, steps: readonly string[], flows: readonly string[]): void {
  const map = editor.store.getState().map;
  if (map === null || steps.length + flows.length === 0) return;
  const macros = map.steps.filter((step) => steps.includes(step.id) && isMacro(step));
  const [macro] = macros;
  if (macro !== undefined && macros.length === 1 && steps.length === 1 && flows.length === 0) editor.floating.getState().open({ kind: 'macro-delete', stepId: macro.id });
  else if (macros.length > 0 || notesCarried(map, steps, flows) > 0) editor.floating.getState().open({ kind: 'selection-delete', steps, flows });
  else void deleteSelection(editor, steps, flows);
}

/** The steps and flows deleted in one batch, the flow stitched behind the steps (B-2.3-38); their filled maps too when told. */
export async function deleteSelection(editor: MapEditor, steps: readonly string[], flows: readonly string[], withMaps = false): Promise<void> {
  await writeAfterTyping(editor, (map) =>
    api.post('/api/maps/{id}/deletion', { path: { id: map.id }, body: { steps: [...steps], flows: [...flows], stitch: true, sub_maps: withMaps ? 'delete' : null } }));
  // The steps deleted cited rules perhaps: the rule set shown is read again (cross review 1, defect 1).
  rulesAfterChange(editor);
}

/** The sheet open read again: a write of the map changed it (a note filed into it, that operation undone or redone). */
export function readSheetAgain(editor: MapEditor): void {
  editor.store.setState((state) => ({ sheetReading: state.sheetReading + 1 }));
}

/** The rule set of the project of the map read again, when it is the one shown (a deletion, an undo, a redo). */
export function rulesAfterChange(editor: MapEditor): void {
  const projectId = editor.store.getState().map?.project_id;
  if (projectId !== undefined) rulesCitedChanged(projectId);
}
