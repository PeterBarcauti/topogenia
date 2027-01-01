// captureImage.ts
// An image chosen made ready in the page before it is sent: its format read from its first bytes (JPEG, PNG or WebP; a HEIC or HEIF photo known by its name or its bytes and refused, no browser of the product decoding it), its size and its dimensions bounded before any decoding, then drawn and written again by the browser, which keeps none of its metadata (place, device, thumbnail); no library, no call. The photo of a whiteboard for the AI provider is brought to 2 048 pixels over the paper of the product as a JPEG (capture directe, lot 13); an image joined to a map keeps its format, its transparency and its dimensions (M-13.22-2).

/** The formats a photo may be chosen in, as the file chooser reads them. */
export const PHOTO_ACCEPT = 'image/jpeg,image/png,image/webp';

/** The largest file chosen, in bytes: a photo of a phone of today is far below. */
export const PHOTO_BYTES_MAX = 40 * 1024 * 1024;

/**
 * The most pixels a photo may announce: 100 million. The sensors of 48, 50 and 64 megapixels of the phones of today
 * fit (8 064 x 6 048, 8 160 x 6 120, 9 248 x 6 936); decoded, the largest picture admitted takes 400 MB at four bytes a
 * pixel, for the time of one drawing. Beyond, and for a header that does not say its dimensions, nothing is decoded: a
 * small file that announces a huge picture (30 000 x 30 000) would take the memory of the page before it is brought down.
 */
export const PHOTO_PIXELS_MAX = 100_000_000;

/** The longest side a photo may announce, in pixels: the side the browsers of the product draw on a canvas without fault. */
export const PHOTO_SIDE_MAX = 16_384;

/** The long side of the photo sent, in pixels: the models read no finer, and the photo stays under the bound of every provider. */
export const PHOTO_SIDE = 2048;

/** The quality of the JPEG written for the AI provider. */
export const PHOTO_QUALITY = 0.88;

/** The quality of an image joined to a map, when its format has one (JPEG, WebP): what a reader looks at, kept near its file. */
const ATTACHMENT_QUALITY = 0.92;

/** The bytes of an image joined to a map at most, as the host bounds them (`AttachmentRules.ContentBytesMax`): 10 MiB, the bound its refusal says. */
export const ATTACHMENT_BYTES_MAX = 10 * 1024 * 1024;

/** The longest side an image joined to a map may announce, as the host bounds it (`AttachmentRules.DimensionMax`): the bound its refusal says; past {@link PHOTO_SIDE_MAX} it is brought down, not refused. */
export const ATTACHMENT_SIDE_MAX = 32_768;

const KINDS = ['jpeg', 'png', 'webp'] as const;

export type PhotoKind = (typeof KINDS)[number];

/**
 * What an image is made ready for, that every caller says: `capture`, a photo of a whiteboard the AI provider reads, small
 * and in JPEG; `attachment`, an image joined to a map, a diagram as well as a photo, that people read: the first would blur
 * its small texts and paint over its transparency.
 */
export type ImageUse = 'capture' | 'attachment';

/** Why a file is not taken: a HEIC or HEIF photo, another format, too heavy or too large, or one that cannot be read. */
export type PhotoRefusal = 'heic' | 'format' | 'too_large' | 'unreadable';

export interface PhotoSize {
  readonly width: number;
  readonly height: number;
}

/** An image ready to send, or the reason the file is refused; `name` for an image joined to a map only: what it is sent under, its extension the one of the format written. */
export type PhotoResult = ({ readonly blob: Blob; readonly name?: string } & PhotoSize) | { readonly refusal: PhotoRefusal };

/** A picture decoded, to draw and to free. */
export interface Bitmap extends PhotoSize {
  close(): void;
}

/** How a picture is written again: its size, its format, its quality (a PNG has none), and whether it is laid on the paper of the product. */
export interface Writing extends PhotoSize {
  readonly kind: PhotoKind;
  readonly quality: number;
  readonly onPaper: boolean;
}

