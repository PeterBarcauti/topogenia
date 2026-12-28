// tableNext.test.ts
// The cells of the structure of a table opened in the layers of its languages (plan III.C, C2): the next steps in three searches, the labelled outputs, the column of labels in two times, a next set aside always said, the lane missing, a combined cell of roles, the sheet of links.

import { i18next, loadLanguage, type Translate } from '../../../shared/i18n/i18n.ts';
import { tableToPmap } from './tableImport.ts';
import type { TableSheet } from './tableRead.ts';

interface Pmap {
  readonly map: {
    readonly lanes: readonly { readonly id: string; readonly name: string }[];
    readonly steps: readonly { readonly id: string; readonly label: string; readonly raci?: Readonly<Record<string, string>> }[];
    readonly flows: readonly { readonly source: string; readonly target: string; readonly label?: string }[];
  };
  readonly uncertainties?: readonly string[];
}
type Rows = readonly (readonly string[])[];

const translates = new Map<string, Translate>();
beforeAll(async () => {
  for (const language of ['fr', 'en', 'ja']) {
    await loadLanguage(language);
    translates.set(language, (key, options) => i18next.getFixedT(language)(key, options));
  }
}, 60_000);

const t = (language: string): Translate => translates.get(language) as Translate;
/** Sheets read by the path of the application, the interface alone given; or as the 3.5 read them. */
const readSheets = (sheets: readonly TableSheet[], language = 'fr') => JSON.parse(tableToPmap(sheets, 'Essai', t(language), 'ASCI', { interface: language })) as Pmap;
const readSheets35 = (sheets: readonly TableSheet[], language = 'fr') => JSON.parse(tableToPmap(sheets, 'Essai', t(language))) as Pmap;
const read = (rows: Rows, language = 'fr') => readSheets([{ name: 'Feuil1', rows }], language);
const read35 = (rows: Rows, language = 'fr') => readSheets35([{ name: 'Feuil1', rows }], language);
/** The arrows of a file, each « source>target:label » by the labels of its steps. */
function arrows(file: Pmap): string[] {
  const label = (id: string) => file.map.steps.find((step) => step.id === id)?.label ?? id;
  return file.map.flows.map((flow) => `${label(flow.source)}>${label(flow.target)}${flow.label === undefined ? '' : `:${flow.label}`}`);
}
const unknownNext = (row: number, key: string) => t('fr')('files.table.unknown_next', { row, key });
/** A table of a first step whose next cell and label are given, and of the steps it may reach, each its identifier and its label. */
const nextTable = (cell: string, label: string, ...steps: readonly (readonly [string, string])[]): Rows =>
  [['ID', 'Étape', 'Suivant', 'Condition'], ['1', 'a', cell, label], ...steps.map(([id, text]) => [id, text, '', ''])];

describe('the next steps found in three searches (plan 1140)', () => {
  it('the next steps written by their name are all linked, with and without a column of identifiers; a name two steps carry keeps its point', () => {
    const named = [['ID', 'Étape', 'Suivant'], ['1', 'Saisir', 'Valider'], ['2', 'Valider', 'Classer'], ['3', 'Classer', '']];
    expect([arrows(read(named)), read(named).uncertainties, read35(named).uncertainties?.length]).toEqual([['Saisir>Valider', 'Valider>Classer'], undefined, 2]);
    expect(arrows(read([['Étape', 'Couloir', 'Suivant'], ['Saisir', 'L1', 'Valider'], ['Valider', 'L1', 'Classer'], ['Classer', 'L1', '']]))).toEqual(['Saisir>Valider', 'Valider>Classer']);
    const twice = read([['ID', 'Étape', 'Suivant'], ['1', 'Saisir', 'Valider'], ['2', 'Valider', ''], ['3', 'Valider', '']]);
    expect([arrows(twice), twice.uncertainties]).toEqual([[], [unknownNext(2, 'Valider')]]);
  });

  it('２ finds 2; ２ written on both sides stays linked; 2 and ２ stay two steps, and ２ goes to ２ when the table has both', () => {
    expect(arrows(read(nextTable('２', '', ['2', 'b'])))).toEqual(['a>b']);
    expect(arrows(read([['ID', 'Étape', 'Suivant'], ['１', 'a', '２'], ['２', 'b', '']]))).toEqual(['a>b']);
    const both = read(nextTable('２', '', ['２', 'b'], ['2', 'c']));
    expect([arrows(both), both.map.steps.length]).toEqual([['a>b'], 3]);
  });

  it('next steps separated by 、 or ， are all read: ２，３ and 2；3 give two arrows, and 2, a line end, 3 two arrows, never the step 23', () => {
    for (const cell of ['2、3', '２，３', '2；3', '2，3', '2\n3']) expect([cell, arrows(read(nextTable(cell, '', ['2', 'b'], ['3', 'c'], ['23', 'd'])))]).toEqual([cell, ['a>b', 'a>c']]);
  });

  it('the step 1，2 stays reached by 1，2 with its label; 書類確認、押印 and １５分確認 find the steps of these labels', () => {
    const ids = nextTable('1，2', 'Oui', ['1，2', 'b'], ['1', 'c'], ['2', 'd']);
    expect([arrows(read(ids)), arrows(read35(ids))]).toEqual([['a>b:Oui'], ['a>b:Oui']]);
    const labels = [['ID', 'Étape', 'Suivant'], ['1', '書類確認、押印', ''], ['2', '開始', '書類確認、押印'], ['3', '１５分確認', ''], ['4', '確認', '１５分確認']];
    expect(arrows(read(labels))).toEqual(['開始>書類確認、押印', '確認>１５分確認']);
  });

  it('a next naming the label of a row set aside as a duplicate keeps its point; an empty end of a links sheet is never searched', () => {
    const file = read([['ID', 'Étape', 'Suivant'], ['1', 'a', 'x'], ['2', 'b', ''], ['2', 'x', '']]);
    expect([arrows(file), file.uncertainties]).toEqual([[], [t('fr')('files.table.duplicate', { row: 4, key: '2' }), unknownNext(2, 'x')]]);
    const sheets = [{ name: 'Étapes', rows: [['ID', 'Étape'], ['1', 'a'], ['2', '']] }, { name: 'Liens', rows: [['De', 'Vers'], ['1', ''], ['', '2']] }];
    expect(readSheets(sheets)).toEqual(readSheets35(sheets));
  });
});

