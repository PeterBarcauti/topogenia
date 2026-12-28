// tableDurations.test.ts
// The durations of a table opened in the layers of its languages (plan III.C, C2): the unit an alias names (rule A1), hours and minutes together, the writings not read and their point, the cells of dashes, the column of the waiting time, the units of each language against CLDR, a text cut at its bound by graphemes.

import { BUNDLED_LANGUAGES, i18next, loadLanguage, type Translate } from '../../../shared/i18n/i18n.ts';
import { languageValue } from '../../../shared/i18n/languageData.ts';
import { aliasUnit, COMMON_UNITS, headerUnit, languageUnits, leadTime, type TimeUnit, unitsOf } from './tableDurations.ts';
import { elementsOf } from './tableHeaders.ts';
import { bounded, tableToPmap } from './tableImport.ts';
import type { TableSheet } from './tableRead.ts';

interface ReadStep {
  readonly label: string;
  readonly sheet?: { readonly duration_minutes?: number; readonly lead_time?: { readonly value: number; readonly unit: string } };
}
interface Pmap {
  readonly map: { readonly steps: readonly ReadStep[] };
  readonly uncertainties?: readonly string[];
}

const translates = new Map<string, Translate>();
beforeAll(async () => {
  for (const language of BUNDLED_LANGUAGES) {
    await loadLanguage(language);
    translates.set(language, (key, options) => i18next.getFixedT(language)(key, options));
  }
}, 60_000);

const t = (language: string): Translate => translates.get(language) as Translate;
const sheetOf = (rows: readonly (readonly string[])[]): TableSheet[] => [{ name: 'Feuil1', rows }];
/** A table read by the path of the application, its languages given: the interface alone. */
const read = (rows: readonly (readonly string[])[], language: string) => JSON.parse(tableToPmap(sheetOf(rows), 'Essai', t(language), 'ASCI', { interface: language })) as Pmap;
/** The same table as the 3.5 read it. */
const read35 = (rows: readonly (readonly string[])[], language: string) => JSON.parse(tableToPmap(sheetOf(rows), 'Essai', t(language))) as Pmap;
const works = (file: Pmap) => file.map.steps.map((step) => step.sheet?.duration_minutes ?? null);
const delays = (file: Pmap) => file.map.steps.map((step) => step.sheet?.lead_time ?? null);
/** The headers of a table of durations in a language: its code, its step, its work duration and its lead time, as its file writes them. */
const headersOf = (language: string) => ['raci.column_code', 'raci.column_step', 'sheet.duration', 'sheet.lead_time'].map((key) => t(language)(key));
/** A table of one work duration per row, in the headers of a language. */
const workTable = (language: string, cells: readonly string[]) => [headersOf(language).slice(0, 3), ...cells.map((cell, index) => [String(index + 1), `s${String(index + 1)}`, cell])];

/** The work alias of the Japanese file (A2, Suwa, note 11), as the file writes it, and the header of the sheet of Suwa, its parentheses half-width. */
const ALIAS_HOURS = '１回あたり時間（ｈ）';
const SUWA_HEADER = '１回あたり時間(ｈ)';

