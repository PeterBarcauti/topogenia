// associateImage.ts
// An image linked to a step by a gesture (3.7, lot A, decision D4): the choice of a file opened in the gesture itself for a step, what a gesture asks of the page (the step to name, the menu of a thumbnail), the files joined under a step after the same cleaning as any image joined, the link moved, doubled, taken away, the image removed; each said in a short notice that offers to undo it, each refusal said in the words of the host.

import { createStore, type StoreApi } from 'zustand/vanilla';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { ATTACHMENT_BYTES_MAX, ATTACHMENT_SIDE_MAX, PHOTO_ACCEPT, PHOTO_PIXELS_MAX, prepareImage } from '../../project/files/captureImage.ts';
import type { Point } from '../model/geometry/grid.ts';
import { hasContent } from '../model/stepFacts.ts';
import { alsoImage, attachImage, imagesOf, linkImage, removeImage } from '../state/actions/attachments.ts';
import { replay } from '../state/actions/history.ts';
import type { WriteOutcome } from '../state/actions/refusal.ts';
import type { MapEditor } from '../state/editor.ts';
import type { ThumbChoice } from './linkModel.ts';
import { documentReading } from './reading.ts';

/** What the step named in the field is for: an image to move there or to show there too, files already given, or a file still to choose. */
export type StepIntent = { readonly move: string } | { readonly also: string } | { readonly files: readonly File[] } | { readonly choose: true };

/** What a gesture asks of the page: the step to name, the menu of a thumbnail. */
export type ImageAsk =
  | { readonly kind: 'step'; readonly intent: StepIntent; readonly at: Point | null }
  | { readonly kind: 'menu'; readonly imageId: string; readonly stepId: string | null; readonly at: Point };

/** The one gesture under way, for the application as the reading window: the host of the gestures answers it. */
export const imageAsk: StoreApi<{ readonly ask: ImageAsk | null }> = createStore<{ readonly ask: ImageAsk | null }>(() => ({ ask: null }));

export const askImage = (ask: ImageAsk | null): void => {
  imageAsk.setState({ ask });
};

/** The step an image goes under, and the document of its sheet it is the picture of, when one is told. */
export interface ImageTarget {
  readonly stepId: string;
  readonly documentId?: string | null;
}

/** The mark of the field of the files while its box is open. */
const CHOOSER = 'link-file';

/**
 * « Associer une image à cette étape »: opens the choice of a file for the step given, and for a document of its sheet when
 * one is told; the images chosen are joined under it. To call in the handler of the click or of the key itself: the field
 * is made and clicked at once, in the gesture, which a browser asks before it opens the box. Nothing is kept waiting: a box
 * given up leaves nothing behind. For the menu of a step, the reading window and the sheet. Nothing happens for who may not
 * change the map.
 */
export function associateImageToStep(editor: MapEditor, target: ImageTarget): void {
  if (editor.store.getState().map?.rights.structure !== true) return;
  // A box given up tells it in some browsers only: the field of the gesture before leaves here at the latest.
  document.querySelector(`input[data-testid="${CHOOSER}"]`)?.remove();
  const chooser = document.createElement('input');
  Object.assign(chooser, { type: 'file', accept: PHOTO_ACCEPT, multiple: true, hidden: true, ariaLabel: i18next.t('documents.link.file') });
  chooser.dataset.testid = CHOOSER;
  chooser.addEventListener('change', () => {
    const files = Array.from(chooser.files ?? []);
    chooser.remove();
    void associateFiles(editor, target.stepId, files, target.documentId ?? null);
  });
  chooser.addEventListener('cancel', () => {
    chooser.remove();
  });
  document.body.append(chooser);
  chooser.click();
}

/** The name of a capture pasted: the clipboard names every one « image.png ». A file chosen or dropped under that name keeps it. */
const PASTED_NAME = /^image\.\w+$/i;

/** The code of the host for a version out of date: the image changed since the map was read. */
const STALE = 'CONFLIT_VERSION';

const undo = (editor: MapEditor) => ({ label: i18next.t('ribbon.undo'), run: () => void replay(editor, 'undo') });

/**
 * Says what a write gave: its notice with « Annuler » when something was written, or its refusal; a version out of date is
 * said as such, the map having been read again. True when nothing was refused.
 */
