// readingModel.ts
// What the reading window of the documents shows, without React (3.7, lot A, decision D3): the documents of the step read, in the order of the strip, those of the map for an image no step shows; the one before and the one after; and the click on a step, which shows its documents in the window already open.

import type { Schema } from '../../../api/client.ts';
import { imagesOf } from '../state/actions/attachments.ts';
import { documentReading, type Reading } from './reading.ts';
import { columnItems, mapItems, type StripItem } from './stripModel.ts';

type MapView = Schema<'MapView'>;

/**
 * The documents the window turns between: those the strip shows under the step read, by the same rule; for an image
 * read without step, the images of the map, the one of a remainder among them (held, never free: rule 1 of the strip).
 */
export function readItems(map: MapView, reading: Reading): StripItem[] {
  const images = imagesOf(map);
  if (reading.stepId === null) return mapItems(map, images);
  const step = map.steps.find((candidate) => candidate.id === reading.stepId);
  return step === undefined ? [] : columnItems(map, images, { x: 0, width: 0, codes: [step.code] });
}

/** What the window shows of a step: its first document, or none, which the window says. */
export function readingOfStep(map: MapView, stepId: string): Reading {
  const reading = { mapId: map.id, imageId: null, stepId };
  return { ...reading, imageId: readItems(map, reading)[0]?.image.id ?? null };
}

/** The document before or after the one read, round; null when the step has no other one. */
export function turned(map: MapView, reading: Reading, by: 1 | -1): Reading | null {
  const items = readItems(map, reading);
  const rank = items.findIndex((item) => item.image.id === reading.imageId);
  const next = items.length < 2 || rank < 0 ? undefined : items[(rank + by + items.length) % items.length];
  return next === undefined ? null : { ...reading, imageId: next.image.id };
}

/**
 * A click on a step of the map (decision D3): while the window is open on this map, it shows the documents of that
 * step, and the strip frames its lot. Closed, a click on a step opens nothing; the step already read keeps the
 * document shown.
 */
export function showStepDocuments(map: MapView, stepId: string): void {
  const { reading, read } = documentReading.getState();
  if (reading === null || reading.mapId !== map.id || reading.stepId === stepId) return;
  read(readingOfStep(map, stepId));
}
