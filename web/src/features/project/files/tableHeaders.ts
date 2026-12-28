// tableHeaders.ts
// The headers of a table opened as a process (plan III.C, C2): their fold, the common table of the names of the columns, the words of each language from the extract of the languages (its labels, its actor label, its aliases), and a header row read in layers.

import extract from 'virtual:language-data';
import type { Schema } from '../../../api/client.ts';
import { type ExtractedText, languageValue } from '../../../shared/i18n/languageData.ts';
import type { TableSheet } from './tableRead.ts';

export type StepType = Schema<'StepType'>;
export type Letter = 'A' | 'S' | 'C' | 'I';
export type Role = 'id' | 'label' | 'lane' | 'next' | 'connector' | 'type' | 'work' | 'workMin' | 'workMax' | 'time' | Letter | 'raci' | 'phase';
/** The names of the columns, by role. */
export type Names = Partial<Record<Role, readonly string[]>>;
/** The words of a layer, folded, each with the role it names: the first in the order of the common table when it names two. */
export type Words = ReadonlyMap<string, Role>;
/** The extract of the languages, as virtual:language-data gives it. */
export type Extract = typeof extract;
/** A text of a language by its key in the extract, null when the language lacks it. */
export type LanguageText = (key: ExtractedText) => string | null;

/**
 * A header folded (plan C2): its widths folded and decomposed, the marks U+0300 to U+036F alone removed (the accents of the
 * Latin, Greek and Cyrillic letters), recomposed, in lower case, letters and digits only; the marks of the kana (U+3099,
 * U+309A) kept, even on a kana without a composed form: `コード` and `コート` stay apart, `ＩＤ` reads `id`.
 */
export const foldHeader = (text: string): string =>
  text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}\u3099\u309a]/gu, '');

const PHASE_WORDS: readonly string[] = [
  'phase', 'jalon', 'milestone', 'faze', 'φαση', 'fase', 'fazis', 'フェーズ', 'faza', 'fas', 'asama', 'фаза', '阶段',
].map(foldHeader);

/** The common table (3.5): the names of each column in French, in English, of Visio Data Visualizer in both languages, the international words, the localised words of a phase. */
export const NAMES: Readonly<Record<Role, readonly string[]>> = {
  id: ['id', 'identifiant', 'code', 'stepid', 'processstepid', 'iddetape', 'iddeletape', 'iddetapeduprocessus', 'iddeletapeduprocessus', 'numero'],
  label: ['etape', 'libelle', 'description', 'step', 'label', 'name', 'nom', 'processstepdescription', 'descriptiondeletapeduprocessus', 'descriptiondetapeduprocessus',
    'activite', 'activity', 'tache', 'task'],
  lane: ['couloir', 'fonction', 'function', 'swimlane', 'lane', 'acteur', 'actor', 'role', 'responsable', 'r', 'realise', 'responsible'],
  next: ['suivant', 'suivants', 'suivante', 'suivantes', 'etapesuivante', 'etapessuivantes', 'next', 'nextstep', 'nextstepid', 'iddeletapesuivante', 'iddetapesuivante'],
  connector: ['libellefleche', 'libelledelafleche', 'libelledulien', 'connectorlabel', 'etiquetteduconnecteur', 'etiquette', 'condition', 'flowlabel'],
  type: ['type', 'shapetype', 'typedeforme', 'forme', 'shape'],
  work: ['travail', 'tempsdetravail', 'dureedetravail', 'dureeparexecution', 'travailparexecution', 'travailparexecutionmin', 'work', 'worktime', 'workingtime',
    'workduration', 'durationperrun', 'workminutes', 'workperexecution', 'workperexecutionmin', 'processingtime'],
  workMin: ['dureemin', 'dureeminimale', 'dureelapluscourte', 'travailmin', 'tempsdetravailmin', 'durationmin', 'minduration', 'minimumduration', 'shortestduration',
    'workmin', 'minwork'],
  workMax: ['dureemax', 'dureemaximale', 'dureelapluslongue', 'travailmax', 'tempsdetravailmax', 'durationmax', 'maxduration', 'maximumduration', 'longestduration',
    'workmax', 'maxwork'],
  time: ['temps', 'delai', 'duree', 'leadtime', 'time', 'duration'],
  A: ['a', 'approuve', 'accountable'], S: ['s', 'soutient', 'supportive'], C: ['c', 'consulte', 'consulted'], I: ['i', 'informe', 'informed'],
  raci: ['raci', 'rasci'],
  phase: PHASE_WORDS,
};

