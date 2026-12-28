// sheetLayout.ts
// The page of the summary sheet of an improvement, laid out without drawing (ADR 156, § 2.8 of the lot 6): one page A3 or A4 landscape; at the top the project, its two sides or the banner of a proposal, the date and the classification on the right as on the PDF of a map, the sign-off block under them in the order of the language file (locale.signoff_order, ADR 134), its boxes to sign left empty and at least 18 mm on a side; two columns of framed blocks, the thumbnail of a map fitted to its box with its proportions; a list too long for the page cut and ended by « and N more », never a second page; a cell of free text of the countermeasures on two lines at most, wrapped by the one rule of the lines, its row as high as its highest cell; every line measured as it is written or drawn, each with its language (B8).

import type { Schema } from '../../../../api/client.ts';
import { formatLongDate } from '../../../../shared/i18n/formatDate.ts';
import { PRODUCT_NAME } from '../../../../shared/i18n/i18n.ts';
import { textLanguage } from '../../../../shared/i18n/textLanguage.ts';
import type { StreamWriting } from '../../model/valueStream.ts';
import { cutTo, ellipsized, PDF_MARGIN } from '../pdf.ts';
import { wrapText, type FlowFace, type Measure } from '../project/pageFlow.ts';
import { PAPERS, type Paper } from '../wallPrint.ts';
import type { BlockKey, SheetBlock, ImprovementSheetContent, SheetPart } from './sheetContent.ts';
import type { SheetPainPoint, SheetText } from './sheetPainPoints.ts';

type MapView = Schema<'MapView'>;
type Writing = Pick<StreamWriting, 'language' | 't'>;
type Size = { readonly width: number; readonly height: number };

/** A box on the page, in millimetres from its top left corner. */
export interface SheetBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** A line placed: its text and the language it is written in (B8), its left or, aligned on the right, its right edge, its baseline, its face, size and grey. */
export interface SheetLine {
  readonly text: string;
  readonly language: string;
  readonly x: number;
  readonly y: number;
  readonly face: FlowFace;
  readonly size: number;
  readonly grey: boolean;
  readonly right: boolean;
}

/** A frame: a block under its shaded head, or a cell of the sign-off block, a box to sign ruled off under its head over the room left empty. */
export interface SheetFrame extends SheetBox {
  readonly kind: 'block' | 'signoff';
  /** The key of the block, or the token of the cell. */
  readonly name: string;
  /** The height of the head: shaded for a block, ruled off for a box to sign; 0 for a cell of text. */
  readonly head: number;
}

/** A thumbnail: its map, its box, the image fitted in it with its proportions. */
export interface SheetThumbnail {
  readonly map: MapView;
  readonly box: SheetBox;
  readonly image: SheetBox;
}

/** The page laid out: its size, its lines, its frames, its thumbnails. */
export interface SheetLayout {
  readonly page: Size;
  readonly lines: readonly SheetLine[];
  readonly frames: readonly SheetFrame[];
  readonly thumbnails: readonly SheetThumbnail[];
}

/** What the page is laid out from: the content, the paper, the sign-off block asked or not, the day, the texts of the interface, the size of the image of a map, the measure of a line as it is written or drawn. */
export interface SheetLayoutInput {
  readonly content: ImprovementSheetContent;
  readonly paper: Paper;
  readonly signoff: boolean;
  readonly date: Date;
  readonly writing: Writing;
  readonly thumbnail: (map: MapView) => Size;
  readonly measure: Measure;
}

/** The sizes of the body by its paper: the A4 the A3 made smaller; the band and the sign-off block keep theirs. */
interface Style {
  /** The title of a block, a text, a note, in points. */
  readonly title: number;
  readonly body: number;
  readonly small: number;
  /** In millimetres: inside a block, between two parts, between two blocks, between the two columns, the column of a figure. */
  readonly pad: number;
  readonly spacing: number;
  readonly gap: number;
  readonly columns: number;
  readonly figure: number;
  /** The share of the room of a column a thumbnail takes at most, and its least height in millimetres. */
  readonly thumbnail: number;
  readonly least: number;
}

