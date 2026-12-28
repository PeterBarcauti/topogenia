// tableNext.ts
// The arrows of a table opened in the layers of its languages (plan III.C, C2): the next steps found in three searches, in two passes, the cells cut on the separators of the ideographic scripts, the labelled outputs and their guards, the column of labels shared in two times, a next set aside always said; the sheet of links searched by the languages read, its guard, and what is said when none is taken.

import extract from 'virtual:language-data';
import type { Translate } from '../../../shared/i18n/i18n.ts';
import { languageValue } from '../../../shared/i18n/languageData.ts';
import { aliasesOf, type Extract, foldedRow, foldHeader, type Found, INTERNATIONAL_WORDS, languageWords, NAMES } from './tableHeaders.ts';
import type { TableSheet } from './tableRead.ts';

/** A step an arrow may reach: its key in the table (its identifier, or `#` and its line), whether the identifier is written, its label as written, its id in the file. */
export interface Reachable {
  readonly key: string;
  readonly written: boolean;
  readonly label: string;
  readonly id: string;
}

/** A point to say, and its place in the cells of the arrows: the points of the arrows are said in the order of their cells, as the 3.5 said them. */
export interface Said {
  readonly key: string;
  readonly values: Record<string, string | number>;
  readonly at: readonly number[];
}

/** An arrow of the file. */
export interface Arrow {
  readonly source: string;
  readonly target: string;
  readonly label?: string;
}

/** A unique value of a list, or none. */
const unique = (list: readonly string[] | undefined): string | undefined => (list?.length === 1 ? list[0] : undefined);
const widthFold = (text: string): string => text.normalize('NFKC');
const add = (map: Map<string, string[]>, key: string, id: string) => map.set(key, [...(map.get(key) ?? []), id]);

/**
 * The steps the arrows search (plan 1140): by the identifier as written, as the 3.5; then by the identifier written,
 * folded in width on both sides, when one step only carries it so; then by the label as written, when one step only
 * carries it. An empty text is never searched; a row set aside as a duplicate is not among them.
 */
export class Steps {
  private readonly keys = new Map<string, string>();
  private readonly widths = new Map<string, string[]>();
  private readonly labels = new Map<string, string[]>();
  private readonly written = new Set<string>();

  constructor(steps: readonly Reachable[]) {
    for (const step of steps) {
      this.keys.set(step.key, step.id);
      if (step.written) {
        add(this.widths, widthFold(step.key), step.id);
        this.written.add(step.key);
      }
      if (step.label !== '') add(this.labels, step.label, step.id);
    }
  }

  /** The first search, by the identifier as written: the reading of the 3.5. */
  first(text: string): string | undefined {
    return this.keys.get(text);
  }

  /** The three searches. */
  find(text: string): string | undefined {
    if (text === '') return undefined;
    return this.keys.get(text) ?? unique(this.widths.get(widthFold(text))) ?? unique(this.labels.get(text));
  }

  /** Whether a step carries a text whole: by its identifier as written, or by its label, one step only. */
  carries(text: string): boolean {
    return this.keys.has(text) || this.labels.get(text)?.length === 1;
  }

  /** Whether two steps or more carry a text as their label. */
  twice(text: string): boolean {
    return (this.labels.get(text)?.length ?? 0) > 1;
  }

  /** Whether a text names a step: its label, or its identifier as written or folded in width on both sides. */
  names(text: string): boolean {
    return this.labels.has(text) || this.written.has(text) || this.widths.has(widthFold(text));
  }
}

/**
 * The arrows while they are posted: each in its order, a couple once, its label cut at its bound and said; an arrow from a
 * step to itself set aside, said but where the 3.5 left it silent (a next found by the identifier of the 3.5 on its own
 * column); the labels the 3.5 posts kept for the guard of the sheet of links.
 */
export class Posting {
  readonly flows: Arrow[] = [];
  readonly said: Said[] = [];
  readonly labels35 = new Map<string, string>();
  private readonly seen = new Set<string>();

  constructor(private readonly silent35: boolean, private readonly bound: (label: string, said: () => void) => string) {}

  post(arrow: { readonly source: string; readonly target: string; readonly label: string }, where: { readonly line: number; readonly at: readonly number[]; readonly text: string }, first: boolean): void {
    const { source, target } = arrow;
    if (source === target) {
      if (!(first && this.silent35)) this.say('unknown_next', { row: where.line, key: where.text }, where.at);
      return;
    }
    const couple = `${source}>${target}`;
    if (this.seen.has(couple)) return;
    this.seen.add(couple);
    const trimmed = arrow.label.trim();
    const label = trimmed === '' ? undefined : this.bound(trimmed, () => { this.say('flow_label_cut', { row: where.line }, where.at); });
    if (first && label !== undefined) this.labels35.set(couple, label);
    this.flows.push({ source, target, ...(label === undefined ? {} : { label }) });
  }

