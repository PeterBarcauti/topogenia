// tableImport.ts
// A table opened as a process (plan 3.1, L5; 3.5 F-95, F-111, F-114; 3.6 C2): its columns recognised in French, in English, in the language of the interface, by Visio Data Visualizer and by the exported workbook, then in the layers of its languages (tableLanguage.ts), its cells read in them (tableDurations.ts, tableNext.ts), then written as a .pmap 1.2 (or 1.4 with duration bounds) without columns; what is guessed or set aside said as uncertainties, every text as the host takes it.

import { PRODUCT_NAME, type Translate } from '../../../shared/i18n/i18n.ts';
import { languageKey, languageValue } from '../../../shared/i18n/languageData.ts';
import { graphemesOf } from '../../../shared/text/lineBreak.ts';
import { type Delay, headerUnit, isDashes, leadTime, type TimeUnit, type Units, unitsOf, waitColumn, workMinutes } from './tableDurations.ts';
import { firstTable, foldHeader, type Found, labelsOf, type Letter, readHeader, type Role, STEP_TYPES, type StepType, TYPE_WORDS, wordsOf, words35 } from './tableHeaders.ts';
import { type TableLanguage, type ContentText, tableLanguageOf, type TableLanguages } from './tableLanguage.ts';
import { type Arrow, type ColumnArrows, linksOf, nextArrows, Posting, Steps } from './tableNext.ts';
import type { TableSheet } from './tableRead.ts';

/** A refusal of a file converted, by its key in the files of the languages and its values; its cause when it comes of another failure. */
export class TableError extends Error {
  constructor(readonly key: string, readonly values: Record<string, string | number> = {}, options?: ErrorOptions) {
    super(key, options);
  }
}

const LETTERS: readonly Letter[] = ['A', 'S', 'C', 'I'];

/** The table of the steps and how it reads: its header row and columns, the words of its types after those of the 3.5, its names by default. */
interface Reading {
  readonly table: Found | null;
  readonly types: readonly ReadonlyMap<string, StepType>[];
  readonly content: ContentText;
}

/**
 * The table as the 3.5 read it, with the translator alone (F-111, F-114): the first sheet, among its first five rows, whose
 * header names a label with an identifier or a lane, by the common table and the labels of the interface, in one layer.
 */
function reading35(sheets: readonly TableSheet[], t: Translate): Reading {
  const words = words35(labelsOf((key) => t(key)));
  return { table: firstTable(sheets, (sheet, row) => readHeader(sheet, row, [words])), types: [], content: t };
}

/** The table of the steps found: its sheet, its columns, the row its steps start at; TableError when none is. */
function stepsTable(sheets: readonly TableSheet[], found: Found | null) {
  const sheet = found === null ? undefined : sheets[found.sheet];
  if (found === null || sheet === undefined) throw new TableError('files.table.no_header');
  return { sheet, columns: found.columns, start: found.row + 1 };
}

/** The flows of the workbook of the application, from its sheet of links (from, to, label), when it has one. */
function linksTable(sheets: readonly TableSheet[], t: Translate): { from: string; to: string; label: string; line: number }[] | null {
  const [from = '', to = '', label = ''] = [t('export.from'), t('export.to'), t('export.label')].map(foldHeader);
  if (from === '' || to === '') return null;
  for (const sheet of sheets) {
    const header = (sheet.rows[0] ?? []).map(foldHeader);
    const [source, target, text] = [header.indexOf(from), header.indexOf(to), label === '' ? -1 : header.indexOf(label)];
    if (source >= 0 && target >= 0)
      return sheet.rows.slice(1).map((row, index) => ({ from: row[source] ?? '', to: row[target] ?? '', label: text >= 0 ? row[text] ?? '' : '', line: index + 2 }));
  }
  return null;
}

/** A step read from a row: its key, its label, its lane, its type as written, the keys and labels of its flows, its durations, its delay and its roles. */
interface Row {
  readonly line: number;
  readonly key: string;
  readonly label: string;
  readonly lane: string;
  readonly type: string;
  readonly next: readonly string[];
  readonly connectors: readonly string[];
  readonly work: string;
  readonly workMin: string;
  readonly workMax: string;
  readonly time: string;
  readonly given: readonly (readonly [string, Letter])[];
  readonly unread: readonly string[];
  readonly labelCell: string;
}