const STYLES: Readonly<Record<Paper, Style>> = {
  a3: { title: 11, body: 9, small: 8, pad: 2.5, spacing: 1, gap: 4, columns: 8, figure: 22, thumbnail: 0.36, least: 30 },
  a4: { title: 8.5, body: 6.5, small: 6, pad: 1.5, spacing: 0.6, gap: 2.5, columns: 6, figure: 16, thumbnail: 0.3, least: 20 },
};

/** In millimetres for a size in points: the height of a row of text, the head of a block; the baseline down a row, as a share of it. */
const LEADING = 0.5;
const HEAD = 0.62;
const BASELINE = 0.74;

/** The band, as on the PDF of a map (writeMapPage): the title, then the date on the right; a side, then the classification on the right; the other side. */
const BAND = { title: 16, size: 10, first: PDF_MARGIN + 4, second: PDF_MARGIN + 11, third: PDF_MARGIN + 16, bottom: PDF_MARGIN + 17, room: 6 } as const;

/** The footer: the room kept above the bottom margin, its baseline under it, its size, as on the other PDF. */
const FOOTER = { room: 6, below: 2, size: 8 } as const;

/** The sign-off block under the classification: a head of 4.5 mm over 19 mm left empty; a box to sign 22 mm wide, a cell of text as wide as its text up to 60 mm. */
const SIGNOFF = { top: PDF_MARGIN + 13, head: 4.5, room: 19, sign: 22, most: 60, size: 8, pad: 1.5 } as const;

/** The cells of the block, in the base order: the fallback of a language file without a right value (ADR 134 point 5). */
const TOKENS = ['drafted', 'checked', 'approved', 'date', 'milestone'] as const;
type Token = (typeof TOKENS)[number];
const SIGNED: ReadonlySet<Token> = new Set<Token>(['drafted', 'checked', 'approved']);

/** The lines of the theme at most: the description of a project may be long. */
const THEME_LINES = 3;

/** The rows a list keeps before the thumbnail of its column is made lower. */
const FIRST_ROWS = 3;

/**
 * The columns of the tables, as shares of the width: one state; a comparison and what its gap says; the countermeasures,
 * the action the widest, so that one of about sixty characters holds on its two lines on A4 as on A3.
 */
const VALUE_COLUMNS = [0.62, 0.38];
const CHANGE_COLUMNS = [0.34, 0.15, 0.15, 0.14, 0.22];
const MEASURE_COLUMNS = [0.22, 0.125, 0.315, 0.13, 0.1, 0.11];

/** The columns of free text of the countermeasures (the pain point, its step, its action, its owner) and the lines a cell of them takes at most. */
const FREE_COLUMNS: ReadonlySet<number> = new Set([0, 1, 2, 3]);
const CELL_LINES = 2;

/** The mark of a text cut short. */
const ELLIPSIS = '\u2026';

/** The columns of the countermeasures as wide as their widest text, the due date and the state, and their most share; a millionth of a millimetre more, so that the width read back from the share never falls short of the text by a rounding. */
const FITTED_COLUMNS = [4, 5];
const MOST_FITTED = 0.2;
const FIT = 1e-6;

/** The room after a cell, and how far a part of the lead time is set in, in millimetres. */
const GUTTER = 1.5;
const INDENT = 3;

/** The blocks of the left column, what was; the others on the right, what was done and what it gave (ADR 156 point 5). */
const LEFT: ReadonlySet<BlockKey> = new Set<BlockKey>(['theme', 'situation', 'causes']);

/** How a cell is written: its face, its size in points, grey or not. */
interface Look {
  readonly face: FlowFace;
  readonly size: number;
  readonly grey: boolean;
}

/** A cell of a row: its text and language, its left in the row and its width, aligned on the right or not, and its look; the lines of a cell of free text, none for a cell of one line, cut to its width as it is placed. */
interface TableCell extends Look {
  readonly text: string;
  readonly language: string;
  readonly dx: number;
  readonly width: number;
  readonly right: boolean;
  readonly lines?: readonly string[];
}

/** A row of a block: its cells and its height; the height of one of its lines when a cell takes more than one. */
interface Row {
  readonly cells: readonly TableCell[];
  readonly height: number;
  readonly line?: number;
}

