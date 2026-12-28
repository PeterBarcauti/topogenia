// draft.ts
// The sheet as it is typed: the draft read from its content, what is sent of it, the mode at the loading, the summary the map shows, the tools offered (annex B 4).

import type { Schema } from '../../../api/client.ts';

type SheetContent = Schema<'SheetContent'>;
type SaveSheetBody = Schema<'SaveSheetBody'>;
type SheetFieldBody = Schema<'SheetFieldBody'>;

export type FrequencyCode = NonNullable<Schema<'Frequency'>>;
export type Nature = NonNullable<Schema<'OperationNature'>>;
export type LeadTimeUnit = Schema<'LeadTimeUnit'>;

/** The frequencies in the order of their list (B-4-26), « À chaque dossier » last (spec 14.2, S5). */
export const FREQUENCIES: readonly FrequencyCode[] = ['daily', 'weekly', 'monthly', 'month_end_close', 'quarterly', 'yearly', 'occasional', 'per_case'];

/** The units of a lead time (spec 14.2, S3): minutes, hours, working days. */
export const LEAD_TIME_UNITS: readonly LeadTimeUnit[] = ['minute', 'hour', 'day'];

/** The natures of an operation in the order of their list (B-4-32). */
export const NATURES: readonly Nature[] = ['extract', 'copy_paste', 're_enter', 'format', 'calculate', 'check', 'chase', 'file', 'send', 'wait'];

/**
 * A line of the procedure as typed; an empty tool is none. Its identifier is the one the host gave the operation, none for
 * a line it never saw: sent back with the line, it keeps its translations wherever it goes (3.6, lot 13, task 13.25).
 */
export interface ProcedureLine {
  readonly id?: string | null | undefined;
  readonly text: string;
  readonly tool: string;
  readonly nature: Nature | null;
}

/**
 * The sheet as typed: the texts of its fields, the duration, its shortest and longest (Makigami M5) and the lead time as
 * written in their fields with the unit of the lead time (spec 14.2, S3), the procedure and the free text.
 */
export interface SheetDraft {
  readonly actor: string;
  readonly purpose: string;
  readonly tools: string;
  readonly frequency: FrequencyCode | null;
  readonly duration: string;
  readonly durationMin: string;
  readonly durationMax: string;
  readonly leadTime: string;
  readonly leadTimeUnit: LeadTimeUnit;
  readonly procedure: readonly ProcedureLine[];
  readonly freeText: string;
  /** The numbers of the rules the step applies, as typed and in the order chosen (lot 4): never trimmed nor corrected. */
  readonly rules: readonly string[];
}

export const EMPTY_DRAFT: SheetDraft = {
  actor: '', purpose: '', tools: '', frequency: null, duration: '', durationMin: '', durationMax: '', leadTime: '', leadTimeUnit: 'hour',
  procedure: [], freeText: '', rules: [],
};

/** A number of the content as its field shows it: empty when there is none. */
const shown = (value: number | null | undefined): string => (value == null ? '' : String(value));

export function draftOf(content: SheetContent): SheetDraft {
  return {
    actor: content.actor ?? '', purpose: content.purpose ?? '', tools: content.tools ?? '', frequency: content.frequency ?? null,
    duration: shown(content.duration_minutes), durationMin: shown(content.duration_min_minutes), durationMax: shown(content.duration_max_minutes),
    leadTime: content.lead_time == null ? '' : String(content.lead_time.value), leadTimeUnit: content.lead_time?.unit ?? 'hour',
    procedure: content.procedure.map((task) => ({ ...(task.id == null ? {} : { id: task.id }), text: task.text, tool: task.tool ?? '', nature: task.nature ?? null })),
    freeText: content.free_text ?? '', rules: content.rule_ids ?? [],
  };
}

/** A number typed in a field, null when the field is empty or holds no number. */
export function numberOf(text: string): number | null {
  if (text.trim() === '') return null;
  const value = Number(text);
  return Number.isNaN(value) ? null : value;
}

/**
 * What is sent (B-4-47 to B-4-49): the texts trimmed, the empty fields and the operations without text left out, an empty
 * free text as null; always the whole list of the rules, empty when none, the sheet being saved whole (contract A, 5.1);
 * each operation with its identifier, null for a new one.
 */