/** The roles in the order of the common table: a word that names two keeps the first, as the 3.5 read it. */
const ROLES = Object.keys(NAMES) as Role[];
const isRole = (use: string): use is Role => (ROLES as readonly string[]).includes(use);

/** The international words, read beside the words of every language: the identifier, the letter of the lane and of each role, the column RACI. */
const INTERNATIONAL: Names = { id: ['id'], lane: ['r'], A: ['a'], S: ['s'], C: ['c'], I: ['i'], raci: ['raci', 'rasci'] };

/** The words of a column of numbers (`No.`, `№`, `Nr.`): the identifier, last, when each row below carries a number, all different. */
const NUMBER_WORDS: readonly string[] = ['no', 'nr'];

/**
 * The use of each text the extract carries: the role of the column it names; the actor label, a lane in the layers of a
 * language only, never in the first layer (the 3.5 did not read it); the words of the sheet of links; a type of step; a
 * name by default of the content.
 */
const USES: Readonly<Record<ExtractedText, Role | 'actor' | 'link' | 'name' | StepType>> = {
  'raci.column_code': 'id', 'raci.column_step': 'label', 'export.type': 'type', 'raci.names.R': 'lane', 'files.insert_lane': 'lane', 'export.stream.lane': 'lane',
  'export.next': 'next', 'sheet.duration': 'work', 'export.stream.work': 'work', 'sheet.duration_min': 'workMin', 'sheet.duration_max': 'workMax', 'sheet.lead_time': 'time',
  'export.stream.lead': 'time', 'raci.names.A': 'A', 'raci.names.S': 'S', 'raci.names.C': 'C', 'raci.names.I': 'I', 'sheet.actor': 'actor',
  'export.from': 'link', 'export.to': 'link', 'export.label': 'link',
  'map.step_types.task': 'task', 'map.step_types.decision': 'decision', 'map.step_types.parallel': 'parallel', 'map.step_types.inclusive': 'inclusive',
  'map.step_types.wait': 'wait', 'map.step_types.start': 'start', 'map.step_types.end': 'end',
  'files.table.default_lane': 'name', 'files.table.default_project': 'name',
};

/** The aliases of the headers of a language (`locale.headers.<name>`) and the role each reads; the waiting column, written beside them, is read by none here. */
const ALIASES: Readonly<Record<string, Role>> = {
  id: 'id', label: 'label', lane: 'lane', next: 'next', connector: 'connector', type: 'type', work: 'work', work_min: 'workMin', work_max: 'workMax', time: 'time',
  raci_a: 'A', raci_s: 'S', raci_c: 'C', raci_i: 'I',
};

/** The elements of a value of the section locale, between its bars; none for `none` or for no value. */
export const elementsOf = (value: string | null): string[] => (value === null || value === 'none' ? [] : value.split('|'));

/** The words of lists of names, folded: each with the first role of the common order that names it. */
export function wordsOf(...lists: readonly Names[]): Words {
  const words = new Map<string, Role>();
  for (const role of ROLES)
    for (const names of lists)
      for (const name of names[role] ?? []) {
        const folded = foldHeader(name);
        if (folded !== '' && !words.has(folded)) words.set(folded, role);
      }
  return words;
}

/** The labels of the application in a language, by role, read by a text of that language; the actor label as a lane only with `actor`. */
export function labelsOf(text: LanguageText, actor = false): Names {
  const names: Partial<Record<Role, string[]>> = {};
  for (const [key, use] of Object.entries(USES) as [ExtractedText, string][]) {
    const role = use === 'actor' && actor ? 'lane' : use;
    const value = isRole(role) ? text(key) : null;
    if (isRole(role) && value !== null && value !== '') (names[role] ??= []).push(value);
  }
  return names;
}

