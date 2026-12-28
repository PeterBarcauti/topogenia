// sheetNotesDraft.ts
// The review of a sheet proposed from the notes of its step, pure (3.6, lot 6 bis, ADR 143): the sections the reply proposes and those taken at first, the content saved (the sections taken merged into the content the host read, its rules and its notes as read, the notes removed only when asked), nothing that would change, the bounds of the duration out of order.

import type { Schema } from '../../../api/client.ts';
import { bodyOf, boundOutOfOrder, draftOf, numberOf, type SheetDraft } from '../../sheet/model/draft.ts';
import { withIdentifiers } from '../../sheet/model/procedure.ts';

type SheetNotes = Schema<'AssistantSheetNotesView'>;
type SaveSheetBody = Schema<'SaveSheetBody'>;

/** A line of the review: the duration and its two bounds form one, the procedure is taken as a block, the sheet writing it whole. */
export type NotesSection = 'actor' | 'purpose' | 'tools' | 'frequency' | 'duration' | 'lead_time' | 'procedure';

/** The sections in the order of the form of the sheet. */
const SECTIONS: readonly NotesSection[] = ['actor', 'purpose', 'tools', 'frequency', 'duration', 'lead_time', 'procedure'];

/** The review as the person leaves it: the values proposed as corrected, the sections taken, whether the notes leave the sheet. */
export interface NotesReview {
  readonly values: SheetDraft;
  readonly taken: readonly NotesSection[];
  readonly removeNotes: boolean;
}

/** The fields of the form a section writes, taken from the values of the review. */
const FIELDS: Readonly<Record<NotesSection, (values: SheetDraft) => Partial<SheetDraft>>> = {
  actor: ({ actor }) => ({ actor }), purpose: ({ purpose }) => ({ purpose }), tools: ({ tools }) => ({ tools }), frequency: ({ frequency }) => ({ frequency }),
  duration: ({ duration, durationMin, durationMax }) => ({ duration, durationMin, durationMax }),
  lead_time: ({ leadTime, leadTimeUnit }) => ({ leadTime, leadTimeUnit }), procedure: ({ procedure }) => ({ procedure }),
};

/** Whether a section holds a value in a draft: a text not blank, a code, a number, a line of the procedure with its text. */
function holds(draft: SheetDraft, section: NotesSection): boolean {
  switch (section) {
    case 'actor': case 'purpose': case 'tools':
      return draft[section].trim() !== '';
    case 'frequency':
      return draft.frequency !== null;
    case 'duration':
      return [draft.duration, draft.durationMin, draft.durationMax].some((typed) => numberOf(typed) !== null);
    case 'lead_time':
      return numberOf(draft.leadTime) !== null;
    case 'procedure':
      return draft.procedure.some((line) => line.text.trim() !== '');
  }
}

/** The sections proposed, as a draft of the form: the notes and the rules are not the reply's. */
const proposedDraft = (notes: SheetNotes): SheetDraft => draftOf({ ...notes.proposed, free_text: null, rule_ids: [] });

/** The sections the reply proposes, in the order of the sheet: one line each. */
export function proposedSections(notes: SheetNotes): NotesSection[] {
  const proposed = proposedDraft(notes);
  return SECTIONS.filter((section) => holds(proposed, section));
}

/** Whether the sheet the host read holds the section: filled, it is replaced only once the person ticks it. */
function filledSection(notes: SheetNotes, section: NotesSection): boolean {
  return holds(draftOf(notes.current), section);
}

/** The review as it opens: the values proposed, each section the sheet has empty taken, a filled one left, the notes kept. */
export function reviewOf(notes: SheetNotes): NotesReview {
  return { values: proposedDraft(notes), taken: proposedSections(notes).filter((section) => !filledSection(notes, section)), removeNotes: false };
}

/**
 * The content read by the host with the sections taken in it; a section taken and emptied by the person changes nothing,
 * as a comment kept empty is not saved. The duration taken replaces the whole triplet: a range proposed without its
 * duration mixed with the duration of the sheet would leave it out of order, with no field to empty it. A line of the
 * procedure written again keeps the identifier of its operation, and so its translations.
 */
function mergedDraft(notes: SheetNotes, review: NotesReview): SheetDraft {
  let draft = draftOf(notes.current);
  for (const section of review.taken) if (holds(review.values, section)) draft = { ...draft, ...FIELDS[section](review.values) };
  return { ...draft, procedure: withIdentifiers(draft.procedure, notes.current.procedure) };
}

/**
 * What « Appliquer à la fiche » saves, the sheet being saved whole: the sections merged as the form sends them, the rules
 * cited as read, and the notes as the host read them, never trimmed (a byte order mark at an edge, which the host keeps,
 * stays), or none when the person removes them in the same save.
 */
export function savedBody(notes: SheetNotes, review: NotesReview): SaveSheetBody {
  return { ...bodyOf(mergedDraft(notes, review)), free_text: review.removeNotes ? null : notes.current.free_text ?? null };
}

/** Nothing would change: the content saved is the one the host read. */
export function changesNothing(notes: SheetNotes, review: NotesReview): boolean {
  const read = savedBody(notes, { ...review, taken: [], removeNotes: false });
  return JSON.stringify(savedBody(notes, review)) === JSON.stringify(read);
}

/** The content saved would not hold shortest ≤ duration ≤ longest: the host would refuse the whole save, as the form says. */
export function outOfOrder(notes: SheetNotes, review: NotesReview): boolean {
  return boundOutOfOrder(mergedDraft(notes, review)) !== null;
}
