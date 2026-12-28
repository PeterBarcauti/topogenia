// tableHeaders.test.ts
// The headers of a table (plan III.C, C2): their fold, the common table and the aliases of each language, one role per header over the eighteen files, the own scripts, the extract that follows the files of texts, the actor label read in the layers of a language only, and a header row read in layers.

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import extract from 'virtual:language-data';
import { EXTRACTED_TEXTS, languageValue } from '../../../shared/i18n/languageData.ts';
import { aliasesOf, firstLayer, foldHeader, labelsOf, languageWords, NAMES, readHeader, wordsOf, words35, type Role } from './tableHeaders.ts';

const LOCALES = join(import.meta.dirname, '../../../shared/i18n/locales');
type Texts = { readonly [key: string]: string | Texts };
const files = readdirSync(LOCALES).filter((name) => name.endsWith('.json')).map((name) => [name.slice(0, -5), JSON.parse(readFileSync(join(LOCALES, name), 'utf8')) as Texts] as const);
const valueAt = (texts: Texts, key: string): string | null => {
  const node = key.split('.').reduce<string | Texts | undefined>((at, part) => (typeof at === 'object' ? at[part] : undefined), texts);
  return typeof node === 'string' ? node : null;
};
/** The texts of a file, every leaf. */
const leaves = (node: string | Texts): string[] => (typeof node === 'string' ? [node] : Object.values(node).flatMap(leaves));
/** The roles of the aliases, by their names in `locale.headers`; the waiting column read by none in this task. */
const ALIAS_ROLES: Readonly<Record<string, Role>> = {
  id: 'id', label: 'label', lane: 'lane', next: 'next', connector: 'connector', type: 'type', work: 'work', work_min: 'workMin', work_max: 'workMax', time: 'time',
  raci_a: 'A', raci_s: 'S', raci_c: 'C', raci_i: 'I',
};
const sheet = (rows: readonly (readonly string[])[]) => ({ name: 'Feuil1', rows });

describe('the fold of a header (plan C2)', () => {
  it('folds the widths and the Latin, Greek and Cyrillic accents, keeps the marks of the kana, and recognises Φάση, ΦΑΣΗ and ΒΗΜΑ', () => {
    expect(['ＩＤ', 'Étape', 'Numéro', '№', 'Nr.', 'Code\u00a0étape'].map(foldHeader)).toEqual(['id', 'etape', 'numero', 'no', 'nr', 'codeetape']);
    expect(foldHeader('コード')).not.toBe(foldHeader('コート'));
    expect(foldHeader('ｺｰﾄﾞ')).toBe(foldHeader('コード'));
    // A kana without a composed form keeps its mark (U+3099), and so stays apart from the kana alone.
    expect(foldHeader('あ\u3099')).not.toBe(foldHeader('あ'));
    expect(foldHeader('１回あたり時間(ｈ)')).toBe(foldHeader('１回あたり時間（ｈ）'));
    expect(new Set(['Φάση', 'ΦΑΣΗ', 'φάση'].map(foldHeader)).size).toBe(1);
    expect(foldHeader('ΒΗΜΑ')).toBe(foldHeader(languageValue('el', 'raci.column_step') ?? ''));
    expect(foldHeader('Φάση')).toBe(foldHeader('φαση'));
    expect(NAMES.phase).toContain(foldHeader('ΦΑΣΗ'));
  });
});

