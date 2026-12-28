// tableLanguage.ts
// The language of a table opened as a process (plan III.C, C2): recognised by the words of each language alone, rules (1) to (5); the header row read and the layers that read it, what the 3.5 reads first; the mixed table; the preselection of the dialog and its point to check; the words of the types and the names by default in the language chosen for the content.

import extract from 'virtual:language-data';
import type { Translate } from '../../../shared/i18n/i18n.ts';
import { languageKey, languageValue } from '../../../shared/i18n/languageData.ts';
import {
  aliasWords, COMMON_WORDS, commonType, elementsOf, type Extract, firstLayer, firstTable, foldedRow, foldHeader, type Found, INTERNATIONAL_WORDS, isTable, labelsOf,
  languageTypes, languageWords, PHASE_LAYER, readHeader, type StepType, typeWordsOf, type Words, words35,
} from './tableHeaders.ts';
import type { TableSheet } from './tableRead.ts';

/** The languages of a reading: the interface; the language chosen for the content (the preselection when none); the languages configured, in their order (those of the extract when none). */
export interface TableLanguages {
  readonly interface: string;
  readonly chosen?: string | undefined;
  readonly configured?: readonly string[] | undefined;
}

/** What the recognition says: the language its headers name (null when none is retained), the preselection of the dialog, whether it says « to check », whether the table is mixed. */
export interface Recognition {
  readonly recognised: string | null;
  readonly preselected: string;
  readonly check: boolean;
  readonly mixed: boolean;
}

/** The two names by default of the content of a file, the lane and the project: data of the project created, not messages. */
export type ContentText = (key: 'files.table.default_lane' | 'files.table.default_project') => string;

/** A table read in the layers of its languages: its recognition, its table of the steps, the words of its types after those of the 3.5, its names by default. */
export interface TableLanguage {
  readonly recognition: Recognition;
  readonly table: Found | null;
  readonly types: readonly ReadonlyMap<string, StepType>[];
  readonly content: ContentText;
}

/** The names by default in the language chosen for the content: its texts of the extract, those of the interface for a language without them. */
export const contentText = (language: string, t: Translate): ContentText => (key) => languageValue(language, key) ?? t(key);

/** The vote of a language (rule 2): the sheet and the row of its line, the number of headers its own words read there. */
interface Vote {
  readonly language: string;
  readonly sheet: number;
  readonly row: number;
  readonly count: number;
}

/** What the vote reads from: the sheets, the table the 3.5 reads and its words, the first layer. */
interface Ground {
  readonly sheets: readonly TableSheet[];
  readonly table35: Found | null;
  readonly words35: Words;
  readonly first: Words;
}

/** The columns of a row a language reads by its own words, the international ones aside. */
const ownColumns = (sheet: TableSheet, row: number, words: Words): number[] => foldedRow(sheet.rows[row] ?? []).flatMap((folded, column) => (words.has(folded) ? [column] : []));

/**
 * Whether a row lower than the one the 3.5 reads, on its sheet, brings what the 3.5 does not read (plan C2): the 3.5 does
 * not read it as a table; the language reads by its own words at least two columns whose cell is empty on the row of the
 * 3.5; and it reads there strictly more roles than the 3.5 on its own row.
 */
function bringsMore(ground: Ground, sheet: TableSheet, row: number, words: Words): boolean {
  const { table35 } = ground;
  if (table35 === null || isTable(readHeader(sheet, row, [ground.words35]))) return false;
  const above = sheet.rows[table35.row] ?? [];
  const empty = ownColumns(sheet, row, words).filter((column) => (above[column] ?? '').trim() === '');
  return empty.length >= 2 && readHeader(sheet, row, [ground.first, words, PHASE_LAYER], true).size > table35.columns.size;
}

/**
 * The vote of a language (rules 2 and 3): its line, the first header row, sheet after sheet among the first five rows,
 * where its own words and the international ones alone make a table of the steps; under a table the 3.5 reads, that row or
 * a lower one of its sheet that brings what the 3.5 does not read, never another sheet nor higher. Null: not retained.
 */
function voteOf(ground: Ground, language: string, words: Words): Vote | null {
  const { sheets, table35 } = ground;
  for (const [index, sheet] of sheets.entries()) {
    if (table35 !== null && index !== table35.sheet) continue;
    for (let row = table35?.row ?? 0; row < Math.min(5, sheet.rows.length); row++) {
      if (!isTable(readHeader(sheet, row, [words, INTERNATIONAL_WORDS], true))) continue;
      if (table35 !== null && row > table35.row && !bringsMore(ground, sheet, row, words)) continue;
      return { language, sheet: index, row, count: ownColumns(sheet, row, words).length };
    }
  }
  return null;
}

/** Whether the cells below a header row write a character of an own script of a language (`locale.own_scripts`), by the property Script of Unicode. */
function writesOwnScript(language: string, sheet: TableSheet | undefined, row: number, data: Extract): boolean {
  const patterns = elementsOf(languageValue(language, 'locale.own_scripts', data)).filter((script) => /^[A-Za-z_]+$/.test(script)).flatMap((script) => {
    try {
      return [new RegExp(`\\p{Script=${script}}`, 'u')];
    } catch {
      return [];
    }
  });
  return patterns.length > 0 && (sheet?.rows ?? []).slice(row + 1).some((cells) => cells.some((cell) => patterns.some((pattern) => pattern.test(cell))));
}

