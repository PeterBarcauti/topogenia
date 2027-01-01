// projectPdf.ts
// The PDF of the project (ADR 113): a title page and the contents A4 portrait, each map A3 landscape level by level under its path, then as chosen its value stream, its RACI matrix, its sheets A4 portrait, the action plan of its maps, then the annex of the rules the sheets cite (lot 4), then, when asked, the images of the steps and of the maps, a page each (3.7, lot A), last; contents linked and bookmarks nested, filled once every page is laid; its texts scanned first, so that the faces of the reduced fonts they ask are read at its head (ADR 154); heads and lines cut by the measure of the lines as written; the classification and the number put on every page by one last pass; bounds of 100 maps and 1000 pages (the 12 levels held by the walk).

import type { TFunction } from 'i18next';
import type { jsPDF as JsPdf } from 'jspdf';
import type { Schema } from '../../../../api/client.ts';
import { PRODUCT_NAME } from '../../../../shared/i18n/i18n.ts';
import type { PmapDocument, PmapMap, PmapSheet, PmapTranslations } from '../../../../shared/pmap.ts';
import {
  ellipsized, fitted, fontTables, GREY, interOf, PDF_MARGIN, registerFonts, registerReducedFaces, writeMapPage, writeStreamPages, writingOf,
  type CarriedCharacters, type LineDrawer, type MapImage, type PdfFontSource, type RegisteredFaces, type WideMeasure, type Write,
} from '../pdf.ts';
import { streamPdfOf } from '../streamPdf.ts';
import { hasDocuments, writeDocumentPages, type PictureReader } from './documentPages.ts';
import { pdfBlob } from '../pdfStrings.ts';
import { toolNamesOf, type ToolNames } from '../translatedTexts.ts';
import { flowSheets, FLOW_TOP, wrapText, type FlowSheet, type Measure } from './pageFlow.ts';
import { projectTexts } from './projectPdfScan.ts';
import {
  annexSheet, contentsLines, documentPlan, footerOf, headOf, languageOn, mapSheets, placedMaps, planData, raciData, raciTitle, titleLines, writtenSheets,
  type ContentsLine, type HeadLanguages, type Placed,
} from './projectPdfTexts.ts';
import { citedRuleIds } from './rulesAnnex.ts';
import type { RulesView } from '../../../rules/model/rulesTypes.ts';
import { tablePages, type TableData } from './tablePages.ts';

type MapView = Schema<'MapView'>;
type ActionPlanView = Schema<'ActionPlanView'>;

/** The bounds of the document: the maps walked, the levels under the map it starts at (that one the first, held by the walk), the pages written. */
export const PROJECT_PDF_LIMITS = { maps: 100, levels: 12, pages: 1000 } as const;

/** The document refused by a bound: nothing is drawn past the maps, no file is made past the pages. */
export class ProjectPdfRefusal extends Error {
  constructor(readonly reason: 'maps' | 'pages') {
    super(`The project is too large for one PDF: ${reason}.`);
    this.name = 'ProjectPdfRefusal';
  }
}

/** A sheet of the copy and the names of the documents of its own map, by their identifier in the copy. */
export interface CopySheet {
  readonly sheet: PmapSheet;
  readonly documentName: (id: string) => string | undefined;
  /** What its texts are translated by (lot 13): the names of its documents in the other languages, the language of the file, the names of tools of the project. */
  readonly documentTranslations: (id: string) => PmapTranslations | undefined;
  readonly file: string | undefined;
  readonly tools: ToolNames;
}

/**
 * The sheets of the copy read for the PDF, by the code of their step (the identifier of a step in the copy), at every level;
 * a document used is named by the outputs of the steps of its own map, the only ones a step may use, so that a document its
 * map does not name is left out.
 */
export function copySheets(copy: PmapDocument): ReadonlyMap<string, CopySheet> {
  const sheets = new Map<string, CopySheet>();
  const [file, tools] = [copy.project.language, toolNamesOf(copy.project.tool_translations)];
  const visit = (map: PmapMap): void => {
    const steps = map.steps ?? [];
    const names = new Map(steps.flatMap((step) => step.sheet?.outputs ?? []).flatMap((output) => (output.id === undefined ? [] : [[output.id, output] as const])));
    const documentName = (id: string) => names.get(id)?.name;
    const documentTranslations = (id: string) => names.get(id)?.translations;
    for (const step of steps) {
      if (step.sheet !== undefined) sheets.set(step.id, { sheet: step.sheet, documentName, documentTranslations, file, tools });
      if (step.sub_map !== undefined) visit(step.sub_map);
    }
  };
  visit(copy.map);
  return sheets;
}

