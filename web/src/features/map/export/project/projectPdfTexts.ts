// projectPdfTexts.ts
// The texts of the PDF of the project that its writing and its scan both read (ADR 154, point 4): the maps placed under the steps they detail, the lines of the title page and of the contents, the languages of the head of a map, its sheets, its RACI matrix, the action plan, the annex of the rules, the footer; out of projectPdf.ts to keep it under 600 lines.

import type { TFunction } from 'i18next';
import type { Schema } from '../../../../api/client.ts';
import { facts as assembleFacts } from '../../../../shared/i18n/assembly.ts';
import { PRODUCT_NAME } from '../../../../shared/i18n/i18n.ts';
import { nameLanguage } from '../../../../shared/i18n/textLanguage.ts';
import type { PmapSheet } from '../../../../shared/pmap.ts';
import { laneName, stepLabel } from '../../model/mapLayout.ts';
import { planEntries } from '../../plan/actionPlan.ts';
import { actionPlanSheet } from '../actionPlanSheet.ts';
import { planInLanguage } from '../translatedTexts.ts';
import type { FlowFace, FlowSheet } from './pageFlow.ts';
import type { CopySheet, ProjectPdfContent, ProjectPdfFacts, ProjectPdfMap, ProjectPdfTools } from './projectPdf.ts';
import { citedRuleIds, rulesAnnexBlocks } from './rulesAnnex.ts';
import { sheetBlocks } from './sheetBlocks.ts';
import { planTable, raciTable, type TableData } from './tablePages.ts';

type MapView = Schema<'MapView'>;
type ActionPlanView = Schema<'ActionPlanView'>;

/** The language of a line as an option of the writing: none is left out, so that a line without one takes the interface's. */
export const languageOn = (language: string | undefined): { language?: string } => (language === undefined ? {} : { language });

/** A map placed in the document: its level under the first map, the code of its parent step, its bookmark parent, its page. */
export interface Placed {
  readonly map: ProjectPdfMap;
  readonly level: number;
  readonly parent: number | null;
  readonly parentCode: string | null;
  page: number;
}

/** Each map with its level and its parent among the maps before it: the map holding the step it details. */
export function placedMaps(maps: readonly ProjectPdfMap[]): Placed[] {
  const placed: Placed[] = [];
  for (const map of maps) {
    const parent = placed.findIndex((candidate) => candidate.map.view.steps.some((step) => step.id === map.view.parent_step_id));
    const above = placed[parent];
    const code = above?.map.view.steps.find((step) => step.id === map.view.parent_step_id)?.code ?? null;
    placed.push({ map, level: above === undefined ? 0 : above.level + 1, parent: parent < 0 ? null : parent, parentCode: code, page: 0 });
  }
  return placed;
}

/** The languages of the title of a page and of the line under it, where they are not the interface's. */
export interface HeadLanguages {
  readonly title?: string;
  readonly subtitle?: string;
}

/** The languages of the head of a map: its name and its path. */
export const headOf = (map: ProjectPdfMap): HeadLanguages => ({ ...(map.language === undefined ? {} : { title: map.language }), ...(map.pathLanguage === undefined ? {} : { subtitle: map.pathLanguage }) });

/** A line of the title page: its text, its face, its size, grey or not, the room it advances by, the room before it, its language where it is not the interface's. */
export interface TitleLine {
  readonly text: string;
  readonly face: FlowFace;
  readonly size: number;
  readonly grey: boolean;
  readonly advance: number;
  readonly before: number;
  readonly language?: string;
}

/** The lines of the title page in their order: the code, the name, the classification, the date, the scope, the description or else the summary. */
export function titleLines(facts: ProjectPdfFacts, t: TFunction): TitleLine[] {
  const description = (facts.description ?? '').trim();
  const about = description === '' ? (facts.summary ?? '').trim() : description;
  const lines: TitleLine[] = [
    { text: facts.code, face: 'regular', size: 12, grey: true, advance: 12, before: 0 },
    { text: facts.name, face: 'bold', size: 24, grey: false, advance: 10, before: 0, ...languageOn(facts.languages?.name) },
    { text: facts.classification, face: 'bold', size: 12, grey: false, advance: 7, before: 4 },
    { text: facts.date, face: 'regular', size: 11, grey: true, advance: 7, before: 0 },
  ];
  if (facts.scope !== null) lines.push({ text: t('project_pdf.scope_line', { name: facts.scope }), face: 'regular', size: 11, grey: true, advance: 7, before: 0, ...languageOn(facts.languages?.scope) });
  if (about !== '') lines.push({ text: about, face: 'regular', size: 11, grey: false, advance: 5.5, before: 8, ...languageOn(description === '' ? facts.languages?.summary : facts.languages?.description) });
  return lines;
}

/** A line of the contents: its level, the code of the parent step, its text, the page it goes to, none for a line said only. */
export interface ContentsLine {
  readonly level: number;
  readonly code: string | null;
  readonly text: string;
  readonly page: number | null;
  readonly language?: string;
}

