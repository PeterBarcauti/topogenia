// workshopNotes.ts
// Fictitious workshop notes and joined images as the host gives them, with the rights of each role, for the tests of the notes of a map (3.6, lot 13, task 13.26).

import type { Schema } from '../api/client.ts';
import frTexts from '../shared/i18n/fragments/36-lot13-t26.fr.json';
import frLabels from '../shared/i18n/fragments/36-lot13-t34.fr.json';
import { i18next } from '../shared/i18n/i18n.ts';
import { noteOf as anyNoteOf } from './mapNotes.ts';
import { MAP_ID, sampleMap } from './maps.ts';

type NoteView = Schema<'NoteView'>;

/** What a person may do of a note: a facilitator everything, a contributor the text and the deletion of their own, a reader nothing. */
export const NOTE_RIGHTS = {
  facilitator: { edit: true, move: true, reanchor: true, delete: true },
  own: { edit: true, move: false, reanchor: false, delete: true },
  none: { edit: false, move: false, reanchor: false, delete: false },
} as const satisfies Record<string, Schema<'NotePermissions'>>;

/** A note of the step s2 of the sample map, at its default place, that the viewer may change unless told otherwise. */
export const noteOf = (id: string, overrides: Partial<NoteView> = {}): NoteView =>
  anyNoteOf(id, { map_id: null, step_id: 's2', text: `Remarque ${id}`, permissions: NOTE_RIGHTS.facilitator, ...overrides });

/** A note of the whole map, in its header. */
export const headerNoteOf = (id: string, overrides: Partial<NoteView> = {}): NoteView => noteOf(id, { map_id: MAP_ID, step_id: null, ...overrides });

/** A note of a flow. */
export const flowNoteOf = (id: string, flowId: string, overrides: Partial<NoteView> = {}): NoteView => noteOf(id, { step_id: null, flow_id: flowId, ...overrides });

export const imageOf = (id: string, overrides: Partial<Schema<'AttachmentView'>> = {}): Schema<'AttachmentView'> => ({
  id, map_id: MAP_ID, kind: 'photo', name: `${id}.png`, media_type: 'image/png', content_bytes: 2048, width_px: 1200, height_px: 800, created_by: 'u1',
  created_at: '2026-12-23T09:00:00Z', version: 1, ...overrides,
});

/** The rights of the four roles of the grid on a map: who changes the structure, who only writes notes, who only reads. */
export const MAP_RIGHTS = {
  facilitator: { structure: true, role: 'facilitator' },
  contributor: { structure: false, role: 'contributor' },
  reader: { structure: false, role: 'reader' },
} as const satisfies Record<string, Schema<'MapView'>['rights']>;

/** The sample map with the notes given. */
export const notedMap = (notes: readonly NoteView[], overrides: Partial<Schema<'MapView'>> = {}): Schema<'MapView'> => sampleMap({ notes: [...notes], ...overrides });

/** The interface in French with the texts of this task, read from their fragments until the language files hold them. */
export async function notesInFrench(): Promise<void> {
  await i18next.changeLanguage('fr');
  for (const texts of [frTexts, frLabels]) i18next.addResourceBundle('fr', 'translation', texts, true, true);
}