/** A part to place: rows always kept; rows of a list cut from its end, « and N more » after them; the lines of a text, cut last of all; a thumbnail between its least and its preferred height. */
type Piece =
  | { readonly kind: 'fixed'; readonly rows: readonly Row[] }
  | { readonly kind: 'list'; readonly head: readonly Row[]; readonly rows: readonly Row[]; readonly more: (count: number) => Row; kept: number }
  | { readonly kind: 'text'; readonly rows: readonly Row[]; kept: number }
  | { readonly kind: 'thumbnail'; readonly map: MapView; readonly size: Size; readonly least: number; height: number };

type Cut = Extract<Piece, { kind: 'list' | 'text' }>;

/** A block and its parts to place. */
interface Planned {
  readonly block: SheetBlock;
  readonly pieces: readonly Piece[];
}

/** What the parts are built with: the measure, the style, the width inside a block, the texts of the interface, the room of a column, the size of an image. */
interface Context {
  readonly measure: Measure;
  readonly style: Style;
  readonly width: number;
  readonly writing: Writing;
  readonly room: number;
  readonly thumbnail: (map: MapView) => Size;
}

/** What the page receives as it is laid out. */
interface Out {
  readonly lines: SheetLine[];
  readonly frames: SheetFrame[];
  readonly thumbnails: SheetThumbnail[];
}

const sum = (values: readonly number[]): number => values.reduce((total, value) => total + value, 0);
const rowHeight = (size: number): number => size * LEADING;
const headOf = (style: Style): number => style.title * HEAD;

const cellOf = (text: SheetText, dx: number, width: number, look: Look, right = false): TableCell => ({ text: text.text, language: text.language, dx, width, right, ...look });

/** The language a line is measured in, as the writing is told it: its own, none when it is blank; never guessed (B8, decision 148). */
const languageOf = (language: string): string | undefined => textLanguage(language, '');

/** The width of a text as it is written or drawn, in its language. */
const widthOf = (measure: Measure, text: SheetText, face: FlowFace, size: number): number => measure(text.text, face, size, languageOf(text.language));

/** The width of a line of a text cut or wrapped, in the language of the text. */
const lineWidth = (measure: Measure, language: string, face: FlowFace, size: number) => (line: string): number => measure(line, face, size, languageOf(language));

/** A text wrapped to the width inside a block, a row a line. */
function textRows(text: SheetText, context: Context, look: Look): Row[] {
  return wrapText(text.text, context.width, context.measure, look.face, look.size, languageOf(text.language))
    .map((line) => ({ cells: [cellOf({ text: line, language: text.language }, 0, context.width, look)], height: rowHeight(look.size) }));
}

/** How the cells of a table are set: the shares of its columns, the look of its row, the columns aligned on the right, those in grey and those of free text, the indent of its first cell. */
interface Columns {
  readonly shares: readonly number[];
  readonly look: Look;
  readonly right: ReadonlySet<number>;
  readonly grey: ReadonlySet<number>;
  readonly free?: ReadonlySet<number>;
  readonly indent?: number;
}

/**
 * The lines of a cell of free text, wrapped to its width by the one rule of the lines, CELL_LINES at most; when more are
 * left, the last one kept is wrapped again to the room its ellipsis leaves, so that it ends after a whole word where the
 * rule finds one, then the ellipsis.
 */
function cellLines(text: SheetText, width: number, look: Look, measure: Measure): string[] {
  const language = languageOf(text.language);
  const lines = wrapText(text.text.trim(), width, measure, look.face, look.size, language);
  const last = lines[CELL_LINES - 1];
  if (lines.length <= CELL_LINES || last === undefined) return lines;
  const by = lineWidth(measure, text.language, look.face, look.size);
  const [kept = last] = wrapText(last, width - by(ELLIPSIS), measure, look.face, look.size, language);
  return [...lines.slice(0, CELL_LINES - 1), ellipsized(kept, width, by)];
}

