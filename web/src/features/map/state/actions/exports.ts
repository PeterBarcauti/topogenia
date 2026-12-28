// exports.ts
// The exports of the map: its image saved as a PNG or placed in a PDF A3 (the pages of the value stream after it, its layer on), its image SVG redrawn from its layout with its copy on option and the marks of the layer « Analysis » with the layer on, its poster for a wall cut into pages A4 or A3 drawn from that image (Makigami M9), the workbook of its steps, links, RACI matrix and action plan, the Markdown with its Mermaid diagram and the same tables; the image PNG of the map or of a selection, for its copy; the project read for its classification; the workshop notes on every image unless hidden (3.6, lot 13); the notifications; nothing written, nothing to undo (annex B 2.14, B-2.6-45, S-4.1-08, ADR 066, ADR 109, plan 3.1 L3).

import { api, type Schema } from '../../../../api/client.ts';
import { isApiError, NETWORK_ERROR } from '../../../../api/errors.ts';
import { crumbName } from '../../../../app/EditorBar.tsx';
import { download, exportFileName } from '../../../../shared/download.ts';
import { messageOf } from '../../../../shared/i18n/errorMessage.ts';
import { i18next, PRODUCT_NAME, type Translate } from '../../../../shared/i18n/i18n.ts';
import { localizedName } from '../../../../shared/i18n/localizedName.ts';
import { nameLanguage } from '../../../../shared/i18n/textLanguage.ts';
import { EXPORT_TOAST_KEY } from '../../../../shared/ui/toasts.ts';
import { copyMetadata } from '../../../project/files/svgCopy.ts';
import { captureView, fontFaces, pngOf, waitForSteps, type Captured } from '../../export/capture.ts';
import { buildPdf, drawnWidth, type PdfHeader, type DrawnLine } from '../../export/pdf.ts';
import { pdfFontSource } from '../../export/pdfFonts.ts';
import { streamPdfOf } from '../../export/streamPdf.ts';
import { mapMarkdown, MARKDOWN_TYPE } from '../../export/markdown.ts';
import { holdsAll, notedInLanguage, textsOfMap, textsOfPlan } from '../../export/notedPainPoints.ts';
import { notesSheet } from '../../export/notesSheet.ts';
import { reportMarkdown } from '../../export/report.ts';
import type { MermaidLook } from '../../export/mermaid.ts';
import { mapSvg, svgSize, withArial, type NoteLook, type SvgAnalysis, type SvgLook } from '../../export/svg.ts';
import { svgIcons } from '../../export/svgIcons.ts';
import { actionPlanSheet } from '../../export/actionPlanSheet.ts';
import { isJpegAddress, newSheetMemory, sheetRaster, type SheetMemory, type SheetPicture } from '../../export/project/mapRaster.ts';
import { buildWallPdf, windowSvg, type WindowPainter } from '../../export/wallPdf.ts';
import { wallPlan, type Paper, type Size } from '../../export/wallPrint.ts';
import { argbOf, buildMapWorkbook, workbookSheets, type MapPicture, type Sheet, type WorkbookLook } from '../../export/workbook.ts';
import { analysisMarksOf } from '../../model/analysis.ts';
import { layoutMap, type MapLayout } from '../../model/mapLayout.ts';
import type { RaciLetter } from '../../model/raci.ts';
import { layoutNotes, type NotesLayout } from '../../model/noteLayout.ts';
import { canvasMeasure, preparePen, type LanguagePen, type TextMeasure } from '../../model/textSize.ts';
import type { LaneRows } from '../../model/gridShape.ts';
import type { MapEditor } from '../editor.ts';
import type { DisplayPreferences } from '../preferences.ts';
import { shapeOf } from '../gridShape.ts';
import type { ExportFormat } from '../mapStore.ts';

type MapView = Schema<'MapView'>;

const t: Translate = (key, options) => i18next.t(key, options);

/** The value of a token of the charter on the page at the moment of the export (spec 9.2: no colour is written in the code). */
const token = (name: string): string => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

