// tableLanguage.test.ts
// The language of a table (plan III.C, C2): recognised by the words of each language alone, rules (1) to (5); the layers that keep every reading of the 3.5; the tie, the mixed table, the preselection and its point to check; the header row read; the names by default in the language chosen for the content.

import { BUNDLED_LANGUAGES, i18next, loadLanguage, type Translate } from '../../../shared/i18n/i18n.ts';
import { languageValue } from '../../../shared/i18n/languageData.ts';
import { sampleMap } from '../../../test/maps.ts';
import { workbookSheets as exportSheets } from '../../map/export/workbook.ts';
import { mermaidToPmap } from './mermaidImport.ts';
import { firstTable, labelsOf, NAMES, readHeader, words35 } from './tableHeaders.ts';
import { TableError, tableToPmap } from './tableImport.ts';
import { contentText, tableLanguageOf, type TableLanguages } from './tableLanguage.ts';
import type { TableSheet } from './tableRead.ts';

/** The order of the languages configured by default (ProductOptions.cs), never the alphabetical one. */
const CONFIGURED = ['cs', 'de', 'en', 'es', 'fr', 'it', 'hu', 'nl', 'pl', 'pt', 'ro', 'sv', 'tr', 'el', 'ru', 'uk', 'zh', 'ja'];

interface Pmap {
  readonly project: { readonly name: string };
  readonly map: { readonly lanes: readonly { name: string }[]; readonly steps: readonly { label: string; type?: string }[]; readonly flows: readonly unknown[] };
  readonly uncertainties?: readonly string[];
}

const translates = new Map<string, Translate>();
async function translateOf(language: string): Promise<Translate> {
  await loadLanguage(language);
  const t: Translate = (key, options) => i18next.getFixedT(language)(key, options);
  translates.set(language, t);
  return t;
}
const sheetOf = (rows: readonly (readonly string[])[]): TableSheet[] => [{ name: 'Feuil1', rows }];
const recognition = (rows: readonly (readonly string[])[], t: Translate, languages: TableLanguages) => tableLanguageOf(sheetOf(rows), t, { configured: CONFIGURED, ...languages }).recognition;
const read = (rows: readonly (readonly string[])[], t: Translate, languages?: TableLanguages, name = 'Achats') =>
  JSON.parse(tableToPmap(sheetOf(rows), name, t, 'ASCI', languages === undefined ? undefined : { configured: CONFIGURED, ...languages })) as Pmap;
/** The columns the 3.5 reads, and those the layers read: every role of the 3.5 kept at its column, on its row. */
function columnsOf(sheets: readonly TableSheet[], t: Translate, languages: TableLanguages) {
  const own = words35(labelsOf((key) => t(key)));
  const before = firstTable(sheets, (sheet, row) => readHeader(sheet, row, [own]));
  const after = tableLanguageOf(sheets, t, { configured: CONFIGURED, ...languages }).table;
  return { before, after, kept: before === null || (before.sheet === after?.sheet && before.row === after.row && [...before.columns].every(([role, column]) => after.columns.get(role) === column)) };
}

beforeAll(async () => {
  for (const language of BUNDLED_LANGUAGES) await translateOf(language);
}, 60_000);

afterAll(async () => {
  await i18next.changeLanguage('fr');
});

const t = (language: string): Translate => translates.get(language) as Translate;