/** A row of a table: each text in its share of the width, an empty one left out, a text of a column of free text on its lines; the row as high as its highest cell. */
function tableRow(texts: readonly (SheetText | null)[], columns: Columns, context: Context): Row {
  const starts = columns.shares.map((_, index) => sum(columns.shares.slice(0, index)) * context.width);
  const cells = texts.flatMap((text, index) => {
    if (text === null || text.text === '') return [];
    const inset = index === 0 ? (columns.indent ?? 0) : 0;
    const width = (columns.shares[index] ?? 0) * context.width - GUTTER - inset;
    const look = { ...columns.look, grey: columns.look.grey || columns.grey.has(index) };
    const cell = cellOf(text, (starts[index] ?? 0) + inset, width, look, columns.right.has(index));
    return [columns.free?.has(index) === true ? { ...cell, lines: cellLines(text, width, look, context.measure) } : cell];
  });
  const line = rowHeight(columns.look.size);
  const most = Math.max(1, ...cells.map((cell) => cell.lines?.length ?? 1));
  return most > 1 ? { cells, height: most * line, line } : { cells, height: line };
}

/** A table of indicators: one state, an indicator and its value; or a comparison, before, after, the gap and what it says in grey; a part of the lead time set in. */
function tablePiece(part: Extract<SheetPart, { kind: 'table' }>, context: Context): Piece {
  const change = part.head.length > VALUE_COLUMNS.length;
  const shares = change ? CHANGE_COLUMNS : VALUE_COLUMNS;
  const right = new Set(change ? [1, 2, 3] : [1]);
  const grey = new Set(change ? [4] : []);
  const { body } = context.style;
  const head = tableRow(part.head, { shares, right, grey, look: { face: 'bold', size: body, grey: false } }, context);
  const rows = part.rows.map((row) => tableRow([...row.cells, ...(change ? [row.said] : [])], {
    shares, right, grey, look: { face: 'regular', size: body, grey: false }, indent: row.part ? INDENT : 0,
  }, context));
  return { kind: 'fixed', rows: [head, ...rows] };
}

/** The last row of a list cut: « and N more », its count in the digits of the language, its plural chosen on the number. */
function moreRow(count: number, context: Context): Row {
  const { t, language } = context.writing;
  const text = t('improvement_sheet.and_more', { count, replace: { count: new Intl.NumberFormat(language).format(count) } });
  return { cells: [cellOf({ text, language }, 0, context.width, { face: 'regular', size: context.style.small, grey: true })], height: rowHeight(context.style.small) };
}

/** A pain point named in a list or a table: its code and its description, in the language of the description. */
const named = (item: SheetPainPoint): SheetText => ({ text: `${item.code.text} ${item.description.text}`, language: item.description.language });

/** The causes or the next steps: a pain point a row, its hours lost a month on the right in grey. */
function listPiece(items: readonly SheetPainPoint[], context: Context): Piece {
  const { body, figure } = context.style;
  const look: Look = { face: 'regular', size: body, grey: false };
  const rows = items.map((item) => ({
    cells: [
      cellOf(named(item), 0, context.width - figure - GUTTER, look),
      ...(item.hours === null ? [] : [cellOf(item.hours, context.width - figure, figure, { ...look, grey: true }, true)]),
    ],
    height: rowHeight(body),
  }));
  return { kind: 'list', head: [], rows, more: (count) => moreRow(count, context), kept: rows.length };
}

/**
 * The shares of the table of the countermeasures: the due date and the state as wide as their widest text, head
 * included, up to a fifth of the width each, so that a date is never cut; the rest shared by the other columns as
 * their base shares.
 */
function measureShares(heads: readonly SheetText[], cells: readonly (readonly (SheetText | null)[])[], context: Context): number[] {
  const { body } = context.style;
  const widest = (index: number): number => {
    const head = heads[index];
    const written = cells.flatMap((row) => row[index] ?? []);
    return Math.max(head === undefined ? 0 : widthOf(context.measure, head, 'bold', body), ...written.map((cell) => widthOf(context.measure, cell, 'regular', body)));
  };
  const fitted = new Map(FITTED_COLUMNS.map((index) => [index, Math.min(MOST_FITTED, (widest(index) + GUTTER + FIT) / context.width)]));
  const left = 1 - sum([...fitted.values()]);
  const others = sum(MEASURE_COLUMNS.filter((_, index) => !fitted.has(index)));
  return MEASURE_COLUMNS.map((share, index) => fitted.get(index) ?? (share * left) / others);
}