describe('the unit named by the alias of a header (rule A1, unite-en-tete.md § 5)', () => {
  it('0.5 under the alias of the work in hours gives 30 minutes, with its point once', () => {
    const file = read([['コ\u30FCド', 'ステップ', 'レ\u30FCン', ALIAS_HOURS], ['1', '貸出受付', 'L1', '0.5'], ['2', '書類確認', 'L1', '0.5']], 'ja');
    expect(works(file)).toEqual([30, 30]);
    expect(file.uncertainties).toEqual([t('ja')('files.table.header_unit', { header: ALIAS_HOURS, unit: t('ja')('export.stream.units.hours') })]);
  });

  it('30分 under it stays 30, and 0.5 under the label in minutes gives half a minute, as in 3.5', () => {
    expect(works(read([['コ\u30FCド', 'ステップ', ALIAS_HOURS], ['1', '貸出受付', '30分'], ['2', '書類確認', '0.5']], 'ja'))).toEqual([30, 30]);
    const label = t('ja')('export.stream.work');
    const rows = [['コ\u30FCド', 'ステップ', label], ['1', '貸出受付', '0.5']];
    expect([works(read(rows, 'ja')), read(rows, 'ja').uncertainties]).toEqual([[0.5], undefined]);
    expect(works(read35(rows, 'ja'))).toEqual([0.5]);
  });

  it('a lead time alias in days gives 2 days for 2: the rule alone, with an alias given', () => {
    const data = { fr: { locale: { headers: { time: 'Délai (j)|Délai prévu' } } } };
    expect([headerUnit('DÉLAI (J)', 'time', ['fr'], COMMON_UNITS, data), headerUnit('Délai prévu', 'time', ['fr'], COMMON_UNITS, data), headerUnit('Délai (j)', 'work', ['fr'], COMMON_UNITS, data)])
      .toEqual(['day', null, null]);
    expect([leadTime('2', COMMON_UNITS, 'day'), leadTime('2', COMMON_UNITS), leadTime('3 h', COMMON_UNITS, 'day')]).toEqual([{ value: 2, unit: 'day' }, { value: 2, unit: 'hour' }, { value: 3, unit: 'hour' }]);
    expect([aliasUnit(ALIAS_HOURS, COMMON_UNITS), aliasUnit(SUWA_HEADER, COMMON_UNITS), aliasUnit('Work per execution (min)', COMMON_UNITS), aliasUnit('業務名', COMMON_UNITS)]).toEqual(['hour', 'hour', 'minute', null]);
  });

  it('the table of the measure gives 195 minutes, under a Japanese and a French interface', () => {
    const rows = [['コ\u30FCド', 'ステップ', 'レ\u30FCン', SUWA_HEADER], ['1', '貸出受付', 'L1', '0.5'], ['2', '書類確認', 'L1', '0.25'], ['3', '押印', 'L2', '1'], ['4', '確認', 'L2', '1.5']];
    for (const language of ['ja', 'fr']) expect([language, works(read(rows, language)).reduce((sum: number, minutes) => sum + (minutes ?? 0), 0)]).toEqual([language, 195]);
  });

  it('the mixed header １回あたり時間(ｈ), with 0,5 below, gives 30 minutes, the table of Suwa opened under a French interface', () => {
    const file = read([['No.', '業務名', '係名', SUWA_HEADER], ['1', '貸出受付', 'L1', '0,5']], 'fr');
    expect([works(file), file.uncertainties]).toEqual([[30], [t('fr')('files.table.header_unit', { header: SUWA_HEADER, unit: t('fr')('export.stream.units.hours') })]]);
  });

  it('each alias of a duration that names a unit names one of its language or of the common table, never the day for the work', () => {
    const wrong: string[] = [];
    for (const language of BUNDLED_LANGUAGES)
      for (const key of ['work', 'work_min', 'work_max', 'time'])
        for (const alias of elementsOf(languageValue(language, `locale.headers.${key}`)).filter((text) => /[)）]\s*$/.test(text))) {
          const unit = aliasUnit(alias, unitsOf([language]));
          if (unit === null || (key !== 'time' && unit === 'day')) wrong.push(`${language}: ${alias}`);
        }
    expect(wrong).toEqual([]);
  });
});

describe('the durations and the delays as they are written (plan 1142-1165)', () => {
  it('1時間30分 gives 90 minutes as work and as lead time, and 1 h 30 min under a French interface', () => {
    const ja = read([headersOf('ja'), ['1', '貸出受付', '1時間30分', '1時間30分']], 'ja');
    expect([works(ja), delays(ja), ja.uncertainties]).toEqual([[90], [{ value: 90, unit: 'minute' }], undefined]);
    const fr = read([headersOf('fr'), ['1', 'a', '1 h 30 min', '1 h 30 min']], 'fr');
    expect([works(fr), delays(fr)]).toEqual([[90], [{ value: 90, unit: 'minute' }]]);
  });

  it('a full-width decimal hour is read: １．５時間 gives 90 minutes, and 1.5 hours as lead time', () => {
    const file = read([headersOf('ja'), ['1', '貸出受付', '１．５時間', '１．５時間']], 'ja');
    expect([works(file), delays(file)]).toEqual([[90], [{ value: 1.5, unit: 'hour' }]]);
  });

  it('half a day, a working day, a range of days, an hour and a half and an approximate duration are not read and give their point', () => {
    const cells = ['半日', '1営業日', '2〜3日', '2～3日', '1時間半', '約15分', '15分程度', '1日4時間', '1日半', '1 j 4 h', '15、30'];
    const file = read([headersOf('ja'), ...cells.map((cell, index) => [String(index + 1), `s${String(index + 1)}`, cell, cell])], 'ja');
    expect([works(file), delays(file)]).toEqual([cells.map(() => null), cells.map(() => null)]);
    const said = cells.flatMap((cell, index) => [
      t('ja')('files.table.unknown_duration', { row: index + 2, duration: cell }), t('ja')('files.table.unknown_time', { row: index + 2, time: cell }),
    ]);
    expect([...(file.uncertainties ?? [])].sort()).toEqual([...said].sort());
  });

  it('a cell of dashes is empty without a point, on any row, a row of end included', () => {
    const dashes = ['-', '--', '\u30FC', '\u2015', '\uFF0D', '\u2010', '\u2212', '\uFF70'];
    const rows = [['ID', 'Étape', 'Type', 'Travail', 'Délai'], ...dashes.map((cell, index) => [String(index + 1), `s${String(index + 1)}`, index === 0 ? 'Fin' : '', cell, cell])];
    const file = read(rows, 'fr');
    expect([works(file), delays(file), file.uncertainties]).toEqual([dashes.map(() => null), dashes.map(() => null), undefined]);
    expect(read35(rows, 'fr').uncertainties?.length).toBeGreaterThan(0);
  });
});