/** The facts of the title page, in the language shown: the date of the day alone, the description or else the summary of the main map. */
export interface ProjectPdfFacts {
  readonly name: string;
  readonly code: string;
  /** « Classification : Interne », printed on every page. */
  readonly classification: string;
  readonly date: string;
  readonly description: string | null;
  readonly summary: string | null;
  /** The name of the map the document starts at, when it is not the whole project. */
  readonly scope: string | null;
  /** The language of the texts that are not the interface's: the name, the scope, the description and the summary (B8); the interface's when not given. */
  readonly languages?: { readonly name?: string; readonly scope?: string; readonly description?: string; readonly summary?: string };
}

/** The boxes of the dialog: the four of the 3.4, and the pages « Documents » (3.7, lot A, D10), written only when it says so: left out, the document is the one of the 3.6. */
export interface ProjectPdfChoice {
  readonly sheets: boolean;
  readonly raci: boolean;
  readonly stream: boolean;
  readonly plan: boolean;
  readonly documents?: boolean;
}

/** A map of the walk: its view, its name, « CODE - name », its path joined by « > », its image drawn when its page is written. */
export interface ProjectPdfMap {
  readonly view: MapView;
  readonly name: string;
  readonly title: string;
  readonly path: string;
  readonly image: () => Promise<MapImage>;
  /** The language of its name and title, and of its path; the interface's when not given (B8). */
  readonly language?: string;
  readonly pathLanguage?: string;
}

/** What the document holds: the maps in the order of the walk (level by level), the sheets of the copy, the plan read, the levels left out. */
export interface ProjectPdfContent {
  readonly facts: ProjectPdfFacts;
  readonly choice: ProjectPdfChoice;
  readonly maps: readonly ProjectPdfMap[];
  readonly sheets: ReadonlyMap<string, CopySheet>;
  readonly plan: ActionPlanView | null;
  /** Maps below the twelve levels were left out by the walk: the contents says so. */
  readonly depthCut: boolean;
  /** The rule set read in the language the process is shown in, for the annex of the rules cited (lot 4); null when not read. */
  readonly rules?: RulesView | null;
}

/** Where the writing is: a map drawn of the total, an image read of the total, a page written. */
export type ProjectPdfProgress =
  | { readonly kind: 'drawing' | 'picture'; readonly index: number; readonly total: number }
  | { readonly kind: 'writing'; readonly page: number };

/** What the document is written with: the source of the faces, the texts, the languages of the interface and of the maps, the drawer and the measure of a line without runs, the abandon, the progress. */
export interface ProjectPdfTools {
  readonly fonts: PdfFontSource;
  /** The texts of the interface, as the sheet and its durations read them. */
  readonly t: TFunction;
  readonly language: string;
  readonly shown: string;
  readonly draw?: LineDrawer;
  readonly wide?: WideMeasure;
  readonly signal?: AbortSignal;
  readonly progress?: (step: ProjectPdfProgress) => void;
  /** Reads the picture of an image for the pages « Documents », one at a time; without it each image is said unreadable. */
  readonly picture?: PictureReader;
}

/** The writer of the document: its page added and counted, the bound held, the abandon heard, the progress said. */
interface Pen {
  readonly doc: JsPdf;
  readonly write: Write;
  readonly measure: Measure;
  readonly tools: ProjectPdfTools;
  readonly facts: ProjectPdfFacts;
  /** Adds a page of the format given, A3 landscape and A4 portrait unless told otherwise, refused past the bound. */
  readonly add: (format: 'a3' | 'a4', orientation?: 'portrait' | 'landscape') => void;
  /** Refuses now pages that would pass the bound. */
  readonly reserve: (pages: number) => void;
  /** Says the pages written since the last time. */
  readonly counted: () => void;
}