/** The commas of the writings whose comma is not the Western one: the ideographic comma, the full-width comma and semicolon, the Arabic comma. */
const OTHER_COMMAS = /[、，；،]/;

/**
 * The lanes of a cell, as a workbook exported in any language lists them (task 2.22): a cell that holds a comma of another
 * writing is cut at it, at the semicolon and at a line end, a Western comma kept inside a name (« 貸出, 返却係、事務局 »
 * gives two lanes); any other cell at the comma, the semicolon and the line end, as the 3.5 cut it. The next steps keep
 * the cut of the 3.5: the layers of the languages read their other commas themselves, a label that holds one included
 * (tableNext.ts).
 */
const lanesOf = (cell: string): string[] => cell.split(OTHER_COMMAS.test(cell) ? /[;、，；،\r\n]/ : /[,;\r\n]/);

/** A list in a cell: its parts between commas, semicolons or line ends. */
const listOf = (cell: string): string[] => cell.split(/[,;\r\n]/).map((part) => part.trim()).filter((part) => part !== '');

/**
 * The separators of a column RACI written « A : Direction ; C : RH, Juridique »: as the 3.5 read them; folded in width in
 * the layers of the languages (plan 1137), the letter and the separators only, the name of a lane as written.
 */
const RACI_35 = { parts: /[;\r\n]+/, named: /^([ASCI])\s*[:=]\s*([\s\S]+)$/i, lanes: (text: string) => text.split(/[,;\r\n]/) };
const RACI_WIDE = { parts: /[;；\r\n]+/, named: /^(\S)\s*[:=：＝]\s*([\s\S]+)$/, lanes: lanesOf };

/** The roles a row gives to other lanes, in the order of the table: one column per letter, or a column RACI. */
function rolesOfRow(cells: readonly string[], roles: ReadonlyMap<Role, number>, wide: boolean): { given: [string, Letter][]; unread: string[] } {
  const given: [string, Letter][] = [];
  const unread: string[] = [];
  const raci = wide ? RACI_WIDE : RACI_35;
  for (const letter of LETTERS) for (const lane of lanesOf(cells[roles.get(letter) ?? -1] ?? '').map((text) => text.trim()).filter((text) => text !== '')) given.push([lane, letter]);
  for (const part of (cells[roles.get('raci') ?? -1] ?? '').split(raci.parts).map((text) => text.trim()).filter((text) => text !== '')) {
    const named = raci.named.exec(part);
    const letter = LETTERS.find((each) => each === named?.[1]?.normalize('NFKC').toUpperCase());
    if (letter === undefined || named?.[2] === undefined) unread.push(part);
    else for (const lane of raci.lanes(named[2]).map((text) => text.trim()).filter((text) => text !== '')) given.push([lane, letter]);
  }
  return { given, unread };
}

/** The rows of the table of the steps; a row without label nor key left out; each its line in the file. */
function rowsOf(table: ReturnType<typeof stepsTable>, wide: boolean): Row[] {
  const { sheet, columns: roles, start } = table;
  const cell = (cells: readonly string[], role: Role) => (cells[roles.get(role) ?? -1] ?? '').trim();
  return sheet.rows.slice(start).map((cells, index) => ({
    line: start + index + 1, key: cell(cells, 'id'), label: cell(cells, 'label'), lane: cell(cells, 'lane'), type: cell(cells, 'type'),
    next: listOf(cell(cells, 'next')), connectors: cell(cells, 'connector').split(/[,;\r\n]/).map((part) => part.trim()), labelCell: cell(cells, 'connector'),
    work: cell(cells, 'work'), workMin: cell(cells, 'workMin'), workMax: cell(cells, 'workMax'), time: cell(cells, 'time'),
    ...rolesOfRow(cells, roles, wide),
  })).filter((row) => row.label !== '' || row.key !== '');
}

/** The longest delay or duration of the format (format-pmap.md: `lead_time.value` and `Duration.MaxMinutes`, 0 to 100 000). */
const DELAY_MAX = 100_000;