  say(key: string, values: Record<string, string | number>, at: readonly number[]): void {
    this.said.push({ key, values, at });
  }

  /** The points in the order of their cells. */
  points(): Said[] {
    const order = (a: readonly number[], b: readonly number[]): number => {
      for (let index = 0; index < Math.max(a.length, b.length); index++) if ((a[index] ?? -1) !== (b[index] ?? -1)) return (a[index] ?? -1) - (b[index] ?? -1);
      return 0;
    };
    return [...this.said].sort((a, b) => order(a.at, b.at));
  }

  /** The couples posted. */
  couples(): Set<string> {
    return new Set(this.flows.map((flow) => `${flow.source}>${flow.target}`));
  }
}

/** A row of the column of the next steps: its line, its step, its pieces and its labels as the 3.5 cut them, its cell of labels as written. */
export interface NextRow {
  readonly line: number;
  readonly source: string;
  readonly next: readonly string[];
  readonly labels: readonly string[];
  readonly labelCell: string;
}

/** An element of a piece of the next steps, with its label, its place, and the step found. */
interface Element {
  readonly text: string;
  readonly label: string;
  readonly at: readonly number[];
  found: boolean;
}

/** A piece of the next steps as the 3.5 cut it, its elements, and whether its labels and elements differ in number. */
interface Piece {
  readonly row: NextRow;
  readonly index: number;
  readonly text: string;
  readonly elements: readonly Element[];
  readonly parts: boolean;
}

const SEPARATORS = /[、，；]/;

/**
 * The elements of a piece the first search left (plan 1140, 1145): the piece whole when a step carries it; else cut on
 * `、`, `，` and `；`, its label cut on the same signs, each part to the element of its rank, an empty one included; the
 * parts to the first elements, said, when they differ in number; no label, said, on a row whose cell of labels writes
 * `\r\n` and several pieces.
 */
function piece(row: NextRow, text: string, index: number, steps: Steps): Piece {
  const label = row.labels[index] ?? '';
  const at = (element: number) => [row.line, index, element];
  const texts = steps.carries(text) ? [text] : text.split(SEPARATORS).map((part) => part.trim());
  if (texts.length === 1) return { row, index, text, elements: [{ text, label, at: at(0), found: false }], parts: false };
  const crlf = row.labelCell.includes('\r\n') && row.labels.filter((part) => part !== '').length > 1;
  const parts = crlf || label === '' ? [] : label.split(SEPARATORS).map((part) => part.trim());
  return { row, index, text, elements: texts.map((each, element) => ({ text: each, label: parts[element] ?? '', at: at(element), found: false })), parts: crlf || (parts.length > 0 && parts.length !== texts.length) };
}

/**
 * A labelled output (plan 1140): an element cut at its first colon, of either width, its parts trimmed; posted to the step
 * its right part finds by the three searches, its left part for label, when its left part writes a letter, when two steps
 * do not carry the element as their label, when its left part names no step, and when the column of labels says the same.
 */
function output(element: Element, steps: Steps): { target: string; label: string } | null {
  const colon = element.text.search(/[:：]/);
  if (colon < 0) return null;
  const [left, right] = [element.text.slice(0, colon).trim(), element.text.slice(colon + 1).trim()];
  if (left === '' || right === '' || !/\p{L}/u.test(left) || steps.twice(element.text) || steps.names(left)) return null;
  if (element.label !== '' && element.label !== left) return null;
  const target = steps.find(right);
  return target === undefined ? null : { target, label: left };
}

/**
 * The arrows of the column of the next steps (plan 1140, 1145): first each piece the 3.5 reads by the identifier as
 * written, as the 3.5; then the elements of the other pieces by the identifier as written, then by the other two
 * searches, then the labelled outputs, never taking the place of an arrow posted before. A piece none of whose elements
 * is found keeps the point of the 3.5; each other element not found has its own. Gives the elements left without a step.
 */