describe('the labelled outputs of a next cell (plan 1140)', () => {
  it('the labelled outputs of the inventories give their arrows with their label, without point', () => {
    const cases: readonly (readonly [string, readonly [string, string], readonly [string, string], readonly string[]])[] = [
      ['異常なし：5、異常あり：6', ['5', 'b'], ['6', 'c'], ['a>b:異常なし', 'a>c:異常あり']],
      ['可：会員証発行，否：差戻し', ['2', '会員証発行'], ['3', '差戻し'], ['a>会員証発行:可', 'a>差戻し:否']],
      ['OK：A5、NG：A6', ['A5', 'b'], ['A6', 'c'], ['a>b:OK', 'a>c:NG']],
      ['有：袋詰、無：購入', ['2', '袋詰'], ['3', '購入'], ['a>袋詰:有', 'a>購入:無']],
      ['Oui : 3, Non : 4', ['3', 'b'], ['4', 'c'], ['a>b:Oui', 'a>c:Non']],
    ];
    for (const [cell, first, second, expected] of cases) {
      const file = read(nextTable(cell, '', first, second));
      expect([cell, arrows(file), file.uncertainties]).toEqual([cell, expected, undefined]);
      expect(read35(nextTable(cell, '', first, second)).map.flows).toEqual([]);
    }
  });

  it('10:30, 1:2, an address, a label with a colon two steps carry, and 確認：一次 when 確認 is a step keep their point', () => {
    for (const cell of ['10:30', '1:2', 'https://localhost/3', 'Note：3', '確認：一次']) {
      const file = read(nextTable(cell, '', ['2', '確認'], ['3', '一次'], ['4', 'Note：3'], ['5', 'Note：3']));
      expect([cell, arrows(file), file.uncertainties]).toEqual([cell, [], [unknownNext(2, cell)]]);
    }
  });

  it('Oui : 3 takes the label Oui equal to a column Oui, keeps its point beside another; Ａ５：再検査 keeps its point when A5 is a step; ＯＫ：A5 keeps ＯＫ', () => {
    expect([arrows(read(nextTable('Oui : 3', 'Oui', ['3', 'b']))), read(nextTable('Oui : 3', 'Oui', ['3', 'b'])).uncertainties]).toEqual([['a>b:Oui'], undefined]);
    const other = read(nextTable('Oui : 3', 'Non', ['3', 'b']));
    expect([arrows(other), other.uncertainties]).toEqual([[], [unknownNext(2, 'Oui : 3')]]);
    const width = read(nextTable('Ａ５：再検査', '', ['A5', 'b'], ['6', '再検査']));
    expect([arrows(width), width.uncertainties]).toEqual([[], [unknownNext(2, 'Ａ５：再検査')]]);
    expect(arrows(read(nextTable('ＯＫ：A5', '', ['A5', 'b'])))).toEqual(['a>b:ＯＫ']);
  });
});

