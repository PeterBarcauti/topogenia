// pdf.ts
// The PDF of a map: A3 landscape, its title, breadcrumb, date and classification, the image of the map fitted to the page, the footer; with the value stream layer on, its pages of summary, main path and check; texts in Inter written into the file, a line Inter does not carry whole written in runs of Inter and of the reduced fonts its language allows, read from the source of the fonts only when a text of the document asks them, the others (a Chinese line, a sign no font carries) drawn as images, so that every language configured prints; each line measured as it is written or drawn and cut to its room; the faces, the writing and the cut of a line shared with the poster of the map and the PDF of the project (annex B 2.14, S-4.1-08, ADR 066, AR-52, ADR 083, ADR 148, ADR 154, spec 3.0 section 15.4, Makigami M9).

import type { jsPDF as JsPdf } from 'jspdf';
import { PRODUCT_NAME } from '../../../shared/i18n/i18n.ts';
import { textLanguage } from '../../../shared/i18n/textLanguage.ts';
import { abridge } from '../../../shared/text/lineBreak.ts';
import { canvasMeasure, type TextMeasure } from '../model/textSize.ts';
import { facesAsked, runsOf, runsWidth, type FontRun, type PdfFontSet, type ScannedText } from './pdfRuns.ts';
import { pdfBlob } from './pdfStrings.ts';

/** The margin of the page, in millimetres (B-2.14-13). */
export const PDF_MARGIN = 12;

/** The top of the image: under the title and the breadcrumb. */
const IMAGE_TOP = PDF_MARGIN + 17;

/** The room kept above the bottom margin for the footer. */
const FOOTER_ROOM = 6;

/** The texts printed round the image, in the language shown. */
export interface PdfHeader {
  /** « CODE - nom de la carte » (B-2.14-14). */
  readonly title: string;
  /** The breadcrumb joined by « > » (B-2.14-15). */
  readonly subtitle: string;
  /** The long date of the export (B-2.14-16). */
  readonly date: string;
  /** « Classification : Interne », under the date (S-4.1-08). */
  readonly classification: string;
  /** « Généré par » and the product (B-2.14-18). */
  readonly footer: string;
  /** The language of each text, when it is known: the name of the map in the title and the breadcrumb, the interface in the rest (B8). */
  readonly languages?: PdfHeaderLanguages;
}

/** The languages of the texts of the header: the title, the breadcrumb, and the date, the classification and the footer. */
export interface PdfHeaderLanguages {
  readonly title?: string;
  readonly subtitle?: string;
  readonly texts?: string;
}

/** The image of the map: a PNG or a JPEG as a data address, and its size in pixels of the page before the pixel ratio. */
export interface MapImage {
  readonly dataUrl: string;
  readonly width: number;
  readonly height: number;
}

/**
 * The two faces of Inter written into the PDF (AR-52): TrueType files as binary strings, one character a byte, as jsPDF
 * keeps its files (read by `pdfFonts.ts`). jsPDF writes only the glyphs used, and their text for search and copy.
 */
export interface PdfFonts {
  readonly regular: string;
  readonly bold: string;
}

/**
 * The source of the fonts of a PDF (ADR 154, point 4): the faces of Inter, and the reading of a face of a reduced font by
 * its identifier, as a binary string like those of Inter (read by `pdfFonts.ts`).
 */
export interface PdfFontSource extends PdfFonts {
  readonly reducedFace: (font: string, face: keyof PdfFonts) => Promise<string>;
}

/** The names of the faces in the document, which a reader of PDF shows (one family a face). */
export const PDF_FACES = { regular: 'Inter-Regular', bold: 'Inter-Bold' } as const;

/** The letters Inter has not: Hebrew, Arabic, the scripts of India and of South-East Asia, Korean, Chinese, Japanese, the full-width forms. */
const BEYOND_INTER = /[\u0590-\u08FF\u0900-\u0DFF\u0E00-\u0FFF\u1100-\u11FF\u2E80-\u9FFF\uA000-\uA4CF\uAC00-\uD7AF\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFFEF]/u;

