// translated.ts
// The sheet read in the language the maps of its project are shown in (3.6, lot 13, task 13.25), pure: each text in its translation or as it was written, the text of it the person may correct with the route and the version of the host, the tools one by one beside their name of origin.

import type { Schema } from '../../../api/client.ts';
import { isShownElsewhere, shownText, type ShownText } from '../../../shared/i18n/shownText.ts';
import { citedTools } from './draft.ts';

type SheetView = Schema<'SheetView'>;
type TextTranslation = Schema<'TextTranslationView'>;

/** A text of a sheet the host takes a translation of: its type, its identifier and its field, as the route names them. */
export interface TextTarget {
  readonly type: 'sheet' | 'operation' | 'document' | 'pain_point' | 'tool';
  readonly id: string;
  readonly field: 'actor' | 'purpose' | 'free_text' | 'text' | 'name' | 'description' | 'action';
}

/** A text as the sheet shows it, and what is corrected of it: nothing where the person may not, or where the host takes no translation. */
export interface SheetText {
  readonly shown: ShownText;
  readonly target: TextTarget | null;
}

/** A tool as its pill shows it: its name of origin gives its tint, so that a tool keeps its colour in every language. */
export interface SheetTool extends SheetText {
  readonly name: string;
}

/** What is read of a target in a sheet: the text as entered, its translations by language, the version of what bears it. */
export interface TargetReading {
  readonly original: string;
  readonly source: string;
  readonly translations: Readonly<Record<string, TextTranslation>>;
  readonly version: number;
}

/** The longest translation the host takes of each text (the core, `TranslationRules.MaxLength`). */
const LONGEST: Readonly<Record<string, number>> = {
  'sheet/actor': 6000, 'sheet/purpose': 6000, 'sheet/free_text': 30000, 'operation/text': 1500, 'document/name': 300, 'pain_point/description': 3000,
  'pain_point/action': 750, 'tool/name': 300,
};

export const longestOf = ({ type, field }: TextTarget): number => LONGEST[`${type}/${field}`] ?? 300;

const translationsBy = (view: SheetView, of: (translation: Schema<'SheetTranslationView'>) => TextTranslation | null | undefined): Record<string, TextTranslation> =>
  Object.fromEntries(Object.entries(view.translations ?? {}).flatMap(([language, translation]) => {
    const found = of(translation);
    return found == null ? [] : [[language, found] as const];
  }));

const documentsOf = (view: SheetView): Schema<'Document'>[] => [...view.inputs.map((input) => input.document), ...view.outputs.map((output) => output.document)];
const painPointsOf = (view: SheetView): Schema<'PainPoint'>[] => [...view.pain_points, ...view.step_pain_points];
const written = (text: string | null | undefined): text is string => text != null && text.trim() !== '';

/** A tool of the project by the name a sheet cites, whatever its case, as the core finds it. */
const toolNamed = (tools: readonly Schema<'SheetToolView'>[], name: string) => tools.find((tool) => tool.name.toLowerCase() === name.trim().toLowerCase());

function readingOf(original: string | null | undefined, source: string | null | undefined, translations: Readonly<Record<string, TextTranslation>> | undefined, version: number | null): TargetReading | null {
  return !written(original) || source == null || version === null ? null : { original, source, translations: translations ?? {}, version };
}

/**
 * What a sheet holds of a target; null when the text is gone, or emptied: the host takes no translation of an empty text.
 * A name of tool belongs to the project and is written in its language, `origin`; the one of the sheet without it.
 */
export function targetIn(view: SheetView, { type, id, field }: TextTarget, origin?: string): TargetReading | null {
  switch (type) {
    case 'sheet': {
      const name = field as 'actor' | 'purpose' | 'free_text';
      return view.sheet_id !== id ? null : readingOf(view.content[name], view.language, translationsBy(view, (translation) => translation[name]), view.version);
    }
    case 'operation': {
      const rank = view.content.procedure.findIndex((task) => task.id === id);
      return rank < 0 ? null : readingOf(view.content.procedure[rank]?.text, view.language, translationsBy(view, (translation) => translation.procedure[rank]?.text), view.version);
    }
    case 'document': {
      const document = documentsOf(view).find((candidate) => candidate.id === id);
      return document === undefined ? null : readingOf(document.name, document.source_language, view.document_translations?.[id], document.version);
    }
    case 'pain_point': {
      const point = painPointsOf(view).find((candidate) => candidate.id === id);
      const name = field === 'action' ? 'action' : 'description';
      return point === undefined ? null : readingOf(point[name], point.source_language, view.pain_point_translations?.[id]?.[name], point.version);
    }
    case 'tool': {
      const tool = (view.cited_tools ?? []).find((candidate) => candidate.id === id);
      return tool === undefined ? null : readingOf(tool.name, origin ?? view.language, tool.translations, tool.version);
    }
  }
}

/**
 * The tools of a text read in a language: the translation is the same text, each name replaced by its own, so that the
 * tools answer each other by their rank. A name left as it was is marked, unless the tool is known to be so called in that
 * language. A translation of another number of tools than its text is shown alone, each tool in the tint of its own name.
 */