/** The pixels of a picture drawn: red, green, blue and alpha of each, row by row. */
export interface Pixels extends PhotoSize {
  readonly data: Uint8ClampedArray | Uint8Array;
}

/** What the browser does for an image: decode it upright, and write it again. A test gives its own. */
export interface ImageEnv {
  readonly decode: (file: Blob) => Promise<Bitmap>;
  /** The picture drawn and written as asked, or null when the browser writes none; a browser without the format asked writes a PNG, which its type says. */
  readonly encode: (bitmap: Bitmap, writing: Writing) => Promise<Blob | null>;
  /** The pixels of a picture written, drawn at its own size, for the measures of its quality; null when the browser gives none. A browser without it measures nothing. */
  readonly pixels?: (blob: Blob, size: PhotoSize) => Promise<Pixels | null>;
}

const ascii = (bytes: Uint8Array, start: number, length: number): string =>
  start + length <= bytes.length ? String.fromCharCode(...bytes.subarray(start, start + length)) : '';

/** The brands of the ISO container (`ftyp`) that say HEIC or HEIF. */
const HEIF_BRANDS = new Set(['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx', 'hevm', 'hevs', 'mif1', 'msf1']);

/** A HEIC or HEIF photo: by its name, or by the brand its bytes carry, whatever its name says. */
export function isHeic(name: string, bytes: Uint8Array): boolean {
  if (/\.hei[cf]$/i.test(name)) return true;
  return ascii(bytes, 4, 4) === 'ftyp' && HEIF_BRANDS.has(ascii(bytes, 8, 4));
}

/** The format of a picture by its first bytes, never by its name; null for any other content. */
export function kindOf(bytes: Uint8Array): PhotoKind | null {
  if (bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF) return 'jpeg';
  if (ascii(bytes, 1, 3) === 'PNG' && bytes[0] === 0x89 && ascii(bytes, 4, 4) === '\r\n\x1A\n') return 'png';
  if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') return 'webp';
  return null;
}

const be16 = (bytes: Uint8Array, at: number): number => ((bytes[at] ?? 0) << 8) | (bytes[at + 1] ?? 0);
const be32 = (bytes: Uint8Array, at: number): number => be16(bytes, at) * 0x10000 + be16(bytes, at + 2);
const le16 = (bytes: Uint8Array, at: number): number => (bytes[at] ?? 0) | ((bytes[at + 1] ?? 0) << 8);
const le24 = (bytes: Uint8Array, at: number): number => le16(bytes, at) | ((bytes[at + 2] ?? 0) << 16);

/**
 * The frame of a JPEG: the first segment that starts a frame gives its height then its width. The file is walked from
 * segment to segment by the length each one says, whole and not by a first slice (the segments of a phone before the
 * frame may pass 64 KB): a segment is never read into, so that the thumbnail a segment EXIF carries, a JPEG with a
 * frame of its own, is jumped over with it. Every frame says its dimensions at the same place, the progressive one
 * (C2) as the baseline (C0); the tables (C4, CC) and the reserved marker (C8) are no frame.
 */
function jpegSize(bytes: Uint8Array): PhotoSize | null {
  let at = 2;
  while (at + 9 < bytes.length) {
    if (bytes[at] !== 0xFF) return null;
    const marker = bytes[at + 1] ?? 0;
    if (marker === 0xFF) at += 1;
    else if (marker === 0x01 || (marker >= 0xD0 && marker <= 0xD8)) at += 2;
    else if (marker >= 0xC0 && marker <= 0xCF && marker !== 0xC4 && marker !== 0xC8 && marker !== 0xCC)
      return { width: be16(bytes, at + 7), height: be16(bytes, at + 5) };
    else if (marker === 0xD9 || marker === 0xDA) return null;
    else at += 2 + be16(bytes, at + 2);
  }
  return null;
}

