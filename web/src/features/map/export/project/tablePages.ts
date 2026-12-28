// tablePages.ts
// The tables of the PDF of the project laid on pages, pure: the RACI matrix of a map (a column per lane, a row per step concerned) and the action plan (the eleven cells of its entries), the header repeated on every page, a long cell wrapped, a row never cut between two pages (ADR 113).

import type { Schema } from '../../../../api/client.ts';
import { nameLanguage } from '../../../../shared/i18n/textLanguage.ts';
import { abridge } from '../../../../shared/text/lineBreak.ts';
import { PDF_MARGIN } from '../pdf.ts';
import { raciMatrix } from '../../model/raci.ts';
import type { PlanEntry } from '../../plan/actionPlan.ts';
import { planLineLanguages } from '../translatedTexts.ts';
import { FLOW_TOP, wrapText, type Measure, type PageSize } from './pageFlow.ts';

type MapView = Schema<'MapView'>;
type LaneView = Schema<'LaneView'>;
type StepView = Schema<'StepView'>;

export type CellAlign = 'left' | 'center' | 'right';

/** A table to lay out: its header, its rows of texts and numbers, the relative width and the alignment of each column. */
export interface TableData {
  readonly headers: readonly string[];
  readonly rows: readonly (readonly (string | number)[])[];
  readonly weights: readonly number[];
  readonly align: readonly CellAlign[];
  /** The language of the text of each cell of the header and of each row, where it is not that of the interface (B8); none where not given. */
  readonly headerLanguages?: readonly (string | undefined)[];
  readonly rowLanguages?: readonly (readonly (string | undefined)[])[];
}

/** A text of a table placed: its left and its baseline in millimetres from the top of its page. */
export interface TableCell {
  readonly x: number;
  readonly y: number;
  readonly text: string;
  readonly face: 'regular' | 'bold';
  readonly size: number;
  readonly language?: string;
}

/** A page of a table: its texts and the baselines of the rules under its header and under each row. */
export interface TablePage {
  readonly cells: TableCell[];
  readonly rules: number[];
}

export interface TableOptions {
  readonly page: PageSize;
  readonly measure: Measure;
  /** The language the numbers are written in. */
  readonly language: string;
  /** The top of the table on every page, in millimetres. */
  readonly top?: number;
}

const SIZE = 9;
const LINE = 4.2;
const PAD = 1.2;
const POINT = 25.4 / 72;
const FOOTER_ROOM = 6;

/** The headers of the two first columns of the matrix, in the language shown. */
export interface RaciHeaders {
  readonly code: string;
  readonly step: string;
}

/** The RACI matrix of a map as a table: a column per lane in the order of the lanes, a row per step concerned in the reading order, the letters centred. */
export function raciTable(map: MapView, laneName: (lane: LaneView) => string, stepLabel: (step: StepView) => string, headers: RaciHeaders, languages?: { readonly lane: (lane: LaneView) => string | undefined; readonly step: (step: StepView) => string | undefined }): TableData {
  const matrix = raciMatrix(map, laneName, stepLabel);
  const lanes = new Map(map.lanes.map((lane) => [lane.id, lane]));
  const steps = new Map(map.steps.map((step) => [step.id, step]));
  const named = languages === undefined ? {} : {
    headerLanguages: [undefined, undefined, ...matrix.columns.map((column) => languages.lane(lanes.get(column.id) as LaneView))],
    rowLanguages: matrix.rows.map((row) => [undefined, languages.step(steps.get(row.id) as StepView), ...row.cells.map(() => undefined)]),
  };
  return {
    ...named,
    headers: [headers.code, headers.step, ...matrix.columns.map((column) => column.name)],
    rows: matrix.rows.map((row) => [row.code, row.label, ...row.cells]),
    weights: [1.4, 4, ...matrix.columns.map(() => 1.2)],
    align: ['left', 'left', ...matrix.columns.map((): CellAlign => 'center')],
  };
}

/** The relative width of the eleven columns of the plan: map, step code, step, lane, pain point, description, action, owner, due date, status, hours lost. */
const PLAN_WEIGHTS = [3, 1.4, 3, 2, 1.6, 5, 5, 2.2, 1.8, 2, 1.4];

