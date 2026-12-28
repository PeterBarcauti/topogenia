// fold.test.ts
// The fold of the interface held equal to the host's by the table of cases they share (ADR 110 points 3 and 8): every case is found or not, at its place of origin; every query of several words holds or not; every single character is kept beside a longer word or not, read by code point; the cases of 3.5.0 never change.

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { findFoldedWord, foldedTerms, foldedWord, foldText, holdsTerms, type TextPlace } from './fold.ts';

interface Case {
  readonly name: string;
  readonly text: string;
  readonly word: string;
  readonly found: boolean;
  readonly start: number | null;
  readonly length: number | null;
}

/** A query of several words (R9): whether every word is in the text; its marks are the host's to check, read here for the fingerprint of 3.5.0 only. */
interface Query {
  readonly name: string;
  readonly text: string;
  readonly query: string;
  readonly found: boolean;
  readonly marks: readonly (readonly number[])[] | null;
}

/** A single character (ADR 110 point 8): its code point, written U+ and its hexadecimal, and whether a word made of it alone is kept beside a longer word. */
interface SingleCharacter {
  readonly name: string;
  readonly character: string;
  readonly kept: boolean;
}

const table = JSON.parse(readFileSync(join(import.meta.dirname, '../../test/oracle/search-fold.json'), 'utf8')) as {
  readonly cases: readonly Case[];
  readonly queries: readonly Query[];
  readonly single_characters: readonly SingleCharacter[];
};

/** The first place of a word in a text, both folded as the host folds them (« fact » finds « Facture »), or null. */
const findFolded = (text: string, word: string): TextPlace | null => {
  const wanted = foldedWord(word);
  return wanted === null ? null : findFoldedWord(text, wanted);
};

/** Whether a query holds in a text, by the cut of the words of the interface. */
const holds = (text: string, query: string): boolean => {
  const terms = foldedTerms(query);
  return terms !== null && holdsTerms(text, terms);
};

describe('the fold of the search', () => {
  it('the table is read whole', () => {
    expect(table.cases.length).toBeGreaterThan(50);
  });

  it.each(table.cases.map((entry) => [entry.name, entry] as const))('every case of the shared table folds as the host folds it: %s', (_name, entry) => {
    const place = findFolded(entry.text, entry.word);
    if (entry.found) expect(place).toEqual({ start: entry.start, length: entry.length });
    else expect(place).toBeNull();
  });

  it.each(table.queries.map((entry) => [entry.name, entry] as const))('every query of the shared table holds or not as on the host: %s', (_name, entry) => {
    expect(table.queries.length).toBeGreaterThanOrEqual(10);
    expect(holds(entry.text, entry.query)).toBe(entry.found);
  });

  it('a query of one word (no space inside) holds where the word alone is found, for every case of the table', () => {
    const single = table.cases.filter((entry) => !/\p{White_Space}/u.test(entry.word.trim()));
    expect(single.length).toBeGreaterThan(40);
    for (const entry of single) expect([entry.name, holds(entry.text, entry.word)]).toEqual([entry.name, findFolded(entry.text, entry.word) !== null]);
  });

  it('folds rune by rune: accents and capitals dropped, ligatures spelled out, spaces made plain, the dakuten kept', () => {
    expect(foldText('Équipe')).toBe('equipe');
    expect(foldText('Straße cœur')).toBe('strasse coeur');
    expect(foldText('a b\tc')).toBe('a b c');
    expect(foldText('が')).not.toBe(foldText('か'));
  });
});

/** The invisible signs of the cases of the plan, written by their code points. */
const IDEOGRAPHIC_SPACE = String.fromCodePoint(0x3000);
const VARIATION_SELECTOR = String.fromCodePoint(0xe0100);

