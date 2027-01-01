// pictures.ts
// The pictures of the journeys of the 3.7, all made by the code and never a photo of the machine: a PNG written byte by byte (with the text and the date a camera would leave, on demand), a JPEG and a WebP drawn by the canvas of the browser; an image joined by the host, dropped as a real file, or put in the clipboard of the system; the strip of the documents and its thumbnails as a journey reads them.

import { crc32, deflateSync } from 'node:zlib';
import type { Locator, Page } from '@playwright/test';
import { expect } from './journey.ts';

/** A file as the chooser of the browser takes it. */
export interface Picture {
  readonly name: string;
  readonly mimeType: string;
  readonly buffer: Buffer;
}

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const sum = Buffer.alloc(4);
  sum.writeUInt32BE(crc32(body) >>> 0, 0);
  return Buffer.concat([length, body, sum]);
}

/** The text a drawing tool leaves in a PNG, and the date and place a camera leaves: what an image joined must lose. */
export const PNG_MARKS = { text: 'Atelier du troisième étage', exif: 'Exif' } as const;

/**
 * A whole PNG of the size given, in bands of grey shifted by `shade` (two shades are two contents); with `marked`, a
 * `tEXt` and an `eXIf` chunk before its picture.
 */
export function pngOf(width: number, height: number, shade = 0, marked = false): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  const rows = Buffer.alloc((width + 1) * height);
  for (let row = 0; row < height; row++) rows.fill(60 + ((shade * 37 + Math.floor(row / 16) * 23) % 180), row * (width + 1) + 1, (row + 1) * (width + 1));
  const marks = marked
    ? [chunk('tEXt', Buffer.from(`Comment\0${PNG_MARKS.text}`, 'latin1')), chunk('eXIf', Buffer.from('MM\0*\0\0\0\b\0\0', 'latin1'))]
    : [];
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), chunk('IHDR', header), ...marks, chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

export const png = (name: string, width = 640, height = 480, shade = 0, marked = false): Picture => ({ name, mimeType: 'image/png', buffer: pngOf(width, height, shade, marked) });

/** How a canvas is painted before it is written: `board` is a whiteboard in good light with sharp writing, `dim` the same in the dark, `plain` bands of colour. */
export type Scene = 'plain' | 'board' | 'dim' | 'blurred' | 'halves';

/** The two colours of the scene `halves`: its left half and its right half, as [red, green, blue]. */
export const HALVES = { left: [200, 30, 30], right: [30, 60, 200] } as const;

/**
 * A JPEG or a WebP drawn and written by the canvas of the browser of the journey, as a real one is: its bytes are those
 * of the engine. Needs a page of the application (any).
 */
export async function drawn(page: Page, name: string, mimeType: 'image/jpeg' | 'image/webp' | 'image/png', width: number, height: number, scene: Scene = 'plain', shade = 0): Promise<Picture> {
  const base64 = await page.evaluate(async ([type, w, h, kind, tone]) => {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const context = canvas.getContext('2d');
    if (context === null) throw new Error('No 2d context.');
    if (kind === 'halves') {
      context.fillStyle = 'rgb(200, 30, 30)';
      context.fillRect(0, 0, w / 2, h);
      context.fillStyle = 'rgb(30, 60, 200)';
      context.fillRect(w / 2, 0, w / 2, h);
    } else if (kind === 'plain') {
      for (let band = 0; band < 8; band++) {
        context.fillStyle = `hsl(${String((tone * 47 + band * 40) % 360)} 60% ${String(35 + band * 5)}%)`;
        context.fillRect(0, (band * h) / 8, w, h / 8 + 1);
      }
    } else {
      // A board moved while it was taken: the same drawing through a blur, its edges soft.
      if (kind === 'blurred') context.filter = `blur(${String(Math.round(w / 160))}px)`;
      context.fillStyle = kind === 'dim' ? '#0c0c0c' : '#f4f4f0';
      context.fillRect(0, 0, w, h);
      context.strokeStyle = kind === 'dim' ? '#161616' : '#101010';
      context.fillStyle = context.strokeStyle;
      context.lineWidth = Math.max(2, w / 400);
      context.font = `${String(Math.round(h / 22))}px sans-serif`;
      for (let box = 0; box < 12; box++) {
        const x = w * 0.06 + (box % 4) * w * 0.23;
        const y = h * 0.1 + Math.floor(box / 4) * h * 0.28;
        context.strokeRect(x, y, w * 0.17, h * 0.16);
        context.fillText(`Etape ${String(box + 1)}`, x + w * 0.02, y + h * 0.09);
        if (box % 4 < 3) {
          context.beginPath();
          context.moveTo(x + w * 0.17, y + h * 0.08);
          context.lineTo(x + w * 0.23, y + h * 0.08);
          context.stroke();
        }
      }
    }
    const blob = await new Promise<Blob | null>((done) => { canvas.toBlob(done, type, 0.9); });
    if (blob === null || blob.type !== type) throw new Error(`The canvas writes no ${type}.`);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let text = '';
    for (let at = 0; at < bytes.length; at += 0x8000) text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
    return btoa(text);
  }, [mimeType, width, height, scene, shade] as const);
  return { name, mimeType, buffer: Buffer.from(base64, 'base64') };
}

/** Where an image is joined: under a step, and for a document of its sheet. */
export interface JoinedTo {
  readonly stepId?: string;
  readonly documentId?: string;
  readonly kind?: 'document' | 'photo' | 'diagram';
}

/**
 * An image joined by the host itself (`POST /api/maps/{id}/attachments`), as a client that calls the route: no thumbnail
 * is made, the page makes it when the strip shows the image. Sent from a page of the application, so that it bears the
 * identity of the browser in both modes. Gives the identifier of the image.
 */
