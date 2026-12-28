// notices.test.mjs
// Tests of the notices of the packages (ADR 159, point 8): the readme of the desktop mode and the one of the server mode, each in three sections, French, English and Japanese, in this order, separated by the line of 114 dashes; each section keeps every token, the Get-FileHash command and the %LOCALAPPDATA% paths of the first one; none names a page of the site under /ja/; run by node --test from the root of the sources.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

/** The notices that build/package.mjs copies into the packages, as README.txt. */
const NOTICES = ['portable-readme.txt', 'server/server-readme.txt'];

/** The line between two sections, longer than the underlines of the titles. */
const SEPARATOR = '-'.repeat(114);

const KANA = /[\p{Script=Hiragana}\p{Script=Katakana}]/u;
const FRENCH_LETTERS = /[àâçéèêëîïôûùüœ]/iu;

/**
 * The sections a notice has, in their order, written here and not read from the languages of the interface: each one
 * named, and known by the letters it is written with.
 */
const SECTIONS = [
  { language: 'French', reads: (text) => FRENCH_LETTERS.test(text) && !KANA.test(text) },
  { language: 'English', reads: (text) => !FRENCH_LETTERS.test(text) && !KANA.test(text) },
  { language: 'Japanese', reads: (text) => KANA.test(text) },
];

const bytesOf = (notice) => readFileSync(new URL(notice, import.meta.url));

/** The sections of a notice: its lines cut at each separator, the blank lines around it left out. */
function sectionsOf(text) {
  const sections = [[]];
  for (const line of text.split('\n')) {
    if (line === SEPARATOR) sections.push([]);
    else sections.at(-1).push(line);
  }
  return sections.map((lines) => lines.join('\n').trim());
}

/** A token of a section: what stands between {{ and }}, written well or not ({{PRODCT}}, {{ PRODUCT }}). */
const tokensOf = (section) => new Set(section.match(/\{\{[^}]*\}\}/g) ?? []);

/** The tokens build/package.mjs replaces in the files it copies, as it writes them in its calls of replaceAll. */
const REPLACED = new Set([...readFileSync(new URL('package.mjs', import.meta.url), 'utf8').matchAll(/\.replaceAll\('(\{\{\w+\}\})'/g)].map((match) => match[1]));

/** The %LOCALAPPDATA% paths of a section, read without the full stop or the comma that follows them. */
const pathsOf = (section) => new Set((section.match(/%LOCALAPPDATA%(?:\\[\w{}.-]+)*/g) ?? []).map((path) => path.replace(/[.,]+$/, '')));

for (const notice of NOTICES) {
  describe(`the notice ${notice}`, () => {
    const bytes = bytesOf(notice);
    const text = bytes.toString('utf8');
    const sections = sectionsOf(text);
    const [first] = sections;

    it('is UTF-8 without a byte order mark, with line ends of one character', () => {
      assert.notDeepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
      assert.equal(Buffer.from(text, 'utf8').equals(bytes), true);
      assert.equal(text.includes('\r'), false);
    });

    it('has exactly three sections, French, English, Japanese, separated by the line of 114 dashes', () => {
      assert.deepEqual(sections.map((section, index) => (SECTIONS[index]?.reads(section) ? SECTIONS[index].language : `section ${index + 1}`)),
        SECTIONS.map((section) => section.language));
      assert.ok(sections.every((section) => section.length > 0));
    });

    it('carries in each section the same {{...}} tokens as the first one, each one a token that build/package.mjs replaces', () => {
      assert.ok(tokensOf(first).size > 0);
      for (const [index, section] of sections.entries()) {
        assert.deepEqual([...tokensOf(section)].sort(), [...tokensOf(first)].sort(), `${SECTIONS[index]?.language}`);
        assert.deepEqual([...tokensOf(section)].filter((token) => !REPLACED.has(token)), [], `${SECTIONS[index]?.language}`);
      }
    });

    it('says in each section what the first one says of SmartScreen', () => {
      for (const [index, section] of sections.entries()) assert.equal(section.includes('SmartScreen'), first.includes('SmartScreen'), `${SECTIONS[index]?.language}`);
    });

    it('keeps in each section the Get-FileHash command of the first one, byte for byte', () => {
      const commands = first.split('\n').filter((line) => line.includes('Get-FileHash'));
      assert.equal(commands.length, 1);
      for (const [index, section] of sections.entries()) {
        assert.ok(section.split('\n').includes(commands[0]), `${SECTIONS[index]?.language} lacks ${commands[0]}`);
      }
    });

    it('keeps in each section the %LOCALAPPDATA% paths of the first one', () => {
      for (const [index, section] of sections.entries()) {
        assert.deepEqual([...pathsOf(first)].filter((path) => !pathsOf(section).has(path)), [], `${SECTIONS[index]?.language}`);
      }
    });

    it('names no page of the site under /ja/', () => {
      assert.deepEqual(sections.filter((section) => section.includes('/ja/')).map((section) => section.split('\n')[0]), []);
    });
  });
}

describe('the reading of a notice', () => {
  it('reads the paths without the stop that follows them, and stops at a letter of another script', () => {
    const paths = pathsOf('Data: %LOCALAPPDATA%\\{{PRODUCT}}. Settings: %LOCALAPPDATA%\\{{PRODUCT}}\\settings.json, then \u3068 %LOCALAPPDATA%\\X\u306b');
    assert.deepEqual([...paths], ['%LOCALAPPDATA%\\{{PRODUCT}}', '%LOCALAPPDATA%\\{{PRODUCT}}\\settings.json', '%LOCALAPPDATA%\\X']);
  });

  it('reads a token written badly as a token, and knows the tokens that build/package.mjs replaces', () => {
    assert.deepEqual([...tokensOf('{{PRODCT}}.exe, {{ PRODUCT }}, {{}} and {{VERSION}}')], ['{{PRODCT}}', '{{ PRODUCT }}', '{{}}', '{{VERSION}}']);
    assert.deepEqual([...REPLACED].sort(), ['{{PRODUCT}}', '{{VERSION}}', '{{product}}']);
  });

  it('cuts at the line of 114 dashes only, never at the underline of a title', () => {
    assert.deepEqual(sectionsOf(`A\n-\nB\n\n${SEPARATOR}\n\nC\n${'-'.repeat(113)}\nD`), ['A\n-\nB', `C\n${'-'.repeat(113)}\nD`]);
  });
});
