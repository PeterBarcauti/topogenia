// tableLanes.test.ts
// The lanes of a letter read from a table in any writing (task 2.22): a workbook exported in Japanese read back, a lane named with a Western comma included; a cell cut at the comma of its writing, a Western comma then kept in a name; a column RACI of the language chosen cut the same; a cell without another comma as the 3.5 cut it; the three limits that stay, each named.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import Ajv2020 from 'ajv/dist/2020.js';
import { workbookSheets } from '../../map/export/workbook.ts';
import { i18next, loadLanguage, type Translate } from '../../../shared/i18n/i18n.ts';
import { flowOf, laneOf, mapOf, stepOf } from '../../../test/maps.ts';
import { tableToPmap } from './tableImport.ts';

const t: Translate = (key, options) => i18next.t(key, options);
const schema = join(import.meta.dirname, '..', '..', '..', '..', '..', 'schemas', 'pmap-1.2.schema.json');
const validate12 = new Ajv2020({ allErrors: true, strictTypes: false }).compile(JSON.parse(readFileSync(schema, 'utf8')) as object);

interface Pmap {
  readonly map: {
    readonly lanes: readonly { id: string; name: string }[];
    readonly steps: readonly { id: string; lane: string; label: string; raci?: Record<string, string> }[];
    readonly flows: readonly { source: string; target: string; label?: string }[];
  };
  readonly uncertainties?: readonly string[];
}

/** The table read as a .pmap, checked against the published schema 1.2. */
function open(rows: readonly (readonly string[])[]): Pmap {
  const file = JSON.parse(tableToPmap([{ name: 'Feuil1', rows }], 'Achats', t)) as Pmap;
  expect(validate12(file), JSON.stringify(validate12.errors)).toBe(true);
  return file;
}

const label = (file: Pmap, id: string) => file.map.steps.find((step) => step.id === id)?.label;
const flowsOf = (file: Pmap) => file.map.flows.map((flow) => `${label(file, flow.source) ?? ''}>${label(file, flow.target) ?? ''}`);

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