const pageSize = (doc: JsPdf) => ({ width: doc.internal.pageSize.getWidth(), height: doc.internal.pageSize.getHeight() });

function penOf(doc: JsPdf, tools: ProjectPdfTools, facts: ProjectPdfFacts, carried: CarriedCharacters, registered: RegisteredFaces): Pen {
  const writing = writingOf(doc, carried, tools.draw, tools.wide, registered);
  // A line without a language is a text of the interface: it takes its language (B8). A text left empty (the date, the
  // classification, the footer the pass writes) is not written at all.
  const write: Write = (text, x, y, line) => {
    if (text !== '') writing.write(text, x, y, { ...line, language: line.language ?? tools.language });
  };
  const measure: Measure = (text, face, size, language) => writing.measure(text, face, size, language ?? tools.language);
  let said = 0;
  const counted = () => {
    for (let page = said + 1; page <= doc.getNumberOfPages(); page++) tools.progress?.({ kind: 'writing', page });
    said = doc.getNumberOfPages();
  };
  const reserve = (pages: number) => {
    tools.signal?.throwIfAborted();
    if (doc.getNumberOfPages() + pages > PROJECT_PDF_LIMITS.pages) throw new ProjectPdfRefusal('pages');
  };
  const add = (format: 'a3' | 'a4', orientation: 'portrait' | 'landscape' = format === 'a3' ? 'landscape' : 'portrait') => {
    reserve(1);
    doc.addPage(format, orientation);
    counted();
  };
  return { doc, write, measure, tools, facts, add, reserve, counted };
}

/** The room the classification takes on the right of the head of a page, so that a title or a path does not run under it. */
function classificationRoom(pen: Pen): number {
  return pen.measure(pen.facts.classification, 'bold', 10) + 6;
}

/** The title of a page in bold 16 and the line under it in regular 10, both cut before the classification. */
function headTexts(pen: Pen, title: string, subtitle: string, languages: HeadLanguages = {}): { readonly title: string; readonly subtitle: string } {
  const room = pageSize(pen.doc).width - 2 * PDF_MARGIN - classificationRoom(pen);
  return { title: fitted(pen, title, room, 'bold', 16, languages.title ?? pen.tools.language), subtitle: fitted(pen, subtitle, room, 'regular', 10, languages.subtitle ?? pen.tools.language) };
}

/** The head of a page of the document: its title in bold, the line under it in grey, both cut before the classification. */
function writeHead(pen: Pen, title: string, subtitle: string, languages: HeadLanguages = {}): void {
  const { doc, write } = pen;
  const head = headTexts(pen, title, subtitle, languages);
  doc.setTextColor(0);
  write(head.title, PDF_MARGIN, PDF_MARGIN + 4, { face: 'bold', size: 16, grey: false, ...languageOn(languages.title) });
  doc.setTextColor(GREY);
  write(head.subtitle, PDF_MARGIN, PDF_MARGIN + 11, { face: 'regular', size: 10, grey: true, ...languageOn(languages.subtitle) });
}

/** The title page, the first: the code, the name, the classification, the date, the scope, the description or the summary, its last line ending on an ellipsis when the page cuts it. */
function writeTitlePage(pen: Pen): void {
  const { doc, write, measure, facts, tools } = pen;
  const { width, height } = pageSize(doc);
  const room = width - 2 * PDF_MARGIN;
  const bottom = height - PDF_MARGIN - 6;
  let y = 70;
  for (const { text, face, size, grey, advance, before, language } of titleLines(facts, tools.t)) {
    y += before;
    const wrapped = wrapText(text, room, measure, face, size, language);
    for (const [index, line] of wrapped.entries()) {
      if (y > bottom) break;
      const cut = y + advance > bottom && index < wrapped.length - 1;
      doc.setTextColor(grey ? GREY : 0);
      write(cut ? ellipsized(line, room, (part) => measure(part, face, size, language)) : line, PDF_MARGIN, y, { face, size, grey, ...languageOn(language) });
      y += advance;
    }
  }
}

/** The height of a line of the contents, in millimetres, and the indent of a level. */
const CONTENTS_LINE = 6;
const CONTENTS_INDENT = 6;

