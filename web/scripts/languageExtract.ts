// languageExtract.ts
// ADR 134, 149: the plugin of vite that serves the extract of the languages, `virtual:language-data`, to the build, the development and the tests: for each file of locales/, under the name of the file, its section locale whole and the texts that web/src/shared/i18n/languageData.ts lists; read from the files at each load and watched, naming no language, writing nothing.

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import type { Plugin } from 'vite';

/** The name the interface imports the extract by. */
export const LANGUAGE_DATA = 'virtual:language-data';
const RESOLVED = `\0${LANGUAGE_DATA}`;

/** The section of a language file that holds the properties of its language, carried whole (ADR 134, point 2). */
const LOCALE = 'locale';

/** The constant of languageData.ts that lists the texts the extract carries beside the section locale. */
const LIST = 'EXTRACTED_TEXTS';

const I18N = join(import.meta.dirname, '..', 'src', 'shared', 'i18n');

/** A language file: its name in locales/ and its text. */
export interface LanguageFile {
  readonly name: string;
  readonly text: string;
}

type Tree = { [key: string]: unknown };

const isTree = (node: unknown): node is Tree => typeof node === 'object' && node !== null && !Array.isArray(node);

/** The key of a language file in the extract: its name without `.json`, as i18n.ts names the language of a file; null for another file. */
const keyOf = (name: string): string | null => /^(.+)\.json$/.exec(name)?.[1] ?? null;

/** The value at a dotted key of a tree, undefined when it has none. */
const valueAt = (tree: Tree, key: string): unknown =>
  key.split('.').reduce<unknown>((node, part) => (isTree(node) && Object.hasOwn(node, part) ? node[part] : undefined), tree);

/** Writes a value at a dotted key of a tree, making the groups on the way. */
function putAt(tree: Tree, key: string, value: unknown): void {
  const parts = key.split('.');
  const last = parts.pop() ?? '';
  let node = tree;
  for (const part of parts) {
    const next = node[part];
    node = isTree(next) ? next : (node[part] = {});
  }
  node[last] = value;
}

/** The extract of the languages: for each language file, under its key, its section locale whole and the texts listed that it holds. */
export function extractOf(files: readonly LanguageFile[], texts: readonly string[]): Record<string, Tree> {
  const extract: Record<string, Tree> = {};
  for (const { name, text } of files) {
    const key = keyOf(name);
    if (key === null) continue;
    const tree = JSON.parse(text) as Tree;
    const entry: Tree = {};
    for (const path of [LOCALE, ...texts]) {
      const value = valueAt(tree, path);
      if (value !== undefined) putAt(entry, path, value);
    }
    extract[key] = entry;
  }
  return extract;
}

/** The expression a constant is written with, through `as` and `satisfies`. */
function writtenValue(node: ts.Expression | undefined): ts.Expression | undefined {
  let value = node;
  while (value !== undefined && (ts.isAsExpression(value) || ts.isSatisfiesExpression(value) || ts.isParenthesizedExpression(value))) value = value.expression;
  return value;
}

/** The texts listed by languageData.ts, read as written there: a list of keys; any other form stops the build. */
export function listedTexts(source: string): string[] {
  const tree = ts.createSourceFile('languageData.ts', source, ts.ScriptTarget.Latest, true);
  const declarations = tree.statements.filter(ts.isVariableStatement).flatMap((statement) => [...statement.declarationList.declarations]);
  const declared = declarations.find((declaration) => ts.isIdentifier(declaration.name) && declaration.name.text === LIST);
  if (declared === undefined) throw new Error(`languageData.ts declares no ${LIST}.`);
  const value = writtenValue(declared.initializer);
  const keys = value !== undefined && ts.isArrayLiteralExpression(value) ? value.elements.filter(ts.isStringLiteral).map((element) => element.text) : null;
  if (keys === null || value === undefined || !ts.isArrayLiteralExpression(value) || keys.length !== value.elements.length) {
    throw new Error(`${LIST} of languageData.ts is not a list of keys written as strings.`);
  }
  return keys;
}

/** The code of the extract read from a folder of language files and the file of the list, each file read given to `watch`. */
export function extractModule(locales: string, list: string, watch: (file: string) => void): string {
  const names = readdirSync(locales).filter((name) => keyOf(name) !== null).sort();
  const files = names.map((name) => ({ name, text: readFileSync(join(locales, name), 'utf8') }));
  for (const file of [...names.map((name) => join(locales, name)), list]) watch(file);
  return `export default ${JSON.stringify(extractOf(files, listedTexts(readFileSync(list, 'utf8'))))};\n`;
}

/** The plugin: resolves `virtual:language-data` and gives it the extract of the language files, in every mode of vite. */
export function languageExtract(locales = join(I18N, 'locales'), list = join(I18N, 'languageData.ts')): Plugin {
  return {
    name: 'language-extract',
    resolveId: (source) => (source === LANGUAGE_DATA ? RESOLVED : null),
    load(id) {
      return id === RESOLVED ? extractModule(locales, list, (file) => { this.addWatchFile(file); }) : null;
    },
  };
}