const LETTERS: readonly RaciLetter[] = ['R', 'A', 'S', 'C', 'I'];

/** The colours of the workbook: the headers of the tables and the grounds of the RACI letters, as the matrix of the map shows them (B-2.14-25, B-2.14-26). */
function workbookLook(): WorkbookLook {
  const letters = LETTERS.flatMap((letter) => {
    const argb = argbOf(token(`--raci-${letter.toLowerCase()}-bg`));
    return argb === null ? [] : [[letter, argb] as const];
  });
  return { header: argbOf(token('--table-header-bg')), letters: Object.fromEntries(letters) };
}

/** The colours of a step with a problem in a Mermaid diagram, those of a fault in the charter; none when a token is missing. */
function mermaidLook(): MermaidLook {
  const [fill, stroke] = [token('--danger-soft'), token('--danger')];
  return { problem: fill === '' || stroke === '' ? null : { fill, stroke } };
}

/** The colours of the image SVG, those of the canvas read from the charter at the export (spec 9.2). */
export function svgLook(): SvgLook {
  const tints = [1, 2, 3, 4, 5, 6, 7, 8];
  return {
    surface: token('--surface'), laneOdd: token('--lane-odd'), laneEven: token('--lane-even'), laneSeparator: token('--lane-separator'), border: token('--border'),
    text: token('--text'), textMuted: token('--text-muted'), accentStrong: token('--accent-strong'), edge: token('--edge'), frameLabelBg: token('--frame-label-bg'),
    dangerMuted: token('--danger-muted'), warningSoft: token('--warning-soft'), warningText: token('--warning-text'), warningGraphic: token('--warning-graphic'),
    raci: { A: token('--raci-a-bg'), S: token('--raci-s-bg'), C: token('--raci-c-bg'), I: token('--raci-i-bg') },
    pastels: tints.map((tint) => token(`--lane-${String(tint)}-pastel`)), inks: tints.map((tint) => token(`--lane-${String(tint)}-ink`)),
  };
}

/** The colours of the marks of the layer « Analysis », those of the canvas read from the charter at the export (plan 3.1). */
export function analysisLook(): SvgAnalysis['look'] {
  return {
    handoff: token('--analysis-handoff'), badgeBg: token('--analysis-badge-bg'), badgeFg: token('--analysis-badge-fg'), mediaBreak: token('--analysis-break'),
    classes: { value_added: token('--analysis-value-added'), necessary: token('--analysis-necessary'), waste: token('--analysis-waste') },
  };
}

/** The one colour of the workshop notes, read from the charter at the export (3.6, lot 13). */
export const noteLook = (): NoteLook => ({ ground: token('--note-bg'), border: token('--note-border'), text: token('--note-text') });

/** The preferences of the person that the layout and the drawing of a map read; the workshop notes are drawn unless they are hidden. */
export type SvgPreferences = Pick<DisplayPreferences, 'showCodes' | 'alwaysShowPictos' | 'showRaci' | 'showValueStream'> & Partial<Pick<DisplayPreferences, 'hideNotes'>>;

/**
 * What the image SVG of a map reads of the person's view, given instead of an editor: their preferences on the layers, the
 * codes and the pictograms, and the empty rows the lanes show (none for a map not shown). The PDF of a project draws maps no
 * editor shows.
 */
export interface SvgSetup {
  readonly preferences: SvgPreferences;
  readonly rows: LaneRows;
}

/** The setup of the map the editor shows: its preferences and the empty rows its lanes show (ADR 096); its notes hidden as an export asks, else as the person prefers. */
export function setupOf(editor: MapEditor, hidden?: boolean): SvgSetup {
  const { showCodes, alwaysShowPictos, showRaci, showValueStream, hideNotes } = editor.preferences.getState();
  return { preferences: { showCodes, alwaysShowPictos, showRaci, showValueStream, hideNotes: hidden ?? hideNotes }, rows: shapeOf(editor).rows };
}

