// reviewMarks.ts
// The marks « to check » of an import lifted, one object at a time or the whole map at once (cadrage 2.9): the page never sets one.

import { api, type Schema } from '../../../../api/client.ts';
import { notesOf } from '../../model/notes.ts';
import { marksAllSeen } from '../../model/reviewMarks.ts';
import type { MapEditor } from '../editor.ts';

/** An object that may bear the mark. */
export interface MarkedObject {
  readonly kind: 'lane' | 'step' | 'flow' | 'note';
  readonly id: string;
}

const listOf = (map: Schema<'MapView'>, kind: MarkedObject['kind']): readonly { readonly id: string; readonly version: number }[] =>
  kind === 'lane' ? map.lanes : kind === 'step' ? map.steps : kind === 'flow' ? map.flows : notesOf(map);

/** « Checked »: the mark of one object taken away, with its version. */
export async function liftMark(editor: MapEditor, { kind, id }: MarkedObject): Promise<void> {
  await editor.write((map) => {
    const version = listOf(map, kind).find((object) => object.id === id)?.version;
    if (version === undefined) return null;
    const call = { path: { id }, version };
    switch (kind) {
      case 'lane':
        return api.delete('/api/lanes/{id}/review-mark', call);
      case 'step':
        return api.delete('/api/steps/{id}/review-mark', call);
      case 'flow':
        return api.delete('/api/flows/{id}/review-mark', call);
      case 'note':
        return api.delete('/api/notes/{id}/review-mark', call);
    }
  });
}

/**
 * « Everything checked »: every mark of the map taken away in one operation. The host lifts those of the notes too: nothing
 * is sent while a note hidden bears one, which nobody has checked.
 */
export async function liftAllMarks(editor: MapEditor): Promise<void> {
  await editor.write((map) => (marksAllSeen(map, !editor.preferences.getState().hideNotes) ? api.delete('/api/maps/{id}/review-marks', { path: { id: map.id } }) : null));
}
