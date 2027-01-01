// documentPages.ts
// The pages « Documents » of the PDF of the project (3.7, lot A, decision D10), written only when their box is ticked, after every other page: an image a page, A4 turned as the image is, under the head of its map and the rows that name its steps, itself and its document; the image whole, fitted to the room left without distortion and never enlarged past its own size; its bytes asked one image at a time; an image that cannot be read or written said by a line; their texts listed for the scan of the faces (ADR 154).

import type { TFunction } from 'i18next';
import type { jsPDF as JsPdf } from 'jspdf';
import type { LinkedImage } from '../../documents/imageApi.ts';
import { fitted, GREY, PDF_MARGIN, type LineMeasure, type Write } from '../pdf.ts';
import type { ScannedText } from '../pdfRuns.ts';
import { documentEntries, entryRows, type DocumentEntry } from './documentEntries.ts';
import { FLOW_TOP } from './pageFlow.ts';
import type { ProjectPdfMap } from './projectPdf.ts';
import { headOf, languageOn, type HeadLanguages } from './projectPdfTexts.ts';

/** An image ready for the document: its bytes as a JPEG or a PNG, the only formats jsPDF writes, and its size in pixels. */
export interface DocumentPicture {
  readonly data: Uint8Array;
  readonly format: 'JPEG' | 'PNG';
  readonly width: number;
  readonly height: number;
}

/** Reads the picture of an image; a refusal, or bytes that are no picture, are thrown. */
export type PictureReader = (image: LinkedImage) => Promise<DocumentPicture>;

/** What these pages are written with: the pen of the document, its sheet added turned either way, the head of a page. */
export interface DocumentPen {
  readonly doc: JsPdf;
  readonly write: Write;
  readonly measure: LineMeasure;
  readonly add: (format: 'a4', orientation: 'portrait' | 'landscape') => void;
  readonly head: (title: string, subtitle: string, languages: HeadLanguages) => void;
}

/** What these pages read: the texts and the languages of the document, the reader of the pictures, the abandon, the progress. */
export interface DocumentTools {
  readonly t: TFunction;
  readonly language: string;
  readonly shown: string;
  readonly picture?: PictureReader | undefined;
  readonly signal?: AbortSignal | undefined;
  readonly progress?: ((index: number, total: number) => void) | undefined;
}

/** The column of the texts of the rows, the room of a row, the room kept above the foot as the other pages, in millimetres. */
const VALUE_X = 30;
const ROW = 5.5;
const FOOTER_ROOM = 6;

/** A pixel of an image at its own size, in millimetres (96 to the inch, as a screen shows it): an image is never enlarged past it. */
const PIXEL = 25.4 / 96;

/** The maps that have an image, each with its images in their order. */
const documented = (maps: readonly ProjectPdfMap[]): { readonly map: ProjectPdfMap; readonly entries: DocumentEntry[] }[] =>
  maps.map((map) => ({ map, entries: documentEntries(map.view) })).filter((part) => part.entries.length > 0);

/** Whether a map of the document has an image: without one the pages, their line of the contents and their bookmark are left out. */
export const hasDocuments = (maps: readonly ProjectPdfMap[]): boolean => maps.some((map) => (map.view.attachments ?? []).length > 0);

const titleOf = (map: ProjectPdfMap, t: TFunction): string => t('project_pdf.documents_of', { map: map.title });

/** Every text these pages write, with its face and its language, for the scan made before anything is written; none without an image. */
export function documentTexts(maps: readonly ProjectPdfMap[], t: TFunction, shown: string): ScannedText[] {
  const parts = documented(maps);
  if (parts.length === 0) return [];
  return [
    { text: t('project_pdf.documents'), face: 'regular' }, { text: t('project_pdf.image_unreadable'), face: 'regular' },
    ...parts.flatMap(({ map, entries }) => [
      { text: titleOf(map, t), face: 'bold' as const, language: map.language }, { text: map.path, face: 'regular' as const, language: map.pathLanguage },
      ...entries.flatMap((entry) => entryRows(entry, map.view, t, shown).flatMap((row) => [{ text: row.label, face: 'regular' as const }, { text: row.text, face: row.face, language: row.language }])),
    ]),
  ];
}