/** A delay written « 2 », « 2,5 h », « 30 min » or « 1 j »: its value and its unit, the hour by default; null when it is none or out of the format. */
export function leadTimeOf(text: string): { value: number; unit: 'minute' | 'hour' | 'day' } | null {
  const found = /^(\d{1,9}(?:[.,]\d{1,6})?)\s*(min|mn|minutes?|h|hr?s?|heures?|hours?|j|jours?|d|days?)?$/i.exec(text.trim());
  if (found?.[1] === undefined) return null;
  const value = Number(found[1].replace(',', '.'));
  if (!Number.isFinite(value) || value > DELAY_MAX) return null;
  const unit = (found[2] ?? 'h').toLowerCase();
  return { value, unit: unit.startsWith('m') ? 'minute' : /^(j|d)/.test(unit) ? 'day' : 'hour' };
}

/** A work duration written « 15 », « 15 min » or « 0,5 h »: its minutes from 0 to 100 000, rounded to 2 decimals (Duration.cs); null otherwise. */
export function workMinutesOf(text: string): number | null {
  const found = /^(\d{1,9}(?:[.,]\d{1,6})?)\s*(min|mn|minutes?|h|hr?s?|heures?|hours?)?$/i.exec(text.trim());
  if (found?.[1] === undefined) return null;
  const raw = Number(found[1].replace(',', '.'));
  if (!Number.isFinite(raw)) return null;
  const unit = (found[2] ?? 'min').toLowerCase();
  const minutes = Math.round((unit.startsWith('h') ? raw * 60 : raw) * 100) / 100;
  return minutes >= 0 && minutes <= DELAY_MAX ? minutes : null;
}

/**
 * A text as the host takes it (TextRules): its control characters but the line ends and the tabs left out first, then its
 * tags of HTML, then a « < » before a letter spaced so that it reads as no tag.
 */
export function plainText(text: string): string {
  return text.replace(/(?![\t\n\r])\p{Cc}/gu, '').replace(/<\/?[a-zA-Z!?][^<>]*>/g, '').replace(/<(?=[a-zA-Z!/?])/g, '< ');
}

/**
 * The text of a field cut at its bound, said when it is cut; cut between graphemes (contre-lecture m-5): never a kana from
 * its mark, an emoji from its modifier, nor a character outside the first plane in two.
 */
export function bounded(text: string, max: number, said: () => void): string {
  if (text.length <= max) return text;
  said();
  let kept = '';
  // The code point after the bound is read too: a mark or a modifier cut in two would part the grapheme before it.
  for (const grapheme of graphemesOf(text.slice(0, max + 1))) {
    if (kept.length + grapheme.length > max - 1) break;
    kept += grapheme;
  }
  return `${kept.trimEnd()}…`;
}

/** How the durations of a table are read, each cell giving its value, `empty` for none, null when it is not read. */
interface Durations {
  work(text: string, role: Role): number | 'empty' | null;
  time(text: string): Delay | 'empty' | null;
}

/** The durations as the 3.5 read them. */
const DURATIONS_35: Durations = { work: (text) => (text === '' ? 'empty' : workMinutesOf(text)), time: (text) => (text === '' ? 'empty' : leadTimeOf(text)) };

/** The durations in the layers of the languages (plan 1142-1165): the units of the languages read, the unit an alias names for a column (rule A1). */
const durations36 = (units: Units, bare: Partial<Record<Role, TimeUnit>>): Durations => ({
  work: (text, role) => workMinutes(text, units, bare[role] ?? 'minute'),
  time: (text) => leadTime(text, units, bare.time ?? 'hour'),
});

/**
 * An uncertainty in the language of the interface, its values of the file cut at 60 characters and the whole at the 500 the
 * host takes (TextRules): a long text quoted never makes the file refused.
 */
export function doubtOf(t: Translate, key: string, values: Record<string, string | number>): string {
  const short = Object.fromEntries(Object.entries(values).map(([name, value]) => [name, typeof value === 'string' ? bounded(value, 60, () => undefined) : value]));
  return bounded(t(key, short), 500, () => undefined);
}

/** The marker of a file of the application, as the `.pmap` writes it. */
export const FORMAT = PRODUCT_NAME.toLowerCase();

/** The bounds of the format (format-pmap.md, sections 2.3 and 4). */
const BOUNDS = { steps: 5000, lanes: 200, label: 150, lane: 150, flow: 60, project: 200, doubts: 50 } as const;