describe('the column of labels shared in two times (plan 1145)', () => {
  const steps = [['5', 'b'], ['6', 'c'], ['7', 'd']] as const;
  const labelParts = () => t('fr')('files.table.label_parts', { row: 2 });

  it('5、6 with 異常なし、異常あり gives two arrows, each its own; 5,6 with 可、否 puts 可、否 on the first as in 3.5', () => {
    expect([arrows(read(nextTable('5、6', '異常なし、異常あり', ...steps))), read(nextTable('5、6', '異常なし、異常あり', ...steps)).uncertainties]).toEqual([['a>b:異常なし', 'a>c:異常あり'], undefined]);
    expect([arrows(read(nextTable('5,6', '可、否', ...steps))), arrows(read35(nextTable('5,6', '可、否', ...steps)))]).toEqual([['a>b:可、否', 'a>c'], ['a>b:可、否', 'a>c']]);
    expect(arrows(read(nextTable('5、6', '、異常あり', ...steps)))).toEqual(['a>b', 'a>c:異常あり']);
  });

  it('5、6, 7 with x, y keeps y on 7; 6、5, 5 with x、z, y keeps y on 5; 5、6 with the single label 異常あり says it', () => {
    const mixed = read(nextTable('5、6, 7', 'x, y', ...steps));
    expect([arrows(mixed), mixed.uncertainties]).toEqual([['a>d:y', 'a>b:x', 'a>c'], [labelParts()]]);
    expect(arrows(read(nextTable('6、5, 5', 'x、z, y', ...steps)))).toEqual(['a>b:y', 'a>c:x']);
    const single = read(nextTable('5、6', '異常あり', ...steps));
    expect([arrows(single), single.uncertainties]).toEqual([['a>b:異常あり', 'a>c'], [labelParts()]]);
  });

  it('2\\r\\n5、6\\r\\n7、8 with x\\r\\n可、否\\r\\n良、不良 puts no label on 5 to 8 and says it', () => {
    const file = read(nextTable('2\r\n5、6\r\n7、8', 'x\r\n可、否\r\n良、不良', ['2', 'b'], ['5', 'c'], ['6', 'd'], ['7', 'e'], ['8', 'f']));
    expect([arrows(file), file.uncertainties]).toEqual([['a>b:x', 'a>c', 'a>d', 'a>e', 'a>f'], [labelParts()]]);
  });
});

describe('a next set aside always leaves its uncertainty (chief of orchestra, 2.14)', () => {
  const numbered = (next: string): Rows => [['No.', 'Étape', 'Couloir', 'Suivant'], ['3', 'Saisir', 'Équipe', next], ['2', 'Valider', 'Équipe', '']];

  it('No. | Étape | Couloir | Suivant whose step 3 cites 3: no arrow, and the point of the 3.5 kept', () => {
    const before = read35(numbered('3'));
    expect(before.uncertainties).toEqual([unknownNext(2, '3')]);
    const file = read(numbered('3'));
    expect([arrows(file), file.uncertainties]).toEqual([[], before.uncertainties]);
    const own = [['ID', 'Étape', 'Suivant'], ['3', 'Saisir', '3'], ['2', 'Valider', '']];
    expect([read(own), read(own).uncertainties]).toEqual([read35(own), undefined]);
  });

  it('the column of numbers finds a next only by the value the cell cites: 2 reaches Valider, 5 and 1 reach nothing and are said', () => {
    expect(arrows(read(numbered('2')))).toEqual(['Saisir>Valider']);
    for (const next of ['5', '1']) {
      const file = read(numbered(next));
      expect([next, arrows(file), file.uncertainties]).toEqual([next, [], [unknownNext(2, next)]]);
    }
  });
});

describe('a lane missing and a combined cell of roles (plan 1137-1141)', () => {
  it('a CSV whose lane is written on the first of three rows only says it once, with the first row in cause', () => {
    const lane = t('fr')('files.table.default_lane');
    const rows = [['ID', 'Étape', 'Couloir'], ['1', 'a', 'Équipe'], ['2', 'b', ''], ['3', 'c', '']];
    const file = read(rows);
    expect([file.map.lanes.map((each) => each.name), file.uncertainties]).toEqual([['Équipe', lane], [t('fr')('files.table.lane_missing', { row: 3, lane })]]);
    expect([read35(rows).uncertainties, read([['ID', 'Étape', 'Couloir'], ['1', 'a', ''], ['2', 'b', '']]).uncertainties]).toEqual([undefined, undefined]);
  });

  it('a combined cell of roles of full-width letters and separators keeps the name of its lane as written, full-width parentheses included', () => {
    const rows = [['ID', 'Étape', 'Couloir', 'RACI'], ['1', 'a', 'L1', 'Ａ：L1（D1）；Ｃ：L2、L3']];
    const file = read(rows);
    const lanes = Object.fromEntries(file.map.lanes.map((lane) => [lane.id, lane.name]));
    const roles = Object.entries(file.map.steps[0]?.raci ?? {}).map(([id, letter]) => `${letter} ${lanes[id] ?? id}`);
    expect([roles, file.uncertainties]).toEqual([['A L1（D1）', 'C L2', 'C L3'], undefined]);
    expect(read35(rows).uncertainties).toHaveLength(1);
  });
});

