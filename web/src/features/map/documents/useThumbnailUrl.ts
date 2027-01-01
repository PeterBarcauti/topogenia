// useThumbnailUrl.ts
// What the strip of the documents draws of an image (3.7, lot A, cadrage C8): its thumbnail, read by its own route; nothing while the page makes that thumbnail or asks the host for it; without one, or when it cannot be read, the whole image, which the browser reduces. Read when the image is shown, as an address of the page given back when it leaves, and never drawn once given back.

import { useEffect, useState } from 'react';
import { useStore } from 'zustand';
import { attachmentContent } from '../state/actions/attachments.ts';
import { imageApi, type LinkedImage } from './imageApi.ts';
import { hasThumbnail, thumbnails } from './thumbnails.ts';

/** The picture of an image as an address of the page; null while it is read, and when neither its thumbnail nor its content can be. */
export function useThumbnailUrl(image: LinkedImage): string | null {
  const small = useStore(thumbnails.store, (state) => hasThumbnail(image, state.known));
  // The thumbnail is on its way: the whole image is not read to be drawn meanwhile, a second time for who makes it, and for nothing when another page wrote it.
  const awaited = useStore(thumbnails.store, (state) => !small && state.known[image.id] === 'asked');
  const [shown, setShown] = useState<{ readonly of: string; readonly url: string } | null>(null);
  const imageId = image.id;
  // What is drawn is of one image and of one source: the whole image shown while the thumbnail was missing leaves as soon as its address is given back.
  const key = `${imageId}:${small ? 'small' : awaited ? 'awaited' : 'whole'}`;
  useEffect(() => {
    // Read as it is now, not as this drawing saw it: the strip asks for the thumbnails once its images are drawn, before this effect runs (DocumentStrip.tsx), and the drawing that says so comes after.
    if (!small && thumbnails.store.getState().known[imageId] === 'asked') return undefined;
    const abort = new AbortController();
    const held: { url: string | null } = { url: null };
    const whole = () => attachmentContent(imageId, abort.signal);
    // A reading called off is not a thumbnail that cannot be read: the whole image is not asked for it.
    const instead = (error: unknown) => (abort.signal.aborted ? Promise.reject(error instanceof Error ? error : new Error('aborted')) : whole());
    (small ? imageApi.thumbnail(imageId, abort.signal).catch(instead) : whole()).then((blob) => {
      if (abort.signal.aborted) return;
      held.url = URL.createObjectURL(blob);
      setShown({ of: key, url: held.url });
    }).catch(() => {
      if (!abort.signal.aborted) setShown(null);
    });
    return () => {
      abort.abort();
      if (held.url !== null) URL.revokeObjectURL(held.url);
    };
  }, [imageId, small, key]);
  return shown?.of === key ? shown.url : null;
}
