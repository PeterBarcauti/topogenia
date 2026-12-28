// pageFlow.ts
// The blocks of the sheets laid on pages of the size given, pure: lines already measured by an injected measure, several short sheets to a page, a title or a heading never alone at the foot, a sheet that goes on repeating its title « continued », a line cut by the one rule of the lines (ADR 113, decision 147).

import { breakLines } from '../../../../shared/text/lineBreak.ts';
import { PDF_MARGIN } from '../pdf.ts';
import type { Block } from './sheetBlocks.ts';

export type FlowFace = 'regular' | 'bold';

/** The width in millimetres of a text in a face and a size in points, in its language: jsPDF for Inter, the canvas for a text Inter cannot write. */
export type Measure = (text: string, face: FlowFace, size: number, language?: string) => number;

/** The size of the page the lines are laid on, in millimetres: each page is laid out on its own. */
export interface PageSize {
  readonly width: number;
  readonly height: number;
}

/** A sheet to lay out: its title, the title of its following pages, its blocks. */
export interface FlowSheet {
  readonly title: string;
  readonly continued: string;
  readonly blocks: readonly Block[];
  /** The language of what the sheet holds, its facts, items and free text: the origin language of its step. The labels and headings are those of the interface (B8). */
  readonly language?: string;
  /** The language of the title and of its repetition, which hold the name of the step. */
  readonly titleLanguage?: string;
}

/** A line placed: its left and its baseline in millimetres from the top of its page, and how to write it. */
export interface FlowLine {
  readonly x: number;
  readonly y: number;
  readonly text: string;
  readonly face: FlowFace;
  readonly size: number;
  readonly grey: boolean;
  readonly role: 'title' | 'heading' | 'body';
  /** The language of the text; none for a text of the interface. */
  readonly language?: string;
}

export interface FlowOptions {
  readonly page: PageSize;
  readonly measure: Measure;
  /** The top of the lines on every page, in millimetres; the margin and the room of a header by default. */
  readonly top?: number;
}

/** A point in millimetres. */
const POINT = 25.4 / 72;

/** The room kept above the bottom margin for the footer, as the other pages of the document. */
const FOOTER_ROOM = 6;

/** The default top of the lines: under the title and the classification of a page. */
export const FLOW_TOP = PDF_MARGIN + 17;

/** The column of the value of a fact, and the indent of the text of an item, in millimetres. */
const LABEL_WIDTH = 38;
const ITEM_INDENT = 8;

/**
 * A text cut to a width in a face and a size by the one rule of the lines (decision 147): at its spaces, between two
 * characters of a writing without spaces where its classes allow it, a piece too wide at a grapheme; its own lines kept,
 * an empty line between two paragraphs kept as an empty line.
 */
export function wrapText(text: string, width: number, measure: Measure, face: FlowFace, size: number, language?: string): string[] {
  const by = (line: string): number => measure(line, face, size, language);
  return text.split(/\r?\n/).flatMap((paragraph) => (paragraph.trim() === '' ? [''] : breakLines(paragraph, width, by)));
}

/** A line to place: how it is written, how far it is set in, the room it takes, and whether it must stay on the page of the line after it. */
interface Row {
  readonly text: string;
  readonly face: FlowFace;
  readonly size: number;
  readonly grey: boolean;
  readonly dx: number;
  readonly role: FlowLine['role'];
  readonly before: number;
  readonly advance: number;
  readonly keep: boolean;
  /** A text on the same baseline, at the left: the name of a fact, the number of an item. */
  readonly lead?: { readonly text: string; readonly face: FlowFace };
  /** The language of the text of the row, not of its lead. */
  readonly language?: string;
}

const BODY = { face: 'regular', size: 10, grey: false, dx: 0, role: 'body', before: 0, advance: 5, keep: false } as const satisfies Omit<Row, 'text'>;
const DETAIL = { ...BODY, size: 9, grey: true, advance: 4.5 } as const;
const HEADING = { ...BODY, face: 'bold', size: 11, role: 'heading', before: 3, advance: 6, keep: true } as const;
const TITLE = { ...BODY, face: 'bold', size: 13, role: 'title', before: 6, advance: 7, keep: true } as const;