/** A text Inter cannot write: the PDF draws it as an image (ADR 083). */
export const beyondInter = (text: string): boolean => BEYOND_INTER.test(text);

/** The characters a font carries as jsPDF writes them, by ranges in order, the first and the last code point of each (ADR 148, point 4). */
export type CarriedCharacters = readonly (readonly [number, number])[];

/** The tables of the characters of the fonts of the PDF, Inter and the reduced fonts, by their identifier. */
export type FontTables = { readonly [font: string]: CarriedCharacters | undefined };

/** The identifier of Inter among the tables. */
const INTER = 'inter';

/** The tables of the characters of the fonts of the PDF, served by the build (web/scripts/fontCoverage.ts) and read only when a PDF is made. */
export async function fontTables(): Promise<FontTables> {
  const { default: coverage } = await import('virtual:font-coverage');
  return coverage;
}

/** The table of the characters of Inter among the tables, for a document that reads the tables once. */
export function interOf(tables: FontTables): CarriedCharacters {
  const inter = tables[INTER];
  if (inter === undefined) throw new Error('The table of the characters of Inter is missing.');
  return inter;
}

/** Whether a character is in the table, by halves. */
function holds(carried: CarriedCharacters, code: number): boolean {
  let [low, high] = [0, carried.length - 1];
  while (low <= high) {
    const middle = (low + high) >> 1;
    const [first, last] = carried[middle] ?? [0, -1];
    if (code < first) high = middle - 1;
    else if (code > last) low = middle + 1;
    else return true;
  }
  return false;
}

/** A line Inter does not write whole: a letter beyond it, a control character, a character out of the table of those it carries (ADR 083, 148). */
export function drawnWhole(text: string, carried: CarriedCharacters): boolean {
  if (beyondInter(text) || /\p{Cc}/u.test(text)) return true;
  for (const character of text) if (!holds(carried, character.codePointAt(0) ?? 0)) return true;
  return false;
}

/**
 * Inter and the reduced fonts by their tables (ADR 154, point 3): Inter carries a character it writes as a line of its
 * own, a reduced font one in its table.
 */
export function fontSetOf(tables: FontTables): PdfFontSet {
  const inter = interOf(tables);
  const reduced = Object.fromEntries(Object.entries(tables).flatMap(([font, table]) =>
    (font === INTER || table === undefined ? [] : [[font, (character: string) => holds(table, character.codePointAt(0) ?? 0)] as const])));
  return { inter: (character) => !drawnWhole(character, inter), reduced };
}

/** The text a line writes, drawn or measured: composed, its soft hyphens left out (ADR 148, point 4). */
const pdfText = (text: string): string => text.normalize('NFC').replace(/\u00AD/gu, '');

/** The language of a line as the canvas is told it: the one given, none when it is empty, blank or not given (decision 148, B8); never guessed from the code. */
const languageOf = (language: string | null | undefined): string | undefined => textLanguage(language, '');

/** The width in millimetres of a line drawn as an image, in a size in points, bold or not, in the language of its text. */
export type WideMeasure = (text: string, size: number, bold: boolean, language?: string) => number;

/** Millimetres in a point; the pixels of a point and the pixel left each side when a line is drawn as an image (`drawLine`). */
const MM_PER_POINT = 25.4 / 72;
const DRAWN_PIXELS_PER_POINT = 4;
const DRAWN_SIDES = 2;

/** The width of a line drawn as an image, from the measure of the canvas: as wide as the picture `drawLine` makes of it, in the same language. */
export function drawnWidth(measure: TextMeasure): WideMeasure {
  return (text, size, bold, language) => {
    const pixels = Math.ceil(measure(text, { size: size * DRAWN_PIXELS_PER_POINT, weight: bold ? 700 : 400 }, language)) + DRAWN_SIDES;
    return (pixels * MM_PER_POINT) / DRAWN_PIXELS_PER_POINT;
  };
}