/** The countermeasures: a table of the pain point, its step, its action, owner, due date and state, a row each. */
function measuresPiece(items: readonly SheetPainPoint[], context: Context): Piece {
  const { t, language } = context.writing;
  const said = (text: string): SheetText => ({ text, language });
  const heads = [t('export.plan.pain_point'), t('raci.column_step'), t('export.plan.action'), t('export.plan.owner'), t('export.plan.due'), t('export.plan.status')].map(said);
  const cells = items.map((item) => [named(item), item.step, item.action, item.owner, item.due, item.state]);
  const shares = measureShares(heads, cells, context);
  const none = new Set<number>();
  const { body } = context.style;
  const head = tableRow(heads, { shares, right: none, grey: none, look: { face: 'bold', size: body, grey: false } }, context);
  const columns: Columns = { shares, right: none, grey: none, free: FREE_COLUMNS, look: { face: 'regular', size: body, grey: false } };
  const rows = cells.map((row) => tableRow(row, columns, context));
  return { kind: 'list', head: [head], rows, more: (count) => moreRow(count, context), kept: rows.length };
}

/** The thumbnail of a map: as high as the width gives it, up to its share of the column; no less than its least, unless the image is lower. */
function thumbnailPiece(map: MapView, context: Context): Piece {
  const size = context.thumbnail(map);
  const natural = size.width > 0 ? (context.width * size.height) / size.width : 0;
  const preferred = Math.min(context.style.thumbnail * context.room, natural);
  return { kind: 'thumbnail', map, size, least: Math.min(context.style.least, preferred), height: preferred };
}

/** A part of a block to place; the text of the theme kept to its first lines. */
function pieceOf(part: SheetPart, context: Context, theme: boolean): Piece {
  const { body, small } = context.style;
  if (part.kind === 'thumbnail') return thumbnailPiece(part.map, context);
  if (part.kind === 'table') return tablePiece(part, context);
  if (part.kind === 'pain_points') return part.layout === 'list' ? listPiece(part.items, context) : measuresPiece(part.items, context);
  if (part.kind === 'heading') return { kind: 'fixed', rows: textRows(part.text, context, { face: 'bold', size: body, grey: false }) };
  if (part.kind === 'note') return { kind: 'fixed', rows: textRows(part.text, context, { face: 'regular', size: small, grey: true }) };
  const rows = textRows(part.text, context, { face: 'regular', size: body, grey: false });
  return { kind: 'text', rows, kept: theme ? Math.min(rows.length, THEME_LINES) : rows.length };
}

const rowsHeight = (rows: readonly Row[]): number => sum(rows.map((row) => row.height));

/** The rows of a list or a text as they will be placed: those kept, and « and N more » after a list cut. */
function keptRows(piece: Cut): readonly Row[] {
  const kept = piece.rows.slice(0, piece.kept);
  if (piece.kind === 'text' || piece.kept >= piece.rows.length) return piece.kind === 'list' ? [...piece.head, ...kept] : kept;
  return [...piece.head, ...kept, piece.more(piece.rows.length - piece.kept)];
}

const pieceHeight = (piece: Piece): number => (piece.kind === 'fixed' ? rowsHeight(piece.rows) : piece.kind === 'thumbnail' ? piece.height : rowsHeight(keptRows(piece)));

/** The height of a block: its head, its parts with the room between them, its inner margins. */
function blockHeight(planned: Planned, style: Style): number {
  const heights = planned.pieces.map(pieceHeight);
  return headOf(style) + 2 * style.pad + sum(heights) + Math.max(0, heights.length - 1) * style.spacing;
}

/** Takes a row at a time from the piece that keeps the most, the later at equal rows, while the column is over its room. */
function shorten(pieces: readonly Cut[], over: () => number, least: number): void {
  while (over() > 0) {
    const longest = pieces.reduce<Cut | null>((found, piece) => (piece.kept > least && (found === null || piece.kept >= found.kept) ? piece : found), null);
    if (longest === null) return;
    longest.kept -= 1;
  }
}

/**
 * The blocks of a column fitted to its room: the lists cut down to their first rows, then the thumbnails made lower down to
 * their least, then the lists cut further, then the texts down to a line.
 */