export async function join(page: Page, mapId: string, picture: Picture, to: JoinedTo = {}): Promise<string> {
  const query = new URLSearchParams({ kind: to.kind ?? 'document', ...(to.stepId === undefined ? {} : { step_id: to.stepId }), ...(to.documentId === undefined ? {} : { document_id: to.documentId }) });
  const reply = await page.evaluate(async ([address, base64, name]) => {
    const bytes = Uint8Array.from(atob(base64), (sign) => sign.charCodeAt(0));
    const response = await fetch(address, {
      method: 'POST', credentials: 'same-origin', body: bytes,
      headers: { 'Content-Type': 'application/octet-stream', 'X-Requested-With': 'XMLHttpRequest', 'X-File-Name': encodeURIComponent(name) },
    });
    return { status: response.status, text: await response.text() };
  }, [`/api/maps/${mapId}/attachments?${query.toString()}`, picture.buffer.toString('base64'), picture.name] as const);
  if (reply.status !== 200) throw new Error(`join ${picture.name}: ${String(reply.status)} ${reply.text}`);
  return (JSON.parse(reply.text) as { id: string | null }).id ?? '';
}

/** A real `File` held by a real `DataTransfer`, dragged over a place then dropped on it, as from the desk. */
export async function dropOn(page: Page, place: Locator, ...pictures: readonly Picture[]): Promise<void> {
  const box = await place.boundingBox();
  if (box === null) throw new Error('The place of the drop is not drawn.');
  const at = { clientX: box.x + box.width / 2, clientY: box.y + box.height / 2 };
  const dataTransfer = await page.evaluateHandle((files) => {
    const transfer = new DataTransfer();
    for (const file of files) transfer.items.add(new File([Uint8Array.from(atob(file.base64), (sign) => sign.charCodeAt(0))], file.name, { type: file.mimeType }));
    return transfer;
  }, pictures.map((picture) => ({ name: picture.name, mimeType: picture.mimeType, base64: picture.buffer.toString('base64') })));
  for (const type of ['dragenter', 'dragover', 'drop'] as const) await place.dispatchEvent(type, { dataTransfer, ...at, bubbles: true, cancelable: true });
  await dataTransfer.dispose();
}

/** A picture written in the clipboard of the system, alone, as a screen capture is (the context needs `clipboard-write`). */
export async function copyPicture(page: Page, picture: Picture): Promise<void> {
  await page.evaluate(async (base64) => {
    const blob = new Blob([Uint8Array.from(atob(base64), (sign) => sign.charCodeAt(0))], { type: 'image/png' });
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
  }, picture.buffer.toString('base64'));
}

export const strip = (page: Page): Locator => page.getByTestId('document-strip');

/** The cell of the strip under a column of the view, by its rank from 0. */
export const cellOf = (page: Page, rank: number): Locator => strip(page).locator(`[data-testid="document-cell"][data-rank="${String(rank)}"]`);

/** The thumbnails the strip shows under a step, by the code of the step; those of the map alone with an empty code. */
export const thumbsOf = (page: Page, code: string): Locator => strip(page).locator(`[data-testid="document-thumb"][data-step="${code}"]`);

/** Every thumbnail of the strip is drawn from a true picture no wider than a thumbnail is made (520 px). */
export async function expectThumbsDrawn(page: Page, count: number): Promise<void> {
  const thumbs = strip(page).getByTestId('document-thumb').locator('img');
  await expect(thumbs).toHaveCount(count);
  await expect.poll(() => thumbs.evaluateAll((images) => images.every((image) => {
    const picture = image as HTMLImageElement;
    return picture.complete && picture.naturalWidth > 0 && picture.naturalWidth <= 520;
  }))).toBe(true);
}

/** The images of a map as the host gives them (their link and whether their content has a thumbnail). */
export interface ImageRead {
  readonly id: string;
  readonly name: string;
  readonly kind: string;
  readonly step_id?: string | null;
  readonly document_id?: string | null;
  readonly has_thumbnail?: boolean;
  readonly version: number;
}

/**
 * The colours of a picture, decoded by the engine of the journey: for each place given as parts of its width and of its
 * height, its [red, green, blue]. A picture the engine cannot decode fails the journey.
 */
export async function coloursOf(page: Page, bytes: Buffer, mimeType: string, places: readonly (readonly [number, number])[]): Promise<number[][]> {
  return page.evaluate(async ([base64, type, at]) => {
    const raw = Uint8Array.from(atob(base64), (sign) => sign.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([raw], { type }));
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d');
    if (context === null) throw new Error('No 2d context.');
    context.drawImage(bitmap, 0, 0);
    return at.map(([x, y]) => [...context.getImageData(Math.floor(x * bitmap.width), Math.floor(y * bitmap.height), 1, 1).data.slice(0, 3)]);
  }, [bytes.toString('base64'), mimeType, places] as const);
}

/** A colour read is the colour drawn, within what a JPEG or a WebP moves it by. */
export const near = (read: readonly number[] | undefined, drawn: readonly number[]): boolean => read !== undefined && drawn.every((part, index) => Math.abs(part - (read[index] ?? -999)) <= 40);

/** The left and the right of the scene `halves` read back from a picture: true when both are the colours drawn. */
export async function showsHalves(page: Page, bytes: Buffer, mimeType: string): Promise<boolean> {
  const [left, right] = await coloursOf(page, bytes, mimeType, [[0.25, 0.5], [0.75, 0.5]]);
  return near(left, HALVES.left) && near(right, HALVES.right);
}
