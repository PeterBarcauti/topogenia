// readingOrder.test.ts
// The reading order of the workbook of the translations: each comment of presentation right after what it comments, its step with its sheet, its operations, its documents, its pain points and its notes, or its flow with its notes; the same place when the list holds a part of the project only (lot 13, cadrage 6.2).

import type { Schema } from '../../../api/client.ts';
import { detailedTexts, everyText, idOf, SECOND_STEP, textOf } from '../../../test/detailedTranslations.ts';
import { FLOW, flowCommentOf, STEP } from '../../../test/translations.ts';
import { rowsInOrder } from './readingOrder.ts';

type Text = Schema<'TranslatableText'>;

/** The rows as short names: the type, its field, and the code of a comment. */
const names = (list: Schema<'TranslationList'>, whole = list) => rowsInOrder(list, whole).map((row) => (row.field === null ? `${row.type} ${row.code}` : `${row.type}.${row.field} ${row.code}`));

const ORDER = [
  'project.name VIS', 'project.description VIS', 'lane.name VIS-C01',
  'step.label VIS-E001', 'sheet.actor VIS-E001', 'sheet.purpose VIS-E001', 'sheet.free_text VIS-E001', 'operation.text VIS-E001 #1', 'document.name VIS-E001',
  'pain_point.description VIS-I01', 'pain_point.action VIS-I01', 'note.text VIS-E001', 'presentation_comment VIS-E001',
  'step.label VIS-E002', 'presentation_comment VIS-E002',
  'flow.label VIS-E001 > VIS-E002', 'note.text VIS-E001 > VIS-E002', 'flow_presentation_comment VIS-E001 > VIS-E002',
  'summary.label VIS', 'pain_point.description VIS-I02', 'note.text VIS', 'tool.name ',
];

/** The texts of the project but those of some places, as a scope that leaves some out gives them. */
const without = (...left: readonly number[]) => detailedTexts('missing', everyText().filter((_, index) => !left.includes(index)));

describe('the comments of presentation at their place (cadrage 6.2)', () => {
  it('the comment of a step after its label, its sheet, its operations, its documents, its pain points and its notes; the one of a flow after its label and its notes', () => {
    expect(names(detailedTexts())).toEqual(ORDER);
  });

  it('a list that lacks the label of a step, or all its texts, keeps its comment at its place, read in the whole project', () => {
    const left = (index: number) => ORDER[index] ?? '';
    // Without the label of the first step nor its note, without the second step at all, without the flow nor its note.
    const kept = ORDER.filter((name) => ![left(3), left(11), left(13), left(15), left(16)].includes(name));
    expect(names(without(3, 11, 12, 13, 14), detailedTexts())).toEqual(kept);
  });

  it('a flow without a label nor a note, absent from the texts: its comment is where the flow is read, by its source then its target', () => {
    const steps: readonly Text[] = [1, 2, 3].map((rank) => textOf('step', idOf(20 + rank), 'label', `VIS-E00${String(rank)}`, 'Visites / Commercial', `Étape ${String(rank)}`));
    const flow = (rank: number, code: string) => textOf('flow', idOf(30 + rank), 'label', code, `Étape > ${String(rank)}`, 'oui');
    const comments = (...codes: readonly string[]) => codes.map((code, index) => ({ ...flowCommentOf(), flow_id: idOf(40 + index), code }));
    const list = (flows: readonly Text[], ...codes: readonly string[]) =>
      ({ ...detailedTexts('all', [...steps, ...flows, textOf('summary', idOf(50), 'label', 'VIS', 'Visites', 'Fin.')]), comments: [], flow_comments: comments(...codes) });
    expect(names(list([flow(1, 'VIS-E001 > VIS-E002'), flow(2, 'VIS-E002 > VIS-E003')], 'VIS-E001 > VIS-E003', 'VIS-E003 > VIS-E001')).slice(3)).toEqual([
      'flow.label VIS-E001 > VIS-E002', 'flow_presentation_comment VIS-E001 > VIS-E003', 'flow.label VIS-E002 > VIS-E003', 'flow_presentation_comment VIS-E003 > VIS-E001', 'summary.label VIS',
    ]);
    // Before the first labelled flow, and without any: after the last step, before the summary of the map.
    expect(names(list([flow(2, 'VIS-E002 > VIS-E003')], 'VIS-E001 > VIS-E002')).slice(3)).toEqual(['flow_presentation_comment VIS-E001 > VIS-E002', 'flow.label VIS-E002 > VIS-E003', 'summary.label VIS']);
    expect(names(list([], 'VIS-E001 > VIS-E002')).slice(2)).toEqual(['step.label VIS-E003', 'flow_presentation_comment VIS-E001 > VIS-E002', 'summary.label VIS']);
  });

  it('the pain points and the notes of the map, right after the last step, are not taken for its own', () => {
    const texts = everyText().filter((text) => text.type !== 'flow' && text.type !== 'summary' && text.code !== 'VIS-E001 > VIS-E002');
    const list = { ...detailedTexts('all', texts), flow_comments: [] };
    expect(names(list).slice(-5)).toEqual(['step.label VIS-E002', 'presentation_comment VIS-E002', 'pain_point.description VIS-I02', 'note.text VIS', 'tool.name ']);
  });

  it('comments alone keep the order of the host, those of the steps then those of the flows; a text or a comment added since the reading of the whole project is kept', () => {
    const alone = { ...detailedTexts('missing', []) };
    expect(rowsInOrder(alone, alone).map((row) => row.id)).toEqual([STEP, SECOND_STEP, FLOW]);
    const added = textOf('step', idOf(60), 'label', 'VIS-E003', 'Visites / Commercial', 'Ajoutée');
    const list = detailedTexts('missing', [...everyText().slice(0, 13), added, ...everyText().slice(13)]);
    const later = { ...list, comments: [...(list.comments ?? []), { ...(list.comments ?? [])[0], step_id: idOf(61), code: 'VIS-E004' }] } as Schema<'TranslationList'>;
    const rows = names(later, detailedTexts());
    expect(rows).toHaveLength(ORDER.length + 2);
    expect(rows.slice(13, 17)).toEqual(['step.label VIS-E002', 'step.label VIS-E003', 'presentation_comment VIS-E002', 'presentation_comment VIS-E004']);
  });
});