/** The lines of the contents: a map a line, then the action plan, the annex of the rules and the pages « Documents » when written, then the levels the walk left out under the bound `cut`. */
export function contentsLines(placed: readonly Placed[], ends: { readonly plan: number | null; readonly annex: number | null; readonly documents?: number | null }, cut: number | null, t: TFunction): ContentsLine[] {
  return [
    ...placed.map((map) => ({ level: map.level, code: map.parentCode, text: map.map.name, page: map.page, ...languageOn(map.map.language) })),
    ...(ends.plan === null ? [] : [{ level: 0, code: null, text: t('export.sheet_action_plan'), page: ends.plan }]),
    ...(ends.annex === null ? [] : [{ level: 0, code: null, text: t('project_pdf.rules_annex'), page: ends.annex }]),
    ...(ends.documents == null ? [] : [{ level: 0, code: null, text: t('project_pdf.documents'), page: ends.documents }]),
    ...(cut === null ? [] : [{ level: 0, code: null, text: t('project_pdf.depth_cut', { max: cut }), page: null }]),
  ];
}

/** The sheets of a map in the reading order of its steps: those the copy gives, with something in them, under their code and label, their state as the map shows it. */
export function mapSheets(tools: ProjectPdfTools, view: MapView, sheets: ReadonlyMap<string, CopySheet>): FlowSheet[] {
  const { t, language, shown } = tools;
  return view.steps.flatMap((step) => {
    const found = sheets.get(step.code);
    if (found === undefined) return [];
    const blocks = sheetBlocks({ ...found, status: step.sheet.status, languages: { shown, own: step.source_language } }, t, language);
    const title = `${step.code} ${stepLabel(step, shown)}`;
    const titleLanguage = nameLanguage(shown, step.source_language, step.translations);
    return blocks.length === 0 ? [] : [{ title, continued: t('project_pdf.continued', { title }), blocks, language: step.source_language, ...(titleLanguage == null ? {} : { titleLanguage }) }];
  });
}

/** The RACI matrix of a map as the document writes it: its lanes and steps as the map shows them, each name in its language. */
export function raciData(view: MapView, tools: ProjectPdfTools): TableData {
  const { t, shown } = tools;
  return raciTable(view, (lane) => laneName(lane, shown), (step) => stepLabel(step, shown), { code: t('raci.column_code'), step: t('raci.column_step') }, {
    lane: (lane) => nameLanguage(shown, lane.source_language, lane.translations) ?? undefined, step: (step) => nameLanguage(shown, step.source_language, step.translations) ?? undefined,
  });
}

/** The title of the pages of the RACI matrix of a map: the name of the sheet and the title of the map. */
export const raciTitle = (map: ProjectPdfMap, t: TFunction): string => assembleFacts([t('export.sheet_raci'), map.title], t);

/** The plan of the maps in the document: the host gives the lines of every level below the map it starts at, those past the walk left out. */
export function documentPlan(plan: ActionPlanView | null, placed: readonly Placed[]): ActionPlanView | null {
  if (plan === null) return null;
  const maps = new Set(placed.map((map) => map.map.view.id));
  return { ...plan, lines: plan.lines.filter((line) => maps.has(line.map_id)) };
}

/** The action plan as a table: the headers of its sheet over the eleven cells of its entries in the order of the host, in the language shown; null without a line. */
export function planData(plan: ActionPlanView, tools: ProjectPdfTools): TableData | null {
  const { t, shown } = tools;
  const sheet = actionPlanSheet(plan, shown, t);
  return sheet === null ? null : planTable(planEntries(planInLanguage(plan, shown), shown, t), sheet.headers, shown);
}

/** The sheets the document writes: those of the steps of its maps, when the sheets are asked. */
export function writtenSheets(content: ProjectPdfContent): PmapSheet[] {
  if (!content.choice.sheets) return [];
  return content.maps.flatMap((map) => map.view.steps.flatMap((step) => { const found = content.sheets.get(step.code); return found === undefined ? [] : [found.sheet]; }));
}

/** The annex of the rules the sheets written cite, one sheet under its title (lot 4); null without a rule cited. */
export function annexSheet(content: ProjectPdfContent, tools: ProjectPdfTools): FlowSheet | null {
  const { t, language } = tools;
  const blocks = rulesAnnexBlocks(citedRuleIds(writtenSheets(content)), content.rules ?? null, t, language);
  if (blocks.length === 0) return null;
  const title = t('project_pdf.rules_annex');
  return { title, continued: t('project_pdf.continued', { title }), blocks };
}

/** The footer of every page: « Generated by » and the product, then the code of the project. */
export const footerOf = (facts: ProjectPdfFacts, t: TFunction): string => assembleFacts([t('export.footer', { name: PRODUCT_NAME }), facts.code], t);
