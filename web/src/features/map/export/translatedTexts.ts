// translatedTexts.ts
// The texts an export writes in the language shown of the process (lot 13, 13.28): the translation when there is one, else the text as it was written with the language it is in, never an empty one; the tools of a sheet cut at the seven separators and named in that language; the lines of the action plan turned. Pure: no request, no store.

import type { Schema } from '../../../api/client.ts';
import type { PmapToolName, PmapTranslations } from '../../../shared/pmap.ts';

type ActionPlanView = Schema<'ActionPlanView'>;
type ActionPlanLine = Schema<'ActionPlanLine'>;

/** A text as an export writes it, and the language it is written in when it is known. */
export interface WrittenText {
  readonly text: string;
  readonly language: string | undefined;
}

/** A text in the language shown: as it was written in its own language, else its translation, else as it was written (a blank translation is none). */
export function writtenText(original: string, translations: PmapTranslations | undefined, source: string | undefined, shown: string): WrittenText {
  const translation = shown === source ? undefined : translations?.[shown];
  return translation === undefined || translation.trim() === '' ? { text: original, language: source } : { text: translation, language: shown };
}

/**
 * The language a text of the copy is written in, which the file does not say. The host turns each text towards the
 * language of the file, its own becoming a translation; one it could not turn stays in its own, held here to be the
 * language of its step, and has no translation in it.
 */
export function languageOfText(translations: PmapTranslations | undefined, file: string | undefined, own: string): string {
  return file === undefined || (own !== file && translations?.[own] === undefined) ? own : file;
}

/** The translations of the names of tools of a copy, by the name whatever its case. */
export type ToolNames = ReadonlyMap<string, PmapTranslations>;

const keyOf = (tool: string): string => tool.trim().toLowerCase();

/** The names of tools the project of a copy carries, ready to be found. */
export function toolNamesOf(tools: readonly PmapToolName[] | undefined): ToolNames {
  return new Map((tools ?? []).map((tool) => [keyOf(tool.name), tool.translations ?? {}] as const));
}

/**
 * What ends a tool in the text of a sheet, as the host cuts it: the comma, the semicolon, the line break, and U+3001,
 * U+FF0C, U+FF1B and U+FF64 an input method types; never a slash of any width, which a name may hold.
 */
const SEPARATORS = /[,;\r\n\u3001\uFF0C\uFF1B\uFF64]/;

/** A tool in the language shown: the name the project gives it there, else as the sheet cites it. */
export function toolInLanguage(tool: string, names: ToolNames, shown: string): string {
  return writtenText(tool.trim(), names.get(keyOf(tool)), undefined, shown).text;
}

/** The tools a sheet cites, in its order, each in the language shown. */
export function toolsInLanguage(text: string | undefined, names: ToolNames, shown: string): string[] {
  return (text ?? '').split(SEPARATORS).filter((tool) => tool.trim() !== '').map((tool) => toolInLanguage(tool, names, shown));
}

/** The texts of the translations of a field, without their marks: an export never writes how a translation was made. */
const textsOf = (translations: Readonly<Record<string, Schema<'TextTranslationView'>>> | undefined): PmapTranslations =>
  Object.fromEntries(Object.entries(translations ?? {}).map(([language, translation]) => [language, translation.text]));

/** The description and the action of a line of the plan in the language shown. */
function lineTexts(line: ActionPlanLine, shown: string): { readonly description: WrittenText; readonly action: WrittenText } {
  return {
    description: writtenText(line.description, textsOf(line.translations?.description), line.language ?? undefined, shown),
    // No action, no text to translate.
    action: (line.action ?? '').trim() === '' ? { text: line.action ?? '', language: line.language ?? undefined } : writtenText(line.action ?? '', textsOf(line.translations?.action), line.language ?? undefined, shown),
  };
}

/** The action plan with the description and the action of each line in the language shown; its owner, its codes and its numbers as they are. */
export function planInLanguage(plan: ActionPlanView, shown: string): ActionPlanView {
  return { ...plan, lines: plan.lines.map((line) => {
    const { description, action } = lineTexts(line, shown);
    return { ...line, description: description.text, action: line.action === null ? null : action.text };
  }) };
}

/** The languages the description and the action of a line are written in, read from the plan or from the plan turned. */
export function planLineLanguages(line: ActionPlanLine, shown: string): { readonly description: string | undefined; readonly action: string | undefined } {
  const { description, action } = lineTexts(line, shown);
  return { description: description.language, action: action.language };
}
