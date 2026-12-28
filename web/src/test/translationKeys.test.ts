// translationKeys.test.ts
// S-D12-02, NF12: every key a component names exists in each language file, a section that lives in a fragment alone included; a key mistyped would show itself on the screen.

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { exists, fragmentFiles, keysOf, languageFiles, sectionsOf, withoutSections } from './textKeys.ts';
import type { TextFile, Texts } from './textKeys.ts';

const src = join(import.meta.dirname, '..');

const filesUnder = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? filesUnder(path) : [path];
});

const scripts = filesUnder(src)
  .map((file) => relative(src, file).split(sep).join('/'))
  .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file) && !file.startsWith('test/') && !file.startsWith('api/generated/'));

const sourceOf = (file: string): string => readFileSync(join(src, file), 'utf8');
const languages = languageFiles();

describe('the keys of the language files named by the components (S-D12-02, NF12)', () => {
  /** The keys the scripts name and a language file does not hold: the sections are those of these files, and of the fragments, which the page never loads. */
  const missingIn = (files: readonly TextFile[], read: readonly string[] = scripts): string[] => {
    // The scripts are read once for the eighteen languages (ADR 083).
    const sections = sectionsOf(...files, ...fragmentFiles());
    const named = read.flatMap((file) => keysOf(sourceOf(file), file, sections).map((place) => ({ ...place, file })));
    return files.flatMap(([name, texts]) => named
      .filter(({ key }) => !exists(texts, key))
      .map(({ key, line, file }) => `${name}: ${file}:${String(line)} '${key}'`));
  };

  // Parsing every script of the application grows with the code: 2 s alone, past 5 s under the full parallel run.
  it('every key a component names is in each language file', () => {
    expect(missingIn(languages)).toEqual([]);
  }, 30_000);

  it('a section left in its fragments, out of the eighteen language files, is told in each of them (lot 13)', () => {
    // Each of these sections lived in its fragments alone, and the guard stayed green: it read its sections in the language files only. A key of a menu, in the object of its command, is known by the fragments alone.
    const named = { attachments: 'attachments.title', left_out: 'left_out.compatible_35', note_export: 'note_export.hide', notes: 'notes.on_map', pmap_copy: 'pmap_copy.menu_map' };
    for (const [section, key] of Object.entries(named)) {
      const missing = missingIn(withoutSections(languages, [section]), scripts.filter((file) => sourceOf(file).includes(`${section}.`)));
      expect([key, languages.map(([name]) => name).filter((name) => !missing.some((place) => place.startsWith(`${name}: `) && place.endsWith(` '${key}'`)))]).toEqual([key, []]);
    }
  });

  it('finds a key mistyped, in a call, a property or an attribute, and leaves the plural forms and the other strings alone', () => {
    const texts: Texts = { sheet: { document: { open: 'Ouvrir', count_one: 'un', count_other: 'plusieurs' } }, app: { name: 'Nom' } };
    const source = [
      "t('sheet.document.opne');",
      "const entry = { label: 'app.nmae' };",
      "const view = <Menu label=\"sheet.document.open\" />;",
      "t('sheet.document.count', { count: 2 });",
      "import { x } from './map.ts'; const file = 'export.pdf'; const word = 'app';",
    ].join('\n');
    const keys = keysOf(source, 'probe.tsx', new Set(Object.keys(texts)));
    expect(keys.filter(({ key }) => !exists(texts, key)).map(({ key }) => key)).toEqual(['sheet.document.opne', 'app.nmae']);
    expect(keys.map(({ key }) => key)).toEqual(['sheet.document.opne', 'app.nmae', 'sheet.document.open', 'sheet.document.count']);
  });

  const fileOf = (texts: Texts): TextFile => ['probe.json', texts];
  /** The keys of a script, then those among them the language file does not hold. */
  const readOf = (source: string, texts: Texts, fragment: Texts = {}) => {
    const keys = keysOf(source, 'probe.tsx', sectionsOf(fileOf(texts), fileOf(fragment))).map(({ key }) => key);
    return { keys, missing: keys.filter((key) => !exists(texts, key)) };
  };

  it('a new section that lives in a fragment alone is told, its key in the object of a command (C1)', () => {
    const read = readOf("const command = { label: 'pmap_copy.menu_map' };", { app: { name: 'Nom' } }, { pmap_copy: { menu_map: 'Enregistrer…' } });
    expect(read).toEqual({ keys: ['pmap_copy.menu_map'], missing: ['pmap_copy.menu_map'] });
  });

  it('a first word mistyped in a call of the translation is told (C2)', () => {
    const read = readOf("t('sheeet.title'); i18next.t('notess.add'); t('sheet.title');", { sheet: { title: 'Fiche' } });
    expect(read).toEqual({ keys: ['sheeet.title', 'notess.add', 'sheet.title'], missing: ['sheeet.title', 'notess.add'] });
  });

  it('a section without any fragment is told, in a call and in the attribute i18nKey, between braces or not (C3)', () => {
    const read = readOf('t(`brand_new.title`); const views = [<Trans i18nKey="other_new.body" />, <Trans i18nKey={\'third_new.body\'} />];', { app: { name: 'Nom' } });
    expect(read.missing).toEqual(['brand_new.title', 'other_new.body', 'third_new.body']);
    expect(read.keys).toEqual(read.missing);
  });

  it('the names of files, the types and the keys made of a value are left alone (C4)', () => {
    const source = [
      "import { x } from './map.ts'; const file = 'export.pdf'; const mime = 'text.plain'; const word = 'app'; t(dynamicKey);",
      "format('text.plain'); t(key, 'text.plain'); const view = <Menu label=\"text.plain\" />;",
    ].join('\n');
    expect(readOf(source, { app: { name: 'Nom' } }, { pmap_copy: { menu_map: 'Enregistrer…' } }).keys).toEqual([]);
  });
});