describe('the language recognised by its own words (plan C2, rules 1 to 3)', () => {
  it('Code | Task | Actor | Next is recognised English under the Japanese, French and Dutch interfaces', () => {
    const rows = [['Code', 'Task', 'Actor', 'Next'], ['1', 'Receive', 'Desk', '2'], ['2', 'Check', 'Office', '']];
    for (const language of ['ja', 'fr', 'nl']) {
      expect([language, recognition(rows, t(language), { interface: language })]).toEqual([language, { recognised: 'en', preselected: 'en', check: false, mixed: false }]);
      const file = read(rows, t(language), { interface: language });
      expect([file.map.steps.length, file.map.lanes.map((lane) => lane.name), file.map.flows.length]).toEqual([2, ['Desk', 'Office'], 1]);
    }
    expect(recognition([['ID', 'Description', 'Task', 'Actor', 'Next'], ['1', 'a', 'b', 'c', '']], t('fr'), { interface: 'fr' }).recognised).toBe('en');
  });

  it('No. | 業務名 | 係名 is recognised Japanese under a French interface and read, which the 3.5 refuses', () => {
    const rows = [['No.', '業務名', '係名'], ['1', '貸出受付', 'L1'], ['2', '書類確認', 'L2'], ['3', '押印', 'L1']];
    expect(recognition(rows, t('fr'), { interface: 'fr' })).toEqual({ recognised: 'ja', preselected: 'ja', check: false, mixed: false });
    expect(() => read(rows, t('fr'))).toThrow(new TableError('files.table.no_header'));
    const file = read(rows, t('fr'), { interface: 'fr' });
    expect([file.map.steps.map((step) => step.label), file.map.lanes.map((lane) => lane.name)]).toEqual([['貸出受付', '書類確認', '押印'], ['L1', 'L2']]);
  });

  it('a Japanese inventory under a title, a date and an empty row, or under a cartouche ID | Description, is recognised Japanese and read from its headers', () => {
    const body = [['No.', '課名', '業務名', '係名'], ['1', 'D1', '貸出受付', 'L1'], ['2', 'D1', '書類確認', 'L2'], ['3', 'D1', '押印', 'L1']];
    const titled = [['X-7'], ['2026-04-01'], [], ...body];
    expect(recognition(titled, t('fr'), { interface: 'fr' }).recognised).toBe('ja');
    expect(read(titled, t('fr'), { interface: 'fr' }).map.steps.map((step) => step.label)).toEqual(['貸出受付', '書類確認', '押印']);
    const cartouche = [['ID', 'Description'], ['F-01', 'Inventaire'], [], ...body];
    expect(read(cartouche, t('fr')).map.steps).toHaveLength(5);
    expect(recognition(cartouche, t('fr'), { interface: 'fr' }).recognised).toBe('ja');
    const file = read(cartouche, t('fr'), { interface: 'fr' });
    expect([file.map.steps.map((step) => step.label), file.map.lanes.map((lane) => lane.name)]).toEqual([['貸出受付', '書類確認', '押印'], ['L1', 'L2']]);
  });

  it('a Chinese table typed by hand, 序号 | 步骤名称 | 类型 | 负责部门 | 下一步, is refused as in 3.5, never recognised Japanese', () => {
    const rows = [['序号', '步骤名称', '类型', '负责部门', '下一步'], ['1', '保留', '步骤', 'D1', '2'], ['2', '判断', '判断', 'D2', '']];
    for (const language of ['fr', 'ja', 'zh']) {
      expect(() => read(rows, t(language))).toThrow(new TableError('files.table.no_header'));
      expect(() => read(rows, t(language), { interface: language })).toThrow(new TableError('files.table.no_header'));
    }
    expect(recognition(rows, t('fr'), { interface: 'fr' }).recognised).not.toBe('ja');
  });

  it('Φάση, ΦΑΣΗ and ΒΗΜΑ are recognised as today, and the table Greek under a French interface', () => {
    for (const header of [['Κωδικός', 'ΒΗΜΑ', 'ΦΑΣΗ'], ['Κωδικός', 'Βήμα', 'Φάση']]) {
      const rows = [header, ['1', 'Παραλαβή', 'Α'], ['2', 'Έλεγχος', 'Α']];
      const today = read(rows, t('el'));
      expect([today.map.steps.map((step) => step.label), today.uncertainties?.length]).toEqual([['Παραλαβή', 'Έλεγχος'], 1]);
      expect(read(rows, t('el'), { interface: 'el' })).toEqual(today);
      expect(recognition(rows, t('fr'), { interface: 'fr' }).recognised).toBe('el');
    }
  });
});

