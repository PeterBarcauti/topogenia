// translations.ts
// The manual translations of a step, a flow, a lane or a workshop note written from the map, the languages changed only, through the queue of the editor (B-5-28, A-2.14-03, A-2.14-06).

import { api, type Schema } from '../../../../api/client.ts';
import { i18next } from '../../../../shared/i18n/i18n.ts';
import { isTranslatedInto } from '../../../../shared/state/processLanguage.ts';
import type { TranslatedName } from '../../../translations/ManualTranslationsDialog.tsx';
import type { MapEditor } from '../editor.ts';
import type { TranslatedObject } from '../floating.ts';
import { NOTE_TRANSLATED_MAX, notesOf } from '../../model/notes.ts';
import { FLOW_LABEL_MAX } from './flows.ts';
import { LANE_NAME_MAX } from './lanes.ts';
import { translateNote } from './notes.ts';
import { STEP_LABEL_MAX } from './steps.ts';

type MapView = Schema<'MapView'>;

/** The name of an object of the map to translate, with its languages to review; null when the object is gone or has no name (a flow without label). */
export function translatedOf(map: MapView, object: TranslatedObject): TranslatedName | null {
  switch (object.kind) {
    case 'step': {
      const step = map.steps.find((candidate) => candidate.id === object.id);
      return step === undefined ? null : { name: step.label, sourceLanguage: step.source_language, translations: step.translations, max: STEP_LABEL_MAX, stale: step.stale };
    }
    case 'flow': {
      const flow = map.flows.find((candidate) => candidate.id === object.id);
      // The language of origin of a flow is the one of its source step (A-2.14-06).
      const source = map.steps.find((step) => step.id === flow?.source_step_id);
      return flow?.label == null || source === undefined ? null : { name: flow.label, sourceLanguage: source.source_language, translations: flow.translations, max: FLOW_LABEL_MAX, stale: flow.stale };
    }
    case 'lane': {
      const lane = map.lanes.find((candidate) => candidate.id === object.id);
      return lane === undefined ? null : { name: lane.name, sourceLanguage: lane.source_language, translations: lane.translations, max: LANE_NAME_MAX, stale: lane.stale };
    }
    case 'note': {
      const note = notesOf(map).find((candidate) => candidate.id === object.id);
      return note === undefined ? null
        : { name: note.text, label: i18next.t('notes.title'), sourceLanguage: note.source_language, translations: note.translations, max: NOTE_TRANSLATED_MAX, multiline: true, stale: note.stale };
    }
  }
}

/** An object whose translations travel with the map in the reply of its own route; a note is written by the route of the texts of the project. */
type NamedObject = TranslatedObject & { readonly kind: Exclude<TranslatedObject['kind'], 'note'> };

/** The languages given a field at once by the dialog of the manual translations: the one shown, the one of origin and those the project is translated into, were it in its sheets or its notes only (ADR 083, 3.6), not all eighteen. */
export function translatedInto(map: MapView, languages: readonly string[], shown: string | undefined): string[] {
  return languages.filter((language) => language === shown || language === map.languages.origin || isTranslatedInto(map.languages, language));
}

/** Opens the manual translations of an object, from its menu. */
export function openTranslate(editor: MapEditor, object: TranslatedObject): void {
  editor.floating.getState().open({ kind: 'translate', object });
}

/** The call that writes the translations of a step, a flow or a lane with its version (If-Match), null when the object is gone. */
function writeOf(map: MapView, object: NamedObject, translations: Record<string, string>) {
  switch (object.kind) {
    case 'step': {
      const step = map.steps.find((candidate) => candidate.id === object.id);
      return step === undefined ? null : api.put('/api/steps/{id}/translations', { path: { id: step.id }, body: { translations }, version: step.version });
    }
    case 'flow': {
      const flow = map.flows.find((candidate) => candidate.id === object.id);
      return flow === undefined ? null : api.put('/api/flows/{id}/translations', { path: { id: flow.id }, body: { translations }, version: flow.version });
    }
    case 'lane': {
      const lane = map.lanes.find((candidate) => candidate.id === object.id);
      return lane === undefined ? null : api.patch('/api/lanes/{id}', { path: { id: lane.id }, body: { translations }, version: lane.version });
    }
  }
}

/**
 * Writes the languages changed: a text is a manual translation, an empty text deletes it (A-2.14-04). The reply carries the
 * map, applied by the editor; gives whether it is saved, and the refusal of a note, said in its dialog (the editor
 * notifies the others).
 */
export async function translateObject(editor: MapEditor, object: TranslatedObject, changes: Record<string, string>): Promise<{ readonly saved: boolean; readonly refusal: string | null }> {
  if (object.kind === 'note') {
    const refusal = await translateNote(editor, object.id, changes);
    return { saved: refusal === null, refusal };
  }
  const { kind, id } = object;
  return { saved: (await editor.write((map) => writeOf(map, { kind, id }, changes))) !== null, refusal: null };
}
