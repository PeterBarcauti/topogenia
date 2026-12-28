// readingOrder.ts
// The reading order of the workbook of the translations (lot 13, cadrage 6.2): the host lists the texts in order, each step followed by what belongs to it, and the comments of presentation apart; here each comment goes right after what it comments. A list cut by a scope may lack the label of a step or every text of it: the places are then read in the texts of the whole project.

import type { Schema } from '../../../api/client.ts';
import { rowOfComment, rowOfFlowComment, rowOfText, type TextsToTranslate, type WorkbookRow } from './workbookRows.ts';

type Text = Schema<'TranslatableText'>;

/** A step or a flow whose texts are being read: the texts after its label that bear its code and its context belong to it. */
interface Owner {
  readonly key: string;
  readonly step: boolean;
  readonly code: string;
  readonly context: string;
}

/** A flow with a text, by the places of the labels of its two steps, and the place of its last text. */
interface FlowPlace {
  readonly source: number;
  readonly target: number;
  readonly end: number;
}

/** Where each step and each flow ends among the texts of the project. */
interface Places {
  /** The place of the last text of a step (`step:id`) or of a flow (`flow:code`; the host refuses two flows between the same steps). */
  readonly ends: ReadonlyMap<string, number>;
  /** The place of the label of each step, by its code. */
  readonly labels: ReadonlyMap<string, number>;
  readonly lastStep: number;
  readonly flows: readonly FlowPlace[];
}

/** The sign between the codes of the two ends of a flow, as the host names it. */
const BETWEEN = ' > ';

const keyOf = (text: Text): string => `${text.type}:${text.id}:${text.field}`;

/** The owner of a text: itself for the label of a step or of a flow, the one before when the text belongs to it, a flow without a label for its first note; none for a text of the map or of the project. */
function ownerOf(text: Text, before: Owner | null): Owner | null {
  if (text.type === 'step' || text.type === 'flow') return { key: text.type === 'step' ? `step:${text.id}` : `flow:${text.code}`, step: text.type === 'step', code: text.code, context: text.context };
  if (text.type === 'sheet' || text.type === 'operation' || text.type === 'document') return before;
  if (text.type === 'pain_point') return before?.step === true && before.context === text.context ? before : null;
  if (text.type !== 'note') return null;
  if (before !== null && before.code === text.code && before.context === text.context) return before;
  return text.code.includes(BETWEEN) ? { key: `flow:${text.code}`, step: false, code: text.code, context: text.context } : null;
}

/** The places of the labels of the two steps of a flow, by its code; null when one is not known. */
function endsOf(code: string, labels: ReadonlyMap<string, number>): Pick<FlowPlace, 'source' | 'target'> | null {
  const [source, target] = code.split(BETWEEN).map((step) => labels.get(step));
  return source === undefined || target === undefined ? null : { source, target };
}

function placesOf(texts: readonly Text[]): Places {
  const ends = new Map<string, number>();
  const labels = new Map<string, number>();
  let [owner, lastStep]: [Owner | null, number] = [null, -1];
  texts.forEach((text, index) => {
    owner = ownerOf(text, owner);
    if (text.type === 'step') labels.set(text.code, index);
    if (owner === null) return;
    ends.set(owner.key, index);
    if (owner.step) lastStep = index;
  });
  const flows = [...ends].flatMap(([key, end]) => {
    const found = key.startsWith('flow:') ? endsOf(key.slice('flow:'.length), labels) : null;
    return found === null ? [] : [{ ...found, end }];
  });
  return { ends, labels, lastStep, flows };
}

/** The place of a flow without any text: after the last flow read before it, by the order of its source then of its target; after the steps without one. */
function placeOfSilentFlow(code: string, { labels, lastStep, flows }: Places): number | undefined {
  const flow = endsOf(code, labels);
  if (flow === null) return undefined;
  return flows.reduce((place, other) => {
    const before = other.source < flow.source || (other.source === flow.source && other.target < flow.target);
    return before ? Math.max(place, other.end) : place;
  }, lastStep);
}

/** Rows with their places, a row whose place is not known put after the one before it, the first one at the start given. */
function placed(rows: readonly (readonly [WorkbookRow, number | undefined])[], start: number): { row: WorkbookRow; place: number }[] {
  let last = start;
  return rows.map(([row, place]) => {
    last = place ?? last;
    return { row, place: last };
  });
}

/**
 * The rows of a list in the order they are read: the texts as the host orders them, the comment of a step after the last
 * text of that step, the one of a flow after the last text of that flow. The places come from the texts of the whole
 * project (`whole`, the list itself when nothing is left out); a text or a comment they do not hold, added since they
 * were read, follows the one before it.
 */
export function rowsInOrder(list: TextsToTranslate, whole: TextsToTranslate): WorkbookRow[] {
  const places = placesOf(whole.texts);
  const index = new Map(whole.texts.map((text, place) => [keyOf(text), place]));
  // Half a place after the last text of what they comment; with the same place, the comments of the steps come before those of the flows.
  const after = (place: number | undefined) => (place === undefined ? undefined : place + 0.5);
  const rows = [
    ...placed(list.texts.map((text) => [rowOfText(text), index.get(keyOf(text))]), -1),
    ...placed((list.comments ?? []).map((comment) => [rowOfComment(comment), after(places.ends.get(`step:${comment.step_id}`))]), Infinity),
    ...placed((list.flow_comments ?? []).map((comment) => [rowOfFlowComment(comment), after(places.ends.get(`flow:${comment.code}`) ?? placeOfSilentFlow(comment.code, places))]), Infinity),
  ];
  return rows.sort((one, other) => (one.place === other.place ? 0 : one.place - other.place)).map(({ row }) => row);
}