/** The aliases of the headers of a language, by role (`locale.headers.*`): those of usage, or for French and English the copies of the common table. */
export function aliasesOf(language: string, data: Extract = extract): Names {
  const names: Partial<Record<Role, string[]>> = {};
  for (const [alias, role] of Object.entries(ALIASES)) (names[role] ??= []).push(...elementsOf(languageValue(language, `locale.headers.${alias}`, data)));
  return names;
}

/** What is read of the extract, by extract and by name: read once. */
const known = new WeakMap<Extract, Map<string, unknown>>();
function once<T>(data: Extract, name: string, make: () => T): T {
  const cache = known.get(data) ?? new Map<string, unknown>();
  known.set(data, cache);
  if (!cache.has(name)) cache.set(name, make());
  return cache.get(name) as T;
}

/** The words of a language (plan C2, rule 1): its labels, its actor label as a lane, its aliases; the vote counts them, its layers read them. */
export const languageWords = (language: string, data: Extract = extract): Words =>
  once(data, `words ${language}`, () => wordsOf(labelsOf((key) => languageValue(language, key, data), true), aliasesOf(language, data)));
/** The aliases of a language as a layer: the second curtain reads those of the interface. */
export const aliasWords = (language: string, data: Extract = extract): Words => once(data, `aliases ${language}`, () => wordsOf(aliasesOf(language, data)));

/** The words of the common table, folded once, with and without the words of a phase. */
const COMMON = wordsOf(NAMES);
const COMMON_BUT_PHASE = wordsOf({ ...NAMES, phase: [] });
const rank = (role: Role): number => ROLES.indexOf(role);

/** Words folded with the names of a list added: each word keeps the first role, in the order of the common table, that names it, as `wordsOf` gives it. */
function withNames(base: Words, names: Names): Words {
  const words = new Map(base);
  for (const [word, role] of wordsOf(names)) {
    const before = words.get(word);
    if (before === undefined || rank(role) < rank(before)) words.set(word, role);
  }
  return words;
}

/** What the 3.5 read, in one layer: the common table and the labels of the interface, the words of a phase among them. */
export const words35 = (own: Names): Words => withNames(COMMON, own);
/** The first layer of the 3.6: what the 3.5 reads, but the words of a phase, read last. */
export const firstLayer = (own: Names): Words => withNames(COMMON_BUT_PHASE, own);
/** The layer of the words of a phase, the last before the numbers. */
export const PHASE_LAYER: Words = wordsOf({ phase: NAMES.phase });
/** The international words, as a layer. */
export const INTERNATIONAL_WORDS: Words = wordsOf(INTERNATIONAL);
/** The words of the common table and the international ones: what a mixed table is judged against, the numbers as identifier with them. */
export const COMMON_WORDS: Words = new Map([...COMMON, ...NUMBER_WORDS.map((word) => [word, 'id'] as const)]);

/** What is read once of the rows of a sheet: each row folded, each column of numbers judged (the vote reads a header row for each language). */
const foldedRows = new WeakMap<readonly string[], readonly string[]>();
const numberedColumns = new WeakMap<readonly (readonly string[])[], Map<string, boolean>>();

/** The cells of a row folded. */
export function foldedRow(cells: readonly string[]): readonly string[] {
  const known = foldedRows.get(cells);
  if (known !== undefined) return known;
  const folded = cells.map(foldHeader);
  foldedRows.set(cells, folded);
  return folded;
}

/** Whether each row written below a header row carries a number in a column, its widths folded, all different. */
function numbered(rows: readonly (readonly string[])[], row: number, column: number): boolean {
  const known = numberedColumns.get(rows) ?? new Map<string, boolean>();
  numberedColumns.set(rows, known);
  const key = `${String(row)} ${String(column)}`;
  const cached = known.get(key);
  if (cached !== undefined) return cached;
  const written = rows.slice(row + 1).filter((cells) => cells.some((cell) => cell.trim() !== ''));
  const numbers = written.map((cells) => (cells[column] ?? '').normalize('NFKC').trim());
  const result = numbers.length > 0 && numbers.every((cell) => /^\d+(?:[.-]\d+)*$/.test(cell)) && new Set(numbers).size === numbers.length;
  known.set(key, result);
  return result;
}