/** A text wrapped into rows in a style, set in by `dx`, the first row carrying `lead`. */
function rowsOf(text: string, style: Omit<Row, 'text'>, width: number, measure: Measure, lead?: Row['lead'], language?: string): Row[] {
  const own = language === undefined ? {} : { language };
  return wrapText(text, width - style.dx, measure, style.face, style.size, language).map((line, index) => ({ ...style, ...own, text: line, ...(index === 0 && lead !== undefined ? { lead } : {}) }));
}

/**
 * The rows of a block; a fact puts its name on the left and its value in a column, or under it when the name is wide. The
 * headings, the state and the names of facts are texts of the interface, a heading unless its block names a language (the
 * title of a rule); the values, the items and the free text are in the language of their block, else of the sheet (B8), a detail in its own when it says one.
 */
function blockRows(block: Block, width: number, measure: Measure, sheetLanguage?: string): Row[] {
  const language = block.language ?? sheetLanguage;
  if (block.kind === 'heading') return rowsOf(block.text, HEADING, width, measure, undefined, block.language);
  if (block.kind === 'note') return rowsOf(block.text, DETAIL, width, measure);
  if (block.kind === 'fact' && block.label !== undefined) {
    const wide = measure(block.label, 'bold', BODY.size) > LABEL_WIDTH - 2;
    if (wide) return [...rowsOf(block.label, { ...BODY, face: 'bold', keep: true }, width, measure), ...rowsOf(block.text, { ...BODY, dx: 4 }, width, measure, undefined, language)];
    return rowsOf(block.text, { ...BODY, dx: LABEL_WIDTH }, width, measure, { text: block.label, face: 'bold' }, language);
  }
  if (block.kind === 'item') {
    const lead = block.number === undefined ? undefined : { text: block.number, face: 'regular' as const };
    const detail = block.detail === undefined ? [] : rowsOf(block.detail, { ...DETAIL, dx: ITEM_INDENT }, width, measure, undefined, block.detailLanguage ?? language);
    return [...rowsOf(block.text, { ...BODY, dx: ITEM_INDENT }, width, measure, lead, language), ...detail];
  }
  return rowsOf(block.text, BODY, width, measure, undefined, language);
}

/** The room a row and the rows it must stay with take, down to the first that may start a page. */
function chainHeight(rows: readonly Row[], from: number): number {
  let height = 0;
  for (let index = from; index < rows.length; index++) {
    const row = rows[index] as Row;
    height += row.before + row.advance;
    if (!row.keep) break;
  }
  return height;
}

/**
 * The sheets laid on pages of the size given, in their order: each sheet under its title, the sheets following one another
 * on a page; a title or a heading stays with the line after it; a sheet that does not end on its page goes on at the top of
 * the next under its title « continued ». Every page is laid out on `options.page`, whatever the size of the others.
 */
export function flowSheets(sheets: readonly FlowSheet[], options: FlowOptions): FlowLine[][] {
  const { page, measure } = options;
  const top = options.top ?? FLOW_TOP;
  const width = page.width - 2 * PDF_MARGIN;
  const bottom = page.height - PDF_MARGIN - FOOTER_ROOM;
  const pages: FlowLine[][] = [[]];
  let cursor = top;
  const place = (row: Row) => {
    if (cursor !== top) cursor += row.before;
    const y = cursor + row.size * POINT;
    const lines = pages.at(-1) as FlowLine[];
    if (row.lead !== undefined) lines.push({ x: PDF_MARGIN, y, text: row.lead.text, face: row.lead.face, size: row.size, grey: row.grey, role: row.role });
    if (row.text !== '') lines.push({ x: PDF_MARGIN + row.dx, y, text: row.text, face: row.face, size: row.size, grey: row.grey, role: row.role, ...(row.language === undefined ? {} : { language: row.language }) });
    cursor += row.advance;
  };
  for (const sheet of sheets) {
    const title = rowsOf(sheet.title, TITLE, width, measure, undefined, sheet.titleLanguage);
    const again = rowsOf(sheet.continued, TITLE, width, measure, undefined, sheet.titleLanguage);
    const rows = [...title, ...sheet.blocks.flatMap((block) => blockRows(block, width, measure, sheet.language))];
    rows.forEach((row, index) => {
      if (cursor !== top && cursor + chainHeight(rows, index) > bottom) {
        pages.push([]);
        cursor = top;
        if (index >= title.length) again.forEach(place);
      }
      place(row);
    });
  }
  return pages.filter((lines) => lines.length > 0);
}