/**
 * The language that counts the most headers (rule 2); between languages tied (rule 4), the one whose own script the cells
 * write, alone of them; else the interface when it is one of them, else the first configured, and the tie is said.
 */
function winnerOf(votes: readonly Vote[], ground: Ground, interfaceCode: string, configured: readonly string[], data: Extract): { vote: Vote | null; tie: boolean } {
  const best = Math.max(0, ...votes.map((vote) => vote.count));
  const tied = votes.filter((vote) => vote.count === best);
  if (tied.length <= 1) return { vote: tied[0] ?? null, tie: false };
  const scripted = tied.filter((vote) => writesOwnScript(vote.language, ground.sheets[vote.sheet], vote.row, data));
  if (scripted.length === 1) return { vote: scripted[0] ?? null, tie: false };
  const pick = tied.find((vote) => vote.language === interfaceCode) ?? configured.map((code) => tied.find((vote) => vote.language === code)).find((vote) => vote !== undefined);
  return { vote: pick ?? null, tie: true };
}

/** The header row read (plan C2): the line of the language recognised, else the row the 3.5 reads, else the first a reading in all the layers makes a table; its columns read in the layers. */
function tableOf(ground: Ground, at: { readonly sheet: number; readonly row: number } | null, layers: readonly Words[]): Found | null {
  const sheet = at === null ? undefined : ground.sheets[at.sheet];
  if (at !== null && sheet !== undefined) {
    const columns = readHeader(sheet, at.row, layers, true);
    if (isTable(columns)) return { sheet: at.sheet, row: at.row, columns };
  }
  return firstTable(ground.sheets, (each, row) => readHeader(each, row, layers, true));
}

/**
 * Whether a table is mixed (plan C2): a column read by a word neither of the language recognised nor of the common table,
 * a column named by a word of the language recognised and read otherwise, or a type the words of the interface alone read.
 */
function isMixed(sheet: TableSheet, found: Found, words: Words, types: ReadonlyMap<string, StepType>, interfaceTypes: ReadonlyMap<string, StepType>): boolean {
  const roles = new Map([...found.columns].map(([role, column]) => [column, role]));
  const columns = foldedRow(sheet.rows[found.row] ?? []).some((folded, column) => {
    const role = roles.get(column);
    return (role !== undefined && words.get(folded) !== role && COMMON_WORDS.get(folded) !== role) || (words.has(folded) && words.get(folded) !== role);
  });
  const typeColumn = found.columns.get('type');
  return columns || (typeColumn !== undefined && sheet.rows.slice(found.row + 1).some((cells) => {
    const folded = foldHeader(cells[typeColumn] ?? '');
    return folded !== '' && commonType(folded) === undefined && !types.has(folded) && interfaceTypes.has(folded);
  }));
}

/**
 * A table in the layers of its languages (plan C2): the language its headers name, by the words of each language alone;
 * its header row read in layers, what the 3.5 reads first, then the language recognised, then in second curtain the
 * language chosen and the aliases of the interface, the words of a phase last, a column of numbers as identifier after
 * them; the preselection of the dialog and its point to check, computed without the language chosen, which never changes
 * them; the words of the types of the language recognised and of the one chosen; the names by default in the one chosen.
 */
export function tableLanguageOf(sheets: readonly TableSheet[], t: Translate, languages: TableLanguages, data: Extract = extract): TableLanguage {
  const own = labelsOf((key) => t(key));
  const interfaceCode = languageKey(languages.interface);
  const configured = (languages.configured ?? Object.keys(data)).map(languageKey);
  const before = words35(own);
  const read: Ground = { sheets, table35: firstTable(sheets, (sheet, row) => readHeader(sheet, row, [before])), words35: before, first: firstLayer(own) };
  const votes = Object.keys(data).flatMap((language) => voteOf(read, language, languageWords(language, data)) ?? []);
  const { vote, tie } = winnerOf(votes, read, interfaceCode, configured, data);
  const recognised = vote?.language ?? null;
  const reader = recognised ?? interfaceCode;
  const layers = (chosen: readonly Words[]) => [read.first, languageWords(reader, data), ...chosen, aliasWords(interfaceCode, data), PHASE_LAYER];
  const seen = tableOf(read, vote ?? read.table35, layers([]));
  const seenSheet = seen === null ? undefined : sheets[seen.sheet];
  const mixed = seen !== null && seenSheet !== undefined && isMixed(seenSheet, seen, languageWords(reader, data), languageTypes(reader, data), typeWordsOf((key) => t(key)));
  const known = recognised !== null && configured.includes(recognised);
  const preselected = known && !mixed ? recognised : interfaceCode;
  const chosen = languageKey(languages.chosen ?? preselected);
  return {
    recognition: { recognised, preselected, check: tie || mixed || (recognised !== null && !known), mixed },
    table: tableOf(read, vote ?? read.table35, layers([languageWords(chosen, data)])),
    types: [languageTypes(reader, data), languageTypes(chosen, data)],
    content: contentText(chosen, t),
  };
}