/** What the building of the file keeps: its lanes by name, its steps by the key of the table, the uncertainties to say. */
class Building {
  readonly lanes = new Map<string, { id: string; name: string }>();
  readonly ids = new Map<string, string>();
  readonly doubts: string[] = [];

  constructor(private readonly t: Translate, readonly letters: ReadonlySet<string>, private readonly reading: Reading, readonly durations: Durations = DURATIONS_35) {}

  doubt(key: string, values: Record<string, string | number> = {}): void {
    if (this.doubts.length < BOUNDS.doubts) this.doubts.push(doubtOf(this.t, `files.table.${key}`, values));
  }

  /** The lane of a name, made at its first use, in the order of the table; the lane by default, in the language of the content, for a row without one. */
  lane(name: string, line: number): string {
    const shown = name === '' ? this.reading.content('files.table.default_lane') : bounded(name, BOUNDS.lane, () => { this.doubt('lane_cut', { row: line }); });
    const known = this.lanes.get(shown);
    if (known !== undefined) return known.id;
    if (this.lanes.size === BOUNDS.lanes) throw new TableError('files.table.too_many_lanes', { max: BOUNDS.lanes });
    const lane = { id: `c${String(this.lanes.size + 1)}`, name: shown };
    this.lanes.set(shown, lane);
    return lane.id;
  }

  /**
   * The type of a row: its word, in the language of the interface or among those of Visio, as the 3.5 read it, then in the
   * language recognised and in the one chosen; a start or an end by its flows; a task otherwise.
   */
  type(row: Row, reached: boolean): StepType {
    if (row.type === '') return 'task';
    const plain = foldHeader(row.type);
    const word = STEP_TYPES.find((type) => type === plain || foldHeader(this.t(`map.step_types.${type}`)) === plain) ?? TYPE_WORDS.get(plain)
      ?? this.reading.types.map((words) => words.get(plain)).find((type) => type !== undefined);
    if (word === 'terminal') return reached ? 'end' : 'start';
    if (word !== undefined) return word;
    this.doubt('unknown_type', { row: row.line, type: row.type });
    return 'task';
  }

  /** The roles of a row the host takes: the letters of the installation only, one approver, the others said. */
  raciOf(row: Row, lane: string): Record<string, Letter> {
    const raci: Record<string, Letter> = {};
    const refused = new Set<string>();
    let approver = false;
    for (const [name, letter] of row.given) {
      if (!this.letters.has(letter)) {
        if (!refused.has(letter)) this.doubt('raci_letter', { row: row.line, letter });
        refused.add(letter);
        continue;
      }
      if (letter === 'A' && approver) continue;
      const other = this.lane(name, row.line);
      if (other === lane || other in raci) continue;
      approver ||= letter === 'A';
      raci[other] = letter;
    }
    if (row.given.filter(([, letter]) => letter === 'A').length > 1 && this.letters.has('A')) this.doubt('two_approvers', { row: row.line });
    for (const text of row.unread) this.doubt('raci_unread', { row: row.line, text });
    return raci;
  }
}

/** The flows of the table: from its sheet of links when it is the workbook of the application, from the column of the next steps otherwise. */
function flowsOf(rows: readonly Row[], links: ReturnType<typeof linksTable>, building: Building) {
  const pairs = links ?? rows.flatMap((row) => row.next.map((next, index) => ({ from: row.key, to: next, label: row.connectors[index] ?? '', line: row.line })));
  const flows: { source: string; target: string; label?: string }[] = [];
  const seen = new Set<string>();
  for (const pair of pairs) {
    const [source, target] = [building.ids.get(pair.from.trim()), building.ids.get(pair.to.trim())];
    const { line } = pair;
    if (source === undefined || target === undefined) {
      if (pair.to.trim() !== '') building.doubt('unknown_next', { row: line, key: source === undefined ? pair.from : pair.to });
      continue;
    }
    if (source === target || seen.has(`${source}>${target}`)) continue;
    seen.add(`${source}>${target}`);
    const label = pair.label.trim() === '' ? undefined : bounded(pair.label.trim(), BOUNDS.flow, () => { building.doubt('flow_label_cut', { row: line }); });
    flows.push({ source, target, ...(label === undefined ? {} : { label }) });
  }
  return flows;
}