/** The layout of the map as the canvas makes it, with the preferences of the person on the value stream and the empty rows the lanes show (ADR 096). */
function layoutFor(setup: SvgSetup, map: MapView, shown: string, measure: TextMeasure): MapLayout {
  const stream = setup.preferences.showValueStream ? { language: i18next.language, workdayHours: map.value_stream.work_time.workday_hours, t } : null;
  return layoutMap(map, shown, measure, stream, setup.rows);
}

/** The workshop notes over the layout of a map, null when it has none or the setup hides them (3.6, lot 13). */
const notesFor = (setup: SvgSetup, map: MapView, layout: MapLayout, shown: string, measure: TextMeasure): NotesLayout | null =>
  (setup.preferences.hideNotes === true ? null : layoutNotes(map.notes, layout, shown, measure));

/** The size of the image SVG of the map, in its units: what its poster is cut from (Makigami M9), with its notes unless they are hidden. */
export function wallSize(editor: MapEditor, map: MapView, hideNotes?: boolean): Size {
  const shown = editor.store.getState().shown?.language ?? i18next.language;
  const setup = setupOf(editor, hideNotes);
  const measure = canvasMeasure();
  const layout = layoutFor(setup, map, shown, measure);
  return svgSize(layout, notesFor(setup, map, layout, shown, measure));
}

/**
 * The text of the image SVG of the map (plan 3.1, L7) and its size, from the map and a setup, with no editor: its layout made again as the canvas makes it, the
 * fonts of the page loaded first so that the texts are measured in Inter, the preferences of the person on the codes,
 * the pictograms, the RACI, the value stream and the workshop notes, the marks of the layer « Analysis » when asked; the copy of the map and
 * of the maps below it read from the host when asked, put in its metadata; its texts wrapped with the margin of Arial only
 * when `officeMargin` asks it, for the file .svg downloaded (F-92).
 */
export async function svgText(map: MapView, shown: string, facts: { title: string; caption: string; editable: boolean; analysis: boolean; officeMargin?: boolean }, setup: SvgSetup): Promise<{ text: string; size: Size }> {
  // A page without its set of fonts (a test) measures with the estimate.
  if ('fonts' in document) await document.fonts.ready;
  const measure = canvasMeasure();
  const { preferences } = setup;
  const layout = layoutFor(setup, map, shown, measure);
  const notes = notesFor(setup, map, layout, shown, facts.officeMargin === true ? withArial(measure) : measure);
  const [icons, fonts, copy] = await Promise.all([
    svgIcons(), fontFaces().catch(() => ''), facts.editable ? api.get('/api/maps/{id}/pmap', { path: { id: map.id } }) : Promise.resolve(null),
  ]);
  const text = mapSvg(layout, {
    look: svgLook(), t, measure, icons, codes: preferences.showCodes, pictos: preferences.alwaysShowPictos, raci: preferences.showRaci, stream: layout.valueStream,
    analysis: facts.analysis ? { marks: analysisMarksOf(map.value_stream, map.steps), look: analysisLook() } : null,
    languages: { shown, ui: i18next.language }, title: facts.title, caption: facts.caption, fonts: fonts === '' ? null : fonts, copy: copy === null ? null : copyMetadata(copy), officeMargin: facts.officeMargin === true,
    notes: notes === null ? null : { layout: notes, look: noteLook() },
  });
  return { text, size: svgSize(layout, notes) };
}

/** The type of an image SVG. */
const SVG_TYPE = 'image/svg+xml';

/** What the poster of a map is asked with: its paper, its pages across, the marks of the layer « Analysis » or not (Makigami M9). */
export interface WallChoice {
  readonly paper: Paper;
  readonly across: number;
  readonly analysis: boolean;
}

/**
 * What an export may ask besides its format: the copy of the map inside an image SVG (plan 3.1, L7), the choice of a poster,
 * the workshop notes hidden or shown (3.6, lot 13; absent, as the person prefers).
 */
export interface ExportOptions {
  readonly editable?: boolean;
  readonly wall?: WallChoice;
  readonly hideNotes?: boolean;
}

/** The quality of the JPEG of a page of a poster: its texts sharp, its file a fraction of a PNG. */
const WALL_QUALITY = 0.92;

