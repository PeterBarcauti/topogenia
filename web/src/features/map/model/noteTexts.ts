// noteTexts.ts
// The texts of a workshop note and the name of its object, in the language the map is shown in (3.6, lot 13, task 13.26).

import type { TFunction } from 'i18next';
import type { Schema } from '../../../api/client.ts';
import { facts } from '../../../shared/i18n/assembly.ts';
import { localizedName } from '../../../shared/i18n/localizedName.ts';
import { shownText, type ShownText } from '../../../shared/i18n/shownText.ts';
import type { MapNote, NoteAnchor } from './notes.ts';

/** The text of a note as it shows in a language: its translation, or as it was written, marked. */
export function noteShown(note: MapNote, language: string): ShownText {
  const text = note.translations[language];
  return shownText(note.text, note.source_language, text === undefined ? null : { text, stale: note.stale.includes(language) }, language);
}

const stepName = (step: Schema<'StepView'> | undefined, language: string, t: TFunction): string => (step === undefined ? ''
  : facts([step.code, localizedName({ name: step.label, source_language: step.source_language, name_translations: step.translations }, language)], t));

/** The name of a step or a flow a note hangs on, or of the whole map: the code and the label of a step, the two codes of a flow. */
export function anchorName(map: Schema<'MapView'>, anchor: NoteAnchor, language: string, t: TFunction): string {
  const stepOf = (id: string | undefined) => map.steps.find((step) => step.id === id);
  if (anchor.kind === 'step') return stepName(stepOf(anchor.id), language, t);
  if (anchor.kind === 'map') return t('notes.on_map');
  const flow = map.flows.find((candidate) => candidate.id === anchor.id);
  return t('notes.on_flow', { source: stepOf(flow?.source_step_id)?.code ?? '', target: stepOf(flow?.target_step_id)?.code ?? '' });
}