describe('the sheet of links (plan 1098, 1166)', () => {
  const steps = (rows: Rows): TableSheet => ({ name: 'Étapes', rows });

  it('From | To | Condition and De | Vers | Condition keep their labels', () => {
    const french = [steps([['ID', 'Étape'], ['1', 'a'], ['2', 'b']]), { name: 'Liens', rows: [['De', 'Vers', 'Condition'], ['1', '2', 'Oui']] }];
    expect([arrows(readSheets(french)), arrows(readSheets35(french))]).toEqual([['a>b:Oui'], ['a>b']]);
    const english = [steps([['ID', 'Step'], ['1', 'a'], ['2', 'b']]), { name: 'Links', rows: [['From', 'To', 'Condition'], ['1', '2', 'Yes']] }];
    expect(arrows(readSheets(english, 'en'))).toEqual(['a>b:Yes']);
  });

  it('a links sheet made by hand whose two ends are written by their name links all its arrows', () => {
    const sheets = [steps([['ID', 'Étape', 'Couloir'], ['1', '開始', 'L1'], ['2', '貸出受付', 'L1'], ['3', '書類確認', 'L2']]), { name: 'Liens', rows: [['De', 'Vers'], ['開始', '貸出受付'], ['2', '書類確認'], ['開始', '3']] }];
    expect([arrows(readSheets(sheets)), readSheets35(sheets).uncertainties?.length]).toEqual([['開始>貸出受付', '貸出受付>書類確認', '開始>書類確認'], 3]);
  });

  it('a workbook of two sheets whose links sheet is not found says so, and nothing when the second tab is empty', () => {
    const table = steps([['ID', 'Étape', 'Couloir'], ['1', 'a', 'L1'], ['2', 'b', 'L1']]);
    expect(readSheets([table, { name: 'Annexe', rows: [['Source', 'Cible'], ['1', '2']] }]).uncertainties).toEqual([t('fr')('files.table.no_links_sheet', { words: 'De | Vers' })]);
    expect(readSheets([table, { name: 'Feuil2', rows: [] }]).uncertainties).toBeUndefined();
    const english = steps([['ID', 'Step'], ['1', 'a'], ['2', 'b']]);
    expect(readSheets([english, { name: 'Links', rows: [['From', 'To'], ['1', '9']] }]).uncertainties).toEqual([t('fr')('files.table.links_sheet_unused', { sheet: 'Links' })]);
    expect(arrows(readSheets([english, { name: 'Links', rows: [['From', 'To', 'Label'], ['1', '2', 'Yes']] }]))).toEqual(['a>b:Yes']);
  });

  it('beside a Next column under a French interface: a sheet From | To alone or partial leaves its arrows, one that carries them all gives their labels', () => {
    const table = steps([['ID', 'Step', 'Next'], ['1', 'a', '2'], ['2', 'b', '3'], ['3', 'c', '']]);
    for (const links of [[['From', 'To']], [['From', 'To'], ['1', '2']], [['From', 'To', 'Label'], ['1', '2', 'Yes'], ['2', '3', ''], ['1', '3', '']]])
      expect(arrows(readSheets([table, { name: 'Links', rows: links }]))).toEqual(['a>b', 'b>c']);
    expect(arrows(readSheets([table, { name: 'Links', rows: [['From', 'To', 'Label'], ['1', '2', 'Yes'], ['2', '3', '']] }]))).toEqual(['a>b:Yes', 'b>c']);
    const planning = [steps([['ID', 'Étape', 'Suivant'], ['1', 'a', '2'], ['2', 'b', '']]), { name: 'Planning', rows: [['From', 'To', 'Task'], ['1', '2', 'x']] }];
    expect(readSheets(planning)).toEqual(readSheets35(planning));
  });

  it('a Japanese links sheet without a next column, opened under a French interface, keeps its arrows and labels despite a typo, said, and an end without To', () => {
    const ja = t('ja');
    const sheets = [
      steps([['ID', 'ステップ', '係名'], ['1', '開始', 'L1'], ['2', '貸出受付', 'L1'], ['3', '押印', 'L2']]),
      { name: 'Liens', rows: [[ja('export.from'), ja('export.to'), ja('export.label')], ['1', '2', '可'], ['2', '3', ''], ['2', '9', ''], ['3', '', '']] },
    ];
    const file = readSheets(sheets);
    expect([arrows(file), file.uncertainties]).toEqual([['開始>貸出受付:可', '貸出受付>押印'], [unknownNext(4, '9')]]);
  });
});