export function nextArrows(rows: readonly NextRow[], steps: Steps, posting: Posting): number {
  const pieces: Piece[] = [];
  for (const row of rows)
    row.next.forEach((text, index) => {
      const target = steps.first(text);
      if (target === undefined) pieces.push(piece(row, text, index, steps));
      else posting.post({ source: row.source, target, label: row.labels[index] ?? '' }, { line: row.line, at: [row.line, index, 0], text }, true);
    });
  const elements = pieces.flatMap((each) => each.elements.map((element) => ({ each, element }))).filter(({ element }) => element.text !== '');
  const passes: ((element: Element) => { target: string; label: string } | null)[] = [
    (element) => (steps.first(element.text) === undefined ? null : { target: steps.first(element.text) ?? '', label: element.label }),
    (element) => (steps.find(element.text) === undefined ? null : { target: steps.find(element.text) ?? '', label: element.label }),
    (element) => output(element, steps),
  ];
  for (const pass of passes)
    for (const { each, element } of elements.filter((candidate) => !candidate.element.found)) {
      const found = pass(element);
      if (found === null) continue;
      element.found = true;
      posting.post({ source: each.row.source, target: found.target, label: found.label }, { line: each.row.line, at: element.at, text: element.text }, false);
    }
  const parted = new Set<number>();
  let unresolved = 0;
  for (const each of pieces) {
    const left = each.elements.filter((element) => element.text !== '' && !element.found);
    unresolved += left.length;
    if (left.length === each.elements.filter((element) => element.text !== '').length) posting.say('unknown_next', { row: each.row.line, key: each.text }, [each.row.line, each.index, 0]);
    else for (const element of left) posting.say('unknown_next', { row: each.row.line, key: element.text }, element.at);
    if (each.parts && left.length < each.elements.length && !parted.has(each.row.line)) {
      parted.add(each.row.line);
      posting.say('label_parts', { row: each.row.line }, [each.row.line, each.index, -1]);
    }
  }
  return unresolved;
}

/** A row of a sheet of links: its two ends and its label as written, its line. */
export interface LinkRow {
  readonly from: string;
  readonly to: string;
  readonly label: string;
  readonly line: number;
}

/**
 * The arrows of a sheet of links (plan 1140): first the rows whose two ends the identifier as written finds, as the 3.5;
 * then the others, each end by the three searches. A row whose cell To is empty is passed over without a word; a row
 * with To written whose ends are not both found keeps the point of the 3.5. Gives the rows with To written, and those linked.
 */
export function linkArrows(rows: readonly LinkRow[], steps: Steps, posting: Posting): { written: number; linked: number } {
  const rest: LinkRow[] = [];
  let linked = 0;
  for (const row of rows) {
    const [source, target] = [steps.first(row.from.trim()), steps.first(row.to.trim())];
    if (source === undefined || target === undefined) rest.push(row);
    else {
      linked += 1;
      posting.post({ source, target, label: row.label }, { line: row.line, at: [row.line], text: row.to }, true);
    }
  }
  for (const row of rest) {
    const [source, target] = [steps.find(row.from.trim()), steps.find(row.to.trim())];
    if (source !== undefined && target !== undefined) {
      linked += 1;
      posting.post({ source, target, label: row.label }, { line: row.line, at: [row.line], text: row.to }, false);
    } else if (row.to.trim() !== '') posting.say('unknown_next', { row: row.line, key: source === undefined ? row.from : row.to }, [row.line]);
  }
  return { written: rows.filter((row) => row.to.trim() !== '').length, linked };
}

/** What the search of the sheet of links reads: the sheets, the interface and the languages read in their order, the table of the steps read and the one of the 3.5. */
export interface LinksGround {
  readonly sheets: readonly TableSheet[];
  readonly t: Translate;
  readonly interfaceCode: string;
  readonly languages: readonly string[];
  readonly table: Found;
  readonly table35: Found | null;
  readonly data?: Extract | undefined;
}

/** A sheet of links found on its first row by a language: its sheet, its columns, that language. */
interface Candidate {
  readonly sheet: number;
  readonly from: number;
  readonly to: number;
  readonly label: number;
  readonly language: string;
}

/** A text of the sheet of links in a language: by the interface for its own language, by the extract for another. */
function linkWord(ground: LinksGround, language: string, key: 'export.from' | 'export.to' | 'export.label'): string {
  return foldHeader(language === ground.interfaceCode ? ground.t(key) : languageValue(language, key, ground.data ?? extract) ?? '');
}

/**
 * The sheets of links, in the order of the search (plan 1098): by the words of the interface, as the 3.5, then of the
 * language recognised, then of the one chosen, `from` and `to` of one language; the column of the label by the label of
 * that language, then of the others in the same order, then by the names of the label of an arrow and their aliases.
 */
function candidatesOf(ground: LinksGround): Candidate[] {
  const connectors = [...NAMES.connector, ...ground.languages.flatMap((language) => aliasesOf(language, ground.data ?? extract).connector ?? [])].map(foldHeader);
  return ground.languages.flatMap((language) => {
    const [from, to] = [linkWord(ground, language, 'export.from'), linkWord(ground, language, 'export.to')];
    if (from === '' || to === '') return [];
    return ground.sheets.flatMap((sheet, index) => {
      const header = foldedRow(sheet.rows[0] ?? []);
      const [source, target] = [header.indexOf(from), header.indexOf(to)];
      if (source < 0 || target < 0) return [];
      const words = [...[language, ...ground.languages].map((each) => linkWord(ground, each, 'export.label')), ...connectors].filter((word) => word !== '');
      const label = words.map((word) => header.findIndex((cell, column) => cell === word && column !== source && column !== target)).find((column) => column >= 0) ?? -1;
      return [{ sheet: index, from: source, to: target, label, language }];
    });
  });
}