/**
 * The error of a page that cannot draw an image: no context for its canvas, an image of the SVG that does not load, a canvas
 * that refuses to give its picture. Only this class is given up by the sheet « Carte »; any other error is a fault and fails
 * the export (the poster fails on this one too).
 */
class PageCannotDraw extends Error {
  constructor(cause?: unknown) {
    super('The page cannot be drawn.', { cause });
    this.name = 'PageCannotDraw';
  }
}

/** Whether an error is an abort, of whatever class: it is never given up. */
const isAbort = (error: unknown): boolean => typeof error === 'object' && error !== null && 'name' in error && error.name === 'AbortError';

/** The JPEG of a canvas; a canvas that refuses it (too large, tainted) is a page that cannot draw. */
function jpegOf(canvas: HTMLCanvasElement): string {
  try {
    return canvas.toDataURL('image/jpeg', WALL_QUALITY);
  } catch (error) {
    throw isAbort(error) ? error : new PageCannotDraw(error);
  }
}

/**
 * Draws each page of a poster: the image SVG seen through its window, drawn by the browser at the size of its pixels on
 * the ground of the map, then kept as a JPEG; one page at a time, so that no canvas grows past what the browser draws.
 */
export function windowPainter(svg: string, ground: string): WindowPainter {
  return async (page) => {
    const url = URL.createObjectURL(new Blob([windowSvg(svg, page.window, page.pixels)], { type: SVG_TYPE }));
    try {
      const image = new Image();
      image.src = url;
      try {
        await image.decode();
      } catch (error) {
        // An image that does not load, or a page that cannot decode one at all: it cannot draw.
        throw isAbort(error) ? error : new PageCannotDraw(error);
      }
      const canvas = document.createElement('canvas');
      canvas.width = page.pixels.width;
      canvas.height = page.pixels.height;
      const context = canvas.getContext('2d');
      if (context === null) throw new PageCannotDraw();
      context.fillStyle = ground;
      context.fillRect(0, 0, canvas.width, canvas.height);
      // An image that decoded and that drawImage then refuses is a fault, not a page that cannot draw: it fails the export.
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const picture = jpegOf(canvas);
      // The canvas is given back at once: a project holds a hundred of them, one after the other.
      canvas.width = 0;
      return picture;
    } finally {
      URL.revokeObjectURL(url);
    }
  };
}

/** Millimetres in a point, and the pixels of a point when a line is drawn: sharp enough for print. */
const MM_PER_POINT = 25.4 / 72;
const PIXELS_PER_POINT = 4;

/**
 * A line of the header whose letters Inter lacks, drawn by the browser in the fonts of the page (ADR 083: Chinese,
 * Japanese), in the language of its text so that it picks the forms of that language (decision 148, B8). The context is
 * prepared by the function the measure uses (font, rendering, language), so that the picture is as wide as its measure;
 * null when the page cannot draw.
 */
export function drawLine(text: string, size: number, bold: boolean, grey: boolean, language?: string): DrawnLine | null {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (context === null) return null;
  const pixels = size * PIXELS_PER_POINT;
  const pen = context as LanguagePen;
  // A canvas gives back its state when its size is set: the context is prepared again after it.
  const settle = (): void => { preparePen(pen, { size: pixels, weight: bold ? 700 : 400 }, language); };
  settle();
  canvas.width = Math.ceil(context.measureText(text).width) + 2;
  canvas.height = Math.ceil(pixels * 1.3);
  settle();
  context.fillStyle = grey ? token('--text-muted') : token('--text');
  context.textBaseline = 'alphabetic';
  context.fillText(text, 1, pixels);
  const millimetres = MM_PER_POINT / PIXELS_PER_POINT;
  return { dataUrl: canvas.toDataURL('image/png'), width: canvas.width * millimetres, height: canvas.height * millimetres, baseline: pixels * millimetres };
}

/**
 * The texts round the image of the PDF: « CODE - map », the breadcrumb joined by « > » in the language the map is shown in
 * (ADR 083), the long date, the classification, the footer (B-2.14-14 to B-2.14-18).
 */