/** The work duration and its bounds (Makigami M5, F-111): checked against Duration and DurationBounds, unreadable or unordered values set aside. */
function durationsOf(row: Row, plain: boolean, building: Building): { work: number | null; min: number | null; max: number | null } {
  const read = (raw: string, role: Role): number | null => {
    const minutes = building.durations.work(raw, role);
    if (minutes === null) building.doubt('unknown_duration', { row: row.line, duration: raw });
    return minutes === 'empty' ? null : minutes;
  };
  const work = read(row.work, 'work');
  let min = read(row.workMin, 'workMin');
  let max = read(row.workMax, 'workMax');
  if (!plain) {
    if (work !== null || min !== null || max !== null) building.doubt('no_duration_for_type', { row: row.line });
    return { work: null, min: null, max: null };
  }
  if (work !== null) {
    const minBad = min !== null && min > work;
    const maxBad = max !== null && max < work;
    if (minBad) min = null;
    if (maxBad) max = null;
    if (minBad || maxBad) building.doubt('duration_bounds_order', { row: row.line });
  } else if (min !== null && max !== null && min > max) {
    min = null;
    max = null;
    building.doubt('duration_bounds_order', { row: row.line });
  }
  return { work, min, max };
}

/** A step of the file: its lane, label and type, its roles, its work duration with bounds and its delay when its type may carry them. */
function stepOf(row: Row, id: string, reached: boolean, building: Building) {
  const lane = building.lane(row.lane, row.line);
  const label = bounded(row.label === '' ? row.key : row.label, BOUNDS.label, () => { building.doubt('label_cut', { row: row.line }); });
  if (row.label === '') building.doubt('no_label', { row: row.line });
  const type = building.type(row, reached);
  const plain = type === 'task' || type === 'decision' || type === 'wait';
  const raci = building.raciOf(row, lane);
  const time = building.durations.time(row.time);
  const delay = time === 'empty' ? null : time;
  if (time === null) building.doubt('unknown_time', { row: row.line, time: row.time });
  if (!plain && (Object.keys(raci).length > 0 || delay !== null)) building.doubt('no_roles_for_type', { row: row.line });
  const { work, min, max } = durationsOf(row, plain, building);
  const sheet = {
    ...(work === null ? {} : { duration_minutes: work }),
    ...(min === null ? {} : { duration_min_minutes: min }),
    ...(max === null ? {} : { duration_max_minutes: max }),
    ...(plain && delay !== null ? { lead_time: delay } : {}),
  };
  return {
    id, lane, label, ...(type === 'task' ? {} : { type }),
    ...(plain && Object.keys(raci).length > 0 ? { raci } : {}), ...(plain && Object.keys(sheet).length > 0 ? { sheet } : {}),
  };
}

/** A point of the table, by its key and its values. */
type Point = [string, Record<string, string | number>];
/** A row kept after the duplicates: its key, as written or `#` and its line, and whether its identifier is written. */
type Kept = Row & { readonly written: boolean };

/** The rows kept, each with its key in the table and its id in the file; a key twice set aside, its point given to say. */
function keptOf(rows: readonly Row[], ids: Map<string, string>): { kept: Kept[]; duplicates: { row: number; key: string }[] } {
  const duplicates: { row: number; key: string }[] = [];
  const kept = rows.flatMap((row, index) => {
    const key = row.key === '' ? `#${String(row.line)}` : row.key;
    if (ids.has(key)) {
      duplicates.push({ row: row.line, key });
      return [];
    }
    ids.set(key, `s${String(index + 1)}`);
    return [{ ...row, key, written: row.key !== '' }];
  });
  return { kept, duplicates };
}

/** The languages a table is read in (plan C2): the interface, the language recognised, the one chosen; for the cells, the recognised (or the interface), the chosen, the interface. */
interface LanguagesRead {
  readonly interfaceCode: string;
  readonly links: readonly string[];
  readonly cells: readonly string[];
}

function languagesRead(languages: TableLanguages, layered: TableLanguage): LanguagesRead {
  const interfaceCode = languageKey(languages.interface);
  const { recognised, preselected } = layered.recognition;
  const chosen = languageKey(languages.chosen ?? preselected);
  return { interfaceCode, links: [...new Set([interfaceCode, ...(recognised === null ? [] : [recognised]), chosen])], cells: [...new Set([recognised ?? interfaceCode, chosen, interfaceCode])] };
}

