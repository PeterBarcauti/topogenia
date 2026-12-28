// languageData.ts
// ADR 134, 149: the extract of the languages read at once, without waiting for the texts of a language: a property of a language under locale, or a text the extract carries, by the short code of the language; a language without a file, or a key its file lacks, has none, and each property reads then the fallback written for it.

import extract from 'virtual:language-data';

/**
 * The texts of the interface the extract carries beside the section locale, by their keys in the language files: the
 * words that recognise a table (ADR 149, point 1): the headers of its columns, the actor label (a lane in the layers of
 * a language only), the words of the sheet of links and of the types, the names by default of its content.
 * web/scripts/languageExtract.ts reads this list as it is written here: a list of keys written as strings.
 */
export const EXTRACTED_TEXTS = [
  'raci.column_code', 'raci.column_step', 'export.type', 'raci.names.R', 'files.insert_lane', 'export.stream.lane', 'export.next', 'sheet.duration',
  'export.stream.work', 'sheet.duration_min', 'sheet.duration_max', 'sheet.lead_time', 'export.stream.lead', 'raci.names.A', 'raci.names.S', 'raci.names.C',
  'raci.names.I', 'sheet.actor', 'export.from', 'export.to', 'export.label', 'map.step_types.task', 'map.step_types.decision', 'map.step_types.parallel',
  'map.step_types.inclusive', 'map.step_types.wait', 'map.step_types.start', 'map.step_types.end', 'files.table.default_lane', 'files.table.default_project',
] as const;

/** A key of a text the extract carries. */
export type ExtractedText = (typeof EXTRACTED_TEXTS)[number];

/** The start of the keys of the section that holds the properties of a language, carried whole (ADR 134, point 2). */
const LOCALE = 'locale.';

/** The key of a language in the extract, the name of its file: its short code in lower case (`ja-JP` and `JA` read `ja`), as i18n.ts reads the language of the browser. */
export const languageKey = (language: string): string => language.toLowerCase().split('-')[0] ?? '';

/**
 * A value of the extract by its key in the language files (`locale.help`, or a text listed above), for a language of
 * the interface read by its short code. Null for a language without a file, or a key its file lacks: the reader of the
 * property gives then its own fallback (ADR 134, point 5), never the value of another language.
 */
export function languageValue(language: string, key: string, data: typeof extract = extract): string | null {
  if (!key.startsWith(LOCALE) && !(EXTRACTED_TEXTS as readonly string[]).includes(key)) throw new Error(`The extract of the languages does not carry ${key}.`);
  const code = languageKey(language);
  let node: unknown = Object.hasOwn(data, code) ? data[code] : undefined;
  for (const part of key.split('.')) node = typeof node === 'object' && node !== null && Object.hasOwn(node, part) ? (node as Record<string, unknown>)[part] : undefined;
  return typeof node === 'string' ? node : null;
}
