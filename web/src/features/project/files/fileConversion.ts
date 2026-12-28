// fileConversion.ts
// The files the opening of a process reads besides the .pmap (plan 3.1, L5 to L7): a table (.xlsx, .csv, and as text .tsv or .txt) or a Mermaid flowchart (.mmd, .md) made into the text of a .pmap before it is sent, their text read in its encoding (ADR 149, point 4), a table in the layers of its languages and the names by default in the language of the content (plan III.C, C2), the copy an image SVG carries read out of it, so that the host reads it with its own rules; a workbook of macros or of the former Excel refused plainly.

import { i18next, type Translate } from '../../../shared/i18n/i18n.ts';
import { decodeText, EncodingError } from '../../../shared/text/decodeText.ts';
import { mermaidToPmap } from './mermaidImport.ts';
import { pmapOfSvg } from './svgCopy.ts';
import { TableError, tableToPmap } from './tableImport.ts';
import { contentText, type TableLanguages } from './tableLanguage.ts';
import { csvRows, workbookSheets } from './tableRead.ts';

/** The extensions the dialog of the opening takes, the .pmap first. */
export const OPENED_FILES = '.pmap,.pmaps,application/json,.xlsx,.csv,.tsv,.txt,.mmd,.md,.svg';

/** The extensions of a table written as text, opened as a CSV: the tabulation of a .tsv or of the Unicode text of Excel is one of its separators. */
const TEXT_TABLES = ['.csv', '.tsv', '.txt'] as const;

/** The first bytes of a ZIP archive, which a package of exchange is: read as text, never the start of a .pmap (AR-154). */
export const ZIP_SIGNATURE = 'PK\u0003\u0004';

/** The name of a file without its extension: the name of the project proposed. */
const baseOf = (name: string): string => name.replace(/\.[^.]+$/, '');

/**
 * The text of a table or a diagram received, in the encoding chosen, else in the one found for the language of the
 * interface (ADR 149, point 4). TableError for bytes that encoding does not read, its EncodingError as its cause.
 */
async function textOf(file: File, encoding: string | undefined): Promise<string> {
  try {
    return decodeText(await file.arrayBuffer(), i18next.language, { chosen: encoding }).text;
  } catch (failure) {
    if (failure instanceof EncodingError) throw new TableError('files.unreadable', {}, { cause: failure });
    throw failure;
  }
}

/**
 * The text of the `.pmap` of a file that is not one: a workbook, a table written as text or a Mermaid flowchart as a
 * process, read in the encoding chosen when there is one, the copy an image carries; null for any other file, read as it
 * is. A table read in the layers of its languages (plan III.C, C2): the interface, the language chosen for the content
 * (the one its headers name, preselected, when none is) and the languages configured; the points in the interface, the
 * names by default in the language of the content. TableError for a table not understood, for bytes its encoding does not
 * read, or for a workbook of macros or of the former format of Excel.
 */
export async function pmapOfFile(file: File, t: Translate, raciLetters?: string, encoding?: string, languages: Omit<TableLanguages, 'interface'> = {}): Promise<string | null> {
  const name = file.name.toLowerCase();
  const reading: TableLanguages = { ...languages, interface: i18next.language };
  if (name.endsWith('.xlsx')) return tableToPmap(await workbookSheets(await file.arrayBuffer()), baseOf(file.name), t, raciLetters, reading);
  if (TEXT_TABLES.some((extension) => name.endsWith(extension))) return tableToPmap([{ name: baseOf(file.name), rows: csvRows(await textOf(file, encoding)) }], baseOf(file.name), t, raciLetters, reading);
  if (name.endsWith('.mmd') || name.endsWith('.md')) return mermaidToPmap(await textOf(file, encoding), name.endsWith('.md'), baseOf(file.name), t, contentText(languages.chosen ?? i18next.language, t));
  if (name.endsWith('.svg')) return pmapOfSvg(await file.text());
  if (name.endsWith('.xlsm') || name.endsWith('.xls')) throw new TableError('files.table.not_xlsx');
  return null;
}

/** The message of a refusal of a file converted, in the language of the interface; null for another failure. */
export const conversionMessage = (failure: unknown, t: Translate): string | null => (failure instanceof TableError ? t(failure.key, failure.values) : null);