/** The lines of the contents a page holds, from the top of the lines to the room of the footer. */
const contentsPerPage = (height: number): number => Math.floor((height - PDF_MARGIN - 6 - FLOW_TOP - CONTENTS_LINE) / CONTENTS_LINE);

/** The contents on the pages reserved for it, from the second: a line a map set in by its level, its page on the right and a link to it. */
function writeContents(pen: Pen, lines: readonly ContentsLine[], first: number, pages: number): void {
  const { doc, write, measure, tools } = pen;
  for (let rank = 0; rank < pages; rank++) {
    doc.setPage(first + rank);
    const { width, height } = pageSize(doc);
    writeHead(pen, tools.t('project_pdf.contents'), '');
    const perPage = contentsPerPage(height);
    lines.slice(rank * perPage, (rank + 1) * perPage).forEach((line, index) => {
      const y = FLOW_TOP + CONTENTS_LINE * (index + 1);
      const right = width - PDF_MARGIN;
      let x = PDF_MARGIN + line.level * CONTENTS_INDENT;
      if (line.code !== null) {
        doc.setTextColor(GREY);
        write(line.code, x, y, { face: 'regular', size: 10, grey: true });
        x += measure(line.code, 'regular', 10) + 2;
      }
      const number = line.page === null ? '' : String(line.page);
      doc.setTextColor(line.page === null ? GREY : 0);
      write(fitted(pen, line.text, right - x - measure(number, 'regular', 10) - 4, 'regular', 10, line.language ?? tools.language), x, y, { face: 'regular', size: 10, grey: line.page === null, ...languageOn(line.language) });
      if (line.page === null) return;
      write(number, right, y, { face: 'regular', size: 10, grey: false, right: true });
      doc.link(PDF_MARGIN, y - CONTENTS_LINE + 1.5, width - 2 * PDF_MARGIN, CONTENTS_LINE, { pageNumber: line.page });
    });
  }
}

/** The pages of a table on pages A3 landscape, its head on each: the texts of its cells and a thin rule under its header and each row. */
function writeTable(pen: Pen, data: TableData, title: string, subtitle: string, languages: HeadLanguages = {}): number {
  const { doc, write, measure, tools } = pen;
  pen.add('a3');
  const first = doc.getNumberOfPages();
  const page = pageSize(doc);
  const laid = tablePages(data, { page, measure, language: tools.language });
  pen.reserve(laid.length - 1);
  laid.forEach((table, index) => {
    if (index > 0) pen.add('a3');
    writeHead(pen, title, subtitle, languages);
    doc.setTextColor(0);
    for (const cell of table.cells) write(cell.text, cell.x, cell.y, { face: cell.face, size: cell.size, grey: false, ...languageOn(cell.language) });
    doc.setDrawColor(GREY);
    doc.setLineWidth(0.2);
    for (const rule of table.rules) doc.line(PDF_MARGIN, rule, page.width - PDF_MARGIN, rule);
  });
  return first;
}

/** The sheets of a map on pages A4 portrait after it, their head saying whose they are. */
function writeSheets(pen: Pen, map: ProjectPdfMap, sheets: readonly FlowSheet[]): void {
  writeFlow(pen, sheets, pen.tools.t('project_pdf.sheets_of', { map: map.title }), map.path, headOf(map));
}

/** Blocks flowed on pages A4 portrait, the head given on each; the number of the first page. */
function writeFlow(pen: Pen, sheets: readonly FlowSheet[], title: string, subtitle: string, languages: HeadLanguages = {}): number {
  const { doc, write, measure } = pen;
  pen.add('a4');
  const first = doc.getNumberOfPages();
  const pages = flowSheets(sheets, { page: pageSize(doc), measure });
  pen.reserve(pages.length - 1);
  pages.forEach((lines, index) => {
    if (index > 0) pen.add('a4');
    writeHead(pen, title, subtitle, languages);
    for (const line of lines) {
      doc.setTextColor(line.grey ? GREY : 0);
      write(line.text, line.x, line.y, { face: line.face, size: line.size, grey: line.grey, ...languageOn(line.language) });
    }
  });
  return first;
}

