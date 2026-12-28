// sheetBlocks.ts
// A sheet of the copy of the project as blocks of text for the PDF, in the sections and the order of the read view: the state, the filled facts, the inputs used, the procedure numbered, the outputs, the tools, the rules applied by their numbers (lot 4), the free text; each text of the team in the language shown of the process when it is translated, else as it was written (lot 13); never the location of a document (ADR 113).

import type { TFunction } from 'i18next';
import type { Schema } from '../../../../api/client.ts';
import { facts, listed } from '../../../../shared/i18n/assembly.ts';
import type { PmapSheet, PmapTranslations } from '../../../../shared/pmap.ts';
import { durationText, leadTimeText } from '../../../sheet/model/durationText.ts';
import { languageOfText, toolInLanguage, toolNamesOf, toolsInLanguage, writtenText, type ToolNames } from '../translatedTexts.ts';

type SheetContent = Schema<'SheetContent'>;

/** What a block is: a section title, the state under a title, a fact with its name, an item of a list, a free text. */
export type BlockKind = 'heading' | 'note' | 'fact' | 'item' | 'text';

/** A block of text of a sheet: the name of a fact, the number or mark of an item, the muted detail under it. */
export interface Block {
  readonly kind: BlockKind;
  readonly text: string;
  readonly label?: string;
  readonly number?: string;
  readonly detail?: string;
  /** The language its text was written in when it is not that of the sheet (a rule of the annex, a text translated); none for a text of the interface or of the sheet. */
  readonly language?: string;
  /** The language of its detail when it is not that of its text (a tool translated). */
  readonly detailLanguage?: string;
}

/** The state of a sheet as its map shows it; a sheet never filled has none to say. */
export type SheetState = Schema<'SheetStatus'> | null;

/** A sheet to write: its content from the copy, its state, and the name of a document of the map by its identifier; what its texts are translated by. */
export interface SheetInput {
  readonly sheet: PmapSheet;
  readonly status: SheetState;
  readonly documentName: (id: string) => string | undefined;
  /** The translations of the name of a document of the map, by its identifier. */
  readonly documentTranslations?: (id: string) => PmapTranslations | undefined;
  /** The language of the file, and the names of tools of its project. */
  readonly file?: string | undefined;
  readonly tools?: ToolNames;
  /** The language the process is shown in, and the one of the step; without them, each text as it was written. */
  readonly languages?: { readonly shown: string; readonly own: string };
}

/** How the texts of a sheet are written: each in the language shown or as it was written, its language said when it is not that of the sheet. */
interface SheetWriter {
  readonly text: (text: string | undefined, translations: PmapTranslations | undefined) => Pick<Block, 'text' | 'language'>;
  readonly tool: (tool: string | undefined) => string;
  /** The tools cited, and the language of one translated. */
  readonly tools: (text: string | undefined) => { readonly names: readonly string[]; readonly language?: string };
}

function writerOf({ languages, file, tools = toolNamesOf(undefined) }: SheetInput): SheetWriter {
  if (languages === undefined) return { text: (text) => ({ text: filled(text) }), tool: filled, tools: (text) => ({ names: toolsInLanguage(text, tools, '') }) };
  const { shown, own } = languages;
  return {
    text: (text, translations) => {
      const written = writtenText(filled(text), filled(text) === '' ? undefined : translations, languageOfText(translations, file, own), shown);
      return { text: written.text.trim(), ...(written.language === undefined || written.language === own ? {} : { language: written.language }) };
    },
    tool: (tool) => toolInLanguage(tool ?? '', tools, shown),
    tools: (text) => {
      const names = toolsInLanguage(text, tools, shown);
      const translated = names.some((name, index) => name !== toolsInLanguage(text, toolNamesOf(undefined), shown)[index]);
      return { names, ...(translated && shown !== own ? { language: shown } : {}) };
    },
  };
}

const BULLET = '•';

/** The content of a sheet of the copy as the read view gets it from the host, so that the texts of the facts are those of the sheet. */
function contentOf(sheet: PmapSheet): SheetContent {
  return {
    actor: sheet.actor ?? null, purpose: sheet.purpose ?? null, tools: sheet.tools ?? null, frequency: sheet.frequency ?? null,
    duration_minutes: sheet.duration_minutes ?? null, duration_min_minutes: sheet.duration_min_minutes ?? null, duration_max_minutes: sheet.duration_max_minutes ?? null,
    lead_time: sheet.lead_time ?? null, procedure: [], free_text: sheet.free_text ?? null,
  };
}

const filled = (text: string | null | undefined): string => (text ?? '').trim();

