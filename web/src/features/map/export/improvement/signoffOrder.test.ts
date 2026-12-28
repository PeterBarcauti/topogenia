// signoffOrder.test.ts
// The order of the cells of the sign-off block is a datum of the language (ADR 134 point 6, ADR 156): locale.signoff_order holds the five tokens each once in each of the eighteen language files (red until the fifteen other values are copied in); the three fragments of the lot carry the base order, the fallback written in 134; the detector proven on faulty values and on the admitted ones. The words of the cell of the last milestone carry {{name}} once and only once (6.6 r1): in French, English and Japanese (red until the fragments are merged), in each other file that has them, in the three fragments; the code keeps its fallback for a faulty one.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BUNDLED_LANGUAGES } from '../../../../shared/i18n/i18n.ts';
import english from '../../../../shared/i18n/fragments/36-lot6-t6.en.json';
import french from '../../../../shared/i18n/fragments/36-lot6-t6.fr.json';
import japanese from '../../../../shared/i18n/fragments/36-lot6-t6.ja.json';

const LOCALES = join(import.meta.dirname, '..', '..', '..', '..', 'shared', 'i18n', 'locales');

/** The five cells of the block: the three boxes to sign, the date, the last milestone. */
const TOKENS = ['drafted', 'checked', 'approved', 'date', 'milestone'];
const BASE = 'drafted|checked|approved|date|milestone';

/** Whether a value is the five tokens, each once, in any order, without space nor anything else. */
const isOrder = (value: unknown): boolean => {
  if (typeof value !== 'string') return false;
  const tokens = value.split('|');
  return tokens.length === TOKENS.length && [...tokens].sort().join('|') === [...TOKENS].sort().join('|');
};

/** The value of the key in a language file, or nothing. */
const orderIn = (file: string): unknown => {
  const texts = JSON.parse(readFileSync(join(LOCALES, file), 'utf8')) as { locale?: Record<string, unknown> };
  return texts.locale?.['signoff_order'];
};

/** The words of the cell of the last milestone in a language file, or nothing. */
const milestoneIn = (file: string): unknown => {
  const texts = JSON.parse(readFileSync(join(LOCALES, file), 'utf8')) as { improvement_sheet?: { signoff?: Record<string, unknown> } };
  return texts.improvement_sheet?.signoff?.['milestone'];
};

/** Whether a value carries the name of the milestone once and only once, as i18next reads it (spaces inside the braces admitted). */
const namesOnce = (value: unknown): boolean => typeof value === 'string' && [...value.matchAll(/\{\{\s*name\s*\}\}/g)].length === 1;

describe('locale.signoff_order (ADR 134 point 6)', () => {
  it('locale.signoff_order is a permutation of the five tokens in each of the eighteen files', () => {
    const files = readdirSync(LOCALES).filter((file) => file.endsWith('.json'));
    expect(files.map((file) => file.replace(/\.json$/, '')).sort()).toEqual([...BUNDLED_LANGUAGES].sort());
    expect(files.filter((file) => !isOrder(orderIn(file)))).toEqual([]);
  });

  it('the three fragments of the lot carry the base order, the fallback written in 134', () => {
    expect([french.locale.signoff_order, english.locale.signoff_order, japanese.locale.signoff_order]).toEqual([BASE, BASE, BASE]);
  });

  it('detects a value that is not the five tokens each once, and admits any order of them', () => {
    const faulty = ['', 'none', 'drafted|checked|approved|date', 'drafted|checked|approved|date|date', 'drafted|checked|approved|date|signed', 'drafted | checked|approved|date|milestone', `${BASE}|`, null, 5];
    expect(faulty.filter(isOrder)).toEqual([]);
    expect([BASE, 'milestone|date|approved|checked|drafted', 'approved|checked|drafted|date|milestone'].every(isOrder)).toBe(true);
  });
});

describe('the words of the cell of the last milestone (6.6 r1, milestoneTexts)', () => {
  it('improvement_sheet.signoff.milestone carries {{name}} once and only once in French, English and Japanese, and in each other file that has it', () => {
    const files = readdirSync(LOCALES).filter((file) => file.endsWith('.json'));
    const merged = ['fr.json', 'en.json', 'ja.json'];
    expect(merged.filter((file) => !namesOnce(milestoneIn(file)))).toEqual([]);
    expect(files.filter((file) => !merged.includes(file) && milestoneIn(file) !== undefined && !namesOnce(milestoneIn(file)))).toEqual([]);
  });

  it('the three fragments of the lot carry {{name}} once and only once', () => {
    expect([french, english, japanese].filter((fragment) => !namesOnce(fragment.improvement_sheet.signoff.milestone))).toEqual([]);
  });

  it('detects words without the name, with it twice or under another variable, and admits spaces inside the braces', () => {
    const faulty = ['Dernier jalon', 'Dernier jalon : {{name}} ({{name}})', 'Dernier jalon : {{label}}', 'Dernier jalon : {name}', '', null, 5];
    expect(faulty.filter(namesOnce)).toEqual([]);
    expect(['Dernier jalon : {{name}}', '{{name}}', '最新のマイルストーン：{{ name }}'].every(namesOnce)).toBe(true);
  });
});