/**
 * The roles of a header row read in layers (plan C2): each layer passes over the whole row before the next and gives only
 * a role still free to a column still free; one layer reads as the 3.5 did. With `numbers`, a column of numbers is the
 * identifier last, when none is read.
 */
export function readHeader(sheet: TableSheet, row: number, layers: readonly Words[], numbers = false): Map<Role, number> {
  const header = foldedRow(sheet.rows[row] ?? []);
  const roles = new Map<Role, number>();
  const used = new Set<number>();
  for (const words of layers)
    header.forEach((folded, column) => {
      const role = used.has(column) ? undefined : words.get(folded);
      if (role === undefined || roles.has(role)) return;
      roles.set(role, column);
      used.add(column);
    });
  if (numbers && !roles.has('id')) {
    const column = header.findIndex((folded, index) => !used.has(index) && NUMBER_WORDS.includes(folded) && numbered(sheet.rows, row, index));
    if (column >= 0) roles.set('id', column);
  }
  return roles;
}

/** Whether roles make a table of the steps: a label, with an identifier or a lane. */
export const isTable = (roles: ReadonlyMap<Role, number>): boolean => roles.has('label') && (roles.has('id') || roles.has('lane'));

/** A table of the steps found: its sheet by its index, its header row, its columns. */
export interface Found {
  readonly sheet: number;
  readonly row: number;
  readonly columns: ReadonlyMap<Role, number>;
}

/** The first header row, sheet after sheet among the first five rows, that a reading makes a table of the steps; null when none. */
export function firstTable(sheets: readonly TableSheet[], read: (sheet: TableSheet, row: number) => Map<Role, number>): Found | null {
  for (const [index, sheet] of sheets.entries())
    for (let row = 0; row < Math.min(5, sheet.rows.length); row++) {
      const columns = read(sheet, row);
      if (isTable(columns)) return { sheet: index, row, columns };
    }
  return null;
}

/** The types of step in the order the 3.5 tried them. */
export const STEP_TYPES: readonly StepType[] = ['task', 'decision', 'parallel', 'inclusive', 'wait', 'start', 'end'];

/** The types of step by the words a table writes for them, folded; `terminal` a start or an end by its flows. */
export const TYPE_WORDS: ReadonlyMap<string, StepType | 'terminal'> = new Map<string, StepType | 'terminal'>([
  ...['task', 'tache', 'etape', 'process', 'processus', 'activite', 'activity', 'document', 'subprocess', 'sousprocessus', 'predefinedprocess'].map((word) => [word, 'task'] as const),
  ['decision', 'decision'], ...['parallel', 'parallele', 'et', 'and'].map((word) => [word, 'parallel'] as const),
  ...['inclusive', 'inclusif', 'ou', 'or'].map((word) => [word, 'inclusive'] as const), ...['wait', 'attente', 'delay'].map((word) => [word, 'wait'] as const),
  ...['start', 'debut', 'depart', 'begin'].map((word) => [word, 'start'] as const), ...['end', 'fin', 'stop'].map((word) => [word, 'end'] as const),
  ...['startend', 'debutfin', 'terminateur', 'terminator'].map((word) => [word, 'terminal'] as const),
]);

/** The type a word names among the common ones: the name of a type, or a word of the common table of the types. */
export const commonType = (folded: string): StepType | 'terminal' | undefined => STEP_TYPES.find((type) => type === folded) ?? TYPE_WORDS.get(folded);

/** The words of the types of a language, folded, read by a text of that language. */
export function typeWordsOf(text: LanguageText): ReadonlyMap<string, StepType> {
  const words = new Map<string, StepType>();
  for (const type of STEP_TYPES) {
    const folded = foldHeader(text(`map.step_types.${type}`) ?? '');
    if (folded !== '' && !words.has(folded)) words.set(folded, type);
  }
  return words;
}

/** The words of the types of a language of the extract. */
export const languageTypes = (language: string, data: Extract = extract): ReadonlyMap<string, StepType> =>
  once(data, `types ${language}`, () => typeWordsOf((key) => languageValue(language, key, data)));