describe('the words of each language (plan C2, rule 1)', () => {
  it('each French or English synonym folds into the common table, and the common table is their union', () => {
    const copied = new Map<Role, Set<string>>();
    for (const language of ['fr', 'en']) {
      for (const [alias, role] of Object.entries(ALIAS_ROLES)) {
        const value = languageValue(language, `locale.headers.${alias}`) ?? 'none';
        const words = value === 'none' ? [] : value.split('|').map(foldHeader);
        expect([language, alias, words.filter((word) => !NAMES[role].includes(word))]).toEqual([language, alias, []]);
        for (const word of words) copied.set(role, (copied.get(role) ?? new Set()).add(word));
      }
    }
    // The international words (ID, R, the letters, RACI) and the words of a phase are no synonym of a language.
    const international = new Set(['id', 'r', 'a', 's', 'c', 'i', 'raci', 'rasci']);
    for (const role of Object.values(ALIAS_ROLES)) expect([role, NAMES[role].filter((word) => !international.has(word) && !(copied.get(role)?.has(word) ?? false))]).toEqual([role, []]);
  });

  it('no header has two roles over the eighteen files and the common table, but Fase', () => {
    const roles = new Map<string, Set<Role>>();
    const add = (word: string, role: Role) => { if (word !== '') roles.set(word, (roles.get(word) ?? new Set()).add(role)); };
    for (const role of Object.keys(NAMES) as Role[]) for (const word of NAMES[role]) add(word, role);
    for (const [language] of files) {
      for (const [role, names] of Object.entries(labelsOf((key) => languageValue(language, key), true))) for (const name of names) add(foldHeader(name), role as Role);
      for (const [role, names] of Object.entries(aliasesOf(language))) for (const name of names) add(foldHeader(name), role as Role);
    }
    expect([...roles].filter(([, set]) => set.size > 1).map(([word, set]) => `${word}: ${[...set].sort().join(', ')}`)).toEqual(['fase: label, phase']);
  });

  it('each own script is a Script value present in the texts of its language', () => {
    for (const [language, texts] of files) {
      const value = valueAt(texts, 'locale.own_scripts');
      expect([language, value === null]).toEqual([language, false]);
      for (const script of value === 'none' || value === null ? [] : value.split('|')) {
        const pattern = new RegExp(`\\p{Script=${script}}`, 'u');
        expect([language, script, leaves(texts).some((text) => pattern.test(text))]).toEqual([language, script, true]);
      }
    }
    expect(languageValue('ja', 'locale.own_scripts')).toBe('Hiragana|Katakana');
  });

  it('the extract follows the recognition keys of the eighteen files', () => {
    expect(files).toHaveLength(18);
    const keys = [...EXTRACTED_TEXTS, ...Object.keys(ALIAS_ROLES).map((alias) => `locale.headers.${alias}`), 'locale.headers.wait', 'locale.own_scripts'];
    for (const [language, texts] of files) {
      expect([language, keys.map((key) => languageValue(language, key))]).toEqual([language, keys.map((key) => valueAt(texts, key))]);
      expect(keys.map((key) => languageValue(language, key)).filter((value) => value === null)).toEqual([]);
    }
    expect(Object.keys(extract).sort()).toEqual(files.map(([language]) => language).sort());
  });

  it('the actor label of each language is a lane header in its language layers, never in the first layer', () => {
    for (const [language] of files) {
      const text = (key: Parameters<typeof languageValue>[1]) => languageValue(language, key);
      const actor = foldHeader(text('sheet.actor') ?? '');
      const own = labelsOf(text);
      expect([language, languageWords(language).get(actor)]).toEqual([language, 'lane']);
      // The first layer reads the actor only where the 3.5 read it: a word of the common table or a lane label of the language.
      expect([language, firstLayer(own).get(actor)]).toEqual([language, words35(own).get(actor)]);
    }
    // Japanese, German, Chinese: the actor is a lane header of the language only.
    for (const language of ['ja', 'de', 'zh']) expect(firstLayer(labelsOf((key) => languageValue(language, key))).get(foldHeader(languageValue(language, 'sheet.actor') ?? ''))).toBeUndefined();
  });
});

describe('a header row read in layers (plan C2)', () => {
  it('each layer passes over the whole row before the next, and gives only a role still free to a column still free', () => {
    const first = wordsOf({ label: ['Description'], id: ['ID'] });
    const second = wordsOf({ label: ['Fase'], type: ['Tipo'] });
    const phase = wordsOf({ phase: ['Fase'] });
    const roles = readHeader(sheet([['ID', 'Fase', 'Description', 'Tipo']]), 0, [first, second, phase]);
    expect(Object.fromEntries(roles)).toEqual({ id: 0, label: 2, type: 3, phase: 1 });
    // Read first, the second layer would take the label by the column on its left.
    expect(Object.fromEntries(readHeader(sheet([['ID', 'Fase', 'Description', 'Tipo']]), 0, [second, first, phase]))).toEqual({ label: 1, type: 3, id: 0 });
    // One layer reads as the 3.5: a column whose role is taken stays unread.
    expect(Object.fromEntries(readHeader(sheet([['Description', 'Étape', 'ID']]), 0, [wordsOf(NAMES)]))).toEqual({ label: 0, id: 2 });
  });

  it('a column No., № or Nr. of numbers all different is the identifier, last, and the table is read as in 3.5 otherwise', () => {
    const words = wordsOf({ label: ['業務名'], lane: ['係名'] }, { id: ['ID'] });
    const read = (header: readonly string[], cells: readonly string[]) => Object.fromEntries(readHeader(sheet([header, ...cells.map((cell) => [cell, '貸出受付', 'L1', '1'])]), 0, [words], true));
    expect(read(['No.', '業務名', '係名'], ['1', '2', '3'])).toEqual({ label: 1, lane: 2, id: 0 });
    expect(read(['№', '業務名', '係名'], ['１', '２', '３'])).toEqual({ label: 1, lane: 2, id: 0 });
    expect(read(['Nr.', '業務名', '係名'], ['1.1', '1.2', '2-1'])).toEqual({ label: 1, lane: 2, id: 0 });
    // Numbers repeated, a number written twice in two widths, a column of answers: no identifier.
    expect(read(['No.', '業務名', '係名'], ['1', '2', '2'])).toEqual({ label: 1, lane: 2 });
    expect(read(['No.', '業務名', '係名'], ['1', '2', '２', '3'])).toEqual({ label: 1, lane: 2 });
    expect(read(['No', '業務名', '係名'], ['Oui', 'Non', 'Oui'])).toEqual({ label: 1, lane: 2 });
    // A column ID after it is the identifier: No. stays out.
    expect(read(['No.', '業務名', '係名', 'ID'], ['1', '2', '3'])).toEqual({ label: 1, lane: 2, id: 3 });
    // Without the numbers asked, as the 3.5 reads.
    expect(Object.fromEntries(readHeader(sheet([['No.', '業務名', '係名'], ['1', 'a', 'b']]), 0, [words]))).toEqual({ label: 1, lane: 2 });
  });
});
