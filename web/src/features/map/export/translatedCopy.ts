// translatedCopy.ts
// The copy of a map in the language shown, for an export that writes one language (the BPMN 2.0 diagram; lot 13, 13.28): the name and the description of its project, the texts of its sheets, the names of its documents and of its tools, its pain points and its notes turned towards that language where they are translated, else left as they were written; its lanes, its steps and its flows are left to the diagram, which says those not translated. Pure: no request, no store.

import { listed } from '../../../shared/i18n/assembly.ts';
import type { Translate } from '../../../shared/i18n/i18n.ts';
import type { PmapDocument, PmapDocumentEntry, PmapMap, PmapNote, PmapSheet, PmapTranslations, PmapUse } from '../../../shared/pmap.ts';
import { toolInLanguage, toolNamesOf, toolsInLanguage, writtenText, type ToolNames } from './translatedTexts.ts';

/** What turns the texts of one copy: the language of its file, the one shown, the names of its tools, the texts that join a list. */
interface Turn {
  readonly file: string | undefined;
  readonly shown: string;
  readonly names: ToolNames;
  readonly t: Translate;
}

/** A text of the copy in the language shown, as an object to spread: nothing for a text the copy does not carry. */
function turned<Key extends string>(key: Key, text: string | undefined, translations: PmapTranslations | undefined, turn: Turn): Partial<Record<Key, string>> {
  if (text === undefined) return {};
  return { [key]: writtenText(text, translations, turn.file, turn.shown).text } as Record<Key, string>;
}

const documentIn = (entry: PmapDocumentEntry, turn: Turn): PmapDocumentEntry => ({ ...entry, ...turned('name', entry.name, entry.translations, turn) });

const useIn = (use: PmapUse, turn: Turn): PmapUse => ({
  ...use, ...turned('pain_point', use.pain_point, use.pain_point_translations, turn), ...turned('action', use.action, use.action_translations, turn),
});

/** A sheet in the language shown: its texts, its tools cut and named, its tasks, its documents and its pain points. */
function sheetIn(sheet: PmapSheet, turn: Turn): PmapSheet {
  const tools = toolsInLanguage(sheet.tools, turn.names, turn.shown);
  return {
    ...sheet,
    ...turned('actor', sheet.actor, sheet.actor_translations, turn), ...turned('purpose', sheet.purpose, sheet.purpose_translations, turn),
    ...turned('free_text', sheet.free_text, sheet.free_text_translations, turn),
    ...(tools.length === 0 ? {} : { tools: listed(tools, turn.t) }),
    ...(sheet.procedure === undefined ? {} : { procedure: sheet.procedure.map((task) => ({
      ...task, ...turned('text', task.text, task.translations, turn), ...(task.tool === undefined ? {} : { tool: toolInLanguage(task.tool, turn.names, turn.shown) }),
    })) }),
    ...(sheet.inputs === undefined ? {} : { inputs: sheet.inputs.map((entry) => documentIn(entry, turn)) }),
    ...(sheet.outputs === undefined ? {} : { outputs: sheet.outputs.map((entry) => documentIn(entry, turn)) }),
    ...(sheet.uses === undefined ? {} : { uses: sheet.uses.map((use) => useIn(use, turn)) }),
  };
}

const notesIn = (notes: readonly PmapNote[], turn: Turn): PmapNote[] => notes.map((note) => ({ ...note, ...turned('text', note.text, note.translations, turn) }));

/** A map of the copy in the language shown, and the maps below it. */
function mapIn(map: PmapMap, turn: Turn): PmapMap {
  return {
    ...map,
    ...(map.steps === undefined ? {} : { steps: map.steps.map((step) => ({
      ...step, ...(step.sheet === undefined ? {} : { sheet: sheetIn(step.sheet, turn) }), ...(step.sub_map === undefined ? {} : { sub_map: mapIn(step.sub_map, turn) }),
      ...(step.notes === undefined ? {} : { notes: notesIn(step.notes, turn) }),
    })) }),
    ...(map.flows === undefined ? {} : { flows: map.flows.map((flow) => (flow.notes === undefined ? flow : { ...flow, notes: notesIn(flow.notes, turn) })) }),
    ...(map.notes === undefined ? {} : { notes: notesIn(map.notes, turn) }),
  };
}

/** The copy with its contents in the language shown, the name and the description of its project too. */
export function copyInLanguage(copy: PmapDocument, shown: string, t: Translate): PmapDocument {
  const { project } = copy;
  const turn: Turn = { file: project.language, shown, names: toolNamesOf(project.tool_translations), t };
  const named = { ...turned('name', project.name, project.translations, turn), ...turned('description', project.description, project.description_translations, turn) };
  return { ...copy, project: { ...project, ...named }, map: mapIn(copy.map, turn) };
}
