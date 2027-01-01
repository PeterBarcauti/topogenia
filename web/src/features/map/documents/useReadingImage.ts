// useReadingImage.ts
// The picture the reading window of the documents draws of an image (3.7, lot A, cadrage C8): its thumbnail at once when it has one, then the whole image, read by `attachmentContent`; the request called off when the image changes or the window closes, the addresses of the page given back.

import { useEffect, useState } from 'react';
import { useStore } from 'zustand';
import { attachmentContent } from '../state/actions/attachments.ts';
import { imageApi, type LinkedImage } from './imageApi.ts';
import { hasThumbnail, thumbnails } from './thumbnails.ts';

/** What is drawn of an image: an address of the page, whether it is the whole image, and whether the whole image could not be read. */
export interface ReadPicture {
  readonly url: string | null;
  readonly whole: boolean;
  readonly failed: boolean;
}

interface Read {
  readonly of: string;
  readonly small: string | null;
  readonly whole: string | null;
  readonly failed: boolean;
}

const NOTHING: ReadPicture = { url: null, whole: false, failed: false };

/** Reads one picture of an image and gives its address to `took`; gives what calls the reading off and gives the address back. */
function readPicture(get: (signal: AbortSignal) => Promise<Blob>, took: (url: string) => void, failed: () => void): () => void {
  const abort = new AbortController();
  const held: { url: string | null } = { url: null };
  get(abort.signal).then((blob) => {
    if (abort.signal.aborted) return;
    held.url = URL.createObjectURL(blob);
    took(held.url);
  }).catch(() => {
    if (!abort.signal.aborted) failed();
  });
  return () => {
    abort.abort();
    if (held.url !== null) URL.revokeObjectURL(held.url);
  };
}

/** The picture of the image read, null while there is none: its thumbnail while the whole image is on its way, never the picture of the image before. */
export function useReadingImage(image: LinkedImage | null): ReadPicture {
  const [read, setRead] = useState<Read | null>(null);
  const imageId = image?.id ?? null;
  const of = image === null ? null : `${image.id}:${String(image.version)}`;
  // Followed, not read once: a thumbnail written while the whole image is on its way is drawn as soon as it is there.
  const small = useStore(thumbnails.store, (state) => image !== null && hasThumbnail(image, state.known));
  // The whole image is asked once for an image: a thumbnail that comes meanwhile neither calls its reading off nor asks it again.
  useEffect(() => {
    if (imageId === null || of === null) return undefined;
    const take = (changes: Partial<Read>) => { setRead((before) => ({ small: null, whole: null, failed: false, ...(before?.of === of ? before : {}), of, ...changes })); };
    return readPicture((signal) => attachmentContent(imageId, signal), (whole) => { take({ whole }); }, () => { take({ failed: true }); });
  }, [imageId, of]);
  useEffect(() => {
    if (imageId === null || of === null || !small) return undefined;
    const take = (url: string) => { setRead((before) => ({ whole: null, failed: false, ...(before?.of === of ? before : {}), of, small: url })); };
    // A thumbnail that cannot be read is no failure: the whole image comes.
    return readPicture((signal) => imageApi.thumbnail(imageId, signal), take, () => undefined);
  }, [imageId, of, small]);
  if (read === null || of === null || read.of !== of) return NOTHING;
  return { url: read.whole ?? read.small, whole: read.whole !== null, failed: read.failed };
}
