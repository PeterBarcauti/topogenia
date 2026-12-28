// textKeys.ts
// The keys of the texts of the interface for the guards of the language files: the eighteen files of locales/ and the fragments of the tasks read from the disk, the keys a script names, the keys a fragment declares, and whether a language file holds a key.

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';

export type Texts = { readonly [key: string]: string | Texts };
/** A file of texts with its name: `fr.json` of locales/, `36-lot13-t27.fr.json` of fragments/. */
export type TextFile = readonly [name: string, texts: Texts];

const I18N = join(import.meta.dirname, '..', 'shared', 'i18n');

/** The files of texts of a folder of shared/i18n, by their names. */
const textFilesOf = (folder: 'locales' | 'fragments'): TextFile[] => readdirSync(join(I18N, folder)).filter((name) => name.endsWith('.json')).sort()
  .map((name) => [name, JSON.parse(readFileSync(join(I18N, folder, name), 'utf8')) as Texts]);

/** The language files, the only ones the page loads. */
export const languageFiles = (): TextFile[] => textFilesOf('locales');
/** The fragments of the tasks, which the page never loads: a key left there alone shows itself on the screen. */
export const fragmentFiles = (): TextFile[] => textFilesOf('fragments');

/** Whether a key names a text, a group of texts, or a text with plural forms (`key_one`, `key_other`) of a language file. */
export function exists(texts: Texts, key: string): boolean {
  const parts = key.split('.');
  const last = parts.pop() ?? '';
  let group: Texts | string | undefined = texts;
  for (const part of parts) group = typeof group === 'object' ? group[part] : undefined;
  if (typeof group !== 'object') return false;
  return last in group || `${last}_one` in group || `${last}_other` in group;
}

/** The first words of the keys of the language files and of the fragments: a section that lives in a fragment alone counts too. */
export const sectionsOf = (...files: readonly TextFile[]): ReadonlySet<string> => new Set(files.flatMap(([, texts]) => Object.keys(texts)));

/** Whether a function called is the translation: `t(...)`, `i18next.t(...)`. */
const isTranslation = (called: ts.Expression): boolean => (ts.isIdentifier(called) && called.text === 't') || (ts.isPropertyAccessExpression(called) && called.name.text === 't');

/** Whether a string can only be a key: the first argument of a translation, or the value of an attribute `i18nKey`, between braces or not. */
function isKeyByPlace(node: ts.Node): boolean {
  const { parent } = node;
  if (ts.isCallExpression(parent)) return parent.arguments[0] === node && isTranslation(parent.expression);
  const attribute = ts.isJsxExpression(parent) ? parent.parent : parent;
  return ts.isJsxAttribute(attribute) && ts.isIdentifier(attribute.name) && attribute.name.text === 'i18nKey';
}

interface NamedKey { readonly key: string; readonly line: number }

/** The strings of a script written like a key, some words with a dot between them: those a translation reads, whatever their first word, and the others whose first word is a section. */
export function keysOf(source: string, file: string, sections: ReadonlySet<string>): NamedKey[] {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const found: NamedKey[] = [];
  const visit = (node: ts.Node): void => {
    if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) && /^[a-z][a-z_]*(\.[a-z0-9_]+)+$/.test(node.text)
      && (isKeyByPlace(node) || sections.has(node.text.split('.')[0] ?? ''))) found.push({ key: node.text, line: tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1 });
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return found;
}

/** The keys a fragment declares, each once; the forms of a plural, known by its `_other` in the same group, give its key without them (`too_many` beside `too_large` is a plain key). */
export function declaredKeys(texts: Texts): string[] {
  const keysIn = (group: Texts, path: string): string[] => Object.entries(group).flatMap(([name, value]) => {
    if (typeof value === 'object') return keysIn(value, `${path}${name}.`);
    const base = /^(.*)_(?:zero|one|two|few|many|other)$/.exec(name)?.[1];
    return [`${path}${base !== undefined && `${base}_other` in group ? base : name}`];
  });
  return [...new Set(keysIn(texts, ''))];
}

/** The keys of the fragments a language file does not hold, as `de.json: fragments/36-lot13-t27.fr.json 'note_export.hide'`, sorted: their presence alone, an old fragment keeps the words of its day. */
export function notMerged(fragments: readonly TextFile[], languages: readonly TextFile[]): string[] {
  const declared = fragments.map(([name, texts]) => ({ name, keys: declaredKeys(texts) }));
  return languages.flatMap(([language, texts]) => declared.flatMap(({ name, keys }) => keys
    .filter((key) => !exists(texts, key))
    .map((key) => `${language}: fragments/${name} '${key}'`))).sort();
}

/** The same files without some sections, in memory: what the language files were before a merge. */
export const withoutSections = (files: readonly TextFile[], sections: readonly string[]): TextFile[] => files
  .map(([name, texts]) => [name, Object.fromEntries(Object.entries(texts).filter(([section]) => !sections.includes(section)))]);
