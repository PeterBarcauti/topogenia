// workbook.ts
// The workbook of the translations built in the browser: the texts with their hidden key and their field, the comments of presentation of the steps and of the flows after what they comment (ADR 099 revised, lot J10; lot 13, cadrage 6.2), one column per configured language with its translations of today, the state of those to review, the instruction with the glossary of the project, the hidden sheet of control (annex B 5, ADR 065).

import type { Worksheet } from 'exceljs';
import { WORKBOOK_TYPE } from '../../../shared/download.ts';
import { listed } from '../../../shared/i18n/assembly.ts';
import { PRODUCT_NAME, type Translate } from '../../../shared/i18n/i18n.ts';
import { LANE_TINTS } from '../../../shared/theme/laneTints.ts';
import { givenIn, shownIn } from './given.ts';
import { rowsInOrder } from './readingOrder.ts';
import type { ContentCode, TextsToTranslate, WorkbookRow } from './workbookRows.ts';

/**
 * The columns of the sheet of the texts (1 = A): the hidden key `type:id:field` (`type:id` for a comment of presentation),
 * what the workbook gave (hidden), the item, its field, the code, the context, the state, then the languages (B-5-07;
 * lot 13, cadrage 6.2).
 */
export const COLUMNS = { key: 1, given: 2, type: 3, field: 4, code: 5, context: 6, state: 7, firstLanguage: 8 } as const;

/** The hidden sheet that ties a workbook to its project, named after the product in every language (B-5-12, AR-28). */
export const CONTROL_SHEET = PRODUCT_NAME;

/** The rows of the sheet of control, read back by their name in the first column; the last one, the number of the first column of a language, is absent from a workbook of the 3.5. */
export const CONTROL = { project: 'project', scope: 'scope', languages: 'languages', sheet: 'sheet', firstLanguage: 'first_language' } as const;

/** The header of the texts: the light blue of the charter (the 1.x used the same shade). */
const HEADER_FILL = `FF${LANE_TINTS.find((tint) => tint.key === 'sky')?.pastel.slice(1) ?? 'FFFFFF'}`;

/** The text format of Excel: every text and every empty translation column stays a text so formula prefixes never run nor alter the round-trip (AR-130). */
const TEXT_FORMAT = '@';
const TEXT_STYLE = { numFmt: TEXT_FORMAT } as const;

/** The instruction for the AI: its paragraphs, then the glossary of the project, one term a line (B-5-10, B-5-11). */
export interface Instruction {
  readonly paragraphs: readonly string[];
  readonly glossary: readonly string[];
}

/** What a workbook holds: the scope asked of the host, the part of the project. */
export interface WorkbookChoice {
  readonly scope: string;
  readonly content: ContentCode;
}

const NOTHING_LEFT_OUT: WorkbookChoice = { scope: 'missing', content: 'all' };

/**
 * The instruction in the languages of the workbook; the glossary is a setting of the project, never a text of the code
 * (B-8.1-45). Before its lengths, what a cell already filled is and what « À revoir » asks for, where bringing a
 * translation back confirms it; then the lengths of the sheets and of the notes, unless the map alone is given.
 */
export function instructionOf(languages: readonly string[], glossary: string | null, t: Translate, { scope, content }: WorkbookChoice = NOTHING_LEFT_OUT): Instruction {
  const terms = (glossary ?? '').split(/\r?\n/).filter((line) => line.trim() !== '');
  const written = t('translations.instruction', {
    sheet: t('translations.sheet_texts'), languages: languages.map((language) => language.toUpperCase()).join(', '),
  }).split('\n');
  const paragraphs = [
    ...written.slice(0, -1), t('translations.instruction_given'), ...(scope === 'missing' ? [] : [t('translations.instruction_review')]),
    ...(content === 'map' ? [] : [t('translations.instruction_limits')]), ...written.slice(-1),
  ];
  return { paragraphs: terms.length === 0 ? paragraphs : [...paragraphs, t('translations.instruction_glossary')], glossary: terms };
}

/** The instruction as one text, as « Copy the instruction » puts it in the clipboard (B-5-15). */
export function instructionText(instruction: Instruction, t: Translate): string {
  const glossary = instruction.glossary.length === 0 ? [] : ['', t('translations.glossary'), ...instruction.glossary];
  return [...instruction.paragraphs, ...glossary].join('\n');
}

/**
 * The cells of a row, in the order of {@link COLUMNS}: an empty one is left without a value. « To review » is said where
 * a translation brought back confirms it: with the texts that lack alone (`missing`), every one typed by hand stays as it is.
 */