describe('the layers keep every reading of the 3.5 (plan C2)', () => {
  it('ID | Fase | Description | Tipo is read as in 3.5 under the eighteen interfaces, and preselected « to check » but under an Italian one', () => {
    const rows = [['ID', 'Fase', 'Description', 'Tipo'], ['1', 'P1', 'Ricevere', 'Decisione'], ['2', 'P1', 'Controllare', '']];
    for (const language of BUNDLED_LANGUAGES) {
      expect([language, columnsOf(sheetOf(rows), t(language), { interface: language }).kept]).toEqual([language, true]);
      expect(read(rows, t(language), { interface: language }).map.steps.map((step) => step.label)).toEqual(read(rows, t(language)).map.steps.map((step) => step.label));
      const expected = language === 'it' ? { recognised: 'it', preselected: 'it', check: false, mixed: false } : { recognised: 'it', preselected: language, check: true, mixed: true };
      expect([language, recognition(rows, t(language), { interface: language })]).toEqual([language, expected]);
    }
    expect(read(rows, t('fr'), { interface: 'fr' }).map.steps.map((step) => step.label)).toEqual(['Ricevere', 'Controllare']);
    expect(read(rows, t('it'), { interface: 'it' }).map.steps.map((step) => step.label)).toEqual(['P1', 'P1']);
  });

  it('ID | Schritt | Description | Typ and Code | Fase | Description | Role | Next keep the label of the 3.5', () => {
    const german = [['ID', 'Schritt', 'Description', 'Typ'], ['1', 'Annehmen', 'Recevoir', ''], ['2', 'Prüfen', 'Vérifier', '']];
    expect(read(german, t('fr'), { interface: 'fr' }).map.steps.map((step) => step.label)).toEqual(['Recevoir', 'Vérifier']);
    expect(recognition(german, t('fr'), { interface: 'fr' })).toEqual({ recognised: 'de', preselected: 'fr', check: true, mixed: true });
    const english = [['Code', 'Fase', 'Description', 'Role', 'Next'], ['1', 'Ricevere', 'Receive', 'Desk', '2'], ['2', 'Controllare', 'Check', 'Desk', '']];
    expect(recognition(english, t('it'), { interface: 'it' }).recognised).toBe('en');
    expect(read(english, t('it'), { interface: 'it' }).map.steps.map((step) => step.label)).toEqual(['Ricevere', 'Controllare']);
  });

  it('each word of a phase and each own label, before each label of the common table, under the eighteen interfaces: no reading of the 3.5 changed', () => {
    const owns = BUNDLED_LANGUAGES.map((language) => languageValue(language, 'raci.column_step') ?? '');
    const changed: string[] = [];
    for (const word of [...NAMES.phase, ...owns])
      for (const common of NAMES.label)
        for (const language of BUNDLED_LANGUAGES) {
          const rows = [['ID', word, common, 'Type'], ['1', 'a', 'b', 'c']];
          if (!columnsOf(sheetOf(rows), t(language), { interface: language }).kept) changed.push(`${language}: ${word} | ${common}`);
        }
    expect(changed).toEqual([]);
  }, 120_000);

  it('the 36 exported workbooks are recognised in their language under the eighteen interfaces, and keep what the 3.5 reads', () => {
    const problems: string[] = [];
    for (const workbook of BUNDLED_LANGUAGES)
      for (const letters of ['ACI', 'ASCI']) {
        const map = sampleMap({ raci_letters: letters, raci: [{ step_id: 's2', lane_id: 'l2', role: 'C' }, { step_id: 's2', lane_id: 'l2', role: 'A' }] });
        const sheets = exportSheets(map, workbook, t(workbook), true).map((sheet) => ({ name: sheet.name, rows: [sheet.headers, ...sheet.rows.map((cells) => cells.map(String))] }));
        for (const reader of BUNDLED_LANGUAGES) {
          const found = tableLanguageOf(sheets, t(reader), { interface: reader, configured: CONFIGURED });
          const { kept } = columnsOf(sheets, t(reader), { interface: reader });
          const steps = (JSON.parse(tableToPmap(sheets, 'Visites', t(reader), letters, { interface: reader, configured: CONFIGURED })) as Pmap).map.steps.length;
          if (found.recognition.recognised !== workbook || found.recognition.preselected !== workbook || found.recognition.check || !kept || steps !== 4) problems.push(`${workbook} ${letters} under ${reader}`);
        }
      }
    expect(problems).toEqual([]);
  }, 240_000);
});