function fitColumn(column: readonly Planned[], room: number, style: Style): void {
  const over = (): number => sum(column.map((planned) => blockHeight(planned, style))) + Math.max(0, column.length - 1) * style.gap - room;
  const pieces = column.flatMap((planned) => planned.pieces);
  const lists = pieces.filter((piece): piece is Cut => piece.kind === 'list');
  shorten(lists, over, FIRST_ROWS);
  for (const piece of pieces) {
    if (piece.kind === 'thumbnail') piece.height -= Math.max(0, Math.min(over(), piece.height - piece.least));
  }
  shorten(lists, over, 0);
  shorten(pieces.filter((piece): piece is Cut => piece.kind === 'text'), over, 1);
}

/** The rows placed down from a top, each line of a cell under the one before it and cut to its width as it is written or drawn, an empty one left out; the bottom of the last. */
function placeRows(rows: readonly Row[], x: number, top: number, measure: Measure, out: Out): number {
  let y = top;
  for (const row of rows) {
    const step = row.line ?? row.height;
    for (const cell of row.cells) {
      (cell.lines ?? [cell.text]).forEach((written, index) => {
        if (written === '') return;
        const text = cutTo(written, cell.width, lineWidth(measure, cell.language, cell.face, cell.size));
        out.lines.push({ text, language: cell.language, x: x + cell.dx + (cell.right ? cell.width : 0), y: y + index * step + step * BASELINE, face: cell.face, size: cell.size, grey: cell.grey, right: cell.right });
      });
    }
    y += row.height;
  }
  return y;
}

/** A text cut: its last line kept ends with an ellipsis. */
function cutText(piece: Extract<Piece, { kind: 'text' }>, context: Context): readonly Row[] {
  const kept = piece.rows.slice(0, piece.kept);
  const last = kept.at(-1);
  if (piece.kept >= piece.rows.length || last === undefined) return kept;
  const cells = last.cells.map((cell) => ({ ...cell, text: ellipsized(cell.text, cell.width, lineWidth(context.measure, cell.language, cell.face, cell.size)) }));
  return [...kept.slice(0, -1), { ...last, cells }];
}

/** A part placed at its top; the bottom it reaches. */
function placePiece(piece: Piece, x: number, top: number, context: Context, out: Out): number {
  if (piece.kind === 'fixed') return placeRows(piece.rows, x, top, context.measure, out);
  if (piece.kind === 'text') return placeRows(cutText(piece, context), x, top, context.measure, out);
  if (piece.kind === 'list') return placeRows(keptRows(piece), x, top, context.measure, out);
  const box = { x, y: top, width: context.width, height: piece.height };
  const scale = piece.size.width > 0 && piece.size.height > 0 ? Math.min(box.width / piece.size.width, box.height / piece.size.height) : 0;
  out.thumbnails.push({ map: piece.map, box, image: { x, y: top, width: piece.size.width * scale, height: piece.size.height * scale } });
  return top + piece.height;
}

/** The blocks of a column placed down from its top, each framed under its shaded head, its title in it, its parts under it. */
function placeColumn(column: readonly Planned[], x: number, top: number, context: Context, out: Out): void {
  const { style } = context;
  const width = context.width + 2 * style.pad;
  const head = headOf(style);
  let y = top;
  for (const planned of column) {
    const height = blockHeight(planned, style);
    out.frames.push({ kind: 'block', name: planned.block.key, x, y, width, height, head });
    placeRows([{ cells: [cellOf(planned.block.title, 0, context.width, { face: 'bold', size: style.title, grey: false })], height: head }], x + style.pad, y, context.measure, out);
    let inner = y + head + style.pad;
    planned.pieces.forEach((piece, index) => {
      inner = placePiece(piece, x + style.pad, inner + (index > 0 ? style.spacing : 0), context, out);
    });
    y += height + style.gap;
  }
}

/** The order of the cells read in the language file (ADR 134); a value that is not the five tokens each once gives the base order. */
function signoffOrder(writing: Writing): Token[] {
  const isToken = (token: string): token is Token => (TOKENS as readonly string[]).includes(token);
  const read = writing.t('locale.signoff_order').split('|');
  const tokens = read.filter(isToken);
  return tokens.length === TOKENS.length && read.length === TOKENS.length && new Set(tokens).size === TOKENS.length ? tokens : [...TOKENS];
}