/** The canvas of a WebP, in its three writings: lossy, lossless, extended. */
function webpSize(bytes: Uint8Array): PhotoSize | null {
  const chunk = ascii(bytes, 12, 4);
  if (chunk === 'VP8 ' && bytes.length >= 30) return { width: le16(bytes, 26) & 0x3FFF, height: le16(bytes, 28) & 0x3FFF };
  if (chunk === 'VP8L' && bytes.length >= 25) {
    const [b0, b1, b2, b3] = [bytes[21] ?? 0, bytes[22] ?? 0, bytes[23] ?? 0, bytes[24] ?? 0];
    return { width: 1 + (b0 | ((b1 & 0x3F) << 8)), height: 1 + ((b1 >> 6) | (b2 << 2) | ((b3 & 0x0F) << 10)) };
  }
  if (chunk === 'VP8X' && bytes.length >= 30) return { width: 1 + le24(bytes, 24), height: 1 + le24(bytes, 27) };
  return null;
}

/** The dimensions a picture announces in its header, read without decoding it; null when the header does not say them. */
export function sizeOf(bytes: Uint8Array, kind: PhotoKind): PhotoSize | null {
  if (kind === 'png') return ascii(bytes, 12, 4) === 'IHDR' && bytes.length >= 24 ? { width: be32(bytes, 16), height: be32(bytes, 20) } : null;
  return kind === 'jpeg' ? jpegSize(bytes) : webpSize(bytes);
}

/** Whether a picture passes what is decoded for its use: the pixels, which take the memory, are bounded alike for both. */
const tooLarge = (size: PhotoSize, use: ImageUse): boolean =>
  Math.max(size.width, size.height) > (use === 'capture' ? PHOTO_SIDE_MAX : ATTACHMENT_SIDE_MAX) || size.width * size.height > PHOTO_PIXELS_MAX;

/** The size a picture is sent at: its long side brought down to the bound, its proportions kept; a small one is never enlarged. */
export function sentSize(size: PhotoSize, side: number = PHOTO_SIDE): PhotoSize {
  const scale = Math.min(1, side / Math.max(size.width, size.height));
  return { width: Math.max(1, Math.round(size.width * scale)), height: Math.max(1, Math.round(size.height * scale)) };
}

/** The paper of the product, read from its tokens: what a transparent picture is drawn over, a JPEG having no transparency. */
const paper = (): string => getComputedStyle(document.documentElement).getPropertyValue('--presenter-white').trim();

/** The browser itself: the picture decoded upright as its device held it, then drawn smoothed, on the paper or on nothing, and written as asked. */
export const browserImages: ImageEnv = {
  decode: (file) => createImageBitmap(file, { imageOrientation: 'from-image' }),
  encode: (bitmap, writing) => {
    const canvas = document.createElement('canvas');
    canvas.width = writing.width;
    canvas.height = writing.height;
    const context = canvas.getContext('2d');
    // Only a picture this browser decoded is drawn.
    if (context === null || !(bitmap instanceof ImageBitmap)) return Promise.resolve(null);
    const ground = writing.onPaper ? paper() : '';
    if (ground !== '') {
      context.fillStyle = ground;
      context.fillRect(0, 0, writing.width, writing.height);
    }
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, writing.width, writing.height);
    return new Promise((resolve) => { canvas.toBlob(resolve, `image/${writing.kind}`, writing.quality); });
  },
  pixels: async (blob, size) => {
    const bitmap = await createImageBitmap(blob);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = size.width;
      canvas.height = size.height;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (context === null) return null;
      context.drawImage(bitmap, 0, 0, size.width, size.height);
      return { data: context.getImageData(0, 0, size.width, size.height).data, ...size };
    } finally {
      bitmap.close();
    }
  },
};

/** The name of a file with the extension of the format written: its own when it says it, else the one of the format (a WebP written as a PNG, a PNG named `.jpg`). */
function nameAs(name: string, kind: PhotoKind): string {
  const said = /\.(jpe?g|png|webp)$/i.exec(name)?.[1]?.toLowerCase().replace('jpg', 'jpeg');
  return said === kind ? name : `${name.replace(/\.(jpe?g|png|webp)$/i, '')}.${kind === 'jpeg' ? 'jpg' : kind}`;
}

