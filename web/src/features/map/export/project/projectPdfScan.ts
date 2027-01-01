// projectPdfScan.ts
// The scan of the PDF of the project (ADR 154, point 4): every text its writing writes, with its weight and its language, listed before anything is written by the producers the writing reads, so that the faces of the reduced fonts it asks are read at its head; the pages of a value stream by the scan the PDF of a map makes of them; the pages numbered with any figures, which Inter and the reduced fonts both carry.

import { streamTexts } from '../pdf.ts';
import type { RunFace, ScannedText } from '../pdfRuns.ts';
import { streamPdfOf } from '../streamPdf.ts';
import { documentTexts } from './documentPages.ts';
import { flowSheets, wrapText, type FlowSheet, type Measure } from './pageFlow.ts';
import type { ProjectPdfContent, ProjectPdfMap, ProjectPdfTools } from './projectPdf.ts';
import {
  annexSheet, contentsLines, documentPlan, footerOf, headOf, mapSheets, placedMaps, planData, raciData, raciTitle, titleLines, type HeadLanguages,
} from './projectPdfTexts.ts';
import { tablePages, type TableData } from './tablePages.ts';

/** The sheets the texts are laid on: A4 portrait for the title page, the contents and the sheets, A3 landscape for the tables. */
const A4 = { width: 210, height: 297 };
const A3 = { width: 420, height: 297 };

/**
 * A measure of no width: each paragraph stays whole on one line, so that the scan holds whole what the writing cuts into
 * lines (a line, or its start cut with an ellipsis, asks no face its paragraph does not ask), the weights and the languages
 * given by the layout itself.
 */
const NO_WIDTH: Measure = () => 0;

/** A text the writing writes, in a face and a language, none for a text of the interface. */
const text = (written: string, face: RunFace, language?: string): ScannedText => ({ text: written, face, language });

/** The paragraphs of a text as the writing wraps them, each whole: a line break is no character the writing writes. */
const paragraphs = (written: string, face: RunFace, language?: string): ScannedText[] => wrapText(written, A4.width, NO_WIDTH, face, 10, language).map((line) => text(line, face, language));

/** The head of a page: its title in bold, the line under it in regular. */
const head = (title: string, subtitle: string, languages: HeadLanguages = {}): ScannedText[] => [text(title, 'bold', languages.title), text(subtitle, 'regular', languages.subtitle)];

/** The cells of a table as its pages lay them, the header on each, every cell with its weight and its language. */
const cells = (data: TableData, language: string): ScannedText[] =>
  tablePages(data, { page: A3, measure: NO_WIDTH, language }).flatMap((page) => page.cells.map((cell) => text(cell.text, cell.face, cell.language)));

/** The lines of sheets as their pages lay them, the names of the facts and the numbers of the items with them, and the title each repeats on the pages it goes on to. */
const flowed = (sheets: readonly FlowSheet[]): ScannedText[] => [
  ...flowSheets(sheets, { page: A4, measure: NO_WIDTH }).flat().map((line) => text(line.text, line.face, line.language)),
  ...sheets.flatMap((sheet) => paragraphs(sheet.continued, 'bold', sheet.titleLanguage)),
];

/** A map and the pages chosen after it: its head, its value stream, its RACI matrix when it carries a letter, its sheets, as they are written. */
function mapPartTexts(map: ProjectPdfMap, content: ProjectPdfContent, tools: ProjectPdfTools): ScannedText[] {
  const { view, title, path } = map;
  const { t } = tools;
  const texts = head(title, path, headOf(map));
  if (view.steps.length === 0) texts.push(text(t('project_pdf.empty_map'), 'regular'));
  if (content.choice.stream) texts.push(...streamTexts(streamPdfOf(view, tools.shown, title, tools.language, t)));
  if (content.choice.raci && view.raci.length > 0) texts.push(...head(raciTitle(map, t), path, headOf(map)), ...cells(raciData(view, tools), tools.language));
  const sheets = content.choice.sheets ? mapSheets(tools, view, content.sheets) : [];
  if (sheets.length > 0) texts.push(...head(t('project_pdf.sheets_of', { map: title }), path, headOf(map)), ...flowed(sheets));
  return texts;
}

/**
 * Every text the PDF of the project writes, before it is written (ADR 154, point 4): the title page, the contents, each
 * map and its pages, the action plan, the annex of the rules, the pages « Documents » when asked, the classification, the footer and the number of every
 * page; each with its weight and its language, a text without one taking the interface's, as the writing gives it.
 */
export function projectTexts(content: ProjectPdfContent, tools: ProjectPdfTools): ScannedText[] {
  const { facts } = content;
  const { t } = tools;
  const placed = placedMaps(content.maps);
  const plan = content.choice.plan ? documentPlan(content.plan, placed) : null;
  const table = plan === null || plan.lines.length === 0 ? null : planData(plan, tools);
  const annex = annexSheet(content, tools);
  const contents = contentsLines(placed, { plan: table === null ? null : 0, annex: annex === null ? null : 0 }, content.depthCut ? 0 : null, t);
  const texts: ScannedText[] = [
    ...titleLines(facts, t).flatMap((line) => paragraphs(line.text, line.face, line.language)),
    ...head(t('project_pdf.contents'), ''),
    ...contents.flatMap((line) => [text(line.code ?? '', 'regular'), text(line.text, 'regular', line.language), text(String(line.page ?? ''), 'regular')]),
    ...placed.flatMap(({ map }) => mapPartTexts(map, content, tools)),
    ...(table === null ? [] : [...head(t('export.sheet_action_plan'), ''), ...cells(table, tools.language)]),
    ...(annex === null ? [] : [...head(annex.title, ''), ...flowed([annex])]),
    ...(content.choice.documents === true ? documentTexts(content.maps, t, tools.shown) : []),
    text(facts.classification, 'bold'), text(footerOf(facts, t), 'regular'), text(t('project_pdf.page', { page: 0, total: 0 }), 'regular'),
  ];
  return texts.filter((scanned) => scanned.text !== '').map((scanned) => ({ ...scanned, language: scanned.language ?? tools.language }));
}
