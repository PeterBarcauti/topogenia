// inputMethod.test.ts
// One place for the guard of the keys an input method takes (decision 152, points 2, 5 and 6): no script of the interface but keyboard.ts reads isComposing or the legacy key code, read on its sources.

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const src = join(import.meta.dirname, '..');
const code = (file: string): string => readFileSync(join(src, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const filesUnder = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? filesUnder(path) : [path];
});

/** The scripts of the application: the tests, which make the events they send, and their helpers aside. */
const shipped = filesUnder(src)
  .map((file) => relative(src, file).split(sep).join('/'))
  .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file) && !file.startsWith('test/') && !file.startsWith('api/generated/'));

/** The modules whose code matches. */
const where = (pattern: RegExp): string[] => shipped.filter((file) => pattern.test(code(file)));

const COMPOSING = /\bisComposing\b/;
const LEGACY_CODE = /\bkeyCode\b/;

describe('the guard of the keys an input method takes, at one place (decision 152)', () => {
  it('isComposing is read by keyboard.ts alone in the application', () => {
    expect(shipped.length).toBeGreaterThan(150);
    expect(where(COMPOSING)).toEqual(['shared/keyboard/keyboard.ts']);
    expect(where(LEGACY_CODE)).toEqual(['shared/keyboard/keyboard.ts']);
    // What the rule refuses, and what it leaves: a list of codes of indicators is no key code.
    expect('if (event.key !== \'Enter\' || event.nativeEvent.isComposing) return;').toMatch(COMPOSING);
    expect('const { isComposing } = event;').toMatch(COMPOSING);
    expect('return legacy.keyCode === 229;').toMatch(LEGACY_CODE);
    expect('const keyCodes = new Set([\'lead_hours\']);').not.toMatch(LEGACY_CODE);
  });
});
