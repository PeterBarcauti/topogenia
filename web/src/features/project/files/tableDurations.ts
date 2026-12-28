// tableDurations.ts
// The durations of a table opened in the layers of its languages (plan III.C, C2): the units of the common table and of each language read (`locale.units.*`, with or without their final point), hours and minutes read together, a cell of dashes empty, the unit an alias of a header names (rule A1), the column of the waiting time.

import extract from 'virtual:language-data';
import { languageValue } from '../../../shared/i18n/languageData.ts';
import { elementsOf, type Extract, foldHeader, type Role } from './tableHeaders.ts';

/** The unit of a duration or of a delay. */
export type TimeUnit = 'minute' | 'hour' | 'day';
/** The units a reading knows, folded, each with the unit it names. */
export type Units = ReadonlyMap<string, TimeUnit>;
/** A delay read: its value and its unit. */
export interface Delay {
  readonly value: number;
  readonly unit: TimeUnit;
}

/** The longest delay or duration of the format (format-pmap.md: `lead_time.value` and `Duration.MaxMinutes`, 0 to 100 000). */
const DELAY_MAX = 100_000;

/** A unit folded: its widths, in lower case. */
const unitFold = (text: string): string => text.normalize('NFKC').toLowerCase();

/** The units of the common table, as the 3.5 read them (`tableImport.ts`, `leadTimeOf`): never with a final point. */
export const COMMON_UNITS: Units = new Map<string, TimeUnit>([
  ...['min', 'mn', 'minute', 'minutes'].map((unit) => [unit, 'minute'] as const),
  ...['h', 'hr', 'hs', 'hrs', 'heure', 'heures', 'hour', 'hours'].map((unit) => [unit, 'hour'] as const),
  ...['j', 'jour', 'jours', 'd', 'day', 'days'].map((unit) => [unit, 'day'] as const),
]);

/** The keys of the units of a language, by unit. */
const UNIT_KEYS: Readonly<Record<TimeUnit, string>> = { minute: 'locale.units.minute', hour: 'locale.units.hour', day: 'locale.units.day' };

/** The units a language writes (`locale.units.*`), each as written: none for a language without them. */
export function languageUnits(language: string, data: Extract = extract): [string, TimeUnit][] {
  return (Object.entries(UNIT_KEYS) as [TimeUnit, string][]).flatMap(([unit, key]) => elementsOf(languageValue(language, key, data)).map((text) => [text, unit] as [string, TimeUnit]));
}

/**
 * The units of a reading: the common table first, which keeps its sense, then those of each language in its order, each
 * read with or without its final point (`Min` and `Min.`, `dk` and `dk.`).
 */
export function unitsOf(languages: readonly string[], data: Extract = extract): Units {
  const units = new Map(COMMON_UNITS);
  for (const language of languages)
    for (const [text, unit] of languageUnits(language, data)) {
      const folded = unitFold(text);
      const bare = folded.endsWith('.') ? folded.slice(0, -1) : folded;
      for (const form of [bare, `${bare}.`]) if (bare !== '' && !units.has(form)) units.set(form, unit);
    }
  return units;
}

/** A cell written for « none »: dashes only, of the ASCII, the typography, the minus sign, the long sound mark of the kana and their widths. */
export const isDashes = (text: string): boolean => /^[-\u2010-\u2015\u2212\u30FC\uFF0D\uFF70]+$/.test(text);

const NUMBER = String.raw`(\d{1,9}(?:[.,]\d{1,6})?)`;
const ONE = new RegExp(String.raw`^${NUMBER}\s*([^\d\s]+)?$`);
const TWO = new RegExp(String.raw`^${NUMBER}\s*([^\d\s]+)\s*${NUMBER}\s*([^\d\s]+)$`);
const numberOf = (text: string): number => Number(text.replace(',', '.'));

/**
 * A duration written in a cell, its widths folded: a number and one unit, the unit given when it has none; hours then
 * minutes together, in minutes (`1時間30分`, `1 h 30 min`). `empty` for an empty cell or a cell of dashes; null when it
 * is not read (a day with another unit, a range, a half, an approximation).
 */
export function durationOf(text: string, units: Units, bare: TimeUnit): Delay | 'empty' | null {
  const trimmed = text.trim();
  if (trimmed === '' || isDashes(trimmed)) return 'empty';
  const folded = trimmed.normalize('NFKC');
  const one = ONE.exec(folded);
  if (one?.[1] !== undefined) {
    const unit = one[2] === undefined ? bare : units.get(unitFold(one[2]));
    return unit === undefined ? null : { value: numberOf(one[1]), unit };
  }
  const [, hours, hour, minutes, minute] = TWO.exec(folded) ?? [];
  if (hours === undefined || hour === undefined || minutes === undefined || minute === undefined) return null;
  if (units.get(unitFold(hour)) !== 'hour' || units.get(unitFold(minute)) !== 'minute') return null;
  return { value: numberOf(hours) * 60 + numberOf(minutes), unit: 'minute' };
}

/** A work duration: its minutes from 0 to 100 000, rounded to 2 decimals (Duration.cs), the minute by default; never in days. */
export function workMinutes(text: string, units: Units, bare: TimeUnit = 'minute'): number | 'empty' | null {
  const read = durationOf(text, units, bare);
  if (read === 'empty' || read === null || read.unit === 'day') return read === 'empty' ? 'empty' : null;
  const minutes = Math.round((read.unit === 'hour' ? read.value * 60 : read.value) * 100) / 100;
  return minutes <= DELAY_MAX ? minutes : null;
}

/** A delay: its value and its unit, the hour by default; null out of the format. */
export function leadTime(text: string, units: Units, bare: TimeUnit = 'hour'): Delay | 'empty' | null {
  const read = durationOf(text, units, bare);
  if (read === 'empty' || read === null) return read;
  return read.value <= DELAY_MAX ? read : null;
}

/** The unit an alias names at its end, between parentheses of either width (rule A1): `１回あたり時間（ｈ）` the hour; null for none or a unit unknown. */
export function aliasUnit(alias: string, units: Units): TimeUnit | null {
  const found = /\(\s*([^()]+?)\s*\)$/.exec(alias.normalize('NFKC').trim());
  return found?.[1] === undefined ? null : units.get(unitFold(found[1])) ?? null;
}

/** The keys of the aliases of the columns of durations, by role. */
const ALIAS_KEYS: Partial<Record<Role, string>> = { work: 'work', workMin: 'work_min', workMax: 'work_max', time: 'time' };

/**
 * The unit of a column of durations read by an alias (rule A1): the first alias of its role, in the languages read, that
 * its header writes, folded, and that names a unit at its end; null otherwise.
 */
export function headerUnit(header: string, role: Role, languages: readonly string[], units: Units, data: Extract = extract): TimeUnit | null {
  const key = ALIAS_KEYS[role];
  const folded = foldHeader(header);
  if (key === undefined || folded === '') return null;
  const alias = languages.flatMap((language) => elementsOf(languageValue(language, `locale.headers.${key}`, data))).find((text) => foldHeader(text) === folded);
  return alias === undefined ? null : aliasUnit(alias, units);
}

/** The column of the waiting time (`locale.headers.wait` of the languages read) on a header row, among the columns no role reads; -1 when none. */
export function waitColumn(header: readonly string[], used: ReadonlySet<number>, languages: readonly string[], data: Extract = extract): number {
  const words = new Set(languages.flatMap((language) => elementsOf(languageValue(language, 'locale.headers.wait', data))).map(foldHeader));
  return header.findIndex((cell, column) => !used.has(column) && words.has(foldHeader(cell)));
}
