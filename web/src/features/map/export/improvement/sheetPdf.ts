// sheetPdf.ts
// The PDF of the summary sheet of an improvement (ADR 156, § 2.8 of the lot 6): jsPDF loaded on demand, one page A3 or A4 landscape laid out by sheetLayout.ts; the image of each thumbnail asked of the painter given before the page is laid out; every text the layout measures or lays scanned, the faces of the reduced fonts they ask read from the source and registered, the page laid out again while its texts ask a face its document has not (ADR 154, lot 3, task 3.6 bis); the frames ruled, the images placed, each line written by the common writing of the PDF in its runs, a line without runs drawn as an image and measured as drawn (ADR 148); its title by pdfStrings.ts, its creator the product; no bookmark, the page being one.

import type { jsPDF as JsPdf } from 'jspdf';
import type { Schema } from '../../../../api/client.ts';
import { PRODUCT_NAME } from '../../../../shared/i18n/i18n.ts';
import { textLanguage } from '../../../../shared/i18n/textLanguage.ts';
import type { StreamWriting } from '../../model/valueStream.ts';
import {
  fontTables, GREY, interOf, registerFonts, registerReducedFaces, writingOf, type FontTables, type LineDrawer, type MapImage, type PdfFontSource, type PdfWriting,
  type RegisteredFaces, type WideMeasure,
} from '../pdf.ts';
import type { ScannedText } from '../pdfRuns.ts';
import { pdfBlob } from '../pdfStrings.ts';
import type { Measure } from '../project/pageFlow.ts';
import type { Paper } from '../wallPrint.ts';
import type { ImprovementSheetContent } from './sheetContent.ts';
import { sheetLayout, type SheetLayout } from './sheetLayout.ts';

type MapView = Schema<'MapView'>;

/** What the sheet is made of: its content, its paper, the sign-off block asked or not, the day it is made, the title of the file. */
export interface SheetPdfAsk {
  readonly content: ImprovementSheetContent;
  readonly paper: Paper;
  readonly signoff: boolean;
  readonly date: Date;
  readonly title: string;
}

/** What the sheet is written with: the source of the fonts, the texts of the interface and its language, the image of a map for its thumbnail, the drawer and the measure of a line without runs. */
export interface SheetPdfTools {
  readonly fonts: PdfFontSource;
  readonly writing: Pick<StreamWriting, 'language' | 't'>;
  readonly image: (map: MapView) => Promise<MapImage>;
  readonly draw?: LineDrawer;
  readonly wide?: WideMeasure;
}

/** The rules of the frames: their grey, the shade of the head of a block, their width in millimetres. */
const RULE = { grey: 150, shade: 238, width: 0.2 } as const;

/** The image of each thumbnail of the content, asked of the painter one after the other, in their order. */
async function thumbnailImages(content: ImprovementSheetContent, image: SheetPdfTools['image']): Promise<Map<MapView, MapImage>> {
  const images = new Map<MapView, MapImage>();
  for (const part of content.blocks.flatMap((block) => block.parts)) {
    if (part.kind === 'thumbnail' && !images.has(part.map)) images.set(part.map, await image(part.map));
  }
  return images;
}

/** The frames: a block ruled round under its shaded head; a cell of the sign-off block ruled round, a box to sign ruled off under its head. */
function ruleFrames(doc: JsPdf, layout: SheetLayout): void {
  doc.setDrawColor(RULE.grey);
  doc.setLineWidth(RULE.width);
  doc.setFillColor(RULE.shade, RULE.shade, RULE.shade);
  for (const frame of layout.frames) {
    if (frame.kind === 'block') doc.rect(frame.x, frame.y, frame.width, frame.head, 'F');
    doc.rect(frame.x, frame.y, frame.width, frame.height, 'S');
    if (frame.kind === 'signoff' && frame.head > 0) doc.line(frame.x, frame.y + frame.head, frame.x + frame.width, frame.y + frame.head);
  }
}

/** The images of the thumbnails, each in the room the layout fitted it to. */
function placeThumbnails(doc: JsPdf, layout: SheetLayout, images: ReadonlyMap<MapView, MapImage>): void {
  for (const thumbnail of layout.thumbnails) {
    const image = images.get(thumbnail.map);
    const { x, y, width, height } = thumbnail.image;
    if (image === undefined || width <= 0 || height <= 0) continue;
    doc.addImage(image.dataUrl, image.dataUrl.startsWith('data:image/jpeg') ? 'JPEG' : 'PNG', x, y, width, height, undefined, 'FAST');
  }
}

/** Each line at its place, black or grey, written or drawn by the common writing in the language of its text; a blank one left out, never guessed (B8). */
function writeLines(doc: JsPdf, writing: PdfWriting, layout: SheetLayout): void {
  for (const line of layout.lines) {
    doc.setTextColor(line.grey ? GREY : 0);
    const language = textLanguage(line.language, '');
    writing.write(line.text, line.x, line.y, { face: line.face, size: line.size, grey: line.grey, right: line.right, ...(language === undefined ? {} : { language }) });
  }
}

/** What every layout of one sheet is made with: what it is asked, its tools, its source of fonts, the tables of the fonts, the images of its thumbnails. */
interface SheetMaking {
  readonly ask: SheetPdfAsk;
  readonly tools: SheetPdfTools;
  readonly source: PdfFontSource;
  readonly tables: FontTables;
  readonly images: ReadonlyMap<MapView, MapImage>;
}

