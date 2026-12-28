// notesSheet.ts
// The notes of the workshop in the files of a map (lot 13, 13.28): read in one order for the sheet « Notes » of the workbook and the list of the Markdown; the notes of the map first, those of the steps as they are read, then those of the flows, each beside what it is on, its text in the language shown or as it was written; never whether it is to check. Pure: no request, no store.

import type { Schema } from '../../../api/client.ts';
import type { Translate } from '../../../shared/i18n/i18n.ts';
import { stepLabel } from '../model/mapLayout.ts';
import { laneRanks, readingOrder } from '../model/readingOrder.ts';
import { writtenText } from './translatedTexts.ts';
import type { Sheet } from './workbook.ts';

type MapView = Schema<'MapView'>;

/** A note with what it is on: the code and the label of its step, or of the step its flow leaves and the code of the one it goes to; nothing for a note of the map. */
export interface PlacedNote {
  readonly code: string;
  readonly step: string;
  readonly to: string;
  readonly text: string;
}

/** The notes of a map in their order, their texts in the language shown or as they were written; a blank one left out. */
export function placedNotes(map: MapView, language: string): PlacedNote[] {
  const notes = [...(map.notes ?? [])].sort((first, second) => first.sort_order - second.sort_order).flatMap((note) => {
    const text = writtenText(note.text, note.translations, note.source_language, language).text.trim();
    return text === '' ? [] : [{ note, text }];
  });
  const steps = [...map.steps].sort(readingOrder(laneRanks(map.lanes)));
  const targets = new Map(steps.map((step) => [step.id, step.code]));
  const onMap = notes.filter(({ note }) => note.step_id === null && note.flow_id === null).map(({ text }) => ({ code: '', step: '', to: '', text }));
  const onSteps = steps.flatMap((step) => notes.filter(({ note }) => note.step_id === step.id).map(({ text }) => ({ code: step.code, step: stepLabel(step, language), to: '', text })));
  const onFlows = steps.flatMap((step) => map.flows.filter((flow) => flow.source_step_id === step.id).flatMap((flow) =>
    notes.filter(({ note }) => note.flow_id === flow.id).map(({ text }) => ({ code: step.code, step: stepLabel(step, language), to: targets.get(flow.target_step_id) ?? '', text }))));
  return [...onMap, ...onSteps, ...onFlows];
}

/** « Notes »: the code and the step, the step a flow goes to, the note; null for a map without a note, so that the workbook has no empty sheet. */
export function notesSheet(map: MapView, language: string, t: Translate): Sheet | null {
  const notes = placedNotes(map, language);
  if (notes.length === 0) return null;
  return {
    name: t('export.sheet_notes'),
    headers: [t('raci.column_code'), t('raci.column_step'), t('export.to'), t('search.kinds.note')],
    rows: notes.map((note) => [note.code, note.step, note.to, note.text]),
    widths: [12, 36, 12, 60],
  };
}
