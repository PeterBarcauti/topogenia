// languageExtract.test.ts
// ADR 134, 149: the extract of the languages served by the plugin as `virtual:language-data`: for each language file, under the name of the file, its section locale whole and the texts languageData.ts lists; read from the files at each load, which are watched; the list read as it is written; the plugin names no language.

import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ts from 'typescript';
import extract from 'virtual:language-data';
import { EXTRACTED_TEXTS } from '../src/shared/i18n/languageData.ts';
import { extractModule, extractOf, listedTexts, type LanguageFile } from './languageExtract.ts';

const I18N = join(import.meta.dirname, '..', 'src', 'shared', 'i18n');
const LOCALES = join(I18N, 'locales');

/** The language files, as the plugin reads them. */
const files: LanguageFile[] = readdirSync(LOCALES).filter((name) => name.endsWith('.json')).sort()
  .map((name) => ({ name, text: readFileSync(join(LOCALES, name), 'utf8') }));
const codes = files.map(({ name }) => name.replace(/\.json$/, ''));

/** The strings a script writes that name a language: a code of a language file, or the name of its file. */
function namedLanguages(source: string, known: readonly string[]): string[] {
  const tree = ts.createSourceFile('probe.ts', source, ts.ScriptTarget.Latest, true);
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateLiteralToken(node))
      && known.some((code) => node.text === code || node.text.includes(`${code}.json`))) found.push(node.text);
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return found;
}

describe('the extract of the languages (ADR 134, 149)', () => {
  it('the extract carries the locale section of each language file under the name of the file', () => {
    // Served to the tests by the plugin of vite.config.ts: the extract the files give, one entry for each file.
    expect(extract).toEqual(extractOf(files, EXTRACTED_TEXTS));
    expect(Object.keys(extract)).toEqual(codes);
    for (const { name, text } of files) {
      const { locale } = JSON.parse(text) as { locale?: unknown };
      expect([name, extract[name.replace(/\.json$/, '')]?.locale]).toEqual([name, locale]);
    }
    // The section whole, groups included; no other text unless listed; a file that is not a language file left aside.
    const sample: LanguageFile[] = [
      { name: 'xx.json', text: JSON.stringify({ app: { name: 'X' }, locale: { help: 'xx', units: { minute: 'none', hour: 'h|hr' } } }) },
      { name: 'xx-yy.json', text: JSON.stringify({ app: { name: 'Y' } }) },
      { name: 'notes.md', text: 'not a language' },
    ];
    expect(extractOf(sample, [])).toEqual({ xx: { locale: { help: 'xx', units: { minute: 'none', hour: 'h|hr' } } }, 'xx-yy': {} });
    expect(extractOf(sample, ['app.name', 'app.title'])).toEqual({ xx: { locale: { help: 'xx', units: { minute: 'none', hour: 'h|hr' } }, app: { name: 'X' } }, 'xx-yy': { app: { name: 'Y' } } });
  });

  it('the extract follows the files: a key added to a file is in the extract', () => {
    const folder = mkdtempSync(join(tmpdir(), 'language-extract-'));
    try {
      const list = join(folder, 'languageData.ts');
      writeFileSync(join(folder, 'aa.json'), JSON.stringify({ app: { title: 'T' }, locale: { help: 'aa' } }));
      writeFileSync(list, 'export const EXTRACTED_TEXTS: readonly string[] = [];\n');
      const watched: string[] = [];
      const before = extractModule(folder, list, (file) => watched.push(file));
      // Every file read is watched: the server of development and the tests read the extract again when one changes.
      expect(watched.sort()).toEqual([join(folder, 'aa.json'), list].sort());
      writeFileSync(join(folder, 'aa.json'), JSON.stringify({ app: { title: 'T' }, locale: { help: 'aa', site: 'bb' } }));
      writeFileSync(join(folder, 'bb.json'), JSON.stringify({ app: { title: 'U' } }));
      writeFileSync(list, "export const EXTRACTED_TEXTS: readonly string[] = [\n  // A comment beside a key.\n  'app.title',\n];\n");
      const after = extractModule(folder, list, () => undefined);
      expect([before, after]).toEqual([
        `export default ${JSON.stringify({ aa: { locale: { help: 'aa' } } })};\n`,
        `export default ${JSON.stringify({ aa: { locale: { help: 'aa', site: 'bb' }, app: { title: 'T' } }, bb: { app: { title: 'U' } } })};\n`,
      ]);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });

  it('reads the list of the texts as languageData.ts writes it, a list of keys; any other form stops the build', () => {
    expect(listedTexts(readFileSync(join(I18N, 'languageData.ts'), 'utf8'))).toEqual([...EXTRACTED_TEXTS]);
    expect(listedTexts("export const EXTRACTED_TEXTS: readonly string[] = ['a.b', /* c */ 'c.d'];")).toEqual(['a.b', 'c.d']);
    const refused = ['export const EXTRACTED_TEXTS = [KEY];', 'export const EXTRACTED_TEXTS = names();', 'export const OTHER = [];', 'export const EXTRACTED_TEXTS = [`a.${b}`];'];
    for (const source of refused) expect(() => listedTexts(source)).toThrow('EXTRACTED_TEXTS');
  });

  it('the plugin names no language', () => {
    const source = readFileSync(join(import.meta.dirname, 'languageExtract.ts'), 'utf8');
    expect(codes.length).toBeGreaterThan(10);
    expect(namedLanguages(source, codes)).toEqual([]);
    // The detector is proven: a code, the name of a file, in a string or a template.
    expect(namedLanguages("const first = 'ja'; const file = `${dir}/fr.json`; const word = 'frame';", ['fr', 'ja'])).toEqual(['ja', '/fr.json']);
  });
});
