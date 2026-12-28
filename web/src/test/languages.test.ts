// languages.test.ts
// NF12, S-NF-17, B-8.1-20: a language of the interface is one JSON file in locales/ and one line of the configuration; no list nor code of a language written elsewhere; its properties under locale are flat strings, no file holds an array (ADR 134).

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import ts from 'typescript';
import { BUNDLED_LANGUAGES, DEFAULT_LANGUAGE, PRODUCT_NAME } from '../shared/i18n/i18n.ts';

const src = join(import.meta.dirname, '..');
const LOCALES = join(src, 'shared/i18n/locales');

const filesUnder = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? filesUnder(path) : [path];
});

const scripts = filesUnder(src)
  .map((file) => relative(src, file).split(sep).join('/'))
  .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file) && !file.startsWith('test/') && !file.startsWith('api/generated/'));

/** The language files of locales/: their names are the codes of the languages. */
const files = readdirSync(LOCALES).filter((name) => name.endsWith('.json')).map((name) => name.replace(/\.json$/, ''));

/** The codes of languages a script writes: a string, or a literal type (the cast of the 1.x), equal to the code of a language file. */
function writtenLanguages(source: string, file: string, codes: readonly string[]): string[] {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const found: string[] = [];
  const line = (node: ts.Node) => String(tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1);
  const visit = (node: ts.Node): void => {
    if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) && codes.includes(node.text)) found.push(`${file}:${line(node)} '${node.text}'`);
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return found;
}

const entriesOf = (node: object, prefix = ''): [string, string][] => Object.entries(node)
  .flatMap(([key, value]): [string, string][] => (typeof value === 'object' && value !== null ? entriesOf(value as object, `${prefix}${key}.`) : [[`${prefix}${key}`, String(value)]]));
const read = (code: string) => new Map(entriesOf(JSON.parse(readFileSync(join(LOCALES, `${code}.json`), 'utf8')) as object));
// A plural is a key whose `_other` form is in French (`too_many` beside `too_large` is a plain key).
const baseOf = (key: string) => /^(.*)_(?:zero|one|two|few|many|other)$/.exec(key)?.[1];
const pluralsOf = (keys: Iterable<string>, french: Map<string, string>) => new Set([...keys].map(baseOf).filter((base): base is string => base !== undefined && french.has(`${base}_other`)));
/** An element of a value under locale: not empty, without a bar, without a space at its edges (ADR 134, point 4). */
const ELEMENT = /^[^|\s](?:[^|]*[^|\s])?$/u;

