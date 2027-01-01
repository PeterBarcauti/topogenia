// thumbnails.ts
// The thumbnails of the images of a map, written and caught up (3.7, lot A, cadrage C8): sent after an image is joined or replaced; made once for an image that has none (a project of before, an import), by who may write alone, one image after the other and never twice, a failure included, the host asked first so that an image another page caught up meanwhile is not written again; what the page learnt of them since the map was read. A thumbnail is no change of the structure: nothing here reads or moves a version.

import { createStore, type StoreApi } from 'zustand/vanilla';
import { api } from '../../../api/client.ts';
import { imageApi, type LinkedImage } from './imageApi.ts';
import { makeThumbnail } from './thumbnail.ts';

/**
 * What the page knows of the thumbnail of an image beyond what the map says: it is on its way (the page makes it, or asks
 * the host whether another page did), the host has one now, or the one try failed.
 */
export type ThumbnailFact = 'asked' | 'written' | 'failed';

export interface ThumbnailState {
  /** By the identifier of an image; nothing for an image the page tried nothing on. */
  readonly known: Readonly<Record<string, ThumbnailFact>>;
}

/** What the thumbnails are made and exchanged by: the browser and the host, fakes in the tests. */
export interface ThumbnailDeps {
  readonly make: (source: Blob) => Promise<Blob | null>;
  readonly write: (imageId: string, thumbnail: Blob) => Promise<{ readonly ids?: readonly string[] | null }>;
  /** Whether the host has the thumbnail of an image now, whatever the map read said. */
  readonly has: (imageId: string) => Promise<boolean>;
  readonly content: (imageId: string) => Promise<Blob>;
}

export interface ThumbnailKeeper {
  /** What the page learnt since the maps were read, for the visit: a map read again says the same of the thumbnails written. */
  readonly store: StoreApi<ThumbnailState>;
  /**
   * Makes the thumbnail of an image from its bytes and sends it; never throws and never tries an image twice. The host
   * names every image that shows the same content: each is known to have its thumbnail, and none of them is tried again.
   */
  readonly send: (imageId: string, source: Blob | (() => Promise<Blob>)) => Promise<void>;
  /**
   * Catches up the images that have no thumbnail, for who may write alone (the host refuses the others): each one read,
   * drawn small and sent, once. The map may be older than what another page did since (two pages on one map): the host
   * is asked for the thumbnail of each image at its turn, and one found there is neither read whole nor written again.
   * Gives the end of the line of the images that wait.
   */
  readonly catchUp: (images: readonly LinkedImage[], canWrite: boolean) => Promise<unknown>;
}

/** Whether an image has a thumbnail to read: the map says so, or the page wrote it since. */
export const hasThumbnail = (image: LinkedImage, known: ThumbnailState['known']): boolean => image.has_thumbnail === true || known[image.id] === 'written';

export function createThumbnailKeeper(deps: ThumbnailDeps): ThumbnailKeeper {
  const store = createStore<ThumbnailState>(() => ({ known: {} }));
  /** The images already asked for, each once for the visit, and the one line they wait in. */
  const asked = new Set<string>();
  let line: Promise<unknown> = Promise.resolve();
  const learn = (ids: readonly string[], fact: ThumbnailFact): void => {
    store.setState(({ known }) => ({ known: { ...known, ...Object.fromEntries(ids.map((id) => [id, fact])) } }));
  };
  const make = async (imageId: string, source: Blob | (() => Promise<Blob>), late: boolean): Promise<void> => {
    // Another image of the same content was answered while this one waited: nothing to make.
    if (store.getState().known[imageId] === 'written') return;
    // An image caught up late may have been by another page since the map was read: found at the host, it is not written twice.
    if (late && await deps.has(imageId).catch(() => false)) {
      learn([imageId], 'written');
      return;
    }
    try {
      const thumbnail = await deps.make(typeof source === 'function' ? await source() : source);
      if (thumbnail === null) {
        learn([imageId], 'failed');
        return;
      }
      const reply = await deps.write(imageId, thumbnail);
      const shown = [imageId, ...(reply.ids ?? [])];
      for (const id of shown) asked.add(id);
      learn(shown, 'written');
    } catch {
      learn([imageId], 'failed');
    }
  };
  const queue = (imageId: string, source: Blob | (() => Promise<Blob>), late: boolean): Promise<void> => {
    if (asked.has(imageId)) return Promise.resolve();
    asked.add(imageId);
    // Said at once: who draws the image waits for its thumbnail instead of reading the whole image meanwhile. Every way out of `make` says the end.
    if (store.getState().known[imageId] === undefined) learn([imageId], 'asked');
    // One at a time: sixty images caught up are sixty exchanges in a row, never abreast.
    const sent = line.then(() => make(imageId, source, late));
    line = sent;
    return sent;
  };
  return {
    store,
    send: (imageId, source) => queue(imageId, source, false),
    catchUp: (images, canWrite) => {
      if (!canWrite) return line;
      const { known } = store.getState();
      for (const image of images) if (!hasThumbnail(image, known)) void queue(image.id, () => deps.content(image.id), true);
      return line;
    },
  };
}

/** The thumbnails of the visit, made by the browser and exchanged with the host. */
export const thumbnails = createThumbnailKeeper({
  make: (source) => makeThumbnail(source),
  write: imageApi.writeThumbnail,
  has: (imageId) => imageApi.thumbnail(imageId).then(() => true, () => false),
  content: (imageId) => api.get('/api/attachments/{id}/content', { path: { id: imageId } }),
});