describe('the lanes of a letter in a table of any writing (task 2.22)', () => {
  it('gives back the lanes of a workbook exported in Japanese, a lane named with a Western comma included (task 2.22)', async () => {
    await loadLanguage('ja');
    await i18next.changeLanguage('ja');
    const map = mapOf({
      lanes: [laneOf('l1', 0, { name: '図書係' }), laneOf('l2', 1, { name: '貸出, 返却係' }), laneOf('l3', 2, { name: '事務局' }), laneOf('l4', 3, { name: '館長' })],
      steps: [
        stepOf('s1', 'l1', 0, { type: 'start', label: '利用申込を受領' }), stepOf('s2', 'l1', 1, { label: '蔵書を確認' }),
        stepOf('s3', 'l2', 2, { label: '図書を貸出' }), stepOf('s4', 'l3', 3, { type: 'end', label: '貸出記録を保管' }),
      ],
      flows: [flowOf('f1', 's1', 's2'), flowOf('f2', 's2', 's3'), flowOf('f3', 's3', 's4')],
      raci: [
        { step_id: 's2', lane_id: 'l4', role: 'A' }, { step_id: 's2', lane_id: 'l2', role: 'C' }, { step_id: 's2', lane_id: 'l3', role: 'C' },
        { step_id: 's3', lane_id: 'l1', role: 'I' }, { step_id: 's3', lane_id: 'l3', role: 'I' },
      ],
    });
    const sheets = workbookSheets(map, 'ja', t).map((sheet) => ({ name: sheet.name, rows: [sheet.headers, ...sheet.rows.map((row) => row.map(String))] }));
    const steps = sheets[0]?.rows ?? [];
    const column = (header: string) => steps.slice(1).map((row) => row[steps[0]?.indexOf(header) ?? -1]);
    expect([column('相談先'), column('報告先')]).toEqual([['', '貸出, 返却係、事務局', '', ''], ['', '', '図書係、事務局', '']]);
    const file = JSON.parse(tableToPmap(sheets, '図書貸出', t)) as Pmap;
    expect(validate12(file), JSON.stringify(validate12.errors)).toBe(true);
    const id = (name: string) => file.map.lanes.find((lane) => lane.name === name)?.id ?? '';
    expect(file.map.lanes.map((lane) => lane.name)).toEqual(['図書係', '館長', '貸出, 返却係', '事務局']);
    const raciOf = (label: string) => file.map.steps.find((step) => step.label === label)?.raci;
    expect(raciOf('蔵書を確認')).toEqual({ [id('館長')]: 'A', [id('貸出, 返却係')]: 'C', [id('事務局')]: 'C' });
    expect(raciOf('図書を貸出')).toEqual({ [id('図書係')]: 'I', [id('事務局')]: 'I' });
  });

  it('cuts the lanes of a cell at the comma of its writing, a Western comma then kept in a name; a cell without one as the 3.5 cut it', () => {
    const file = open([
      ['Code', 'Étape', 'Couloir', 'C', 'Suivantes'],
      ['1', 'Saisir', 'L1', 'L2，L3', '2'], ['2', 'Vérifier', 'L2', 'L1،L3', ''], ['3', 'Viser', 'L3', 'L1；Prêt, retour', ''], ['4', 'Classer', 'L1', 'Prêt, retour', ''],
    ]);
    const id = (name: string) => file.map.lanes.find((lane) => lane.name === name)?.id ?? '';
    expect(file.map.steps.map((step) => step.raci)).toEqual([
      { [id('L2')]: 'C', [id('L3')]: 'C' }, { [id('L1')]: 'C', [id('L3')]: 'C' }, { [id('L1')]: 'C', [id('Prêt, retour')]: 'C' }, { [id('Prêt')]: 'C', [id('retour')]: 'C' },
    ]);
    expect(flowsOf(file)).toEqual(['Saisir>Vérifier']);
  });

  it('reads a column RACI of the language chosen with the same cut: « C：貸出, 返却係、事務局；I：館長 »; a Western one as the 3.5 read it', async () => {
    await loadLanguage('ja');
    const rows = [['Code', 'Step', 'Lane', 'RACI'], ['1', '蔵書を確認', '図書係', 'C：貸出, 返却係、事務局；I：館長'], ['2', '図書を貸出', '事務局', 'A : Direction ; C : Accueil, Gestion']];
    const file = JSON.parse(tableToPmap([{ name: 'Feuil1', rows }], '図書貸出', t, 'ASCI', { interface: 'fr', chosen: 'ja' })) as Pmap;
    const id = (name: string) => file.map.lanes.find((lane) => lane.name === name)?.id ?? '';
    expect(file.map.steps.map((step) => step.raci)).toEqual([
      { [id('貸出, 返却係')]: 'C', [id('事務局')]: 'C', [id('館長')]: 'I' }, { [id('Direction')]: 'A', [id('Accueil')]: 'C', [id('Gestion')]: 'C' },
    ]);
    expect(file.uncertainties ?? []).toEqual([]);
  });

  it('the first limit that stays: a lane named with a Western comma, alone in its cell, is read as two lanes, as in French and in English', () => {
    const file = open([['Code', 'Étape', 'Couloir', 'C'], ['1', 'Saisir', 'L1', '貸出, 返却係']]);
    expect(file.map.lanes.map((lane) => lane.name)).toEqual(['L1', '貸出', '返却係']);
  });
  it('the second limit that stays: three names between both commas are read as two lanes, the Western comma kept in the first', () => {
    const file = open([['Code', 'Étape', 'Couloir', 'C'], ['1', 'Saisir', 'L1', '図書係, 事務局、館長']]);
    expect(file.map.lanes.map((lane) => lane.name)).toEqual(['L1', '図書係, 事務局', '館長']);
  });

  it('the third limit that stays (r2): the same names in the other order are read as two lanes, the Western comma kept in the second', () => {
    const file = open([['Code', 'Étape', 'Couloir', 'C'], ['1', 'Saisir', 'L1', '図書係、事務局, 館長']]);
    expect(file.map.lanes.map((lane) => lane.name)).toEqual(['L1', '図書係', '事務局, 館長']);
  });
});
