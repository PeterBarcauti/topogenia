// refusalExamples.test.ts
// An example a refusal message quotes is a form the import reads (plan 1164-1165, cadrage § 2.8): each example of the two messages of a duration and of a delay not read, in each of the eighteen languages, read by the import under its interface.

import { BUNDLED_LANGUAGES, i18next, loadLanguage, type Translate } from '../../../shared/i18n/i18n.ts';
import { tableToPmap } from './tableImport.ts';

interface Pmap {
  readonly map: { readonly steps: readonly { readonly sheet?: { readonly duration_minutes?: number; readonly lead_time?: unknown } }[] };
}

const translates = new Map<string, Translate>();
beforeAll(async () => {
  for (const language of BUNDLED_LANGUAGES) {
    await loadLanguage(language);
    translates.set(language, (key, options) => i18next.getFixedT(language)(key, options));
  }
}, 60_000);

/**
 * The examples a message quotes: the group between parentheses of either width that writes a digit, from its first digit,
 * cut on a comma followed by a space and on the commas of the ideographic scripts; the decimal comma stays.
 */
function examplesOf(message: string): string[] {
  const group = /[(（]([^()（）]*\d[^()（）]*)[)）]/.exec(message)?.[1] ?? '';
  return group.slice(Math.max(0, group.search(/\d/))).split(/,\s+|、|，/).map((part) => part.trim()).filter((part) => part !== '');
}

/** The examples of a language that its import leaves unread: as a work duration, then as a lead time. */
function unread(language: string): string[] {
  const t = translates.get(language) as Translate;
  const message = (key: string) => String(i18next.getResource(language, 'translation', key));
  const [works, delays] = [examplesOf(message('files.table.unknown_duration')), examplesOf(message('files.table.unknown_time'))];
  const count = Math.max(works.length, delays.length);
  const headers = ['raci.column_code', 'raci.column_step', 'sheet.duration', 'sheet.lead_time'].map((key) => t(key));
  const rows = [headers, ...Array.from({ length: count }, (_, index) => [String(index + 1), `s${String(index + 1)}`, works[index] ?? '', delays[index] ?? ''])];
  const steps = (JSON.parse(tableToPmap([{ name: 'Feuil1', rows }], 'Essai', t, 'ASCI', { interface: language })) as Pmap).map.steps;
  return [
    ...works.filter((_, index) => steps[index]?.sheet?.duration_minutes === undefined).map((example) => `${language}: ${example}`),
    ...delays.filter((_, index) => steps[index]?.sheet?.lead_time === undefined).map((example) => `${language}: ${example}`),
  ];
}

describe('the examples of the refusal messages are forms the import reads (plan 1164-1165)', () => {
  it('the examples are found in each message: three for the work duration, three for the lead time', () => {
    expect(examplesOf('Ligne {{row}} : durée « {{duration}} » illisible (par exemple 15, 15 min, 0,5 h), laissée de côté.')).toEqual(['15', '15 min', '0,5 h']);
    expect(examplesOf('{{row}} 行目：リードタイム「{{time}}」を読めないため除外しました（例：2 h、30 min、1 d）。')).toEqual(['2 h', '30 min', '1 d']);
    for (const language of BUNDLED_LANGUAGES)
      for (const key of ['files.table.unknown_duration', 'files.table.unknown_time']) expect([language, key, examplesOf(String(i18next.getResource(language, 'translation', key))).length]).toEqual([language, key, 3]);
  });

  it('each example of the two refusal messages is read in each of the eighteen languages', () => {
    expect(BUNDLED_LANGUAGES.flatMap(unread)).toEqual([]);
  });
});