/** The text of a unit in the language of the interface, for the point of rule A1. */
function unitText(t: Translate, unit: TimeUnit): string {
  if (unit === 'minute') return t('export.stream.units.minutes');
  return unit === 'hour' ? t('export.stream.units.hours') : t('sheet.lead_time_units.day');
}

const BARE_NUMBER = /^\d{1,9}(?:[.,]\d{1,6})?$/;
const DURATION_ROLES = ['work', 'workMin', 'workMax', 'time'] as const;

/**
 * The columns of durations and of the waiting time in the layers of the languages (plan 1142-1165, 1217): the units of the
 * languages read; for a column read by an alias, neither by the 3.5 nor by a label, whose alias names a unit other than
 * its own (rule A1), that unit for its numbers without one, said once when one is written; the column of the waiting
 * time, read by no role, said once when one of its cells is written; both before the points of the rows.
 */
function columnsOf36(table: ReturnType<typeof stepsTable>, t: Translate, read: readonly string[]): { durations: Durations; said: Point[] } {
  const units = unitsOf(read);
  const header = table.sheet.rows[table.start - 1] ?? [];
  const body = table.sheet.rows.slice(table.start);
  const labels = [words35(labelsOf((key) => t(key))), ...read.map((language) => wordsOf(labelsOf((key) => languageValue(language, key), true)))];
  const bare: Partial<Record<Role, TimeUnit>> = {};
  const said: Point[] = [];
  for (const role of DURATION_ROLES) {
    const column = table.columns.get(role);
    const text = header[column ?? -1] ?? '';
    if (column === undefined || labels.some((words) => words.has(foldHeader(text)))) continue;
    const unit = headerUnit(text, role, read, units);
    if (unit === null || unit === (role === 'time' ? 'hour' : 'minute')) continue;
    bare[role] = unit;
    if (body.some((cells) => BARE_NUMBER.test((cells[column] ?? '').trim().normalize('NFKC')))) said.push(['header_unit', { header: text, unit: unitText(t, unit) }]);
  }
  const wait = waitColumn(header, new Set(table.columns.values()), read);
  if (wait >= 0 && body.some((cells) => !isDashes((cells[wait] ?? '').trim()) && (cells[wait] ?? '').trim() !== '')) said.push(['wait_column', { header: header[wait] ?? '' }]);
  return { durations: durations36(units, bare), said };
}

/** A lane missing (plan 1141): when the column of the lanes names some, the first row without one, said once with the lane by default. */
function laneMissing(kept: readonly Kept[], table: ReturnType<typeof stepsTable>, reading: Reading): Point[] {
  const first = kept.find((row) => row.lane === '');
  if (!table.columns.has('lane') || first === undefined || !kept.some((row) => row.lane !== '')) return [];
  return [['lane_missing', { row: first.line, lane: reading.content('files.table.default_lane') }]];
}

/**
 * The arrows in the layers of the languages (plan 1140-1166, tableNext.ts): the column of the next steps and the sheet of
 * links, each in its own posting, the sheet taken or the column; a step to itself silent only where the 3.5 left it so;
 * without a column of the next steps nor a sheet taken, beside another sheet written, what was looked for, said.
 */
