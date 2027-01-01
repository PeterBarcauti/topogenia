// texts.ts
// The French texts of the interface as the journeys expect them: read from locales/fr.json, then from the fragments of the tasks not merged yet, never copied by hand; a key missing in both fails the journey with its name.

import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

type Tree = { readonly [key: string]: Tree | string };

const I18N = new URL('../../src/shared/i18n/', import.meta.url);

const read = (url: URL): Tree => JSON.parse(readFileSync(url, 'utf-8').replace(/^\uFEFF/, '')) as Tree;

const isTree = (value: Tree | string | undefined): value is Tree => typeof value === 'object';

/** Adds to a tree the texts it does not have yet; a text it has keeps its value (the merge of the fragments refuses another one). */
function overlay(target: Record<string, Tree | string>, source: Tree): void {
  for (const [key, value] of Object.entries(source)) {
    const present = target[key];
    if (isTree(value)) {
      const branch: Record<string, Tree | string> = isTree(present) ? { ...present } : {};
      overlay(branch, value);
      target[key] = branch;
    } else if (present === undefined) target[key] = value;
  }
}

function textsOf(language: string): Tree {
  const merged: Record<string, Tree | string> = { ...read(new URL(`locales/${language}.json`, I18N)) };
  const fragments = fileURLToPath(new URL('fragments/', I18N));
  for (const name of readdirSync(fragments).filter((file) => file.endsWith(`.${language}.json`)).sort()) overlay(merged, read(new URL(`fragments/${name}`, I18N)));
  return merged;
}

const TEXTS = new Map<string, Tree>();

function lookup(key: string, language = 'fr'): string | undefined {
  const texts = TEXTS.get(language) ?? textsOf(language);
  TEXTS.set(language, texts);
  let node: Tree | string | undefined = texts;
  for (const part of key.split('.')) node = isTree(node) ? node[part] : undefined;
  return typeof node === 'string' ? node : undefined;
}

/**
 * The French text of a key with its values put in, as i18next writes it: `{{name}}` replaced, and for a `count` the form
 * `_one` (0 and 1 in French) or `_other` when the file has them.
 */
export function text(key: string, values: Readonly<Record<string, string | number>> = {}): string {
  const count = values.count;
  const plural = typeof count === 'number' ? lookup(`${key}_${count <= 1 ? 'one' : 'other'}`) : undefined;
  const found = plural ?? lookup(key);
  if (found === undefined) throw new Error(`No French text for ${key}, neither in locales/fr.json nor in a fragment.`);
  return found.replace(/\{\{\s*(\w+)\s*\}\}/g, (whole, name: string) => {
    const value = values[name];
    return value === undefined ? whole : String(value);
  });
}

/** The text of a key in another language of the interface, read the same way; a count takes the form `_other` when the file has it. */
export function textIn(language: string, key: string, values: Readonly<Record<string, string | number>> = {}): string {
  const one = values.count === 1 || (language === 'fr' && values.count === 0);
  const plural = typeof values.count === 'number' ? lookup(`${key}_${one ? 'one' : 'other'}`, language) ?? lookup(`${key}_other`, language) : undefined;
  const found = plural ?? lookup(key, language);
  if (found === undefined) throw new Error(`No text in ${language} for ${key}, neither in its locale nor in a fragment.`);
  return found.replace(/\{\{\s*(\w+)\s*\}\}/g, (whole, name: string) => {
    const value = values[name];
    return value === undefined ? whole : String(value);
  });
}