/** The rows of a sheet of links. */
export function linkRowsOf(sheet: TableSheet, from: number, to: number, label: number): LinkRow[] {
  return sheet.rows.slice(1).map((row, index) => ({ from: row[from] ?? '', to: row[to] ?? '', label: label >= 0 ? row[label] ?? '' : '', line: index + 2 }));
}

/** The columns of the header row of the steps a language reads by its own words, the international ones aside. */
function ownColumns(ground: LinksGround, language: string): number[] {
  const words = languageWords(language, ground.data ?? extract);
  return foldedRow(ground.sheets[ground.table.sheet]?.rows[ground.table.row] ?? []).flatMap((cell, column) => (cell !== '' && words.has(cell) && !INTERNATIONAL_WORDS.has(cell) ? [column] : []));
}

/**
 * The headers of the steps when the 3.5 reads them (plan 1098): the language of the sheet reads one at least by its own
 * words; without a column of the next steps, no language reads more of them, it reads more than the interface, one alone
 * belongs to it only, and when all it reads are also of one other language, no column of the row carries an own header of
 * a language it does not read.
 */
function ownHeaders(ground: LinksGround, language: string, next: boolean): boolean {
  const mine = ownColumns(ground, language);
  if (mine.length === 0) return false;
  if (next) return true;
  const others = Object.keys(ground.data ?? extract).filter((other) => other !== language).map((other) => ({ other, columns: ownColumns(ground, other) }));
  if (others.some(({ columns }) => columns.length > mine.length) || (language !== ground.interfaceCode && ownColumns(ground, ground.interfaceCode).length >= mine.length)) return false;
  const header = foldedRow(ground.sheets[ground.table.sheet]?.rows[ground.table.row] ?? []);
  if (mine.length === 1 && others.some(({ other }) => languageWords(other, ground.data ?? extract).has(header[mine[0] ?? -1] ?? ''))) return false;
  const shared = others.some(({ columns }) => mine.every((column) => columns.includes(column)));
  return !shared || others.every(({ columns }) => columns.every((column) => mine.includes(column)));
}

/** The arrows of the column of the next steps, computed apart: its posting and its elements left without a step; null without the column. */
export interface ColumnArrows {
  readonly posting: Posting;
  readonly unresolved: number;
}

/** The sheet of links taken, and the one found then set aside for its rows. */
export interface LinksFound {
  readonly posting: Posting | null;
  readonly unused: string | null;
}

/**
 * The sheet of links of a table (plan 1098, 1166): the first candidate taken. One of the interface is taken as the 3.5
 * took it when the 3.5 reads the steps. Another, or one of the interface when the 3.5 refuses the steps, is taken only
 * out of the sheet of the steps, with a row whose To is written; beside a column of the next steps, when each element
 * of the column finds its step, each row with To written finds its two, and it posts the same couples, one at least,
 * with each label the 3.5 posts; without that column, when one row finds its two steps; and when the 3.5 reads the steps,
 * when its language reads their headers (`ownHeaders`).
 */
export function linksOf(ground: LinksGround, column: ColumnArrows | null, posting: (interfaceSheet: boolean) => Posting, steps: Steps): LinksFound {
  let unused: string | null = null;
  for (const candidate of candidatesOf(ground)) {
    const sheet = ground.sheets[candidate.sheet];
    if (sheet === undefined) continue;
    const interfaceSheet = candidate.language === ground.interfaceCode && ground.table35 !== null;
    const taken = posting(interfaceSheet);
    const { written, linked } = linkArrows(linkRowsOf(sheet, candidate.from, candidate.to, candidate.label), steps, taken);
    if (interfaceSheet) return { posting: taken, unused: null };
    if (candidate.sheet === ground.table.sheet) continue;
    const rows = column === null ? written > 0 && linked > 0 : written > 0 && written === linked && column.unresolved === 0 && sameCouples(column.posting, taken);
    if (!rows && column === null) unused ??= sheet.name;
    if (rows && (ground.table35 === null || ownHeaders(ground, candidate.language, column !== null))) return { posting: taken, unused: null };
  }
  return { posting: null, unused };
}

/** Whether a sheet of links posts the couples of the column, one at least, with each label the 3.5 posts. */
function sameCouples(column: Posting, sheet: Posting): boolean {
  const [mine, theirs] = [column.couples(), sheet.couples()];
  if (mine.size === 0 || mine.size !== theirs.size || [...mine].some((couple) => !theirs.has(couple))) return false;
  const labels = new Map(sheet.flows.map((flow) => [`${flow.source}>${flow.target}`, flow.label ?? '']));
  return [...column.labels35].every(([couple, label]) => labels.get(couple) === label);
}