function arrows36(ground: { kept: readonly Kept[]; plain: readonly TableSheet[]; layered: TableLanguage; read: LanguagesRead; building: Building; t: Translate }) {
  const { kept, plain, layered, read, building, t } = ground;
  const found = layered.table as Found;
  const table35 = reading35(plain, t).table;
  const same = table35 !== null && table35.sheet === found.sheet && table35.row === found.row && table35.columns.get('id') === found.columns.get('id');
  const posting = (silent: boolean) => new Posting(silent, (label, said) => bounded(label, BOUNDS.flow, said));
  const steps = new Steps(kept.map((row) => ({ key: row.key, written: row.written, label: row.label, id: building.ids.get(row.key) ?? '' })));
  let column: ColumnArrows | null = null;
  if (found.columns.has('next')) {
    const arrows = posting(same && table35.columns.get('next') === found.columns.get('next'));
    const rows = kept.map((row) => ({ line: row.line, source: building.ids.get(row.key) ?? '', next: row.next, labels: row.connectors, labelCell: row.labelCell }));
    column = { posting: arrows, unresolved: nextArrows(rows, steps, arrows) };
  }
  const links = linksOf({ sheets: plain, t, interfaceCode: read.interfaceCode, languages: read.links, table: found, table35 }, column, (interfaceSheet) => posting(same && interfaceSheet), steps);
  const said: Point[] = [];
  if (column === null && links.posting === null && plain.some((sheet, index) => index !== found.sheet && sheet.rows.some((cells) => cells.some((cell) => cell.trim() !== ''))))
    said.push(links.unused === null ? ['no_links_sheet', { words: `${t('export.from')} | ${t('export.to')}` }] : ['links_sheet_unused', { sheet: links.unused }]);
  const taken = links.posting ?? column?.posting ?? null;
  return { flows: taken?.flows ?? ([] as Arrow[]), said, points: taken?.points() ?? [] };
}

/**
 * The table as the text of a `.pmap` 1.2 (or 1.4 when a step carries duration bounds) without columns: its lanes in the order
 * they come, its steps, its flows, its roles (`ASCI` unless restricted by the map, F-95), its work durations and its delays;
 * what is guessed or set aside said as uncertainties. TableError when no table of steps is found, or when it exceeds the format.
 * With its languages (plan III.C, C2), its headers read in layers, what the 3.5 reads first, then the language they name,
 * then the one chosen, its names by default in the one chosen, its points in the interface; its cells read in them, the
 * points of the table said before those of the rows (plan 1137-1166); with the translator alone, as the 3.5 read it.
 */
export function tableToPmap(sheets: readonly TableSheet[], name: string, t: Translate, letters = 'ASCI', languages?: TableLanguages): string {
  const plain = sheets.map((sheet) => ({ name: sheet.name, rows: sheet.rows.map((cells) => cells.map(plainText)) }));
  const layered = languages === undefined ? null : tableLanguageOf(plain, t, languages);
  const reading: Reading = layered ?? reading35(plain, t);
  const table = stepsTable(plain, reading.table);
  const rows = rowsOf(table, layered !== null);
  if (rows.length === 0) throw new TableError('files.table.empty');
  if (rows.length > BOUNDS.steps) throw new TableError('files.table.too_many', { max: BOUNDS.steps });
  const read = layered === null || languages === undefined ? null : languagesRead(languages, layered);
  const cells = read === null ? null : columnsOf36(table, t, read.cells);
  const building = new Building(t, new Set(letters.toUpperCase()), reading, cells?.durations);
  const { kept, duplicates } = keptOf(rows, building.ids);
  const said: Point[] = [...(cells?.said ?? []), ...(read === null ? [] : laneMissing(kept, table, reading))];
  const arrows = layered === null || read === null ? null : arrows36({ kept, plain, layered, read, building, t });
  for (const [key, values] of [...said, ...(arrows?.said ?? []), ...duplicates.map((values): Point => ['duplicate', values])]) building.doubt(key, values);
  for (const point of arrows?.points ?? []) building.doubt(point.key, point.values);
  const flows = arrows?.flows ?? flowsOf(kept, linksTable(plain, t), building);
  const reached = new Set(flows.map((flow) => flow.target));
  const steps = kept.map((row) => stepOf(row, building.ids.get(row.key) ?? '', reached.has(building.ids.get(row.key) ?? ''), building));
  if (table.columns.has('phase') && rows.some((row) => row.label !== '')) building.doubt('phase_ignored');
  const lanes = [...building.lanes.values()];
  const project = plainText(name).trim();
  const hasBounds = steps.some((step) => step.sheet?.duration_min_minutes !== undefined || step.sheet?.duration_max_minutes !== undefined);
  const file = {
    format: FORMAT, version: hasBounds ? '1.4' : '1.2',
    project: { name: bounded(project === '' ? reading.content('files.table.default_project') : project, BOUNDS.project, () => undefined) },
    map: { lanes, steps, flows }, ...(building.doubts.length === 0 ? {} : { uncertainties: building.doubts }),
  };
  return `${JSON.stringify(file, null, 2)}\n`;
}
