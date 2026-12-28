// workbookReader.ts
// The workbook brought back: read only within the bounds of a file opened (CYB-01), checked against its project by the hidden sheet of control, its rows read by their hidden key whatever their order, every form of cell read as text (annex B 5, B-5-16 to B-5-21); a cell brought back as it was given is not sent, a workbook of the 3.5 is read as it was written (lot 13, cadrage 3.3 and 6.2).

import type { CellValue, Row, Workbook, Worksheet } from 'exceljs';
import type { Schema } from '../../../api/client.ts';
import { boundedWorkbook } from '../../project/files/tableRead.ts';
import { COLUMNS, CONTROL, CONTROL_SHEET } from './workbook.ts';
import { printOf, readGiven } from './given.ts';
import { COMMENT_TYPE, FLOW_COMMENT_TYPE, ROWS_MAX } from './workbookRows.ts';

type RowSent = Schema<'TranslationRowBody'>;

/** The codes of a workbook refused before it is sent (B-5-17 to B-5-19; 1.x `FICHIER_SANS_ARIANE` is replaced, AR-28). */
export type WorkbookFault = 'FICHIER_ILLISIBLE' | 'FICHIER_SANS_FEUILLE_PROJET' | 'FICHIER_AUTRE_PROJET';

export class WorkbookError extends Error {
  readonly code: WorkbookFault;

  constructor(code: WorkbookFault) {
    super(code);
    this.name = 'WorkbookError';
    this.code = code;
  }
}

export type ScopeCode = 'missing' | 'auto' | 'all';

const SCOPES: readonly ScopeCode[] = ['missing', 'auto', 'all'];

// The summary of a map is a translated text as well (plan 3.1, lot R); the comment of presentation of a step and the one of a flow have each a type of their own (ADR 099 revised, lot J10).
/** The types a key names without a field: those of the 3.5, whose workbooks have no field, and the comments. */
const TYPES_ALONE: readonly string[] = [...(['project', 'map', 'lane', 'step', 'flow', 'summary'] satisfies readonly Schema<'TranslationObject'>[]), COMMENT_TYPE, FLOW_COMMENT_TYPE];

/** The types a key names with a field (lot 13): every text the host lists. */
const TYPES_WITH_FIELD: readonly string[] = [
  'project', 'map', 'lane', 'step', 'flow', 'summary', 'sheet', 'operation', 'document', 'pain_point', 'note', 'tool',
] satisfies readonly Schema<'TranslationObject'>[];

const FIELDS: readonly string[] = [
  'name', 'label', 'description', 'actor', 'purpose', 'tools', 'free_text', 'text', 'tool', 'action',
] satisfies readonly Schema<'TranslationField'>[];

/** The first column of a language in a workbook of the 3.5, after its key, its item, its code and its context; no column of what it gave. */
const FIRST_LANGUAGE_3_5 = 5;

const IDENTIFIER = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface WorkbookRows {
  readonly scope: ScopeCode;
  /** The rows to send, in the order of the sheet, each with its line and the text of each language column filled, those brought back as they were given left out. */
  readonly rows: readonly RowSent[];
  /** The lines whose key is not one the workbook wrote: they cannot be sent, the report counts them with the items not found. */
  readonly unknownKeys: readonly number[];
  /** The number of translations brought back as the workbook gave them, not sent. */
  readonly untouched: number;
  /** The line of each translation « to review » brought back as it was given: sent, the host confirms it. */
  readonly confirmed: readonly number[];
  /** The original of each line, by the language the workbook noted, none where it cannot be told (a workbook of the 3.5). */
  readonly originals: ReadonlyMap<number, string>;
}

/** The text of a cell whatever its form: rich text, formula, number, link (B-5-21); null for an empty cell, a date or an error. */
export function cellText(value: CellValue | undefined): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') return value.trim() === '' ? null : value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if ('richText' in value) return cellText(value.richText.map((run) => run.text).join(''));
  if ('result' in value) return cellText(value.result);
  if ('text' in value && typeof value.text === 'string') return cellText(value.text);
  return null;
}

/** The type, the identifier and the field of a hidden key `type:id:field`; `type:id`, without a field, for a comment and in a workbook of the 3.5; null when the key is not one the workbook writes. */
export function parseKey(key: string): { readonly type: string; readonly id: string; readonly field: string | null } | null {
  const [type = '', id = '', field, ...rest] = key.split(':');
  if (rest.length > 0 || !IDENTIFIER.test(id)) return null;
  if (field === undefined) return TYPES_ALONE.includes(type) ? { type, id, field: null } : null;
  return TYPES_WITH_FIELD.includes(type) && FIELDS.includes(field) ? { type, id, field } : null;
}

interface Control {
  readonly project: string;
  readonly scope: ScopeCode;
  readonly languages: readonly string[];
  readonly sheet: string;
  /** The first column of a language, null in a workbook of the 3.5, which does not name it. */
  readonly firstLanguage: number | null;
}

