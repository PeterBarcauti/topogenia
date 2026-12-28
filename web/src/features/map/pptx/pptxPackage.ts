// pptxPackage.ts
// The PowerPoint file of a deck (decision 157): the refusals first (a classification empty or of blanks; a portion without a language stops the writing of its part), no package then; the parts zipped by the zipSync of fflate alone, loaded on demand (its functions with a worker are refused by the content security policy), the XML deflated and the PNG stored as they are, every entry dated 1 January 1980, the same bytes for the same deck.

import { packageParts, type PptxDeck, type PptxPictures } from './pptxParts.ts';

/** The time of every entry of the archive, 1 January 1980 at midnight (the first day a ZIP archive can date): no hour of a writing is kept. */
const ENTRY_TIME = new Date(1980, 0, 1);

/** The level of compression of a part: an image is stored as it is (a PNG is compressed already), a text deflated. */
const levelOf = (name: string): 0 | 6 => (name.endsWith('.png') ? 0 : 6);

/** The classification a deck carries, read as unknown: a model built in a script may carry none. */
function readClassification(deck: PptxDeck): string {
  const given: unknown = (deck as { readonly classification?: { readonly text?: unknown } }).classification?.text;
  if (typeof given !== 'string' || given.trim() === '') throw new Error('the export stops: the classification cannot be read');
  return given;
}

/**
 * The bytes of the file of a deck. Without a classification, or with one of blanks, or with a portion without a
 * language, the writing stops with its error before any archive.
 */
export async function writePptx(deck: PptxDeck, pictures: PptxPictures): Promise<Uint8Array> {
  readClassification(deck);
  const parts = packageParts(deck, pictures);
  const encoder = new TextEncoder();
  const files: Record<string, [Uint8Array, { readonly level: 0 | 6 }]> = {};
  for (const part of parts) files[part.name] = [typeof part.content === 'string' ? encoder.encode(part.content) : part.content, { level: levelOf(part.name) }];
  const { zipSync } = await import('fflate');
  return zipSync(files, { mtime: ENTRY_TIME });
}