/** A cell of the block: its token and its texts, each with its language. */
interface SignoffCell {
  readonly token: Token;
  readonly texts: readonly SheetText[];
}

/** A private character the name of the milestone stands for while the words of its cell are read round it. */
const NAME_MARK = '\uE000';

/**
 * The texts of the cell of the last milestone: one text when the name is in the language of the interface; else the words
 * of the cell in the language of the interface, the name in its own language on its own lines, as the translation sets
 * them round it (B8). A translation without the name gives one text in the language of the interface.
 */
function milestoneTexts(writing: Writing, milestone: SheetText): SheetText[] {
  const { t, language } = writing;
  const whole: SheetText = { text: t('improvement_sheet.signoff.milestone', { name: milestone.text }), language };
  if (textLanguage(milestone.language, language) === undefined) return [whole];
  const round = t('improvement_sheet.signoff.milestone', { name: NAME_MARK }).split(NAME_MARK).map((part) => part.trim());
  if (round.length !== 2) return [whole];
  const [before = '', after = ''] = round;
  const words = (text: string): SheetText[] => (text === '' ? [] : [{ text, language }]);
  return [...words(before), milestone, ...words(after)];
}

/** The cells of the block in their order, each with its texts: the three boxes to sign, the day the sheet is made, the last milestone or no cell. */
function signoffCells(input: SheetLayoutInput): SignoffCell[] {
  const { t, language } = input.writing;
  const said = (text: string): SheetText[] => [{ text, language }];
  const milestone = input.content.band.milestone;
  const texts: Readonly<Record<Token, readonly SheetText[] | null>> = {
    drafted: said(t('improvement_sheet.signoff.drafted')), checked: said(t('improvement_sheet.signoff.checked')), approved: said(t('improvement_sheet.signoff.approved')),
    date: said(t('improvement_sheet.signoff.date', { date: formatLongDate(input.date, language) })),
    milestone: milestone === null ? null : milestoneTexts(input.writing, milestone),
  };
  return signoffOrder(input.writing).flatMap((token) => {
    const cell = texts[token];
    return cell === null ? [] : [{ token, texts: cell }];
  });
}

/** The lines of a cell of text, each text wrapped to the room in its language; cut to the lines the cell holds, the last one kept ended by an ellipsis. */
function signoffLines(texts: readonly SheetText[], room: number, look: Look, measure: Measure, most: number): SheetText[] {
  const lines = texts.flatMap((text) => wrapText(text.text, room, measure, look.face, look.size, languageOf(text.language)).map((line) => ({ text: line, language: text.language })));
  const last = lines[most - 1];
  if (lines.length <= most || last === undefined) return lines;
  return [...lines.slice(0, most - 1), { ...last, text: ellipsized(last.text, room, lineWidth(measure, last.language, look.face, look.size)) }];
}

/** The sign-off block at the top right under the classification, when asked: its cells ruled left to right; the left edge it leaves to the band. */
function placeSignoff(input: SheetLayoutInput, page: Size, out: Out): number {
  const right = page.width - PDF_MARGIN;
  if (!input.signoff) return right;
  const { measure } = input;
  const cells = signoffCells(input);
  const widest = (texts: readonly SheetText[]): number => Math.max(...texts.map((text) => widthOf(measure, text, 'regular', SIGNOFF.size)));
  const widths = cells.map(({ token, texts }) => (SIGNED.has(token) ? SIGNOFF.sign : Math.min(SIGNOFF.most, Math.max(SIGNOFF.sign, widest(texts) + 2 * SIGNOFF.pad))));
  // The room of the text of a cell measured, not its width less its margins: adding and taking away the margins can lose a unit of the last place and cut the widest text (lot 3, task 3.6 bis).
  const rooms = cells.map(({ token, texts }) => (SIGNED.has(token) ? SIGNOFF.sign - 2 * SIGNOFF.pad : Math.min(SIGNOFF.most - 2 * SIGNOFF.pad, Math.max(SIGNOFF.sign - 2 * SIGNOFF.pad, widest(texts)))));
  const left = right - sum(widths);
  const height = SIGNOFF.head + SIGNOFF.room;
  const most = Math.floor((height - SIGNOFF.pad) / rowHeight(SIGNOFF.size));
  let x = left;
  cells.forEach(({ token, texts }, index) => {
    const width = widths[index] ?? SIGNOFF.sign;
    const signed = SIGNED.has(token);
    out.frames.push({ kind: 'signoff', name: token, x, y: SIGNOFF.top, width, height, head: signed ? SIGNOFF.head : 0 });
    const look: Look = { face: signed ? 'bold' : 'regular', size: SIGNOFF.size, grey: false };
    const room = rooms[index] ?? width - 2 * SIGNOFF.pad;
    const lines = signed ? texts : signoffLines(texts, room, look, measure, most);
    const rows = lines.map((line) => ({ cells: [cellOf(line, 0, room, look)], height: rowHeight(look.size) }));
    // The first line on the baseline of the head, the others under it.
    placeRows(rows, x + SIGNOFF.pad, SIGNOFF.top + (SIGNOFF.head - rowHeight(SIGNOFF.size)) * BASELINE, measure, out);
    x += width;
  });
  return left;
}

