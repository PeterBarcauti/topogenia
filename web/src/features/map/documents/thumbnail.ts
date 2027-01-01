// thumbnail.ts
// The thumbnail of an image, made in the page (3.7, lot A, cadrage C8 and R8): drawn again small by the browser, which keeps none of its metadata, as a WebP, or as a JPEG where the browser writes no WebP; brought under the bounds of the host by its quality first, then by its size.

import { browserImages, sentSize, type Bitmap, type ImageEnv, type PhotoKind, type PhotoSize } from '../../project/files/captureImage.ts';

/** The longest side of a thumbnail, in pixels, as the host bounds it (`AttachmentThumbnail.SideMax`). */
export const THUMBNAIL_SIDE_MAX = 520;

/** The bytes of a thumbnail at most, as the host bounds them (`AttachmentThumbnail.ContentBytesMax`): 64 KiB. */
export const THUMBNAIL_BYTES_MAX = 65_536;

/** The qualities tried at a size, the best first: a screen capture of 520 pixels mostly passes at the first one. */
const QUALITIES = [0.8, 0.65, 0.5, 0.35] as const;

/** What a size too heavy at every quality is brought down by, and the side under which no thumbnail is made. */
const SHRINK = 0.75;
const SIDE_MIN = 48;

/** The formats the host takes for a thumbnail, the lighter first; a PNG is refused. */
const FORMATS: readonly PhotoKind[] = ['webp', 'jpeg'];

/** The sizes tried, the largest first, each side under the bound and the proportions kept. */
function sizesOf(picture: PhotoSize): PhotoSize[] {
  const sizes: PhotoSize[] = [];
  for (let side = THUMBNAIL_SIDE_MAX; side >= SIDE_MIN; side = Math.floor(side * SHRINK)) {
    const size = sentSize(picture, side);
    if (!sizes.some((known) => known.width === size.width && known.height === size.height)) sizes.push(size);
  }
  return sizes;
}

/** A thumbnail of a format at the first size and quality that pass under the bound; `unwritten` when the browser writes another format, null when none passes. */
async function written(bitmap: Bitmap, kind: PhotoKind, env: ImageEnv): Promise<Blob | 'unwritten' | null> {
  for (const size of sizesOf(bitmap)) {
    for (const quality of QUALITIES) {
      const blob = await env.encode(bitmap, { ...size, kind, quality, onPaper: kind === 'jpeg' });
      if (blob === null || blob.size === 0 || blob.type !== `image/${kind}`) return 'unwritten';
      if (blob.size <= THUMBNAIL_BYTES_MAX) return blob;
    }
  }
  return null;
}

/**
 * The thumbnail of an image, from its bytes: null when the browser decodes it not, or writes neither a WebP nor a JPEG
 * under the bounds. A browser asked a WebP that writes another format (its type says so) is asked a JPEG, over the paper of
 * the product, a JPEG having no transparency. The picture decoded is always freed.
 */
export async function makeThumbnail(source: Blob, env: ImageEnv = browserImages): Promise<Blob | null> {
  let bitmap: Bitmap;
  try {
    bitmap = await env.decode(source);
  } catch {
    return null;
  }
  try {
    if (bitmap.width < 1 || bitmap.height < 1) return null;
    for (const kind of FORMATS) {
      const thumbnail = await written(bitmap, kind, env);
      if (thumbnail !== 'unwritten') return thumbnail;
    }
    return null;
  } catch {
    return null;
  } finally {
    bitmap.close();
  }
}