function cellsOf(row: WorkbookRow, { languages, scope }: TextsToTranslate, t: Translate): (string | null)[] {
  const review = languages.filter((language) => scope !== 'missing' && row.stale.includes(language)).map((language) => language.toUpperCase());
  const cells = [
    row.field === null ? `${row.type}:${row.id}` : `${row.type}:${row.id}:${row.field}`, givenIn(row, languages, scope),
    t(`translations.types.${row.type}`), row.field === null ? '' : t(`translations.fields.${row.field}`), row.code, row.context,
    review.length === 0 ? '' : t('translations.state_review', { languages: listed(review, t) }),
    ...languages.map((language) => (language === row.language ? row.original : shownIn(row, language, scope) ?? '')),
  ];
  return cells.map((cell) => (cell === '' ? null : cell));
}

/** One row a text, its original in the column of its language, its translations of today in the others, a cell to fill empty; frozen pane, filter, wrapping, text format on every column (B-5-07 to B-5-09, AR-130). */
function writeTexts(sheet: Worksheet, list: TextsToTranslate, whole: TextsToTranslate, t: Translate): void {
  sheet.columns = [
    { header: 'id', width: 10, style: TEXT_STYLE },
    { header: 'given', width: 10, style: TEXT_STYLE },
    { header: t('translations.column_type'), width: 14, style: TEXT_STYLE },
    { header: t('translations.column_field'), width: 16, style: TEXT_STYLE },
    { header: t('translations.column_code'), width: 18, style: TEXT_STYLE },
    { header: t('translations.column_context'), width: 40, style: TEXT_STYLE },
    { header: t('translations.column_state'), width: 16, style: TEXT_STYLE },
    ...list.languages.map((language) => ({ header: language.toUpperCase(), width: 50, style: TEXT_STYLE })),
  ];
  for (const row of rowsInOrder(list, whole)) sheet.addRow(cellsOf(row, list, t));
  const head = sheet.getRow(1);
  head.font = { bold: true };
  head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_FILL } };
  for (const column of [COLUMNS.key, COLUMNS.given]) sheet.getColumn(column).hidden = true;
  list.languages.forEach((_, index) => {
    sheet.getColumn(COLUMNS.firstLanguage + index).alignment = { wrapText: true, vertical: 'top' };
  });
  sheet.autoFilter = { from: { row: 1, column: COLUMNS.type }, to: { row: 1, column: COLUMNS.firstLanguage + list.languages.length - 1 } };
}

function writeInstruction(sheet: Worksheet, instruction: Instruction, t: Translate): void {
  sheet.getColumn(1).width = 110;
  sheet.getColumn(1).numFmt = TEXT_FORMAT;
  sheet.getColumn(1).alignment = { wrapText: true, vertical: 'top' };
  sheet.addRow([t('translations.instruction_title')]).font = { bold: true, size: 13 };
  sheet.addRow([]);
  for (const paragraph of instruction.paragraphs) sheet.addRow([paragraph]);
  if (instruction.glossary.length === 0) return;
  sheet.addRow([]);
  sheet.addRow([t('translations.glossary')]).font = { bold: true };
  for (const term of instruction.glossary) sheet.addRow([term]);
}

/** What a workbook is built with, beside its texts: the part of the project they were cut to, and the texts of the whole project, where the places of the comments are read ({@link rowsInOrder}). */
export interface WorkbookParts {
  readonly content?: ContentCode;
  readonly whole?: TextsToTranslate;
}

/** The workbook to download: the texts, the instruction with the glossary, the sheet of control kept out of sight (`veryHidden`). */
export async function buildWorkbook(list: TextsToTranslate, glossary: string | null, t: Translate, { content = 'all', whole = list }: WorkbookParts = {}): Promise<Blob> {
  const { default: ExcelJS } = await import('exceljs');
  const book = new ExcelJS.Workbook();
  book.creator = PRODUCT_NAME;
  book.created = new Date();
  const textsSheet = t('translations.sheet_texts');
  writeTexts(book.addWorksheet(textsSheet, { views: [{ state: 'frozen', ySplit: 1 }] }), list, whole, t);
  writeInstruction(book.addWorksheet(t('translations.sheet_instruction')), instructionOf(list.languages, glossary, t, { scope: list.scope, content }), t);
  const control = book.addWorksheet(CONTROL_SHEET, { state: 'veryHidden' });
  control.getColumn(1).numFmt = TEXT_FORMAT;
  control.getColumn(2).numFmt = TEXT_FORMAT;
  control.addRow([CONTROL.project, list.project_id]);
  control.addRow([CONTROL.scope, list.scope]);
  control.addRow([CONTROL.languages, list.languages.join(',')]);
  control.addRow([CONTROL.sheet, textsSheet]);
  control.addRow([CONTROL.firstLanguage, String(COLUMNS.firstLanguage)]);
  const buffer = await book.xlsx.writeBuffer();
  return new Blob([buffer], { type: WORKBOOK_TYPE });
}
