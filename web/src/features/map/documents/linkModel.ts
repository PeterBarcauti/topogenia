// linkModel.ts
// The gestures that link an image to a step, computed without React (3.7, lot A, decision D4, cadrage C10 and R10): the step a code or a number typed names, the image a paste or a drop brings alone, the steps of a cell that may take one, and what the menu of a thumbnail offers by the right to write and by the link of its image.

import type { Schema } from '../../../api/client.ts';
import { hasContent } from '../model/stepFacts.ts';
import type { StripItem } from './stripModel.ts';

type MapView = Schema<'MapView'>;
type StepView = Schema<'StepView'>;

/** The step a text names, or why none: no step at that code or number, or one without sheet (a start, an end, a gateway), which shows no image. */
export type StepNamed = { readonly step: StepView; readonly refusal?: undefined } | { readonly refusal: 'unknown' | 'without_content' | 'already' };

/** The number a code ends with (`VIS-E008`: 8); null without one. */
const numberOf = (code: string): number | null => {
  const digits = /(\d+)$/.exec(code)?.[1];
  return digits === undefined ? null : Number.parseInt(digits, 10);
};

/**
 * The step of the map a text typed names: by its whole code, whatever the case, or by its number alone (« 8 », « E008 »),
 * when one step only bears it; a code of another prefix names none. A choice of the list, « code label », is read by its code. Null for an empty text.
 * `taken` names the steps that already show the image the step is asked for: none of them is taken again.
 */
export function stepNamed(map: MapView, typed: string, taken: readonly string[] = []): StepNamed | null {
  const [word] = typed.trim().split(/\s+/);
  if (word === undefined || word === '') return null;
  const exact = map.steps.find((step) => step.code.toLowerCase() === word.toLowerCase());
  const number = /^[a-z]?0*(\d+)$/i.exec(word)?.[1];
  const numbered = number === undefined ? [] : map.steps.filter((step) => numberOf(step.code) === Number.parseInt(number, 10));
  const step = exact ?? (numbered.length === 1 ? numbered[0] : undefined);
  if (step === undefined) return { refusal: 'unknown' };
  if (!hasContent(step.type)) return { refusal: 'without_content' };
  return taken.includes(step.id) ? { refusal: 'already' } : { step };
}

/** The steps that may take an image, among the codes of a cell of the strip, from the top. */
export function stepsTaking(map: MapView, codes: readonly string[]): StepView[] {
  return codes.flatMap((code) => map.steps.filter((step) => step.code === code && hasContent(step.type)));
}

/** What a paste or a drop carries, as the browser gives it. */
export type Carried = Pick<DataTransfer, 'types' | 'files' | 'getData'>;

/** The files a paste or a drop carries, in their order. */
export const filesOf = (carried: Carried | null): File[] => (carried === null ? [] : Array.from(carried.files));

/**
 * The image a paste brings alone (cadrage R10): the first image among its files, only when the clipboard holds no text
 * beside it. A spreadsheet copies its cells as a text and as their picture: that paste is a text, not an image.
 */
export function imageAlone(carried: Carried | null): File | null {
  if (carried === null) return null;
  if (Array.from(carried.types).includes('text/plain') && carried.getData('text/plain').trim() !== '') return null;
  return filesOf(carried).find((file) => file.type.startsWith('image/')) ?? null;
}

/** A line of the menu of a thumbnail: what it does, and the document it links for `document`. */
export type ThumbChoice =
  | { readonly id: 'open' | 'move' | 'to_step' | 'also' | 'no_document' | 'detach' | 'remove' }
  | { readonly id: 'document'; readonly documentId: string; readonly name: string };

/**
 * What the menu of a thumbnail offers. Without the right to change the map: nothing, the thumbnail only opens. The image
 * of a document waiting in a remainder (it names a document and no step) is opened or removed, never linked: its pair is
 * not sent back. A free image of the map goes to a step. Under the step it is linked to: another step, one step more,
 * the documents the step produces, the link taken away, the image removed. Under a step that only receives its document:
 * one step more.
 */
export function thumbChoices(item: StripItem, canWrite: boolean): ThumbChoice[] {
  if (!canWrite) return [];
  const { image, step } = item;
  if (step === null) return item.held ? [{ id: 'open' }, { id: 'remove' }] : [{ id: 'open' }, { id: 'to_step' }, { id: 'remove' }];
  if (image.step_id !== step.id) return [{ id: 'open' }, { id: 'also' }];
  const produced = step.markers.documents.filter((document) => document.direction === 'output' && document.document_id !== image.document_id);
  return [
    { id: 'open' }, { id: 'move' }, { id: 'also' },
    ...produced.map((document) => ({ id: 'document' as const, documentId: document.document_id, name: document.name })),
    ...(image.document_id == null ? [] : [{ id: 'no_document' as const }]),
    { id: 'detach' }, { id: 'remove' },
  ];
}