/** The picture of an image, null when it cannot be read; the abandon is not a failure of the image. */
async function pictureOf(image: LinkedImage, tools: DocumentTools): Promise<DocumentPicture | null> {
  try {
    const picture = tools.picture === undefined ? null : await tools.picture(image);
    return picture !== null && picture.width > 0 && picture.height > 0 ? picture : null;
  } catch {
    tools.signal?.throwIfAborted();
    return null;
  }
}

/** The page of an image on the sheet now current: the head of its map, its rows, then the image in the room left, or the line that says it could not be written. */
function writeEntry(pen: DocumentPen, map: ProjectPdfMap, entry: DocumentEntry, picture: DocumentPicture | null, tools: DocumentTools): void {
  const { doc, write } = pen;
  const page = { width: doc.internal.pageSize.getWidth(), height: doc.internal.pageSize.getHeight() };
  pen.head(titleOf(map, tools.t), map.path, headOf(map));
  let y = FLOW_TOP + 4;
  for (const row of entryRows(entry, map.view, tools.t, tools.shown)) {
    doc.setTextColor(GREY);
    write(row.label, PDF_MARGIN, y, { face: 'regular', size: 10, grey: true });
    doc.setTextColor(row.grey ? GREY : 0);
    const text = fitted(pen, row.text, page.width - 2 * PDF_MARGIN - VALUE_X, row.face, 10, row.language ?? tools.language);
    write(text, PDF_MARGIN + VALUE_X, y, { face: row.face, size: 10, grey: row.grey, ...languageOn(row.language) });
    y += ROW;
  }
  const room = { width: page.width - 2 * PDF_MARGIN, height: page.height - PDF_MARGIN - FOOTER_ROOM - y };
  try {
    if (picture === null) throw new Error('The image was not read.');
    // The rows are capped so that this never holds; a scale of nothing or less would draw the image over them.
    if (room.height <= 0 || room.width <= 0) throw new Error('No room is left for the image.');
    const scale = Math.min(room.width / picture.width, room.height / picture.height, PIXEL);
    const [width, height] = [picture.width * scale, picture.height * scale];
    doc.addImage(picture.data, picture.format, PDF_MARGIN + (room.width - width) / 2, y, width, height, undefined, 'FAST');
  } catch {
    // jsPDF refuses bytes it cannot write before it draws anything: the page keeps its rows and says why it has no image.
    doc.setTextColor(GREY);
    write(tools.t('project_pdf.image_unreadable'), PDF_MARGIN, y + 6, { face: 'regular', size: 11, grey: true });
  }
}

/**
 * The pages « Documents », map after map in the order of the walk: each image read, then its page added and written,
 * before the next one is asked, so that sixty images are sixty readings in a row. The number of the first page, null
 * without an image. The abandon is heard before and after each reading.
 */
export async function writeDocumentPages(pen: DocumentPen, maps: readonly ProjectPdfMap[], tools: DocumentTools): Promise<number | null> {
  const parts = documented(maps);
  const total = parts.reduce((sum, part) => sum + part.entries.length, 0);
  let [first, index] = [null as number | null, 0];
  for (const { map, entries } of parts) {
    for (const entry of entries) {
      tools.signal?.throwIfAborted();
      index += 1;
      tools.progress?.(index, total);
      const picture = await pictureOf(entry.image, tools);
      tools.signal?.throwIfAborted();
      const shape = picture ?? { width: entry.image.width_px, height: entry.image.height_px };
      pen.add('a4', shape.width > shape.height ? 'landscape' : 'portrait');
      first ??= pen.doc.getNumberOfPages();
      writeEntry(pen, map, entry, picture, tools);
    }
  }
  return first;
}