/** The facts filled, each under its name (the fields of the read view); nothing for an empty one. */
function factBlocks(sheet: PmapSheet, writer: SheetWriter, t: TFunction, language: string): Block[] {
  const content = contentOf(sheet);
  const texts: readonly (readonly [string, Pick<Block, 'text' | 'language'>])[] = [
    ['actor', writer.text(sheet.actor, sheet.actor_translations)],
    ['purpose', writer.text(sheet.purpose, sheet.purpose_translations)],
    ['frequency', { text: sheet.frequency === undefined ? '' : t(`map.frequencies.${sheet.frequency}`) }],
    ['duration', { text: durationText(content, t, language) ?? '' }],
    ['lead_time', { text: leadTimeText(content, t, language) ?? '' }],
  ];
  return texts.flatMap(([name, written]) => (written.text === '' ? [] : [{ kind: 'fact' as const, label: t(`sheet.${name}`), ...written }]));
}

/** The documents the step uses (the outputs of other steps, named by the map, with the code of their pain point), then its inputs from outside; no location. */
function inputBlocks(input: SheetInput, writer: SheetWriter, t: TFunction): Block[] {
  const used = (input.sheet.uses ?? []).flatMap((use) => {
    const name = writer.text(input.documentName(use.document), input.documentTranslations?.(use.document));
    const code = filled(use.pain_point_code);
    return name.text === '' ? [] : [{ kind: 'item' as const, number: BULLET, ...name, ...(code === '' ? {} : { detail: t('sheet.pain_point.title_code', { code }) }) }];
  });
  return [...used, ...documentBlocks(input.sheet.inputs, writer)];
}

/** The documents of a sheet by their names, one an item; one without a name is left out. */
function documentBlocks(documents: PmapSheet['inputs'], writer: SheetWriter): Block[] {
  return (documents ?? []).filter((document) => filled(document.name) !== '').map((document) => ({ kind: 'item' as const, number: BULLET, ...writer.text(document.name, document.translations) }));
}

/** The procedure numbered, the tool and the nature after each task; a task with nothing in it is left out. */
function procedureBlocks(sheet: PmapSheet, writer: SheetWriter, t: TFunction): Block[] {
  const tasks = (sheet.procedure ?? []).map((task) => {
    const written = writer.text(task.text, task.translations);
    const { names, language } = writer.tools(task.tool);
    const detail = facts([writer.tool(task.tool), task.nature === undefined ? '' : t(`sheet.natures.${task.nature}`)].filter((part) => part !== ''), t);
    return { written, detail, ...(names.length === 0 || language === undefined ? {} : { detailLanguage: language }) };
  }).filter((task) => task.written.text !== '' || task.detail !== '');
  return tasks.map(({ written, detail, ...told }, index) => ({ kind: 'item' as const, number: `${String(index + 1)}.`, ...written, ...(detail === '' ? {} : { detail, ...told }) }));
}

const section = (title: string, blocks: readonly Block[]): Block[] => (blocks.length === 0 ? [] : [{ kind: 'heading', text: title }, ...blocks]);

/**
 * The blocks of a sheet in the order of the read view (facts, inputs used, procedure, outputs, tools, rules, free text), each section
 * under its title, the state first when the map shows one; nothing at all for a sheet with nothing in it (no page for it).
 * Each text of the team in the language shown when it is translated, else as it was written; never the location of a document, nor the owner or the action of a pain point (cited by
 * its code, which the action plan explains).
 */
export function sheetBlocks(input: SheetInput, t: TFunction, language: string): Block[] {
  const { sheet, status } = input;
  const writer = writerOf(input);
  const tools = writer.tools(sheet.tools);
  const free = writer.text(sheet.free_text, sheet.free_text_translations);
  // The numbers as the sheet cites them, in its order: a sheet that cites only a rule is written (lot 4).
  const rules = sheet.rules ?? [];
  const body: Block[] = [
    ...section(t('sheet.facts'), factBlocks(sheet, writer, t, language)),
    ...section(t('sheet.inputs'), inputBlocks(input, writer, t)),
    ...section(t('sheet.procedure'), procedureBlocks(sheet, writer, t)),
    ...section(t('sheet.outputs'), documentBlocks(sheet.outputs, writer)),
    ...(tools.names.length === 0 ? [] : [{ kind: 'fact' as const, label: t('sheet.tools'), text: listed(tools.names, t), ...(tools.language === undefined ? {} : { language: tools.language }) }]),
    ...(rules.length === 0 ? [] : [{ kind: 'fact' as const, label: t('sheet.rules'), text: rules.join(', ') }]),
    ...section(t('sheet.free_title'), free.text === '' ? [] : [{ kind: 'text' as const, ...free }]),
  ];
  if (body.length === 0) return [];
  const shown = status === 'draft' || status === 'validated' || status === 'needs_review';
  return shown ? [{ kind: 'note', text: t('project_pdf.sheet_state', { state: t(`map.sheet_states.${status}`) }) }, ...body] : body;
}