/** The signs and words of the plan (III.L), each the text or the word of a case of the table, and its queries; the same lists in SearchFoldTests on the host. */
const PLAN_WORDS = ['ｶﾞ', 'が', 'ヴ', 'ゔ', 'ヵ', 'ヶ', 'ヽ', 'ゝ', 'ヾ', 'ゞ', 'ー', '・', 'ばらつき', 'バラツキ'];
const PLAN_QUERIES = [`承認${IDEOGRAPHIC_SPACE}印`, `承認${IDEOGRAPHIC_SPACE}か`, `承認${IDEOGRAPHIC_SPACE}ｶ`, '承認 𠀀', `承認 葛${VARIATION_SELECTOR}`, '承認 〆',
  '承認 a', '承認 1', '承認 ・', '承認 ゛', '印 a'];

/**
 * The cases and queries of 3.5.0, first in the table, and the fingerprint of their canonical form: the fields joined by
 * U+001F, the entries by U+001E, the cases and the queries by U+001D, SHA-256 of the UTF-8 bytes; the same on the host.
 */
const CASES_350 = 57;
const QUERIES_350 = 17;
const FINGERPRINT_350 = 'ecd064c7c9117167f0eb3e7acb3ece8d92216d562c756c5e9dbe1300dfea9472';
const FIELD = String.fromCharCode(0x1f);
const ENTRY = String.fromCharCode(0x1e);
const GROUP = String.fromCharCode(0x1d);

const fingerprintOf = (cases: readonly Case[], queries: readonly Query[]): string => {
  const value = (item: string | number | boolean | null): string => (item === null ? 'null' : String(item));
  const caseLines = cases.map((entry) => [entry.name, entry.text, entry.word, value(entry.found), value(entry.start), value(entry.length)].join(FIELD));
  const queryLines = queries.map((entry) => [entry.name, entry.text, entry.query, value(entry.found),
    entry.marks === null ? 'null' : entry.marks.map((mark) => mark.join(',')).join(';')].join(FIELD));
  return createHash('sha256').update(caseLines.join(ENTRY) + GROUP + queryLines.join(ENTRY), 'utf8').digest('hex');
};

/** The character of a code point written U+ and its hexadecimal. */
const characterOf = (entry: SingleCharacter): string => String.fromCodePoint(Number.parseInt(entry.character.slice(2), 16));

/** Whether a word of one character is kept beside a longer word: the query of 承認 and this character keeps its two words. */
const keptBeside = (character: string): boolean => foldedTerms(`承認 ${character}`)?.length === 2;

/** The entries of the table this side answers otherwise than the table: a case, a query, a single character. */
const disagreements = (): string[] => [
  ...table.cases.filter((entry) => {
    const place = findFolded(entry.text, entry.word);
    return entry.found ? place?.start !== entry.start || place.length !== entry.length : place !== null;
  }).map((entry) => `case ${entry.name}`),
  ...table.queries.filter((entry) => holds(entry.text, entry.query) !== entry.found).map((entry) => `query ${entry.name}`),
  ...table.single_characters.filter((entry) => keptBeside(characterOf(entry)) !== entry.kept).map((entry) => `single ${entry.character} ${entry.name}`),
];

describe('the writings without spaces between their words in the search (ADR 110 point 8)', () => {
  it('the same table gives the same answers on both sides', () => {
    const words = new Set(table.cases.flatMap((entry) => [entry.text, entry.word]));
    const queries = new Set(table.queries.map((entry) => entry.query));
    expect(PLAN_WORDS.filter((word) => !words.has(word))).toEqual([]);
    expect(PLAN_QUERIES.filter((query) => !queries.has(query))).toEqual([]);
    expect(table.single_characters.length).toBeGreaterThan(40);
    expect(disagreements()).toEqual([]);
  });

  it.each(table.single_characters.map((entry) => [`${entry.character} ${entry.name}`, entry] as const))(
    'a single character word is kept by the first code point of its fold, tested by code point: %s',
    (_name, entry) => {
      expect(keptBeside(characterOf(entry))).toBe(entry.kept);
    },
  );

  it('no existing case of the table changes', () => {
    expect(table.cases.length).toBeGreaterThan(CASES_350);
    expect(table.queries.length).toBeGreaterThan(QUERIES_350);
    expect(fingerprintOf(table.cases.slice(0, CASES_350), table.queries.slice(0, QUERIES_350))).toBe(FINGERPRINT_350);
  });
});