/** A document of the sheet, Inter and the faces of the reduced fonts its texts ask registered once, before any measure (ADR 154, point 4). */
interface SheetDocument {
  readonly doc: JsPdf;
  readonly registered: RegisteredFaces;
}

/** A document of the sheet laid out: its writing, its page, every text its layout measured or laid with its weight and its language. */
interface SheetPass extends SheetDocument {
  readonly writing: PdfWriting;
  readonly layout: SheetLayout;
  readonly texts: readonly ScannedText[];
}

/** The source of the fonts read once a face for all the layouts of one sheet, whatever the source; a face that cannot be read fails each time it is asked. */
function readOnce(source: PdfFontSource): PdfFontSource {
  const read = new Map<string, Promise<string>>();
  const reducedFace: PdfFontSource['reducedFace'] = (font, face) => {
    const file = read.get(`${font}/${face}`) ?? source.reducedFace(font, face);
    read.set(`${font}/${face}`, file);
    return file;
  };
  return { ...source, reducedFace };
}

/** A new document of the paper asked, Inter registered, then the faces the texts given ask, read from the source: a face that cannot be read fails the sheet. */
async function sheetDocument(making: SheetMaking, texts: readonly ScannedText[]): Promise<SheetDocument> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: making.ask.paper });
  registerFonts(doc, making.source);
  return { doc, registered: await registerReducedFaces(doc, making.source, texts, making.tables) };
}

/**
 * The page laid out by sheetLayout on a document, at the measure of its faces, and every text it measured or laid, each
 * with the face and the language the layout gives it (`Look`, `Style`): the footer among them, laid without being measured.
 */
function laidOut(making: SheetMaking, document: SheetDocument): SheetPass {
  const { ask, tools, images } = making;
  const writing = writingOf(document.doc, interOf(making.tables), tools.draw, tools.wide, document.registered);
  const measured: ScannedText[] = [];
  const measure: Measure = (text, face, size, language) => {
    measured.push({ text, face, language });
    return writing.measure(text, face, size, language);
  };
  const layout = sheetLayout({
    content: ask.content, paper: ask.paper, signoff: ask.signoff, date: ask.date, writing: tools.writing, measure,
    thumbnail: (map) => images.get(map) ?? { width: 0, height: 0 },
  });
  const laid = layout.lines.map((line) => ({ text: line.text, face: line.face, language: textLanguage(line.language, '') }));
  return { ...document, writing, layout, texts: [...measured, ...laid] };
}

/** The texts scanned so far and those of a layout, each once. */
function scannedWith(scanned: readonly ScannedText[], texts: readonly ScannedText[]): ScannedText[] {
  const known = new Map<string, ScannedText>();
  for (const scannedText of [...scanned, ...texts]) {
    const key = JSON.stringify([scannedText.text, scannedText.face, scannedText.language ?? null]);
    if (!known.has(key)) known.set(key, scannedText);
  }
  return [...known.values()];
}

/** The faces of the reduced fonts registered in a document, each `font/face`, in one order. */
const facesIn = (registered: RegisteredFaces): string =>
  Object.entries(registered.names).flatMap(([font, faces]) => Object.keys(faces ?? {}).map((face) => `${font}/${face}`)).sort().join('|');

/**
 * The page of the sheet on a document that has every face its texts ask (ADR 154, point 4; lot 3, task 3.6 bis): a first
 * layout at the measure of Inter and of the lines drawn, no reduced face registered; the faces its texts ask read and
 * registered on a new document, the page laid out again at the measure of the runs; while the texts scanned so far and
 * those of the last layout ask a face its document has not, the page is laid out again on a document that has it. The
 * layout may keep a row the one before it left out, or change « and N more », so its texts are scanned each time. The
 * faces only grow and are finite, two a reduced font: the layouts end. A document registers its faces once: a face
 * registered twice would be written twice.
 */
async function sheetPass(making: SheetMaking): Promise<SheetPass> {
  let pass = laidOut(making, await sheetDocument(making, []));
  let scanned = scannedWith([], pass.texts);
  for (;;) {
    const next = await sheetDocument(making, scanned);
    if (facesIn(next.registered) === facesIn(pass.registered)) return pass;
    pass = laidOut(making, next);
    scanned = scannedWith(scanned, pass.texts);
  }
}

/**
 * The PDF of the summary sheet, built by jsPDF loaded on demand (B-0-04), in Inter (AR-52) and in the faces of the reduced
 * fonts its texts ask, read from the source given (ADR 154), a line without runs drawn by the drawer given and measured by
 * the measure given (ADR 083, 148): one page of the paper asked, its creator the product (B-2.14-31), its title written as
 * the other PDF write theirs (B9). A face that cannot be read fails the sheet: no file is made.
 */
export async function buildSheetPdf(ask: SheetPdfAsk, tools: SheetPdfTools): Promise<Blob> {
  const tables = await fontTables();
  const images = await thumbnailImages(ask.content, tools.image);
  const { doc, writing, layout } = await sheetPass({ ask, tools, source: readOnce(tools.fonts), tables, images });
  ruleFrames(doc, layout);
  placeThumbnails(doc, layout, images);
  writeLines(doc, writing, layout);
  doc.setProperties({ title: ask.title, creator: PRODUCT_NAME });
  return pdfBlob(doc, ask.title);
}
