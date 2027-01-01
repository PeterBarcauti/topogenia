// stepDocument.ts
// The document of the step presented, on demand (3.7, lot A, decision D11): the images the step of a scene shows, as the strip shows them under it; whether the document is open and on which image, kept for the stage alone and never by the browser; the key I and the button that open and close it, the story paused; the keys while it is open, the arrows walking its images and none driving the story. Read only: nothing here writes.

import { createStore, type StoreApi } from 'zustand/vanilla';
import type { Schema } from '../../../api/client.ts';
import type { LinkedImage } from '../documents/imageApi.ts';
import { showsUnder } from '../documents/stripModel.ts';
import { imagesOf } from '../state/actions/attachments.ts';
import type { MapEditor } from '../state/editor.ts';
import { escapeTaken } from './escapeKey.ts';
import type { Presentation } from './usePresentation.ts';

/** The images of a step presented: the step, its images in the order of the map, and what names the step on its map. */
export interface StepDocuments {
  readonly key: string;
  readonly step: Schema<'StepView'>;
  readonly images: readonly LinkedImage[];
}

/** Whether the document of a step is offered: not in « Before and after », whose maps are copies with identifiers of their own, the bytes of whose images no route serves. */
export const documentOffered = (presentation: Presentation): boolean => presentation.beforeAfter?.active !== true;

/** The images of the step a scene shows, those the strip shows under it; null for a scene that shows no step (the overview, a passage, the summary) and where the document is not offered. */
export function documentsAt(presentation: Presentation, scene: number): StepDocuments | null {
  const shown = presentation.scenes[scene];
  if (!documentOffered(presentation) || shown?.kind !== 'step') return null;
  const stepId = presentation.tour.stops[shown.stop]?.stepId;
  const step = presentation.map.steps.find((candidate) => candidate.id === stepId);
  return step === undefined ? null : { key: `${presentation.map.id}:${step.id}`, step, images: imagesOf(presentation.map).filter((image) => showsUnder(image, step)) };
}

export interface StepDocumentState {
  /** The step whose document is open and the rank of the image shown; null while it is closed. */
  readonly shown: { readonly key: string; readonly index: number } | null;
  readonly show: (key: string, index?: number) => void;
  readonly close: () => void;
}

/** One document open at most, for the stage of the presentation: closed when the stage leaves. */
export const stepDocument: StoreApi<StepDocumentState> = createStore<StepDocumentState>((set) => ({
  shown: null,
  show: (key, index = 0) => { set({ shown: { key, index } }); },
  close: () => { set({ shown: null }); },
}));

/** The document open on the scene shown: its images and the rank of the one shown; null while it is closed, or open on another step. */
export function openDocument(presentation: Presentation, scene: number, shown: StepDocumentState['shown'] = stepDocument.getState().shown): { readonly documents: StepDocuments; readonly index: number } | null {
  const documents = shown === null ? null : documentsAt(presentation, scene);
  if (shown === null || documents === null || documents.key !== shown.key || documents.images.length === 0) return null;
  return { documents, index: Math.min(shown.index, documents.images.length - 1) };
}

/** I and the button of the bar: opens the document of the step shown, the story paused, or closes it; nothing on a step without document, nor under a black or a white screen. */
export function toggleDocument(editor: MapEditor, presentation: Presentation): void {
  const presenter = editor.presenter.getState();
  if (openDocument(presentation, presenter.player.scene) !== null) {
    stepDocument.getState().close();
    return;
  }
  const documents = documentsAt(presentation, presenter.player.scene);
  if (documents === null || documents.images.length === 0 || presenter.screen !== 'map') return;
  if (presenter.player.playing) presenter.toggle(presentation.durations);
  stepDocument.getState().show(documents.key);
}

/** Where a key or a button takes the document: one image on or back, the first, the last; each stops at its end. */
export type DocumentWalk = 'next' | 'previous' | 'first' | 'last';

/** Shows another image of the document open; nothing while it is closed. */
export function walkDocument(presentation: Presentation, scene: number, walk: DocumentWalk): void {
  const open = openDocument(presentation, scene);
  if (open === null) return;
  const last = open.documents.images.length - 1;
  const index = walk === 'first' ? 0 : walk === 'last' ? last : Math.min(last, Math.max(0, open.index + (walk === 'next' ? 1 : -1)));
  stepDocument.getState().show(open.documents.key, index);
}

/** The keys that walk the images of a document: those that move the story while it is closed. */
const WALKS: Readonly<Record<string, DocumentWalk>> = {
  ArrowRight: 'next', ArrowDown: 'next', PageDown: 'next', ArrowLeft: 'previous', ArrowUp: 'previous', PageUp: 'previous', Home: 'first', End: 'last',
};

/**
 * A key while the document is open: Échap and I close it (Échap marked as taken, for the full screen a browser leaves on
 * it), the arrows walk its images, and no other key drives the story, but F, left to the full screen. Says whether the
 * key was its own; false while the document is closed, the keys then being those of the story.
 */
export function documentKey(editor: MapEditor, presentation: Presentation, chord: string): boolean {
  const scene = editor.presenter.getState().player.scene;
  if (openDocument(presentation, scene) === null) return false;
  const walk = WALKS[chord];
  if (chord === 'Escape') escapeTaken();
  if (chord === 'Escape' || chord === 'I') stepDocument.getState().close();
  else if (walk !== undefined) walkDocument(presentation, scene, walk);
  return chord !== 'F';
}
