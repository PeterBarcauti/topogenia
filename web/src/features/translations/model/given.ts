// given.ts
// What the workbook of the translations gave in the cells of a row, written in a hidden column and read back with it (lot 13, cadrage 6.2): which translations of today are shown, and a print of each, so that a cell brought back as it was given is not sent as a translation written by the workbook, nor over a text changed since; the language of the original, and its line ends of Windows, which a workbook does not keep.

import type { WorkbookRow } from './workbookRows.ts';

/** The text of a cell as a workbook gives it back: line ends of one character, nothing around. */
const asCell = (text: string): string => text.replace(/\r\n?/g, '\n').trim();

/** The FNV-1a hash of 32 bits of the UTF-16 units of a text. */
const hashOf = (units: Iterable<string>): string => {
  let hash = 0x811c9dc5;
  for (const unit of units) hash = Math.imul(hash ^ unit.charCodeAt(0), 0x01000193);
  return (hash >>> 0).toString(36);
};

/** A short print of the text of a cell, read forwards then backwards with its length: two texts met in one cell share one by no chance worth counting. */
export function printOf(text: string): string {
  const units = asCell(text).split('');
  return [hashOf(units), hashOf(units.reverse()), units.length.toString(36)].join('.');
}

/**
 * The translation of today a cell shows, null for a cell left to fill: with `auto`, an automatic translation is to be made
 * again and is not shown, one typed by hand is, « to review » or not; with `missing` and `all`, every one is.
 */
export function shownIn(row: WorkbookRow, language: string, scope: string): string | null {
  const text = language === row.language ? undefined : row.translations[language];
  return text === undefined || (scope === 'auto' && row.sources[language] !== 'manual') ? null : text;
}

/** What the workbook gave in a row, read back. */
export interface Given {
  /** The language of the original, and its print: an original changed in the workbook is not the one translated. */
  readonly origin: string;
  readonly print: string;
  /** The original was written with the line ends of Windows. */
  readonly windows: boolean;
  /** The print of each translation shown, by language, and whether the translation, « to review », is confirmed when it is brought back as it is. */
  readonly shown: ReadonlyMap<string, { readonly print: string; readonly confirms: boolean }>;
}

/** The mark of an original written with the line ends of Windows, the one of a translation confirmed as it is, and the sign between the parts of the cell. */
const [WINDOWS, CONFIRMS, BETWEEN] = ['+crlf', '!', '|'];

/** The hidden cell of a row: `fr=print|en=print|es!=print`. With `missing` the host protects a translation typed by hand, « to review » or not: brought back as it is, it confirms nothing. */
export function givenIn(row: WorkbookRow, languages: readonly string[], scope: string): string {
  const windows = row.original.includes('\r\n') && !row.original.replaceAll('\r\n', '').includes('\n');
  const prints = languages.flatMap((language) => {
    const text = shownIn(row, language, scope);
    return text === null ? [] : [`${language}${scope !== 'missing' && row.stale.includes(language) ? CONFIRMS : ''}=${printOf(text)}`];
  });
  return [`${row.language}${windows ? WINDOWS : ''}=${printOf(row.original)}`, ...prints].join(BETWEEN);
}

/** The hidden cell read back, null when it is empty or not one of ours; a part of it that is not is left out, its cell then counts as filled by the translator. */
export function readGiven(cell: string | null): Given | null {
  const [first, ...others] = (cell ?? '').split(BETWEEN).flatMap((part) => {
    const [name = '', print = '', ...rest] = part.split('=');
    return name === '' || print === '' || rest.length > 0 ? [] : [{ name, print }];
  });
  if (first === undefined) return null;
  const windows = first.name.endsWith(WINDOWS);
  const shown = new Map(others.map(({ name, print }) => {
    const confirms = name.endsWith(CONFIRMS);
    return [confirms ? name.slice(0, -CONFIRMS.length) : name, { print, confirms }];
  }));
  return { origin: windows ? first.name.slice(0, -WINDOWS.length) : first.name, print: first.print, windows, shown };
}