describe('the tie, the mixed table and the preselection (plan C2, rules 4 and 5)', () => {
  it('the rule of the tie alone, with two languages given: its own script in the cells names one, else the first configured, to check', () => {
    const both = { raci: { column_code: '番号', column_step: '名称' } };
    const data = { ja: { ...both, locale: { own_scripts: 'Hiragana|Katakana' } }, zh: { ...both, locale: { own_scripts: 'none' } } };
    const of = (cells: readonly string[], configured: readonly string[]) => tableLanguageOf(sheetOf([['番号', '名称'], ...cells.map((cell, index) => [String(index + 1), cell])]), t('fr'), { interface: 'fr', configured }, data).recognition;
    expect(of(['異常あり', '確認'], ['zh', 'ja'])).toEqual({ recognised: 'ja', preselected: 'ja', check: false, mixed: false });
    expect(of(['ｽﾃｯﾌﾟ'], ['zh', 'ja'])).toEqual({ recognised: 'ja', preselected: 'ja', check: false, mixed: false });
    expect(of(['判断', '確認'], ['zh', 'ja'])).toEqual({ recognised: 'zh', preselected: 'zh', check: true, mixed: false });
    expect(of(['判断', '確認'], ['ja', 'zh'])).toEqual({ recognised: 'ja', preselected: 'ja', check: true, mixed: false });
  });

  it('French and English tied: the interface when it is one of them, else the first configured, to check', () => {
    expect(recognition([['ID', 'Description', 'Type'], ['1', 'a', '']], t('fr'), { interface: 'fr' })).toEqual({ recognised: 'fr', preselected: 'fr', check: true, mixed: false });
    expect(recognition([['Code', 'Description', 'Type', 'Rôle'], ['1', 'a', '', 'b']], t('fr'), { interface: 'fr' })).toEqual({ recognised: 'fr', preselected: 'fr', check: true, mixed: false });
    expect(recognition([['ID', 'Description', 'Type'], ['1', 'a', '']], t('ja'), { interface: 'ja' })).toEqual({ recognised: 'en', preselected: 'en', check: true, mixed: false });
  });

  it('a table mixed keeps the interface preselected, to check; the language chosen gives back its types without a new preselection', () => {
    const rows = [['Code', 'Step', 'Type', 'Next'], ['1', '貸出受付', '開始', '2'], ['2', '確認', '判断', '3'], ['3', '押印', '待ち', '']];
    expect(recognition(rows, t('ja'), { interface: 'ja' })).toEqual({ recognised: 'en', preselected: 'ja', check: true, mixed: true });
    expect(recognition(rows, t('fr'), { interface: 'fr' })).toEqual({ recognised: 'en', preselected: 'en', check: false, mixed: false });
    expect(recognition(rows, t('fr'), { interface: 'fr', chosen: 'ja' })).toEqual({ recognised: 'en', preselected: 'en', check: false, mixed: false });
    expect(read(rows, t('fr'), { interface: 'fr' }).map.steps.map((step) => step.type ?? 'task')).toEqual(['task', 'task', 'task']);
    expect(read(rows, t('fr'), { interface: 'fr', chosen: 'ja' }).map.steps.map((step) => step.type ?? 'task')).toEqual(['start', 'decision', 'wait']);
    const german = [['ID', 'Name', 'Actor', 'Typ', 'Next'], ['1', 'Annehmen', 'Büro', 'Entscheidung', '']];
    expect(recognition(german, t('de'), { interface: 'de' })).toEqual({ recognised: 'en', preselected: 'de', check: true, mixed: true });
  });

  it('Kod | Krok | Typ under a French interface: Czech preselected to check, its Polish types read once Polish is chosen', () => {
    const decision = languageValue('pl', 'map.step_types.decision') ?? '';
    expect(decision).not.toBe(languageValue('cs', 'map.step_types.decision'));
    const rows = [['Kod', 'Krok', 'Typ'], ['1', 'Przyjęcie', decision]];
    expect(recognition(rows, t('fr'), { interface: 'fr' })).toEqual({ recognised: 'cs', preselected: 'cs', check: true, mixed: false });
    expect(read(rows, t('fr'), { interface: 'fr' }).map.steps.map((step) => step.type ?? 'task')).toEqual(['task']);
    expect(read(rows, t('fr'), { interface: 'fr', chosen: 'pl' }).map.steps.map((step) => step.type ?? 'task')).toEqual(['decision']);
  });

  it('Task | Acteur | Suivant over a row of data Schritt | Bahn stays read at its first row, the interface preselected', () => {
    const rows = [['Task', 'Acteur', 'Suivant'], ['Schritt', 'Bahn', ''], ['Valider', 'Équipe', '']];
    expect(recognition(rows, t('fr'), { interface: 'fr' })).toEqual({ recognised: null, preselected: 'fr', check: false, mixed: false });
    expect(read(rows, t('fr'), { interface: 'fr' })).toEqual(read(rows, t('fr')));
  });

  it('a language recognised but not configured leaves the interface preselected, to check', () => {
    const rows = [['No.', '業務名', '係名'], ['1', '貸出受付', 'L1']];
    expect(tableLanguageOf(sheetOf(rows), t('fr'), { interface: 'fr', configured: ['fr', 'en'] }).recognition).toEqual({ recognised: 'ja', preselected: 'fr', check: true, mixed: false });
  });
});

describe('the names by default in the language chosen for the content (plan C2, three translators)', () => {
  it('a Japanese inventory without a lane column, Japanese chosen under a French interface, names its lane 担当 and its project in Japanese; its points stay French', () => {
    const rows = [['No.', '業務名', '次工程'], ['1', '貸出受付', ''], ['2', '書類確認', ''], ['3', '押印', ''], ['4', '', '']];
    const file = read(rows, t('fr'), { interface: 'fr', chosen: 'ja' }, '');
    expect([file.map.lanes.map((lane) => lane.name), file.project.name]).toEqual([['担当'], languageValue('ja', 'files.table.default_project')]);
    expect(file.uncertainties).toEqual([t('fr')('files.table.no_label', { row: 5 })]);
    expect(read([['ID', 'Étape'], ['1', 'Saisir']], t('fr'), { interface: 'fr' }, '').map.lanes.map((lane) => lane.name)).toEqual([t('fr')('files.table.default_lane')]);
    const mermaid = JSON.parse(mermaidToPmap('flowchart LR\n  A[貸出受付] --> B[確認]\n', false, '', t('fr'), contentText('ja', t('fr')))) as Pmap;
    expect([mermaid.map.lanes.map((lane) => lane.name), mermaid.project.name]).toEqual([['担当'], languageValue('ja', 'files.table.default_project')]);
  });
});