/** What a value under locale breaks: each element as above, no variable, no reference, no product name. */
const badValue = (value: string): boolean => !value.split('|').every((element) => ELEMENT.test(element))
  || /\{\{|\$t\(/.test(value) || value.toLowerCase().includes(PRODUCT_NAME.toLowerCase());

/** The problems of the section locale: a leaf that is not a good value (an array is told with the arrays), a key name ending with a plural form. */
const localeProblems = (node: unknown, path: string): string[] => {
  if (typeof node === 'string') return badValue(node) ? [`${path} '${node}'`] : [];
  if (Array.isArray(node)) return [];
  if (typeof node !== 'object' || node === null) return [`${path} ${JSON.stringify(node)}`];
  return Object.entries(node).flatMap(([key, value]) => [...(/_(?:zero|one|two|few|many|other)$/.test(key) ? [`${path}.${key} plural`] : []), ...localeProblems(value, `${path}.${key}`)]);
};

/** The arrays of a language file, by their keys. */
const arraysOf = (node: unknown, path = ''): string[] => (Array.isArray(node) ? [`${path} array`]
  : typeof node === 'object' && node !== null ? Object.entries(node).flatMap(([key, value]) => arraysOf(value, path === '' ? key : `${path}.${key}`)) : []);

/** What a language file breaks of the form of ADR 134 (point 4): an array anywhere, the problems of its section locale. */
const formProblems = (tree: object): string[] => [...arraysOf(tree), ...('locale' in tree ? localeProblems(tree.locale, 'locale') : [])];

/** The forms a language reads for a plural: those of the integers, and those of the decimals for a duration or a lead time (1.5 minutes: Czech gives `many`, which no integer reaches). */
const formsRead = (rules: Intl.PluralRules, base: string) => {
  const counts = [...Array.from({ length: 200 }, (_, count) => count), ...(/^sheet\.(?:duration_|lead_time_value\.)/.test(base) ? [0.5, 1.5, 2.25] : [])];
  return new Set(['other', ...counts.map((count) => rules.select(count))]);
};

describe('one language, one file and one line of the configuration (NF12, S-NF-17, B-8.1-20)', () => {
  it('the languages of the interface are the files of locales/, read by one pattern, French the default', () => {
    expect([...BUNDLED_LANGUAGES].sort()).toEqual([...files].sort());
    // One pattern, but the file of the default language, which comes with the page: no file both read with the page and
    // asked later, which the build warns about (audit 3.2 UX-MIN-01).
    expect(readFileSync(join(src, 'shared/i18n/i18n.ts'), 'utf8'))
      .toMatch(new RegExp(`import\\.meta\\.glob<Messages>\\(\\['\\./locales/\\*\\.json', '!\\./locales/${DEFAULT_LANGUAGE}\\.json'\\]`));
    expect(files).toContain(DEFAULT_LANGUAGE);
  });

  it('no script but the configuration of i18n writes the code of a language, nor casts a language to a list of them', () => {
    expect(scripts.length).toBeGreaterThan(150);
    const found = scripts.flatMap((file) => writtenLanguages(readFileSync(join(src, file), 'utf8'), file, files));
    expect(found.filter((place) => !place.startsWith('shared/i18n/i18n.ts:'))).toEqual([]);
    expect(found.map((place) => place.replace(/:\d+ /, ' '))).toEqual([`shared/i18n/i18n.ts '${DEFAULT_LANGUAGE}'`]);
  });

  it('every language file has the keys of the default one, the plural forms of its language and the same variables: a new file is complete', () => {
    const variables = (text: string) => [...new Set([...text.matchAll(/{{\s*([^}]+?)\s*}}/g)].map((match) => match[1]))].sort().join();
    const french = read(DEFAULT_LANGUAGE);
    const plurals = pluralsOf(french.keys(), french);
    const isPlural = (key: string) => plurals.has(baseOf(key) ?? '');
    for (const code of files) {
      const mine = read(code);
      const rules = new Intl.PluralRules(code);
      const problems = [
        ...[...french].filter(([key]) => !isPlural(key)).flatMap(([key, text]) => {
          const translated = mine.get(key);
          if (translated === undefined) return [`missing ${key}`];
          return variables(translated) === variables(text) ? [] : [`variables of ${key}`];
        }),
        ...[...plurals].flatMap((base) => [...formsRead(rules, base)].filter((form) => !mine.has(`${base}_${form}`)).map((form) => `missing ${base}_${form}`)),
        ...[...mine.keys()].filter((key) => !french.has(key) && !isPlural(key)).map((key) => `unknown ${key}`),
      ];
      expect([code, problems]).toEqual([code, []]);
    }
  });

  it('a plural form its language never reads is refused; a decimal duration or lead time keeps the forms a decimal reaches', () => {
    const french = read(DEFAULT_LANGUAGE);
    const plurals = pluralsOf(french.keys(), french);
    const useless: Record<string, string[]> = {};
    for (const code of files) {
      const rules = new Intl.PluralRules(code);
      const keys = [...read(code).keys()].filter((key) => {
        const base = baseOf(key);
        return base !== undefined && plurals.has(base) && !formsRead(rules, base).has(key.slice(base.length + 1));
      });
      if (keys.length > 0) useless[code] = keys;
    }
    expect(useless).toEqual({});
  });

  it('a plural form a language needs and its file lacks is found, as a variable lost', () => {
    const forms = (code: string) => new Set(Array.from({ length: 200 }, (_, count) => new Intl.PluralRules(code).select(count)));
    expect(forms('pl')).toEqual(new Set(['one', 'few', 'many']));
    expect(forms('ja')).toEqual(new Set(['other']));
    expect(new Intl.PluralRules('cs').select(1.5)).toBe('many');
  });

  it('detects a code of a language written in a script, and a cast to a list of languages', () => {
    expect(writtenLanguages("const english = language === 'en';", 'a.ts', ['fr', 'en'])).toEqual(["a.ts:1 'en'"]);
    expect(writtenLanguages("const shown = language as 'fr' | 'en';", 'a.ts', ['fr', 'en'])).toEqual(["a.ts:1 'fr'", "a.ts:1 'en'"]);
    expect(writtenLanguages('const a = <p lang="fr">{t(\'k\')}</p>;', 'a.tsx', ['fr', 'en'])).toHaveLength(1);
    expect(writtenLanguages("const a = i18n.language; const b = t('languages.fr'); type Side = 'top' | 'left';", 'a.ts', ['fr', 'en'])).toEqual([]);
  });

  it('detects a plural form a language never reads, and keeps the one a decimal reaches', () => {
    const rules = (code: string) => new Intl.PluralRules(code);
    expect(formsRead(rules('ja'), 'steps').has('one')).toBe(false);
    expect(formsRead(rules('zh'), 'sheet.duration_value').has('one')).toBe(false);
    expect(formsRead(rules('cs'), 'steps').has('many')).toBe(false);
    expect(formsRead(rules('cs'), 'sheet.lead_time_value.day').has('many')).toBe(true);
    expect(formsRead(rules('cs'), 'sheet.duration_value').has('many')).toBe(true);
    expect(formsRead(rules('en'), 'steps')).toEqual(new Set(['one', 'other']));
  });
});

describe('the properties of a language, under locale (ADR 134, point 4)', () => {
  it('each leaf under locale is none or non-empty elements separated by bars, no file holds an array, no key name ends with a plural form', () => {
    for (const code of files) expect([code, formProblems(JSON.parse(readFileSync(join(LOCALES, `${code}.json`), 'utf8')) as object)]).toEqual([code, []]);
  });

  it('detects an array, an empty value, an empty element, a variable, and admits one element or several (ADR 134, point 6)', () => {
    expect(formProblems({ app: { list: ['a'] }, locale: { fonts: ['x', 'y'] } })).toEqual(['app.list array', 'locale.fonts array']);
    expect(formProblems({ locale: { help: '' } })).toEqual(["locale.help ''"]);
    expect(formProblems({ locale: { a: 'x||y', b: 'x|', c: ' x', d: 'x | y' } })).toEqual(["locale.a 'x||y'", "locale.b 'x|'", "locale.c ' x'", "locale.d 'x | y'"]);
    expect(formProblems({ locale: { a: '{{name}}', b: '$t(app.name)', c: PRODUCT_NAME, d: 1, e: null } }))
      .toEqual(["locale.a '{{name}}'", "locale.b '$t(app.name)'", `locale.c '${PRODUCT_NAME}'`, 'locale.d 1', 'locale.e null']);
    expect(formProblems({ locale: { units: { minute_one: 'min' } } })).toEqual(['locale.units.minute_one plural']);
    // Admitted: the absence, one element, several, a space inside an element; a plural outside locale is a text like the others.
    expect(formProblems({ locale: { a: 'none', b: 'Shift_JIS', c: 'en|ja', d: 'Yu Gothic UI|Meiryo', e: { f: '分|時間' } }, app: { steps_one: 'x' } })).toEqual([]);
  });
});