/** The settings of the sheet of control, null without it or without one of the values the reading needs. */
function controlOf(book: Workbook): Control | null {
  const sheet = book.getWorksheet(CONTROL_SHEET);
  if (sheet === undefined) return null;
  const values = new Map<string, string>();
  sheet.eachRow((row) => {
    const name = cellText(row.getCell(1).value);
    const value = cellText(row.getCell(2).value);
    if (name !== null && value !== null) values.set(name, value);
  });
  const project = values.get(CONTROL.project);
  const languages = (values.get(CONTROL.languages) ?? '').split(',').filter((language) => language !== '');
  const textsSheet = values.get(CONTROL.sheet);
  const first = values.get(CONTROL.firstLanguage);
  const firstLanguage = first === undefined ? null : Number(first);
  if (project === undefined || languages.length === 0 || textsSheet === undefined) return null;
  // A column that is no number after the ones of the texts is a sheet of control changed: nothing is read at its side.
  if (firstLanguage !== null && !(Number.isInteger(firstLanguage) && firstLanguage > COLUMNS.state)) return null;
  return { project, scope: SCOPES.find((scope) => scope === values.get(CONTROL.scope)) ?? 'missing', languages, sheet: textsSheet, firstLanguage };
}

/** What a row brings back: its cells filled or changed by the translator and its original, whether it is to be sent, what came back as it was given. */
interface CellsRead {
  readonly translations: Record<string, string>;
  readonly sent: boolean;
  readonly untouched: number;
  readonly confirmed: number;
  readonly original: string | undefined;
}

/**
 * The languages of a row. A translation brought back as the workbook gave it is left out, one « to review » excepted,
 * which the host then confirms; the original is given back with the line ends it had. A row is sent unless every cell of
 * it is as it was given: a cell still empty, or an original changed in the workbook, is for the host to say.
 */
function cellsOf(row: Row, { languages, firstLanguage }: Control): CellsRead {
  const given = firstLanguage === null ? null : readGiven(cellText(row.getCell(COLUMNS.given).value));
  const translations: Record<string, string> = {};
  let [untouched, confirmed, sent] = [0, 0, given === null];
  languages.forEach((language, index) => {
    const text = cellText(row.getCell((firstLanguage ?? FIRST_LANGUAGE_3_5) + index).value);
    const shown = given?.shown.get(language);
    const print = printOf(text ?? '');
    const same = shown?.print === print;
    if (same && !shown.confirms) {
      untouched++;
      return;
    }
    if (same) confirmed++;
    if (language !== given?.origin || given.print !== print) sent = true;
    if (text !== null) translations[language] = text;
  });
  const original = given === null ? undefined : translations[given.origin];
  if (given?.windows === true && original !== undefined) translations[given.origin] = original.replaceAll('\n', '\r\n');
  return { translations, sent, untouched, confirmed, original };
}

/** Every row after the header with a key; the original text is left to the host, which reads the column of its language. */
function rowsOf(sheet: Worksheet, control: Control): Omit<WorkbookRows, 'scope'> {
  const rows: RowSent[] = [];
  const unknownKeys: number[] = [];
  const confirmed: number[] = [];
  const originals = new Map<number, string>();
  let untouched = 0;
  sheet.eachRow((row, line) => {
    const key = line === 1 ? null : cellText(row.getCell(COLUMNS.key).value);
    if (key === null) return;
    const parsed = parseKey(key);
    const read = cellsOf(row, control);
    if (read.original !== undefined) originals.set(line, read.original);
    if (parsed === null) {
      unknownKeys.push(line);
      return;
    }
    untouched += read.untouched;
    for (let count = 0; count < read.confirmed; count++) confirmed.push(line);
    if (read.sent) rows.push({ line, ...parsed, original: null, translations: read.translations });
  });
  return { rows, unknownKeys, untouched, confirmed, originals };
}

/**
 * Reads a workbook brought back for a project; a workbook beyond the bounds of a file opened, its size, its archive or its grid
 * (CYB-01), is unreadable before any sheet is walked; one of another project or without its sheets is refused (B-5-16).
 */
export async function readWorkbook(data: ArrayBuffer, projectId: string): Promise<WorkbookRows> {
  let book: Workbook;
  try {
    ({ book } = await boundedWorkbook(data, ROWS_MAX + 1));
  } catch {
    throw new WorkbookError('FICHIER_ILLISIBLE');
  }
  const control = controlOf(book);
  const texts = control === null ? undefined : book.getWorksheet(control.sheet);
  if (control === null || texts === undefined) throw new WorkbookError('FICHIER_SANS_FEUILLE_PROJET');
  if (control.project !== projectId) throw new WorkbookError('FICHIER_AUTRE_PROJET');
  return { scope: control.scope, ...rowsOf(texts, control) };
}