describe('the keys made of a value (plan 3.1, E11)', () => {
  it('every practice of the assistant names its chip in each language file, the report among them', () => {
    // The chip of a turn reads `assistant.panel.tiles.<intent>.title` (TurnCards, Composer): a practice without it shows its key.
    const declared = /export type Intent = ([^;]+);/.exec(readFileSync(join(src, 'features/assistant/panel/assistantStore.ts'), 'utf8'))?.[1] ?? '';
    const intents = [...declared.matchAll(/'([a-z]+)'/g)].map((match) => match[1] ?? '').filter((intent) => intent !== 'free');
    expect(intents).toContain('report');
    const missing = languages.flatMap(([name, texts]) => intents.filter((intent) => !exists(texts, `assistant.panel.tiles.${intent}.title`)).map((intent) => `${name}: ${intent}`));
    expect(missing).toEqual([]);
  });

  it('every form of reply the host knows names its title in each language file, the comments among them', () => {
    // The head of a reply reads `assistant.panel.forms.<form>` (TurnCards): a form without it shows its key (audit of the copy 64, P1-01).
    const schema = readFileSync(join(src, '../../src/Topogenia.Assistant/ReplySchema.cs'), 'utf8');
    const declared = /IReadOnlyList<string> Forms = \[([^\]]+)\];/.exec(schema)?.[1] ?? '';
    const forms = [...declared.matchAll(/"([a-z]+)"/g)].map((match) => match[1] ?? '');
    expect(forms).toContain('comments');
    const missing = languages.flatMap(([name, texts]) => forms.filter((form) => !exists(texts, `assistant.panel.forms.${form}`)).map((form) => `${name}: ${form}`));
    expect(missing).toEqual([]);
  });

  it('every phase, reason and failure of a translation by batches the host names has its words in each language file', () => {
    // The panel reads `translations.run.phase_<phase>`, `reason_<reason>` and `<failure>` (lot 13): one of them without its words would be left out or told as another.
    const constants = (file: string, name: string) => {
      const declared = new RegExp(`static class ${name}\\s*\\{([^}]*)\\}`).exec(readFileSync(join(src, '../../src/Topogenia.Application/Assistant', file), 'utf8'))?.[1] ?? '';
      return [...declared.matchAll(/const string \w+ = "([a-z_]+)";/g)].map((match) => match[1] ?? '');
    };
    const phases = constants('AssistantTranslationRun.cs', 'Phases');
    const reasons = constants('AssistantTranslationReplies.cs', 'BatchFaults');
    expect(phases).toContain('correcting');
    expect(reasons).toContain('truncated');
    const keys = [...phases.map((phase) => `phase_${phase}`), ...reasons.map((reason) => `reason_${reason}`), 'invalid_reply', 'form_refused', 'other_batch'];
    const missing = languages.flatMap(([name, texts]) => keys.filter((key) => !exists(texts, `translations.run.${key}`)).map((key) => `${name}: ${key}`));
    expect(missing).toEqual([]);
  });
});