export function bodyOf(draft: SheetDraft): SaveSheetBody {
  const fields: Record<string, SheetFieldBody> = {};
  for (const [key, text] of [['actor', draft.actor], ['purpose', draft.purpose], ['tools', draft.tools]] as const) {
    if (text.trim() !== '') fields[key] = { value: text.trim(), number: null };
  }
  if (draft.frequency !== null) fields.frequency = { value: draft.frequency, number: null };
  for (const [key, typed] of [['duration_minutes', draft.duration], ['duration_min_minutes', draft.durationMin], ['duration_max_minutes', draft.durationMax]] as const) {
    const minutes = numberOf(typed);
    if (minutes !== null) fields[key] = { value: null, number: minutes };
  }
  // The lead time with its unit, both or none (spec 14.2, S3).
  const lead = numberOf(draft.leadTime);
  if (lead !== null) fields.lead_time = { value: draft.leadTimeUnit, number: lead };
  const procedure = draft.procedure.filter((line) => line.text.trim() !== '')
    .map((line) => ({ id: line.id ?? null, text: line.text.trim(), tool: line.tool.trim() === '' ? null : line.tool.trim(), nature: line.nature }));
  return { fields, procedure, free_text: draft.freeText.trim() === '' ? null : draft.freeText.trim(), rules: [...draft.rules] };
}

/**
 * The bound of the duration typed out of order, as the host refuses it (Makigami M5): the shortest when it passes the
 * duration, the longest when it is under the duration or under the shortest; null when in order or not typed.
 */
export function boundOutOfOrder(draft: SheetDraft): 'min' | 'max' | null {
  const [min, duration, max] = [numberOf(draft.durationMin), numberOf(draft.duration), numberOf(draft.durationMax)];
  if (min !== null && duration !== null && min > duration) return 'min';
  if (max !== null && ((duration !== null && duration > max) || (min !== null && min > max))) return 'max';
  return null;
}

/**
 * The draft whose bounds of the duration are in order, to be sent while one is not: every value typed that is in order is
 * kept, the duration first; a faulty bound is replaced by the one the host accepted last when that one is in order with
 * the values kept, left out otherwise. A valid value typed is never replaced by an old one (second reading, B).
 */
export function inOrderDraft(draft: SheetDraft, accepted: SheetContent | undefined): SheetDraft {
  const duration = numberOf(draft.duration);
  const fits = (side: 'min' | 'max', value: number | null, other: number | null) => value === null
    || ([duration, other].every((bound) => bound === null || (side === 'min' ? value <= bound : value >= bound)));
  const pick = (side: 'min' | 'max', typed: string, other: number | null) => {
    if (fits(side, numberOf(typed), other)) return typed;
    const kept = accepted?.[side === 'min' ? 'duration_min_minutes' : 'duration_max_minutes'] ?? null;
    return kept !== null && fits(side, kept, other) ? String(kept) : '';
  };
  const durationMin = pick('min', draft.durationMin, null);
  return { ...draft, durationMin, durationMax: pick('max', draft.durationMax, numberOf(durationMin)) };
}

/** The free text is the only content of the sheet: the panel opens on it (B-4-19); a rule cited is a content of the form. */
export function onlyFreeText(content: SheetContent): boolean {
  const fields = [content.actor, content.purpose, content.tools, content.frequency, content.duration_minutes, content.duration_min_minutes ?? null,
    content.duration_max_minutes ?? null, content.lead_time ?? null];
  return (content.free_text ?? '') !== '' && fields.every((field) => field === null) && content.procedure.length === 0 && (content.rule_ids ?? []).length === 0;
}

/** The summary the step shows on the map, from the sheet read: its gauge, its frequency, its duration, its lead time (B-4-50, spec 14.2). */
export function summaryOf(view: Schema<'SheetView'>): Schema<'SheetSummary'> {
  return {
    status: view.status, completeness: view.completeness, can_fill: view.permissions.fill, frequency: view.content.frequency ?? null,
    duration_minutes: view.content.duration_minutes, lead_time: view.content.lead_time ?? null,
  };
}

/**
 * What separates two tools or two rule numbers, the seven separators of the core (3.6, lot 13, task 13.13): the comma, the
 * semicolon and the line break, and those an input method of the conversion family types (decision 152, point 9), U+3001
 * IDEOGRAPHIC COMMA, U+FF0C FULLWIDTH COMMA, U+FF1B FULLWIDTH SEMICOLON and U+FF64 HALFWIDTH IDEOGRAPHIC COMMA. Never a
 * slash, which a name of tool may hold, nor U+30FB KATAKANA MIDDLE DOT nor U+FF65 HALFWIDTH KATAKANA MIDDLE DOT, which
 * tie the parts of one name.
 */
export const SEPARATORS = /[,;\r\n\u3001\uFF0C\uFF1B\uFF64]/;

/** The tools cited in a text, saved or typed, cut as the core cuts it ({@link SEPARATORS}; B-4-24). */
export function citedTools(text: string): string[] {
  return text.split(SEPARATORS).map((tool) => tool.trim()).filter((tool) => tool !== '');
}

/** The suggested tools the field does not cite yet, whatever their case (B-4-24). */
export function offeredTools(suggestions: readonly string[], tools: string): string[] {
  const cited = new Set(citedTools(tools).map((tool) => tool.toLowerCase()));
  return suggestions.filter((tool) => !cited.has(tool.toLowerCase()));
}