/** The page of a map, A3 landscape: its image under its title and path, or « Map without steps. » for an empty map, whose image is not asked. */
async function writeMap(pen: Pen, placed: Placed): Promise<void> {
  const { doc, write, tools } = pen;
  pen.add('a3');
  placed.page = doc.getNumberOfPages();
  const { map } = placed;
  if (map.view.steps.length === 0) {
    writeHead(pen, map.title, map.path, headOf(map));
    doc.setTextColor(GREY);
    write(tools.t('project_pdf.empty_map'), PDF_MARGIN, FLOW_TOP + 10, { face: 'regular', size: 12, grey: true });
    return;
  }
  const image = await map.image();
  tools.signal?.throwIfAborted();
  const head = headTexts(pen, map.title, map.path, headOf(map));
  doc.setTextColor(0);
  // The date, the classification and the footer are left to the last pass, the same on every page.
  writeMapPage(doc, pen, image, { ...head, date: '', classification: '', footer: '', languages: { ...(map.language === undefined ? {} : { title: map.language }), ...(map.pathLanguage === undefined ? {} : { subtitle: map.pathLanguage }), texts: pen.tools.language } });
}

/** A map and the pages chosen after it: its value stream, its RACI matrix when it carries a letter, its sheets. */
async function writeMapPart(pen: Pen, placed: Placed, content: ProjectPdfContent): Promise<void> {
  const { doc, tools } = pen;
  const { view, title, path } = placed.map;
  await writeMap(pen, placed);
  if (content.choice.stream) {
    writeStreamPages(doc, pen, streamPdfOf(view, tools.shown, title, tools.language, tools.t), '');
    // Its pages are added by the writer of the value stream: counted once written, a few at most.
    pen.reserve(0);
    pen.counted();
  }
  if (content.choice.raci && view.raci.length > 0) writeTable(pen, raciData(view, tools), raciTitle(placed.map, tools.t), path, headOf(placed.map));
  if (!content.choice.sheets) return;
  const sheets = mapSheets(tools, view, content.sheets);
  if (sheets.length > 0) writeSheets(pen, placed.map, sheets);
}

/** The annex of the rules the sheets written cite, A4 portrait, after everything else (lot 4); none without a rule cited. */
function writeAnnex(pen: Pen, content: ProjectPdfContent): number | null {
  const annex = annexSheet(content, pen.tools);
  return annex === null ? null : writeFlow(pen, [annex], annex.title, '');
}

/** The action plan last, A3 landscape, when it has a line: the eleven cells of its entries in the order of the host. */
function writePlan(pen: Pen, plan: ActionPlanView): number | null {
  const table = planData(plan, pen.tools);
  return table === null ? null : writeTable(pen, table, pen.tools.t('export.sheet_action_plan'), '');
}

/**
 * The last pass, on every page of either size, the only place they are written: the classification at the top right in
 * bold grey, where the PDF of a map has it; at the foot « Generated by », the product and the code on the left, « Page n of N » on the right.
 */
function stampPages(pen: Pen): void {
  const { doc, write, facts, tools } = pen;
  const total = doc.getNumberOfPages();
  const footer = footerOf(facts, tools.t);
  for (let page = 1; page <= total; page++) {
    doc.setPage(page);
    const { width, height } = pageSize(doc);
    doc.setTextColor(GREY);
    write(facts.classification, width - PDF_MARGIN, PDF_MARGIN + 11, { face: 'bold', size: 10, grey: true, right: true });
    write(footer, PDF_MARGIN, height - PDF_MARGIN + 2, { face: 'regular', size: 8, grey: true });
    write(tools.t('project_pdf.page', { page, total }), width - PDF_MARGIN, height - PDF_MARGIN + 2, { face: 'regular', size: 8, grey: true, right: true });
  }
}

/** The pages « Documents », last, when they are asked and a map has an image: each image read when its page is written; the number of the first page. */
function writeDocuments(pen: Pen, content: ProjectPdfContent): Promise<number | null> {
  const { tools } = pen;
  const head = (title: string, subtitle: string, languages: HeadLanguages) => { writeHead(pen, title, subtitle, languages); };
  const progress = (index: number, total: number) => { tools.progress?.({ kind: 'picture', index, total }); };
  return writeDocumentPages({ ...pen, head }, content.maps, { t: tools.t, language: tools.language, shown: tools.shown, picture: tools.picture, signal: tools.signal, progress });
}

