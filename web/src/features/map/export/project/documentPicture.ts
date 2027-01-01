// documentPicture.ts
// The picture of an image joined to a map, made ready for the PDF (3.7, lot A, cadrage R10): jsPDF writes a JPEG and a PNG only, so a PNG and a JPEG that carries no record of its device are given as they are, and anything else the browser reads (a WebP, a JPEG with such a record) is drawn again upright by the browser as a JPEG on the paper of the product, and so is a picture larger than a sheet prints, brought down to that; bytes that are no picture are refused.

import { browserImages, kindOf, sizeOf, type ImageEnv } from '../../../project/files/captureImage.ts';
import type { DocumentPicture } from './documentPages.ts';

/** The quality of a picture drawn again for the document: a screen capture stays sharp. */
const QUALITY = 0.92;

/** The longest side written, in pixels: an A4 sheet at some 220 points an inch. Past it a picture is drawn again smaller, so that sixty large photos make a document that still opens. */
const PRINT_SIDE = 2400;

/** How far the record of a device is looked for in a JPEG: its segment comes among the first ones. */
const RECORD_WITHIN = 65_536;

/** Whether a JPEG carries the record of its device (`Exif`), which may turn it and names where and when it was taken: such a picture is drawn again. */
function carriesRecord(bytes: Uint8Array): boolean {
  const end = Math.min(bytes.length, RECORD_WITHIN) - 5;
  for (let at = 2; at < end; at++) {
    if (bytes[at] === 0x45 && bytes[at + 1] === 0x78 && bytes[at + 2] === 0x69 && bytes[at + 3] === 0x66 && bytes[at + 4] === 0) return true;
  }
  return false;
}

/** The picture drawn again by the browser, whole, as a JPEG no larger than a sheet prints, its own size said for its place on the page; thrown when the browser decodes it not, or writes no JPEG. */
async function drawnAgain(blob: Blob, env: ImageEnv): Promise<DocumentPicture> {
  const bitmap = await env.decode(blob);
  try {
    const { width, height } = bitmap;
    const scale = Math.min(1, PRINT_SIDE / Math.max(width, height, 1));
    const drawn = { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
    const written = width > 0 && height > 0 ? await env.encode(bitmap, { ...drawn, kind: 'jpeg', quality: QUALITY, onPaper: true }) : null;
    if (written === null || written.size === 0 || written.type !== 'image/jpeg') throw new Error('The browser wrote no JPEG of the image.');
    return { data: new Uint8Array(await written.arrayBuffer()), format: 'JPEG', width, height };
  } finally {
    bitmap.close();
  }
}

/**
 * The picture of an image for the PDF, from its bytes as they were joined: its format read in its first bytes, never in
 * its name; its size read in its header when it is given as it is.
 */
export async function documentPicture(blob: Blob, env: ImageEnv = browserImages): Promise<DocumentPicture> {
  const data = new Uint8Array(await blob.arrayBuffer());
  const kind = kindOf(data);
  if (kind === null) throw new Error('These bytes are no picture.');
  const size = kind === 'png' || (kind === 'jpeg' && !carriesRecord(data)) ? sizeOf(data, kind) : null;
  return size === null || Math.max(size.width, size.height) > PRINT_SIDE ? drawnAgain(blob, env) : { data, format: kind === 'jpeg' ? 'JPEG' : 'PNG', ...size };
}