describe('the column of the waiting time (plan 1153, 1217)', () => {
  it('a written waiting column gives one point before the row points', () => {
    const file = read([['ID', 'Étape', 'Attente', 'Type'], ['1', 'a', '15 min', 'X-7'], ['2', 'b', '', '']], 'fr');
    expect(file.uncertainties).toEqual([t('fr')('files.table.wait_column', { header: 'Attente' }), t('fr')('files.table.unknown_type', { row: 2, type: 'X-7' })]);
  });

  it('a column 待ち時間 written says it once, even beyond fifty points; empty, it says nothing', () => {
    const type = t('ja')('export.type');
    const rows = (wait: string) => [['No.', '業務名', '待ち時間', type], ...Array.from({ length: 60 }, (_, index) => [String(index + 1), `s${String(index + 1)}`, index === 59 ? wait : '', 'X-7'])];
    const written = read(rows('15分'), 'fr').uncertainties ?? [];
    const point = t('fr')('files.table.wait_column', { header: '待ち時間' });
    expect([written.length, written[0], written.filter((text) => text === point).length]).toEqual([50, point, 1]);
    expect(read(rows(''), 'fr').uncertainties?.includes(point)).toBe(false);
  });
});

/** The widths of CLDR that prove a unit, and the counts its forms are read at. */
const WIDTHS = ['short', 'narrow', 'long'] as const;
const COUNTS = [0, 0.5, 1, 1.5, 2, 3, 5, 11, 15, 21, 22, 25, 100];

/** Whether CLDR, as the ICU of Node carries it, writes a unit of a language in one of the widths, with or without its final point. */
function attested(language: string, unit: TimeUnit, text: string): boolean {
  const forms = WIDTHS.flatMap((width) => COUNTS.flatMap((count) => new Intl.NumberFormat(language, { style: 'unit', unit, unitDisplay: width }).formatToParts(count)
    .filter((part) => part.type === 'unit').map((part) => part.value.trim())));
  return forms.some((form) => form === text || (form.endsWith('.') && form.slice(0, -1) === text));
}

describe('the units of each language (contre-lecture M-6)', () => {
  it('each unit of locale.units is a CLDR form of its language, short, narrow or long, with or without its final point', () => {
    const unknown = BUNDLED_LANGUAGES.flatMap((language) => languageUnits(language).filter(([text, unit]) => !attested(language, unit, text)).map(([text]) => `${language}: ${text}`));
    expect(unknown).toEqual([]);
    expect(attested('hu', 'minute', 'perc')).toBe(true);
  });

  it('a unit is read with or without its final point: Min and Min., dk and dk., sa and sa.', () => {
    expect(works(read(workTable('de', ['15 Min', '15 Min.']), 'de'))).toEqual([15, 15]);
    expect(works(read(workTable('tr', ['15 dk', '15 dk.', '0,5 sa', '0,5 sa.']), 'tr'))).toEqual([15, 15, 30, 30]);
  });

  it('15 perc and 0,5 ó are read in Hungarian', () => {
    const file = read(workTable('hu', ['15 perc', '0,5 ó']), 'hu');
    expect([works(file), file.uncertainties]).toEqual([[15, 30], undefined]);
  });

  it('no unit of a language takes again a unit of the common table in another sense: d stays the day', () => {
    const twice = BUNDLED_LANGUAGES.flatMap((language) => languageUnits(language).flatMap(([text, unit]) => {
      const folded = text.normalize('NFKC').toLowerCase().replace(/\.$/, '');
      return [folded, `${folded}.`].filter((form) => COMMON_UNITS.has(form) && COMMON_UNITS.get(form) !== unit).map((form) => `${language}: ${form}`);
    }));
    expect(twice).toEqual([]);
    expect(unitsOf(['tr']).get('d')).toBe('day');
    expect(delays(read([headersOf('tr'), ['1', 's1', '', '2 d']], 'tr'))).toEqual([{ value: 2, unit: 'day' }]);
  });
});

describe('a text cut at its bound (contre-lecture m-5)', () => {
  it('a text cut at its bound never separates a kana from its mark nor an emoji from its modifier', () => {
    const kana = `${'a'.repeat(148)}\u304B\u3099b`;
    const emoji = `${'a'.repeat(147)}\u{1F44D}\u{1F3FD}b`;
    expect([bounded(kana, 150, () => undefined), bounded(emoji, 150, () => undefined)]).toEqual([`${'a'.repeat(148)}…`, `${'a'.repeat(147)}…`]);
    expect([bounded('a'.repeat(151), 150, () => undefined), bounded(`${'a'.repeat(148)}\u{1F44D}b`, 150, () => undefined), bounded('abc', 150, () => undefined)])
      .toEqual([`${'a'.repeat(149)}…`, `${'a'.repeat(148)}…`, 'abc']);
    for (const file of [read([['ID', 'Étape'], ['1', kana]], 'fr'), read35([['ID', 'Étape'], ['1', kana]], 'fr')]) expect(file.map.steps[0]?.label).toBe(`${'a'.repeat(148)}…`);
  });
});