/** The bookmarks: one a map, nested under the map whose step it details, then the action plan, the annex of the rules and the pages « Documents ». */
function writeBookmarks(doc: JsPdf, placed: readonly Placed[], ends: readonly { readonly title: string; readonly page: number }[]): void {
  const items: unknown[] = [];
  for (const map of placed) {
    const parent = map.parent === null ? null : items[map.parent];
    items.push(doc.outline.add(parent, map.parentCode === null ? map.map.name : `${map.parentCode} ${map.map.name}`, { pageNumber: map.page }));
  }
  for (const end of ends) doc.outline.add(null, end.title, { pageNumber: end.page });
}

/** The bound of the maps the walk keeps, held again before anything is drawn; the levels are the walk's alone (it reads none below the twelfth). */
function holdBounds(placed: readonly Placed[]): void {
  if (placed.length > PROJECT_PDF_LIMITS.maps) throw new ProjectPdfRefusal('maps');
}

/**
 * The PDF of the project, built by jsPDF loaded on demand (B-0-04), in Inter (AR-52) and in the faces of the reduced fonts
 * its texts ask, read from the source given before anything is measured (ADR 154), a line without runs drawn by the drawer
 * given (ADR 083): the title page, the contents reserved then filled, each map and its pages in the order of the walk, its
 * image asked one at a time, the plan, the annex, the pages « Documents » when asked, the bookmarks, the last pass on every page. The abandon is heard between two
 * maps and two pages; past a bound, or when a face cannot be read, the document is refused and no file is made.
 */
export async function buildProjectPdf(content: ProjectPdfContent, tools: ProjectPdfTools): Promise<Blob> {
  const placed = placedMaps(content.maps);
  holdBounds(placed);
  const { jsPDF } = await import('jspdf');
  const tables = await fontTables();
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  registerFonts(doc, tools.fonts);
  const registered = await registerReducedFaces(doc, tools.fonts, projectTexts(content, tools), tables);
  const { t } = tools;
  const pen = penOf(doc, tools, content.facts, interOf(tables), registered);
  pen.counted();
  writeTitlePage(pen);
  const plan = content.choice.plan ? documentPlan(content.plan, placed) : null;
  const hasPlan = plan !== null && plan.lines.length > 0;
  const annexed = citedRuleIds(writtenSheets(content)).length > 0;
  const documented = content.choice.documents === true && hasDocuments(content.maps);
  const lines = placed.length + (hasPlan ? 1 : 0) + (annexed ? 1 : 0) + (documented ? 1 : 0) + (content.depthCut ? 1 : 0);
  // The contents is reserved before the maps, its number of pages known from its lines and the size of its first page.
  pen.add('a4');
  const reserved = Math.max(1, Math.ceil(lines / contentsPerPage(pageSize(doc).height)));
  for (let page = 1; page < reserved; page++) pen.add('a4');
  for (const [index, map] of placed.entries()) {
    tools.signal?.throwIfAborted();
    tools.progress?.({ kind: 'drawing', index: index + 1, total: placed.length });
    await writeMapPart(pen, map, content);
  }
  const planPage = hasPlan ? writePlan(pen, plan) : null;
  const annexPage = writeAnnex(pen, content);
  const documentsPage = documented ? await writeDocuments(pen, content) : null;
  writeContents(pen, contentsLines(placed, { plan: planPage, annex: annexPage, documents: documentsPage }, content.depthCut ? PROJECT_PDF_LIMITS.levels : null, t), 2, reserved);
  writeBookmarks(doc, placed, [
    ...(planPage === null ? [] : [{ title: t('export.sheet_action_plan'), page: planPage }]),
    ...(annexPage === null ? [] : [{ title: t('project_pdf.rules_annex'), page: annexPage }]),
    ...(documentsPage === null ? [] : [{ title: t('project_pdf.documents'), page: documentsPage }]),
  ]);
  stampPages(pen);
  const title = `${content.facts.code} - ${t('project_pdf.file')}`;
  doc.setProperties({ title, creator: PRODUCT_NAME });
  tools.signal?.throwIfAborted();
  return pdfBlob(doc, title);
}