export function pdfHeader(map: MapView, name: string, classification: string, shown: string): PdfHeader {
  const title = nameLanguage(shown, map.source_language, map.translations);
  // A breadcrumb is one line: the language its names share, else that of the map, the last of them.
  const crumbs = new Set(map.breadcrumb.map((crumb) => nameLanguage(shown, crumb.source_language, crumb.translations)));
  const subtitle = crumbs.size === 1 ? [...crumbs][0] : title;
  return {
    title: `${map.project_code} - ${name}`,
    subtitle: map.breadcrumb.map((crumb) => crumbName({ mapId: crumb.map_id, name: crumb.name, sourceLanguage: crumb.source_language, translations: crumb.translations }, shown)).join(' > '),
    date: new Date().toLocaleString(i18next.language, { dateStyle: 'long', timeStyle: 'short' }),
    classification,
    footer: t('export.footer', { name: PRODUCT_NAME }),
    languages: { ...(title === undefined || title === null ? {} : { title }), ...(subtitle === undefined || subtitle === null ? {} : { subtitle }), texts: i18next.language },
  };
}

/**
 * What an image of the map shows: the whole map, or the steps of a selection, the rest left out; its longest side, the
 * 12 000 px of the export by default (ADR 109).
 */
export interface ImageScope {
  readonly steps?: readonly string[];
  readonly maximum?: number;
  /** The workshop notes hidden or shown; absent, as the person prefers (3.6, lot 13). */
  readonly hideNotes?: boolean;
}

/**
 * The image of the map: the canvas in its state of export, every step drawn (3 s at most) and 50 ms more, then the view
 * captured whole, or framed on the steps of a selection, with the line of the classification for a PNG (B-2.14-02,
 * B-2.14-03, S-4.1-08, ADR 109).
 */
async function capture(editor: MapEditor, map: MapView, format: ExportFormat, caption: string | null, scope: ImageScope = {}): Promise<Captured> {
  const notes = (map.notes ?? []).length > 0 && !(scope.hideNotes ?? editor.preferences.getState().hideNotes);
  editor.store.setState({ exporting: { format, caption, ...(scope.steps === undefined ? {} : { steps: scope.steps }), ...(notes ? { notes } : {}) } });
  const shown = editor.canvas.target();
  if (shown === null) throw new Error('No canvas is shown.');
  await waitForSteps(shown.element, map.steps.length);
  // Read again after the wait: the canvas may have left meanwhile.
  const target = editor.canvas.target();
  const view = target?.element.querySelector<HTMLElement>('.react-flow__viewport') ?? null;
  if (target === null || view === null || target.bounds === null) throw new Error('The map has nothing to draw.');
  // The line of the classification kept whole under a selection narrower than it (R8); its width in the map, out of the zoom.
  const captionWidth = target.element.querySelector<HTMLElement>('[data-testid="export-caption"]')?.offsetWidth ?? 0;
  const options = { background: token('--surface'), fonts: await fontFaces(), caption: caption !== null, captionWidth };
  return captureView(view, target.bounds, { ...options, ...(scope.maximum === undefined ? {} : { maximum: scope.maximum }) });
}

/** The line of the classification of a project, as printed on the exports of its maps (S-4.1-08). */
export const classificationText = (project: { readonly classification: Schema<'Classification'> }): string => t('export.classification', { level: t(`classification.${project.classification}`) });

/** The classification of the project of the map, the project read. */
async function classificationOf(map: MapView): Promise<string> {
  return classificationText(await api.get('/api/projects/{id}', { path: { id: map.project_id } }));
}

/** The PNG of the map, its line of classification under it: the file of the PNG export. */
async function pngImage(editor: MapEditor, map: MapView, classification: string, scope: ImageScope = {}): Promise<Blob> {
  return pngOf((await capture(editor, map, 'png', classification, scope)).canvas);
}

/**
 * The image PNG of the map, or of the steps of a selection, as the PNG export makes it: the project read for its
 * classification, the same capture, the same frame, the same line under it (ADR 109).
 */
