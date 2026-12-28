// notesSheet.test.ts
// The notes of the workshop in the workbook and in Markdown (lot 13, 13.28): the notes of the map first, those of the steps in the reading order, then those of the flows, each beside what it is on, in the language shown or as it was written; never whether it is to check; nothing for a map without a note, nor for an empty one.

import { i18next } from '../../../shared/i18n/i18n.ts';
import frTexts from '../../../shared/i18n/fragments/36-lot13-t28.fr.json';
import { flowOf, laneOf, MAP_ID, mapOf, stepOf } from '../../../test/maps.ts';
import { MARKS, noteOf, TRANSLATED_MAP } from '../../../test/translatedProject.ts';
import { noteLines } from './markdown.ts';
import { notesSheet } from './notesSheet.ts';

const t = i18next.getFixedT('fr');

beforeAll(async () => {
  await i18next.changeLanguage('fr');
  i18next.addResourceBundle('fr', 'translation', frTexts, true, false);
});

describe('the sheet « Notes » of the workbook', () => {
  it('writes each note beside its step or its flow, in the language shown or as it was written', () => {
    const sheet = notesSheet(TRANSLATED_MAP, 'ja', t);
    expect([sheet?.name, sheet?.headers]).toEqual(['Notes', ['Code', 'Étape', 'Vers', 'Note']]);
    expect(sheet?.rows).toEqual([
      ['', '', '', '壁の記録'],
      ['PAI-E001', '勤務時間を入力する', '', '長すぎる'],
      ['PAI-E001', '勤務時間を入力する', 'PAI-E002', 'Papier perdu'],
    ]);
    expect(sheet?.widths).toHaveLength(4);
    expect(notesSheet(TRANSLATED_MAP, 'fr', t)?.rows.map((row) => row[3])).toEqual(['Relevé au tableau', 'Trop long', 'Papier perdu']);
  });

  it('never writes the mark of a note nor of a translation', () => {
    const written = JSON.stringify([notesSheet(TRANSLATED_MAP, 'ja', t), noteLines(TRANSLATED_MAP, 'ja', t)]);
    for (const mark of MARKS) expect(written).not.toContain(mark);
  });

  it('keeps the order of the map: its own notes by their rank, the steps as they are read, two notes of a step by their rank', () => {
    const map = mapOf({
      lanes: [laneOf('l1', 0), laneOf('l2', 1)], steps: [stepOf('late', 'l2', 1, { code: 'E2' }), stepOf('first', 'l1', 0, { code: 'E1' })], flows: [flowOf('f', 'first', 'late')],
      notes: [
        noteOf('1', 'flow', null, { flow_id: 'f' }), noteOf('2', 'late', null, { step_id: 'late' }), noteOf('3', 'second', null, { step_id: 'first' }, { sort_order: 2 }),
        noteOf('4', 'first', null, { step_id: 'first' }, { sort_order: 1 }), noteOf('5', 'map b', null, { map_id: MAP_ID }, { sort_order: 2 }), noteOf('6', 'map a', null, { map_id: MAP_ID }, { sort_order: 1 }),
      ],
    });
    expect(notesSheet(map, 'fr', t)?.rows.map((row) => row[3])).toEqual(['map a', 'map b', 'first', 'second', 'late', 'flow']);
  });

  it('is not made for a map without a note, nor for blank notes', () => {
    expect(notesSheet(mapOf(), 'fr', t)).toBeNull();
    expect(notesSheet(mapOf({ notes: [noteOf('1', '  ', null, { map_id: MAP_ID })] }), 'fr', t)).toBeNull();
    expect(noteLines(mapOf(), 'fr', t)).toEqual([]);
  });
});

describe('the notes in Markdown', () => {
  it('are a list under their title, each beside what it is on, their signs escaped', () => {
    const map = mapOf({
      lanes: [laneOf('l1', 0)], steps: [stepOf('a', 'l1', 0, { code: 'E1', label: 'Saisir' }), stepOf('b', 'l1', 1, { code: 'E2' })], flows: [flowOf('f', 'a', 'b')],
      notes: [
        noteOf('1', 'a | b\n<script>x</script>', null, { map_id: MAP_ID }), noteOf('2', '# titre', null, { step_id: 'a' }), noteOf('3', 'ملاحظة', null, { flow_id: 'f' }),
      ],
    });
    expect(noteLines(map, 'fr', t)).toEqual(['', '## Notes', '', '- a \\| b \\<script>x\\</script>', '- E1 Saisir : # titre', '- Flèche de E1 vers E2 : ملاحظة']);
  });

  it('of the map stay texts too, whatever sign they start with', () => {
    const notes = ['# titre', '- point', '1. un', '> dit', '---'].map((text, index) => noteOf(String(index), text, null, { map_id: MAP_ID }, { sort_order: index }));
    expect(noteLines(mapOf({ notes }), 'fr', t).slice(3)).toEqual(['- \\# titre', '- \\- point', '- 1\\. un', '- \\> dit', '- \\---']);
  });
});