/** The photo of the capture: a JPEG over the paper, small. */
async function forCapture(bitmap: Bitmap, env: ImageEnv): Promise<PhotoResult> {
  const size = sentSize(bitmap);
  const blob = await env.encode(bitmap, { ...size, kind: 'jpeg', quality: PHOTO_QUALITY, onPaper: true });
  return blob === null || blob.size === 0 ? { refusal: 'unreadable' } : { blob, ...size };
}

/**
 * An image joined to a map: written at its own dimensions, in its own format and with its transparency. Two bounds alone
 * bring it down, its proportions kept: the side a canvas draws without fault, and the bytes the host takes, a file written
 * again being sometimes heavier than the one chosen.
 */
async function forAttachment(name: string, bitmap: Bitmap, kind: PhotoKind, env: ImageEnv): Promise<PhotoResult> {
  let size = sentSize(bitmap, PHOTO_SIDE_MAX);
  for (let tries = 0; tries < 6; tries += 1) {
    const blob = await env.encode(bitmap, { ...size, kind, quality: ATTACHMENT_QUALITY, onPaper: false });
    const written = KINDS.find((known) => blob?.type === `image/${known}`);
    if (blob === null || blob.size === 0 || written === undefined) return { refusal: 'unreadable' };
    if (blob.size <= ATTACHMENT_BYTES_MAX) return { blob, name: nameAs(name, written), ...size };
    // The bytes go about as the pixels: each side by their square root, and a little more so that one more try is mostly enough.
    size = sentSize(size, Math.max(size.width, size.height) * Math.sqrt(ATTACHMENT_BYTES_MAX / blob.size) * 0.95);
  }
  return { refusal: 'too_large' };
}

/**
 * A file chosen made ready for its use: refused before any decoding when it is too heavy, a HEIC or HEIF photo, no JPEG,
 * PNG nor WebP, larger than the bound by what its header announces, or silent on its dimensions; then decoded, checked again
 * on what was decoded, drawn and written again. The picture decoded is always freed. The bytes given back are those the
 * browser wrote, never those of the file: the host refuses one that carries more than its picture (`IA_PHOTO_METADONNEES`
 * for the capture, `PIECE_METADONNEES` for an image joined to a map).
 */
export async function prepareImage(file: File, use: ImageUse, env: ImageEnv = browserImages): Promise<PhotoResult> {
  if (file.size > PHOTO_BYTES_MAX) return { refusal: 'too_large' };
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    return { refusal: 'unreadable' };
  }
  if (isHeic(file.name, bytes)) return { refusal: 'heic' };
  if (bytes.length === 0) return { refusal: 'unreadable' };
  const kind = kindOf(bytes);
  if (kind === null) return { refusal: 'format' };
  // The dimensions are read in the header before anything is decoded: a header that does not say them is not trusted.
  const announced = sizeOf(bytes, kind);
  if (announced === null || announced.width < 1 || announced.height < 1) return { refusal: 'unreadable' };
  if (tooLarge(announced, use)) return { refusal: 'too_large' };
  let bitmap: Bitmap;
  try {
    bitmap = await env.decode(file);
  } catch {
    return { refusal: 'unreadable' };
  }
  try {
    if (bitmap.width < 1 || bitmap.height < 1) return { refusal: 'unreadable' };
    if (tooLarge(bitmap, use)) return { refusal: 'too_large' };
    return use === 'capture' ? await forCapture(bitmap, env) : await forAttachment(file.name, bitmap, kind, env);
  } catch {
    return { refusal: 'unreadable' };
  } finally {
    bitmap.close();
  }
}

/** The bytes of a photo in base64, as the host takes them. */
export async function base64Of(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let at = 0; at < bytes.length; at += 0x8000) binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return btoa(binary);
}