export async function mapImage(editor: MapEditor, map: MapView, scope: ImageScope = {}): Promise<Blob> {
  return pngImage(editor, map, await classificationOf(map), scope);
}

/** The action plan of the map and of its levels below as a sheet, none when it holds no pain point (Makigami M7). */
async function planSheets(map: MapView, shown: string): Promise<Sheet[]> {
  const plan = actionPlanSheet(await api.get('/api/maps/{id}/action-plan', { path: { id: map.id } }), shown, t);
  return plan === null ? [] : [plan];
}

/**
 * The picture of the sheet « Carte » of the workbook (B7): the image SVG of the map as the person sees it (their preferences,
 * the layers on, the classification under it, never its copy), drawn by the browser out of the screen as the poster is, so that
 * no canvas is read and the view of the BPMN diagram, which mounts none, exports it too; the last picture again while its SVG
 * text is the same. No picture for a map without steps (a map without steps keeps a lane, so its drawing would show an empty one:
 * nothing is lost), nor when the page cannot draw (`lost`: the person is told).
 */
async function mapPicture(editor: MapEditor, map: MapView, shown: string, title: string, classification: string, hideNotes: boolean): Promise<{ readonly picture: MapPicture | null; readonly lost: boolean }> {
  if (map.steps.length === 0) return { picture: null, lost: false };
  const svg = await svgText(map, shown, { title, caption: classification, editable: false, analysis: editor.preferences.getState().showAnalysis }, setupOf(editor, hideNotes));
  const picture = await drawnPicture(editor, svg.text);
  return picture === null ? { picture: null, lost: true } : { picture: { name: t('export.sheet_map'), ...picture }, lost: false };
}

/** The memory of the sheet « Carte » of each editor: its last picture, forgotten with the editor when the map is closed. */
const sheetMemories = new WeakMap<MapEditor, SheetMemory>();

/**
 * The picture of an image SVG, or null when the page cannot draw it: only the cases named by {@link PageCannotDraw} (no canvas
 * context, an image of the SVG that does not load, a canvas that refuses its picture) and a picture that is not a JPEG (a canvas
 * of a size of none). The workbook is then written without its sheet « Carte » and the person is told so. Everything else fails
 * the export as before: an abort, an error of the layout, of the colour read, of the memory or of the drawing of the sheet, a
 * fault of the program.
 */
async function drawnPicture(editor: MapEditor, svg: string): Promise<SheetPicture | null> {
  const memory = sheetMemories.get(editor) ?? newSheetMemory();
  sheetMemories.set(editor, memory);
  try {
    const picture = await sheetRaster(svg, windowPainter(svg, token('--surface')), memory);
    return isJpegAddress(picture.dataUrl) ? picture : null;
  } catch (error) {
    if (error instanceof PageCannotDraw) return null;
    throw error;
  }
}