/** A line drawn as an image by the browser, in its fonts: a PNG, its size and the height of its baseline from its top, in millimetres. */
export interface DrawnLine {
  readonly dataUrl: string;
  readonly width: number;
  readonly height: number;
  readonly baseline: number;
}

/** Draws a line of the header in a size in points, bold or not, black or grey, in the language of its text; null when the browser cannot draw it (the text stays text). */
export type LineDrawer = (text: string, size: number, bold: boolean, grey: boolean, language?: string) => DrawnLine | null;

/** A box on the page, in millimetres. */
export interface Placement {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** The image fitted to the room left by the header and the footer, its proportions kept, from the left margin (B-2.14-17). */
export function imagePlacement(page: { readonly width: number; readonly height: number }, image: { readonly width: number; readonly height: number }): Placement {
  const width = page.width - 2 * PDF_MARGIN;
  const height = page.height - IMAGE_TOP - PDF_MARGIN - FOOTER_ROOM;
  const scale = Math.min(width / image.width, height / image.height);
  return { x: PDF_MARGIN, y: IMAGE_TOP, width: image.width * scale, height: image.height * scale };
}

/** A line of the page of the value stream: its text, its figures aligned on the right of its column, bold or grey, set in or not. */
export interface StreamPdfLine {
  readonly text: string;
  readonly figures?: readonly string[];
  readonly bold?: boolean;
  readonly grey?: boolean;
  readonly indent?: boolean;
  /** The language of its text; that of the page when none (B8). */
  readonly language?: string;
}

/** The pages of the value stream after the map, with its layer on (spec 3.0 section 15.4): a title, a line under it, the sections. */
export interface StreamPdfContent {
  readonly title: string;
  readonly subtitle: string;
  /** The language of the texts of the interface of the pages: the subtitle, the titles of the sections, the figures, the lines without one (B8). */
  readonly language?: string;
  /** The language of the title, which holds the name of the map. */
  readonly titleLanguage?: string;
  readonly sections: readonly { readonly title: string; readonly lines: readonly StreamPdfLine[] }[];
}

/** The pages of the value stream: three columns, a line of 5 mm, a section title of 9 mm, a figure of 26 mm, a line set in by 4 mm. */
export const STREAM_PAGE = { columns: 3, gap: 10, line: 5, section: 9, figure: 26, indent: 4, top: IMAGE_TOP } as const;

/** A line placed: its page among those of the value stream (from 0), its left and its baseline, the width of its column. */
export interface PlacedLine {
  readonly page: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly heading: boolean;
  readonly line: StreamPdfLine;
}

/** The lines of the sections down the columns, then onto a new page; a section title never alone at the foot of a column. */
export function streamPlacement(content: StreamPdfContent, page: { readonly width: number; readonly height: number }): PlacedLine[] {
  const width = (page.width - 2 * PDF_MARGIN - (STREAM_PAGE.columns - 1) * STREAM_PAGE.gap) / STREAM_PAGE.columns;
  const bottom = page.height - PDF_MARGIN - FOOTER_ROOM;
  const placed: PlacedLine[] = [];
  let [sheet, column, y] = [0, 0, STREAM_PAGE.top];
  const place = (line: StreamPdfLine, heading: boolean) => {
    const step = heading ? STREAM_PAGE.section : STREAM_PAGE.line;
    if (y + step + (heading ? STREAM_PAGE.line : 0) > bottom) {
      [column, y] = [column + 1, STREAM_PAGE.top];
      if (column === STREAM_PAGE.columns) [sheet, column] = [sheet + 1, 0];
    }
    y += step;
    placed.push({ page: sheet, x: PDF_MARGIN + column * (width + STREAM_PAGE.gap), y, width, heading, line });
  };
  for (const section of content.sections) {
    place({ text: section.title, bold: true }, true);
    for (const line of section.lines) place(line, false);
  }
  return placed;
}

type Face = keyof typeof PDF_FACES;

/** A line at its baseline, in a face and a size: its text, or its image when Inter does not carry it whole and the drawer draws it. */
export type Write = (text: string, x: number, y: number, line: { face: Face; size: number; grey: boolean; right?: boolean; language?: string }) => void;

/** The width of a line in millimetres in a face and a size, as it is written or drawn, in the language of its text. */
export type LineMeasure = (text: string, face: Face, size: number, language?: string) => number;

/** How a document writes its lines and measures them: one decision for both, on the text as it is written (ADR 148, point 4). */
export interface PdfWriting {
  readonly write: Write;
  readonly measure: LineMeasure;
}

/** The two faces of Inter written into a document, each under its name (AR-52); the poster of a map writes with them too (Makigami M9). */
export function registerFonts(doc: JsPdf, fonts: PdfFonts): void {
  for (const face of ['regular', 'bold'] as const) {
    doc.addFileToVFS(`${PDF_FACES[face]}.ttf`, fonts[face]);
    doc.addFont(`${PDF_FACES[face]}.ttf`, PDF_FACES[face], 'normal');
  }
}

/** A run of a line and the name in the document of the face it is written in. */
type NamedRun = FontRun & { readonly name: string };

/** The faces of the reduced fonts registered in a document under their names, and the fonts its lines choose their runs by (ADR 154, point 4). */
export interface RegisteredFaces {
  readonly fonts: PdfFontSet;
  readonly names: Readonly<Record<string, Partial<Record<Face, string>> | undefined>>;
}

/**
 * The faces of the reduced fonts the texts of a document ask, composed and in their language as the writing writes them,
 * read from the source all at once, then registered under the names of the build in the order they are asked, after
 * Inter and before any measure (ADR 154, point 4). Texts that ask none read nothing, and the document keeps the bytes of
 * the lot 2. A face that cannot be read fails the document.
 */
export async function registerReducedFaces(doc: JsPdf, source: PdfFontSource, texts: readonly ScannedText[], tables: FontTables): Promise<RegisteredFaces> {
  const fonts = fontSetOf(tables);
  const asked = facesAsked(texts.map((scanned) => ({ ...scanned, text: pdfText(scanned.text), language: languageOf(scanned.language) })), fonts);
  const names: Record<string, Partial<Record<Face, string>>> = {};
  if (asked.length === 0) return { fonts, names };
  const { default: built } = await import('virtual:pdf-fonts');
  const named = asked.map(({ font, face }) => {
    const name = built[font]?.[face].name;
    if (name === undefined) throw new Error(`The reduced font ${font} has no ${face} face.`);
    return { font, face, name };
  });
  // Promise.all keeps the order of the faces asked, whatever the order their reads end in.
  const read = await Promise.all(named.map(async (entry) => ({ ...entry, file: await source.reducedFace(entry.font, entry.face) })));
  for (const { font, face, name, file } of read) {
    doc.addFileToVFS(`${name}.ttf`, file);
    doc.addFont(`${name}.ttf`, name, 'normal');
    names[font] = { ...names[font], [face]: name };
  }
  return { fonts, names };
}

/**
 * The writing of a document (ADR 083, 148, 154): the text composed, its soft hyphens left out; a line Inter carries whole
 * written in Inter and measured by jsPDF, as in 3.5; a line Inter does not carry whole written in its runs, each in its
 * face among those registered, and measured as the sum of their widths; a line without runs, or one of whose faces was
 * not registered, drawn as an image by the drawer, when there is one, and measured as it is drawn. The faces registered
 * are asked of every document (lot 3, task 3.6 bis), so that none to come leaves the runs out; none registered, every
 * line Inter does not carry whole is drawn, as in 3.5.
 */
export function writingOf(doc: JsPdf, carried: CarriedCharacters, draw: LineDrawer | undefined, wide: WideMeasure = drawnWidth(canvasMeasure()), registered: RegisteredFaces): PdfWriting {
  const drawn = (text: string): boolean => draw !== undefined && drawnWhole(text, carried);
  const set = (face: Face, size: number, name: string = PDF_FACES[face]): void => {
    doc.setFont(name, 'normal');
    doc.setFontSize(size);
  };
  const nameOf = (run: FontRun, face: Face): string | undefined => (run.font === null ? PDF_FACES[face] : registered.names[run.font]?.[face]);
  // The runs of a line Inter does not carry whole, each with the name of its face; null when it has none or a face is missing.
  const runsIn = (written: string, face: Face, language: string | undefined): NamedRun[] | null => {
    if (!drawnWhole(written, carried)) return null;
    const named: NamedRun[] = [];
    for (const run of runsOf(written, languageOf(language), registered.fonts) ?? []) {
      const name = nameOf(run, face);
      if (name === undefined) return null;
      named.push({ ...run, name });
    }
    return named.length === 0 ? null : named;
  };
  const widthOf = (runs: readonly NamedRun[], face: Face, size: number): number => {
    const width = runsWidth(runs, (run) => {
      set(face, size, run.name);
      return doc.getTextWidth(run.text);
    });
    set(face, size);
    return width;
  };
  const write: Write = (text, x, y, line) => {
    const written = pdfText(text);
    const runs = runsIn(written, line.face, line.language);
    if (runs !== null) {
      writeRuns(doc, runs, x, y, line.right === true ? widthOf(runs, line.face, line.size) : null, (name) => {
        set(line.face, line.size, name);
      });
      set(line.face, line.size);
      return;
    }
    set(line.face, line.size);
    const image = draw !== undefined && drawn(written) ? draw(written, line.size, line.face === 'bold', line.grey, languageOf(line.language)) : null;
    if (image === null) doc.text(written, x, y, line.right === true ? { align: 'right' } : {});
    else doc.addImage(image.dataUrl, 'PNG', line.right === true ? x - image.width : x, y - image.baseline, image.width, image.height);
  };
  const measure: LineMeasure = (text, face, size, language) => {
    const written = pdfText(text);
    const runs = runsIn(written, face, language);
    if (runs !== null) return widthOf(runs, face, size);
    if (drawn(written)) return wide(written, size, face === 'bold', languageOf(language));
    set(face, size);
    return doc.getTextWidth(written);
  };
  return { write, measure };
}

/**
 * The runs of a line at its baseline (ADR 154, point 5): one run by the call of today, right aligned when asked; several
 * run after run, each at the width of those before it, from the left given or, right aligned, from the right less the
 * width of the line.
 */
function writeRuns(doc: JsPdf, runs: readonly NamedRun[], x: number, y: number, width: number | null, set: (name: string) => void): void {
  const [only] = runs;
  if (runs.length === 1 && only !== undefined) {
    set(only.name);
    doc.text(only.text, x, y, width === null ? {} : { align: 'right' });
    return;
  }
  let left = width === null ? x : x - width;
  for (const run of runs) {
    set(run.name);
    doc.text(run.text, left, y);
    left += doc.getTextWidth(run.text);
  }
}

/** The grey of the texts round the image and of the precisions. */
export const GREY = 80;

/** The width of a line in millimetres, as it will be written. */
export type LineWidth = (text: string) => number;

/** A text shortened, a grapheme at a time, until it holds in a width with an ellipsis at its end; one grapheme kept at least. */
export function ellipsized(text: string, width: number, measure: LineWidth): string {
  return abridge(text, width, measure, 1);
}

/** A text cut to a width by the measure given, an ellipsis at its end; a text that holds is left whole. */
export function cutTo(text: string, width: number, measure: LineWidth): string {
  return measure(text) <= width ? text : ellipsized(text, width, measure);
}

/** A text cut to a width in a face and a size, measured as the writing writes or draws it in its language, an ellipsis at its end (ADR 148). */
export function fitted(writing: PdfWriting, text: string, width: number, face: Face, size: number, language?: string): string {
  return cutTo(text, width, (line) => writing.measure(line, face, size, language));
}

/** The language of a line as an option of the writing: none is left out, so that a line without one is written as it was. */
const languageOn = (language: string | undefined): { language?: string } => (language === undefined ? {} : { language });

/** The face of a line of the value stream: a title of a section or a bold line in bold, its figures with it; the writing and the scan both read it here. */
const streamFace = (line: StreamPdfLine, heading: boolean): Face => (heading || line.bold === true ? 'bold' : 'regular');

/** A line of the value stream at its place: its figures on the right of its column, its text cut to the room left. */
function writeStreamLine(doc: JsPdf, writing: PdfWriting, placed: PlacedLine, page: string | undefined): void {
  const { write } = writing;
  const { x, y, width, heading, line } = placed;
  const face = streamFace(line, heading);
  const size = heading ? 11 : 9;
  const grey = line.grey === true;
  doc.setTextColor(grey ? GREY : 0);
  const figures = line.figures ?? [];
  figures.forEach((figure, rank) => {
    write(figure, x + width - (figures.length - 1 - rank) * STREAM_PAGE.figure, y, { face, size, grey, right: true, ...languageOn(page) });
  });
  const left = x + (line.indent === true ? STREAM_PAGE.indent : 0);
  const language = line.language ?? page;
  write(fitted(writing, line.text, x + width - figures.length * STREAM_PAGE.figure - left - 2, face, size, language), left, y, { face, size, grey, ...languageOn(language) });
}

/** The pages of the value stream: the title and the line under it, the sections down three columns, the footer on each; each page is laid out on the size of its own sheet. */
export function writeStreamPages(doc: JsPdf, writing: PdfWriting, content: StreamPdfContent, footer: string, footerLanguage?: string): void {
  const { write } = writing;
  doc.addPage('a3', 'landscape');
  const page = { width: doc.internal.pageSize.getWidth(), height: doc.internal.pageSize.getHeight() };
  const placed = streamPlacement(content, page);
  const pages = Math.max(1, ...placed.map((line) => line.page + 1));
  for (let index = 0; index < pages; index++) {
    if (index > 0) doc.addPage('a3', 'landscape');
    doc.setTextColor(0);
    write(content.title, PDF_MARGIN, PDF_MARGIN + 4, { face: 'bold', size: 16, grey: false, ...languageOn(content.titleLanguage) });
    doc.setTextColor(GREY);
    write(content.subtitle, PDF_MARGIN, PDF_MARGIN + 11, { face: 'regular', size: 10, grey: true, ...languageOn(content.language) });
    write(footer, PDF_MARGIN, page.height - PDF_MARGIN + 2, { face: 'regular', size: 8, grey: true, ...languageOn(footerLanguage) });
    for (const line of placed.filter((candidate) => candidate.page === index)) writeStreamLine(doc, writing, line, content.language);
  }
}

/**
 * The page of a map on the sheet now current, A3 landscape: its title and breadcrumb, each cut before the date or the
 * classification on its right, its image fitted to the room left, its footer (B-2.14-14 to B-2.14-18, ADR 148). The sheet
 * is added by the caller; the page of a map and the pages of a project are written by it alike.
 */
export function writeMapPage(doc: JsPdf, writing: PdfWriting, image: MapImage, header: PdfHeader): void {
  const { write, measure } = writing;
  const [titleIn, subtitleIn, textsIn] = [languageOn(header.languages?.title), languageOn(header.languages?.subtitle), languageOn(header.languages?.texts)];
  const page = { width: doc.internal.pageSize.getWidth(), height: doc.internal.pageSize.getHeight() };
  const right = page.width - PDF_MARGIN;
  const room = (beside: number): number => right - PDF_MARGIN - beside - 6;
  const title = fitted(writing, header.title, room(measure(header.date, 'regular', 10, textsIn.language)), 'bold', 16, titleIn.language);
  const subtitle = fitted(writing, header.subtitle, room(measure(header.classification, 'bold', 10, textsIn.language)), 'regular', 10, subtitleIn.language);
  write(title, PDF_MARGIN, PDF_MARGIN + 4, { face: 'bold', size: 16, grey: false, ...titleIn });
  doc.setTextColor(GREY);
  write(subtitle, PDF_MARGIN, PDF_MARGIN + 11, { face: 'regular', size: 10, grey: true, ...subtitleIn });
  write(header.date, right, PDF_MARGIN + 4, { face: 'regular', size: 10, grey: true, right: true, ...textsIn });
  write(header.classification, right, PDF_MARGIN + 11, { face: 'bold', size: 10, grey: true, right: true, ...textsIn });
  const place = imagePlacement(page, image);
  doc.addImage(image.dataUrl, image.dataUrl.startsWith('data:image/jpeg') ? 'JPEG' : 'PNG', place.x, place.y, place.width, place.height, undefined, 'FAST');
  write(header.footer, PDF_MARGIN, page.height - PDF_MARGIN + 2, { face: 'regular', size: 8, grey: true, ...textsIn });
}

/**
 * The texts of the pages of a value stream, each with its face and its language as writeStreamPages writes it (ADR 154,
 * point 4): the title in bold, the line under it, each title of a section and each line in its face, its figures in the
 * language of the pages, its text in its own or theirs; the footer is the document's. The one scan of these pages, for the
 * PDF of a map and for that of a project.
 */
export function streamTexts(stream: StreamPdfContent): ScannedText[] {
  const { language } = stream;
  const lineTexts = (line: StreamPdfLine, heading: boolean): ScannedText[] => {
    const face = streamFace(line, heading);
    return [...(line.figures ?? []).map((figure) => ({ text: figure, face, language })), { text: line.text, face, language: line.language ?? language }];
  };
  return [
    { text: stream.title, face: 'bold', language: stream.titleLanguage }, { text: stream.subtitle, face: 'regular', language },
    ...stream.sections.flatMap((section) => [...lineTexts({ text: section.title, bold: true }, true), ...section.lines.flatMap((line) => lineTexts(line, false))]),
  ];
}

/**
 * The texts of the page of a map and of the pages of its value stream, each with its face and its language as the
 * writing writes it (ADR 154, point 4): the scan that tells which faces of the reduced fonts the document reads.
 */
function mapTexts(header: PdfHeader, stream: StreamPdfContent | null): ScannedText[] {
  const { title, subtitle, texts } = header.languages ?? {};
  const scanned: ScannedText[] = [
    { text: header.title, face: 'bold', language: title }, { text: header.subtitle, face: 'regular', language: subtitle }, { text: header.date, face: 'regular', language: texts },
    { text: header.classification, face: 'bold', language: texts }, { text: header.footer, face: 'regular', language: texts },
  ];
  return stream === null ? scanned : [...scanned, ...streamTexts(stream)];
}

/**
 * The PDF A3 landscape of a map, built by jsPDF loaded on demand (B-0-04), in Inter (AR-52) and in the faces of the
 * reduced fonts its texts ask, read from the source given (ADR 154), a line without runs drawn by the drawer given and
 * measured by the measure given (ADR 083, 148); its creator is the product (B-2.14-31); the pages of the value stream
 * after it when given (spec 3.0 section 15.4).
 */
export async function buildPdf(image: MapImage, header: PdfHeader, fonts: PdfFontSource, draw?: LineDrawer, stream: StreamPdfContent | null = null, wide?: WideMeasure): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const tables = await fontTables();
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a3' });
  registerFonts(doc, fonts);
  const registered = await registerReducedFaces(doc, fonts, mapTexts(header, stream), tables);
  const writing = writingOf(doc, interOf(tables), draw, wide, registered);
  doc.setProperties({ title: header.title, creator: PRODUCT_NAME });
  writeMapPage(doc, writing, image, header);
  if (stream !== null) writeStreamPages(doc, writing, stream, header.footer, header.languages?.texts);
  return pdfBlob(doc, header.title);
}
