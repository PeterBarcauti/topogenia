// noEmDash.test.ts
// No em dash (U+2014) anywhere in the product: sources of the interface and of the server, their tests, the fragments, the language files one by one, the messages of the host, and the documents and tooling of the repository (docs, build, samples, schemas, scripts, files at the root); a sign the code must recognise is written by its escape. Also holds the sentence of SERVEUR_DROITS_INSUFFISANTS, which names both the start of the application and --migrate in every language.

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const src = join(import.meta.dirname, '..');
const root = join(src, '..', '..');
const LOCALES = 'web/src/shared/i18n/locales/';
const EM_DASH = /\u2014/;

/** Built, downloaded or generated folders: none is a source. */
const SKIPPED = new Set(['bin', 'obj', 'node_modules', 'wwwroot', 'dist', 'TestResults', 'test-results', 'playwright-report', '.vs']);
/** Files read as text: binary files (images, fonts, archives) are not. */
const TEXT = /\.(tsx?|mjs|js|json|css|html|cs|csproj|props|sql|resx|md|txt|ya?ml|xml|vtt)$/;

/** Files of a document or of the tooling read as text: the same, plus maps, collections, drawings, solutions and the licence files. */
const DOCUMENT = /\.(tsx?|mjs|js|json|css|html|cs|csproj|props|sql|resx|md|txt|ya?ml|xml|vtt|pmaps?|svg|sln|proj)$|^(LICENSE|NOTICE)$/;

const filesUnder = (dir: string, kind: RegExp = TEXT): string[] => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  if (statSync(path).isDirectory()) return SKIPPED.has(name) ? [] : filesUnder(path, kind);
  return kind.test(name) ? [path] : [];
});
/** The files of a folder itself, without its sub-folders. */
const filesIn = (dir: string, kind: RegExp): string[] => readdirSync(dir).filter((name) => kind.test(name) && statSync(join(dir, name)).isFile()).map((name) => join(dir, name));

const fromRoot = (file: string): string => relative(root, file).split(sep).join('/');

/** The lines of a text that write the em dash itself, as `file:line: text`. */
function emDashLines(text: string, file: string): string[] {
  return text.split('\n').flatMap((line, index) => (EM_DASH.test(line) ? [`${file}:${index + 1}: ${line.trim().slice(0, 160)}`] : []));
}

/** The keys of a language file whose text holds the em dash, as `file: a.b.c`. */
function emDashKeys(messages: unknown, file: string, path = ''): string[] {
  if (typeof messages === 'string') return EM_DASH.test(messages) ? [`${file}: ${path}`] : [];
  if (typeof messages !== 'object' || messages === null) return [];
  return Object.entries(messages).flatMap(([key, value]) => emDashKeys(value, file, path === '' ? key : `${path}.${key}`));
}

const everyText = [join(root, 'src'), join(root, 'tests'), join(root, 'web', 'e2e'), src].flatMap((dir) => filesUnder(dir)).map(fromRoot);
const locales = everyText.filter((file) => file.startsWith(LOCALES) && file.endsWith('.json')).sort();
// The folder of the host by its project path, which the product name check of the architecture admits.
const HOST = 'src/Topogenia.Host/';
const hostMessages = everyText.filter((file) => file.startsWith(HOST) && /^[^/]+\/messages\.[a-z]{2}\.json$/.test(file.slice(HOST.length))).sort();
const read = (file: string): string => readFileSync(join(root, file), 'utf8');
const DOCUMENT_FOLDERS = ['docs', 'build', 'samples', 'schemas', '.github', '.config', 'web/scripts', 'web/public'].map((dir) => join(root, dir)).filter((dir) => existsSync(dir));
const documents = [...DOCUMENT_FOLDERS.flatMap((dir) => filesUnder(dir, DOCUMENT)), ...filesIn(root, DOCUMENT), ...filesIn(join(root, 'web'), DOCUMENT)].map(fromRoot);

describe('no em dash in the product (register F-242)', () => {
  it('no source of the interface, of the server or of their tests writes the em dash, language files aside', () => {
    const sources = everyText.filter((file) => !file.startsWith(LOCALES));
    expect(sources.length).toBeGreaterThan(1500);
    expect(sources.some((file) => file.startsWith('web/src/shared/i18n/fragments/'))).toBe(true);
    expect(sources.flatMap((file) => emDashLines(read(file), file))).toEqual([]);
  });

  it('no message of the host writes the em dash, in any of the eighteen languages', () => {
    expect(hostMessages.length).toBe(36);
    expect(hostMessages.flatMap((file) => emDashLines(read(file), file))).toEqual([]);
  });

  it('no document of the repository writes the em dash: docs, build, samples, schemas, scripts and the files at the root', () => {
    expect(documents).toContain('README.md');
    expect(documents).toContain('web/package.json');
    expect(documents.flatMap((file) => emDashLines(read(file), file))).toEqual([]);
  });

  it('the eighteen language files of the interface are all read', () => {
    expect(locales.length).toBe(18);
  });

  it.each(locales)('no text of %s holds the em dash', (file) => {
    expect(emDashKeys(JSON.parse(read(file)) as unknown, file)).toEqual([]);
  });

  it('detects the em dash written as such, and lets its escape and the other dashes pass', () => {
    const dash = String.fromCodePoint(0x2014);
    expect(emDashLines(`a\nb ${dash} c\n`, 'x.ts')).toEqual([`x.ts:2: b ${dash} c`]);
    expect(emDashLines("const SEPARATORS = /[\\s\\u2014-]/u; // U+2013 and U+2014\nconst a = 'b - c – d';", 'x.ts')).toEqual([]);
    expect(emDashKeys({ a: { b: `x ${dash} y`, c: 'x - y' }, d: [dash] }, 'fr.json')).toEqual(['fr.json: a.b', 'fr.json: d.0']);
  });
});

describe('the refusal of the rights on the database (register F-43)', () => {
  it.each(hostMessages.filter((file) => file.includes('/Startup/')))('%s names the start of the application and --migrate', (file) => {
    const sentence = (JSON.parse(read(file)) as Record<string, string>)['SERVEUR_DROITS_INSUFFISANTS'] ?? '';
    expect([sentence.includes('--migrate'), sentence.includes('db_owner')]).toEqual([true, true]);
  });
});