/** The file of an export, made with the project read: its classification printed on it (S-4.1-08). */
async function exportFile(editor: MapEditor, map: MapView, format: ExportFormat, options: ExportOptions): Promise<{ readonly content: Blob; readonly name: string; readonly lost?: 'map_sheet' }> {
  const project = await api.get('/api/projects/{id}', { path: { id: map.project_id } });
  const classification = classificationText(project);
  // The names of the map in the language it is shown in (ADR 083); the texts of the file in the language of the interface.
  const shown = editor.store.getState().shown?.language ?? i18next.language;
  const name = localizedName({ name: map.name, source_language: map.source_language, name_translations: map.translations }, shown);
  const fileName = exportFileName(map.project_code, name, `.${format}`);
  // The notes of the workshop written unless the box of the export, else the preference, hides them (3.6, lot 13).
  const hideNotes = options.hideNotes ?? editor.preferences.getState().hideNotes;
  if (format === 'xlsx') {
    // The value stream in two sheets more, with its layer on, as the image shows it (spec 14.9); the action plan of the
    // map and of its levels below after them, when it holds a pain point (Makigami M7), then the notes of the workshop.
    const sheets = [...workbookSheets(map, shown, t, editor.preferences.getState().showValueStream), ...await planSheets(map, shown)];
    const notes = hideNotes ? null : notesSheet(map, shown, t);
    if (notes !== null) sheets.push(notes);
    // The sheet « Carte » last, its picture drawn from the image SVG; to withdraw B7, give no picture and no `lost` (decision 148).
    const { picture, lost } = await mapPicture(editor, map, shown, pdfHeader(map, name, classification, shown).title, classification, hideNotes);
    return { content: await buildMapWorkbook(sheets, { title: name, classification }, workbookLook(), picture ?? undefined), name: fileName, ...(lost ? { lost: 'map_sheet' as const } : {}) };
  }
  if (format === 'md') {
    // The texts round the diagram as the PDF writes them, the tables of the workbook after it, its action plan among them
    // (plan 3.1, L3; Makigami M7).
    const header = pdfHeader(map, name, classification, shown);
    const facts = { title: header.title, breadcrumb: header.subtitle, classification, date: header.date, footer: header.footer };
    const text = mapMarkdown(hideNotes ? { ...map, notes: [] } : map, shown, t, facts, mermaidLook(), editor.preferences.getState().showValueStream, await planSheets(map, shown));
    return { content: new Blob([text], { type: MARKDOWN_TYPE }), name: fileName };
  }
  if (format === 'svg') {
    // Never the copy for a project « Strictement confidentiel », whatever the dialog asked (plan 3.1, L7).
    const editable = options.editable === true && project.classification !== 'strictly_confidential';
    // The file a suite of Office opens, the only image wrapped with the margin of Arial (F-92).
    const facts = { title: pdfHeader(map, name, classification, shown).title, caption: classification, editable, analysis: editor.preferences.getState().showAnalysis, officeMargin: true };
    return { content: new Blob([(await svgText(map, shown, facts, setupOf(editor, options.hideNotes))).text], { type: SVG_TYPE }), name: fileName };
  }
  if (format === 'wall') {
    // The poster of the map (Makigami M9): its image SVG cut into pages, never its copy; a plan too large is refused by its dialog.
    const choice = options.wall ?? { paper: 'a4', across: 1, analysis: false };
    const header = pdfHeader(map, name, classification, shown);
    const title = header.title;
    const svg = await svgText(map, shown, { title, caption: classification, editable: false, analysis: choice.analysis }, setupOf(editor, options.hideNotes));
    const plan = wallPlan(svg.size, choice.paper, choice.across);
    if (plan.tooMany) throw new Error('The poster has too many pages.');
    const content = await buildWallPdf(plan, windowPainter(svg.text, token('--surface')), { title, classification, ...(header.languages?.title === undefined ? {} : { titleLanguage: header.languages.title }), language: i18next.language, t }, await pdfFontSource(), drawLine, drawnWidth(canvasMeasure()));
    return { content, name: exportFileName(map.project_code, `${name} - ${t('export.wall_file')}`, '.pdf') };
  }
  const scope: ImageScope = options.hideNotes === undefined ? {} : { hideNotes: options.hideNotes };
  if (format === 'png') return { content: await pngImage(editor, map, classification, scope), name: fileName };
  const image = await capture(editor, map, format, null, scope);
  const fonts = await pdfFontSource();
  const header = pdfHeader(map, name, classification, shown);
  // With the layer on, the summary, the main path and the check on pages of their own (spec 3.0 section 15.4).
  const stream = editor.preferences.getState().showValueStream ? streamPdfOf(map, shown, header.title, i18next.language, t) : null;
  return { content: await buildPdf({ dataUrl: image.canvas.toDataURL('image/png'), width: image.width, height: image.height }, header, fonts, drawLine, stream, drawnWidth(canvasMeasure())), name: fileName };
}

/** What the host wrote to refuse an export, or that it does not answer; null for any other failure, which has the text of the exports. */
const refusalText = (error: unknown): string | null => (isApiError(error) && (error.message !== '' || error.code === NETWORK_ERROR) ? messageOf(error) : null);