function said(editor: MapEditor, outcome: WriteOutcome, done: string, values: Readonly<Record<string, string | number>> = {}, written = outcome.refusal === undefined && outcome.id !== null): boolean {
  if (outcome.refusal !== undefined) editor.notify(outcome.code === STALE ? i18next.t('documents.link.stale') : outcome.refusal, 'error');
  else if (written) editor.notify(i18next.t(`documents.link.done.${done}`, values), 'success', undo(editor));
  return outcome.refusal === undefined;
}

/** The step of the map shown that may take an image; said when it is gone or has no sheet. Null without the right to change the map. */
function stepTaking(editor: MapEditor, stepId: string) {
  const map = editor.store.getState().map;
  if (map?.rights.structure !== true) return null;
  const step = map.steps.find((candidate) => candidate.id === stepId);
  if (step === undefined || !hasContent(step.type)) {
    editor.notify(i18next.t(step === undefined ? 'documents.link.gone' : 'documents.link.without_content'), 'error');
    return null;
  }
  return step;
}

/**
 * Joins the files given under a step (and for a document of its sheet when one is told), one after the other, each made ready as any image joined (its place, its date and
 * its device taken away) and followed by its thumbnail; stops at the first refusal, said. The strip is shown again when it
 * was hidden, and the reading window open on that step turns to the last image joined: what was just linked is seen.
 */
export async function associateFiles(editor: MapEditor, stepId: string, files: readonly File[], documentId: string | null = null, pasted = false): Promise<void> {
  const step = stepTaking(editor, stepId);
  if (step === null || files.length === 0) return;
  let joined = 0;
  let last: string | null = null;
  for (const file of files) {
    const ready = await prepareImage(file, 'attachment');
    if ('refusal' in ready) {
      editor.notify(i18next.t(`capture.direct.file.${ready.refusal}`, { name: file.name, megabytes: ATTACHMENT_BYTES_MAX / (1024 * 1024), side: ATTACHMENT_SIDE_MAX, megapixels: PHOTO_PIXELS_MAX / 1_000_000 }), 'error');
      break;
    }
    const given = ready.name ?? file.name;
    const name = pasted && PASTED_NAME.test(file.name) ? given.replace(/^image(?=\.)/i, i18next.t('documents.link.screenshot')) : given;
    const outcome = await attachImage(editor, { blob: ready.blob, name }, 'document', documentId === null ? { stepId } : { stepId, documentId });
    if (outcome.refusal !== undefined) {
      said(editor, outcome, 'associated');
      break;
    }
    joined += 1;
    last = outcome.id ?? last;
  }
  if (joined === 0) return;
  editor.preferences.getState().set('showDocuments', true);
  const { reading, read } = documentReading.getState();
  if (last !== null && reading !== null && reading.mapId === editor.store.getState().map?.id && reading.stepId === stepId) read({ ...reading, imageId: last });
  // One « Annuler » takes one write back: offered for one image only.
  editor.notify(i18next.t('documents.link.done.associated', { count: joined, code: step.code }), 'success', joined === 1 ? undo(editor) : undefined);
}

/** Moves an image under a step, or shows it there too, its bytes not sent again. */
export async function linkToStep(editor: MapEditor, intent: { readonly move: string } | { readonly also: string }, stepId: string): Promise<void> {
  const step = stepTaking(editor, stepId);
  if (step === null) return;
  if ('move' in intent) said(editor, await linkImage(editor, intent.move, { stepId, documentId: null }), 'moved', { code: step.code });
  else said(editor, await alsoImage(editor, intent.also, stepId), 'also', { code: step.code });
}

/** Runs a line of the menu of a thumbnail that writes at once: a document linked or unlinked under the step of the image, the link taken away, the image removed. */
export async function runThumbChoice(editor: MapEditor, imageId: string, choice: ThumbChoice): Promise<void> {
  if (editor.store.getState().map?.rights.structure !== true) return;
  if (choice.id === 'document') said(editor, await linkImage(editor, imageId, (image) => ({ stepId: image.step_id ?? null, documentId: choice.documentId })), 'document');
  else if (choice.id === 'no_document') said(editor, await linkImage(editor, imageId, (image) => ({ stepId: image.step_id ?? null, documentId: null })), 'no_document');
  else if (choice.id === 'detach') said(editor, await linkImage(editor, imageId, { stepId: null }), 'detached');
  else if (choice.id === 'remove') {
    const outcome = await removeImage(editor, imageId);
    const map = editor.store.getState().map;
    // The reply of a removal names no image: it is told done by the map that no longer holds it.
    said(editor, outcome, 'removed', {}, map !== null && !imagesOf(map).some((image) => image.id === imageId));
  }
}
