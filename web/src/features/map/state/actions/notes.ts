// notes.ts
// The writes of the workshop notes (3.6, lot 13, task 13.26): create one on its object, change its text, its place, its object or its rank, file it into the sheet of its step, delete it, translate it; nothing is sent when nothing changes.

import { api, type Schema } from '../../../../api/client.ts';
import { anchorOf, neighboursOf, notesOf, type MapNote, type NoteAnchor } from '../../model/notes.ts';
import type { Point } from '../../model/geometry/grid.ts';
import type { MapEditor } from '../editor.ts';
import { writeOrRefusal } from './refusal.ts';
import { readSheetAgain, writeAfterTyping } from './selection.ts';

const noteIn = (map: Schema<'MapView'>, noteId: string): MapNote | undefined => notesOf(map).find((note) => note.id === noteId);

/** The words of the refusal of a write, null once it is done. */
const refusalOf = async (outcome: ReturnType<typeof writeOrRefusal>): Promise<string | null> => (await outcome).refusal ?? null;

/** A note on an object of the map, the last of its object, at its usual place; the notes hidden show again with it. Gives the words of a refusal. */
export async function createNote(editor: MapEditor, anchor: NoteAnchor, text: string): Promise<string | null> {
  const refusal = await refusalOf(writeOrRefusal(editor, (map) => api.post('/api/maps/{id}/notes', {
    path: { id: map.id },
    body: { text, step_id: anchor.kind === 'step' ? anchor.id : null, flow_id: anchor.kind === 'flow' ? anchor.id : null, offset_x: null, offset_y: null, ink_color: null },
  })));
  if (refusal === null && editor.preferences.getState().hideNotes) editor.preferences.getState().set('hideNotes', false);
  return refusal;
}

/** The text of a note in its language of origin. Gives the words of a refusal. */
export const editNote = (editor: MapEditor, noteId: string, text: string): Promise<string | null> => refusalOf(writeOrRefusal(editor, (map) => {
  const note = noteIn(map, noteId);
  return note?.text === text ? null : api.patch('/api/notes/{id}', { path: { id: noteId }, body: { text }, version: note?.version ?? 0 });
}));

/** The place of a note, its offset from the centre of its object. */
export async function moveNote(editor: MapEditor, noteId: string, offset: Point): Promise<void> {
  await editor.write((map) => {
    const note = noteIn(map, noteId);
    return note === undefined || (note.offset_x === offset.x && note.offset_y === offset.y)
      ? null : api.patch('/api/notes/{id}', { path: { id: noteId }, body: { offset_x: offset.x, offset_y: offset.y }, version: note.version });
  });
}

/** A note hung on another object of the map, or on the map itself, at the usual place there. Gives the words of a refusal. */
export const reanchorNote = (editor: MapEditor, noteId: string, anchor: NoteAnchor): Promise<string | null> => refusalOf(writeOrRefusal(editor, (map) => {
  const note = noteIn(map, noteId);
  if (note === undefined) return null;
  const now = anchorOf(note);
  const body = anchor.kind === 'step' ? { step_id: anchor.id } : anchor.kind === 'flow' ? { flow_id: anchor.id } : { map_id: anchor.id };
  return now.kind === anchor.kind && now.id === anchor.id ? null : api.patch('/api/notes/{id}', { path: { id: noteId }, body, version: note.version });
}));

/** A note one rank earlier (-1) or later (1) among those of its object; nothing at an end. */
export async function rankNote(editor: MapEditor, noteId: string, by: -1 | 1): Promise<void> {
  await editor.write((map) => {
    const note = noteIn(map, noteId);
    if (note === undefined) return null;
    const among = neighboursOf(map, note);
    const position = among.findIndex((other) => other.id === noteId) + by;
    return position < 0 || position >= among.length ? null : api.put('/api/notes/{id}/rank', { path: { id: noteId }, body: { position }, version: note.version });
  });
}

/** « File into the sheet »: the text of the note at the end of the free text of the sheet of its step, the note gone from the map; what is typed in the sheet leaves first, and the sheet open is read again. */
export async function fileNote(editor: MapEditor, noteId: string): Promise<void> {
  const reply = await writeAfterTyping(editor, (map) => {
    const note = noteIn(map, noteId);
    return note === undefined ? null : api.post('/api/notes/{id}/file-into-sheet', { path: { id: noteId }, version: note.version });
  });
  if (reply !== null) readSheetAgain(editor);
}

/** A note deleted, once confirmed. Gives the words of a refusal. */
export const removeNote = (editor: MapEditor, noteId: string): Promise<string | null> => refusalOf(writeOrRefusal(editor, (map) => {
  const note = noteIn(map, noteId);
  return note === undefined ? null : api.delete('/api/notes/{id}', { path: { id: noteId }, version: note.version });
}));

/** The translations of a note changed, an empty text deleting one: the one route of the translations gives no map back, which is read again. Gives the words of a refusal. */
export async function translateNote(editor: MapEditor, noteId: string, translations: Record<string, string>): Promise<string | null> {
  const refusal = await refusalOf(writeOrRefusal(editor, async (map) => {
    const note = noteIn(map, noteId);
    if (note === undefined) return null;
    await api.put('/api/projects/{id}/translations/{type}/{objectId}', {
      path: { id: map.project_id, type: 'note', objectId: noteId }, body: { field: 'text', translations }, version: note.version,
    });
    return null;
  }));
  if (refusal === null) await editor.reload();
  return refusal;
}