/** The action plan as a table: the eleven cells of each entry, in the order of the host, under the headers given. */
export function planTable(entries: readonly PlanEntry[], headers: readonly string[], shown?: string): TableData {
  const align = PLAN_WEIGHTS.map((_, index): CellAlign => (index === PLAN_WEIGHTS.length - 1 ? 'right' : 'left'));
  const base = { headers, rows: entries.map((entry) => entry.cells), weights: PLAN_WEIGHTS, align };
  return shown === undefined ? base : { ...base, rowLanguages: entries.map((entry) => planLanguages(entry, shown)) };
}

/**
 * The language of each cell of a line of the plan (B8): the map, the step and the lane in the language they are shown in
 * (their own when they have no translation), as the description and the action (lot 13); the owner in the language of the
 * pain point, else of its map; the codes, the date, the state and the hours are the interface's.
 */
function planLanguages({ line }: PlanEntry, shown: string): (string | undefined)[] {
  const named = (text: Schema<'NamedText'> | null): string | undefined => (text === null ? undefined : nameLanguage(shown, text.source_language, text.translations) ?? undefined);
  const own = line.language ?? line.map.source_language;
  const { description, action } = planLineLanguages(line, shown);
  return [named(line.map), undefined, named(line.step), named(line.lane), undefined, description ?? own, action ?? own, own, undefined, undefined, undefined];
}

/** A line cut to a width with an ellipsis at its end, a grapheme at a time by the one rule of the lines, one kept at least (decision 147). */
const ellipsis = (line: string, width: number, measure: Measure, language?: string): string => abridge(line, width, (text) => measure(text, 'regular', SIZE, language), 1);

/** The lines of a cell in its column, at most `limit` of them, the last ending in an ellipsis when the text is cut. */
function cellLines(text: string, width: number, face: 'regular' | 'bold', measure: Measure, limit: number, language?: string): string[] {
  const lines = wrapText(text, width, measure, face, SIZE, language);
  if (lines.length <= limit) return lines;
  return [...lines.slice(0, limit - 1), ellipsis(lines[limit - 1] ?? '', width, measure, language)];
}

/**
 * The table on pages of the size given: the columns share the width by their weights, the header on every page, a row on one
 * page only (a cell longer than a page is cut with an ellipsis rather than lose its row), a rule under each row.
 */
export function tablePages(data: TableData, options: TableOptions): TablePage[] {
  const { page, measure, language } = options;
  const top = options.top ?? FLOW_TOP;
  const bottom = page.height - PDF_MARGIN - FOOTER_ROOM;
  const total = data.weights.reduce((sum, weight) => sum + weight, 0);
  const widths = data.weights.map((weight) => ((page.width - 2 * PDF_MARGIN) * weight) / total);
  const lefts = widths.map((_, index) => PDF_MARGIN + widths.slice(0, index).reduce((sum, width) => sum + width, 0));
  const limit = Math.max(1, Math.floor((bottom - top - 2 * PAD) / LINE) - 8);
  const numberText = new Intl.NumberFormat(language, { maximumFractionDigits: 2 });
  const pages: TablePage[] = [];
  let [current, cursor]: [TablePage, number] = [{ cells: [], rules: [] }, top];
  const writeRow = (texts: readonly (string | number)[], face: 'regular' | 'bold', aligned: boolean, languages: readonly (string | undefined)[] = []): void => {
    const columns = texts.map((value, index) => cellLines(typeof value === 'number' ? numberText.format(value) : value, (widths[index] ?? 0) - 2 * PAD, face, measure, limit, languages[index]));
    const height = Math.max(1, ...columns.map((lines) => lines.length)) * LINE + 2 * PAD;
    if (cursor !== top && cursor + height > bottom) {
      pages.push(current);
      current = { cells: [], rules: [] };
      cursor = top;
      writeRow(data.headers, 'bold', false, data.headerLanguages);
    }
    columns.forEach((lines, index) => {
      const [left, width, align] = [lefts[index] ?? 0, widths[index] ?? 0, aligned ? (data.align[index] ?? 'left') : 'left'];
      lines.forEach((text, rank) => {
        if (text === '') return;
        const language = languages[index];
        const room = width - measure(text, face, SIZE, language);
        const x = align === 'center' ? left + room / 2 : align === 'right' ? left + room - PAD : left + PAD;
        current.cells.push({ x, y: cursor + PAD + rank * LINE + SIZE * POINT, text, face, size: SIZE, ...(language === undefined ? {} : { language }) });
      });
    });
    cursor += height;
    current.rules.push(cursor);
  };
  writeRow(data.headers, 'bold', false, data.headerLanguages);
  data.rows.forEach((row, index) => { writeRow(row, 'regular', true, data.rowLanguages?.[index]); });
  return [...pages, current];
}