/**
 * Exports the map shown as a PDF A3, a PNG, an image SVG, a workbook, a Markdown or a poster, saved by the browser: « Export en cours… », then done or
 * failed (B-2.14-30), in the words of the host when it refuses, nothing saved. Nothing goes through the writes of the map, so nothing is undone (B-2.6-45); an export asked while
 * another runs is left alone.
 */
export async function exportMap(editor: MapEditor, format: ExportFormat, options: ExportOptions = {}): Promise<void> {
  const { map, exporting } = editor.store.getState();
  if (map === null || exporting !== null) return;
  editor.store.setState({ exporting: { format, caption: null } });
  editor.notify(t('export.running'), undefined, undefined, EXPORT_TOAST_KEY);
  try {
    const file = await exportFile(editor, map, format, options);
    download(file.content, file.name);
    // A file saved without its sheet « Carte » is said as such, not as a complete export.
    editor.notify(file.lost === undefined ? t('export.done') : t('export.done_without_map_sheet', { sheet: t('export.sheet_map') }), 'success', undefined, EXPORT_TOAST_KEY);
  } catch (error) {
    editor.notify(refusalText(error) ?? t('export.failed'), 'error', undefined, EXPORT_TOAST_KEY);
  } finally {
    editor.store.setState({ exporting: null });
  }
}

/**
 * The report told by the AI (plan 3.1, L4): the panel of the assistant opened, its practice `report` sent with its fixed
 * request; the panel shows the progress, the copy and paste when no model is called, then the report to save.
 */
export async function askReport(editor: MapEditor): Promise<void> {
  const panel = editor.assistant.getState();
  panel.setOpen(true);
  if (panel.status === null) await panel.loadStatus();
  await editor.assistant.getState().send(t('assistant.report.request'), 'report', []);
}

/**
 * The report with the pain points the team noted in the language shown (3.6, lot 13), as the other exports write them. The
 * map carries the open ones; those dealt with are only in the action plan of the project, read when the report lists one
 * and another language than the one of origin is shown.
 */
async function reportInLanguage(report: Schema<'AssistantReportView'>, map: MapView, root: string, shown: string): Promise<Schema<'AssistantReportView'>> {
  const { noted } = report;
  const onMap = textsOfMap(map, shown);
  if (shown === map.languages.origin || holdsAll(noted, onMap)) return { ...report, noted: notedInLanguage(noted, onMap) };
  const plan = textsOfPlan(await api.get('/api/maps/{id}/action-plan', { path: { id: root } }), shown);
  return { ...report, noted: notedInLanguage(noted, new Map([...plan, ...onMap])) };
}

/**
 * Saves the report of the map shown as a Markdown file: its texts from the model, its diagrams, figures and tables from
 * the map, its classification printed on it (S-4.1-08); « Export en cours… », then done or failed, as the exports.
 */
export async function saveReport(editor: MapEditor, report: Schema<'AssistantReportView'>, model: string): Promise<void> {
  const { map } = editor.store.getState();
  if (map === null) return;
  editor.notify(t('export.running'), undefined, undefined, EXPORT_TOAST_KEY);
  try {
    const project = await api.get('/api/projects/{id}', { path: { id: map.project_id } });
    const classification = classificationText(project);
    const shown = editor.store.getState().shown?.language ?? i18next.language;
    const name = localizedName({ name: map.name, source_language: map.source_language, name_translations: map.translations }, shown);
    const header = pdfHeader(map, name, classification, shown);
    const facts = { title: header.title, breadcrumb: header.subtitle, classification, date: header.date, model, footer: header.footer };
    const told = await reportInLanguage(report, map, project.root_map_id, shown);
    const text = reportMarkdown(map, shown, t, facts, told, mermaidLook(), editor.preferences.getState().showValueStream);
    download(new Blob([text], { type: MARKDOWN_TYPE }), exportFileName(map.project_code, `${name} - ${t('assistant.panel.forms.report')}`, '.md'));
    editor.notify(t('export.done'), 'success', undefined, EXPORT_TOAST_KEY);
  } catch {
    editor.notify(t('export.failed'), 'error', undefined, EXPORT_TOAST_KEY);
  }
}