export function shownTools(text: string | null | undefined, source: string | null | undefined, translation: Pick<TextTranslation, 'text'> | null | undefined, shown: string | null | undefined,
  tools: readonly Schema<'SheetToolView'>[] = []): { readonly name: string; readonly shown: ShownText }[] {
  const names = citedTools(text ?? '');
  if (!isShownElsewhere(source, shown)) return names.map((name) => ({ name, shown: shownText(name, source, null, shown) }));
  const read = citedTools(translation?.text ?? '');
  if (read.length > 0 && read.length !== names.length) return read.map((name) => ({ name, shown: { text: name, language: shown, fallback: false, stale: false } }));
  return names.map((name, rank) => {
    const own = toolNamed(tools, name)?.translations[shown];
    const given = read[rank];
    return { name, shown: shownText(name, source, given === undefined || (given === name && own === undefined) ? null : { text: given, stale: own?.stale ?? false }, shown) };
  });
}

/** The texts of a sheet in the language shown, none of them corrected where that language is the one they are written in. */
export interface SheetTexts {
  readonly field: (name: 'actor' | 'purpose' | 'free_text') => SheetText;
  /** The actor bears the name of the lane, whose translations it follows: the host refuses one of its own. */
  readonly followsLane: boolean;
  /** The sheet is shown out of the language it is written in. */
  readonly elsewhere: boolean;
  readonly operation: (rank: number) => SheetText;
  readonly operationTool: (rank: number) => SheetTool | null;
  readonly tools: () => readonly SheetTool[];
  readonly document: (document: Schema<'Document'>) => SheetText;
  readonly painPoint: (point: Schema<'PainPoint'>) => { readonly description: SheetText; readonly action: SheetText };
}

/**
 * The texts of the sheet read for a person: the language shown (none: every text as it was written), and the name of the
 * lane as it was entered. Who may translate the sheet corrects its texts, its operations, the documents its step declares
 * and the pain points its uses carry; the facilitator, who may translate a name of tool too, every document and pain
 * point (the rights of the host). The mark « to review » is for who may confirm the text it follows.
 *
 * The names of tools are written in the language of the project, `origin`: the core reads their translations in a sheet of
 * that language alone, so in another one they show as they are, and no translation is offered that the sheet would not show.
 */
export function sheetTexts(view: SheetView, shown: string | undefined, lane: string | undefined, origin?: string): SheetTexts {
  const elsewhere = isShownElsewhere(view.language, shown);
  const translation = elsewhere ? view.translations?.[shown] : undefined;
  const mayAll = view.can_translate_tools === true;
  const may = view.can_translate === true;
  const { content } = view;
  const followsLane = content.actor !== null && content.actor === lane;
  const toolLanguage = elsewhere ? origin ?? view.language : view.language;
  const mayTools = mayAll && elsewhere && !isShownElsewhere(toolLanguage, view.language);
  const text = (original: string, source: string | null | undefined, given: TextTranslation | null | undefined, target: TextTarget, allowed: boolean, told = allowed): SheetText => {
    const read = shownText(original, source, given, shown);
    return { shown: told ? read : { ...read, stale: false }, target: allowed && isShownElsewhere(source, shown) && targetIn(view, target) !== null ? target : null };
  };
  const toolText = ({ name, shown: read }: { readonly name: string; readonly shown: ShownText }, offered: boolean): SheetTool => {
    const id = toolNamed(view.cited_tools ?? [], name)?.id;
    return { name, shown: mayTools ? read : { ...read, stale: false }, target: offered && mayTools && id !== undefined ? { type: 'tool', id, field: 'name' } : null };
  };
  const named = citedTools(content.tools ?? '').map((name) => name.toLowerCase());
  const carried = new Set([...view.inputs.flatMap((input) => (input.use?.pain_point_id == null ? [] : [input.use.pain_point_id])), ...view.step_pain_points.map((point) => point.id)]);
  return {
    followsLane,
    elsewhere,
    field: (name) => text(content[name] ?? '', view.language, translation?.[name], { type: 'sheet', id: view.sheet_id ?? '', field: name }, may && !(name === 'actor' && followsLane), may),
    operation: (rank) => {
      const task = content.procedure[rank];
      return text(task?.text ?? '', view.language, translation?.procedure[rank]?.text, { type: 'operation', id: task?.id ?? '', field: 'text' }, may);
    },
    operationTool: (rank) => {
      const tool = content.procedure[rank]?.tool ?? null;
      if (tool === null) return null;
      // A tool the sheet lists is corrected there, once; one an operation alone cites, here.
      const given = translation?.procedure[rank]?.tool;
      return toolText({ name: tool, shown: shownText(tool, toolLanguage, given, shown) }, !named.includes(tool.trim().toLowerCase()));
    },
    tools: () => shownTools(content.tools, toolLanguage, translation?.tools, shown, view.cited_tools).map((tool) => toolText(tool, true)),
    document: (document) => text(document.name, document.source_language, shown === undefined ? null : view.document_translations?.[document.id]?.[shown],
      { type: 'document', id: document.id, field: 'name' }, mayAll || (may && document.step_id === view.step_id)),
    painPoint: (point) => {
      const allowed = mayAll || (may && carried.has(point.id));
      const given = shown === undefined ? undefined : view.pain_point_translations?.[point.id];
      return {
        description: text(point.description, point.source_language, given?.description[shown ?? ''], { type: 'pain_point', id: point.id, field: 'description' }, allowed),
        action: text(point.action ?? '', point.source_language, given?.action[shown ?? ''], { type: 'pain_point', id: point.id, field: 'action' }, allowed),
      };
    },
  };
}