/** The band: the project and the sides on the left, each cut before what stands on its right; the date and the classification on the right, as on the PDF of a map. */
function placeBand(input: SheetLayoutInput, page: Size, signoffLeft: number, out: Out): void {
  const { band } = input.content;
  const { measure } = input;
  const right = page.width - PDF_MARGIN;
  const grey = (face: FlowFace): Look => ({ face, size: BAND.size, grey: true });
  const line = (text: SheetText, y: number, look: Look, room: number, x = PDF_MARGIN, aligned = false): void => {
    const written = aligned ? text.text : cutTo(text.text, room, lineWidth(measure, text.language, look.face, look.size));
    out.lines.push({ text: written, language: text.language, x, y, ...look, right: aligned });
  };
  line(band.project, BAND.first, { face: 'bold', size: BAND.title, grey: false }, right - PDF_MARGIN - widthOf(measure, band.date, 'regular', BAND.size) - BAND.room);
  const sides = Math.min(right - widthOf(measure, band.classification, 'bold', BAND.size), signoffLeft) - BAND.room - PDF_MARGIN;
  band.sides.forEach((side, index) => {
    line(side, index === 0 ? BAND.second : BAND.third, grey('regular'), sides);
  });
  line(band.date, BAND.first, grey('regular'), 0, right, true);
  line(band.classification, BAND.second, grey('bold'), 0, right, true);
}

/**
 * The page of the sheet laid out (§ 2.8): the band and the sign-off block; the blocks of what was on the left, of what was
 * done and what it gave on the right, each column fitted to its room, never a second page; the footer.
 */
export function sheetLayout(input: SheetLayoutInput): SheetLayout {
  const page = PAPERS[input.paper];
  const style = STYLES[input.paper];
  const out: Out = { lines: [], frames: [], thumbnails: [] };
  placeBand(input, page, placeSignoff(input, page, out), out);
  const top = (input.signoff ? SIGNOFF.top + SIGNOFF.head + SIGNOFF.room : BAND.bottom) + style.gap;
  const room = page.height - PDF_MARGIN - FOOTER.room - top;
  const width = (page.width - 2 * PDF_MARGIN - style.columns) / 2;
  const context: Context = { measure: input.measure, style, width: width - 2 * style.pad, writing: input.writing, room, thumbnail: input.thumbnail };
  const planned = input.content.blocks.map((block) => ({ block, pieces: block.parts.map((part) => pieceOf(part, context, block.key === 'theme')) }));
  const columns = [planned.filter((block) => LEFT.has(block.block.key)), planned.filter((block) => !LEFT.has(block.block.key))];
  columns.forEach((column, index) => {
    fitColumn(column, room, style);
    placeColumn(column, PDF_MARGIN + index * (width + style.columns), top, context, out);
  });
  const { t, language } = input.writing;
  out.lines.push({ text: t('export.footer', { name: PRODUCT_NAME }), language, x: PDF_MARGIN, y: page.height - PDF_MARGIN + FOOTER.below, face: 'regular', size: FOOTER.size, grey: true, right: false });
  return { page, ...out };
}
