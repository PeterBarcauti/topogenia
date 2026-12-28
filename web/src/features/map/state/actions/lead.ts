// lead.ts
// What leads to an object of the map shown, from a panel or on arrival from another map (F-64, ADR 132): its steps or its flow chosen and put in view; a workshop note found by the search seen, whatever hid it (3.6, lot 13).

import type { Schema } from '../../../../api/client.ts';
import { notesOf } from '../../model/notes.ts';
import { choiceOf, type ArrivalSubject } from '../arrival.ts';
import type { MapEditor } from '../editor.ts';

/**
 * Chooses what a subject names and puts it in view; nothing when it names nothing that is still there. A note is marked as
 * the one sought, which its layer and its strip bring into sight, the notes hidden showing again as for a note created; the
 * step or the flow that bears it now is chosen, and a note of the whole map gives up the choice made before. The focus stays
 * where it was, so that the results of the search go on being walked from their field.
 */
export function leadOn(editor: MapEditor, map: Schema<'MapView'>, subject: ArrivalSubject): void {
  const note = subject.noteId == null ? undefined : notesOf(map).find((candidate) => candidate.id === subject.noteId);
  if (note !== undefined) {
    const { steps, flows } = choiceOf(map, { stepId: note.step_id, laneId: null, flowId: note.flow_id });
    if (editor.preferences.getState().hideNotes) editor.preferences.getState().set('hideNotes', false);
    editor.store.setState({ selection: { steps, flows }, soughtNote: { id: note.id } });
    return;
  }
  const { steps, flows, inView } = choiceOf(map, subject);
  editor.store.setState({ soughtNote: null, ...(inView.length === 0 ? {} : { selection: { steps, flows } }) });
  if (inView.length > 0) editor.canvas.reveal(inView);
}
