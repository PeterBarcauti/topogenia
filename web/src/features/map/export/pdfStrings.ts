// pdfStrings.ts
// The title and the bookmarks of a PDF written so that any reader reads them back: a string whose literal form, as jsPDF writes it, would carry a bare line end byte is written in hexadecimal; any other string keeps the bytes of jsPDF.

import type { jsPDF as JsPdf } from 'jspdf';

const CARRIAGE_RETURN = 0x0d;
const LINE_FEED = 0x0a;
const BYTE_MAX = 0xff;
const CHUNK = 8192;
/** The length of an entry of the table of addresses, and of the number it starts with. */
const ENTRY = 20;
const OFFSET_DIGITS = 10;

/** The bytes of the literal form of a string, as jsPDF writes them: UTF-16 big end first after its mark when a character is above 255, else one byte a character. */
function literalBytes(text: string): number[] {
  if (!/[\u0100-\uffff]/.test(text)) return Array.from(text, (character) => character.charCodeAt(0));
  const bytes = [0xfe, 0xff];
  for (let at = 0; at < text.length; at++) bytes.push(text.charCodeAt(at) >> 8, text.charCodeAt(at) & BYTE_MAX);
  return bytes;
}

/** Whether the literal form of a string would carry a bare carriage return or line feed byte, which a strict reader folds into another byte. */
export function needsHexadecimal(text: string): boolean {
  return literalBytes(text).some((byte) => byte === CARRIAGE_RETURN || byte === LINE_FEED);
}

/** UTF-16 big end first with its mark, as a PDF hexadecimal string; a lone surrogate becomes U+FFFD. */
export function hexadecimalString(text: string): string {
  const clean = text.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '�');
  let hex = 'FEFF';
  for (let at = 0; at < clean.length; at++) hex += clean.charCodeAt(at).toString(16).toUpperCase().padStart(4, '0');
  return `<${hex}>`;
}

/** The writer of strings of the bookmarks of a document, which jsPDF keeps on the instance. */
interface OutlineWriter {
  makeString: (value: string) => string;
}

/** Bookmarks: the string writer of the instance gives hexadecimal for a string that needs it and jsPDF's own form for any other. */
export function safeOutline(doc: JsPdf): void {
  const outline = doc.outline as unknown as OutlineWriter;
  const own = outline.makeString.bind(outline);
  outline.makeString = (value) => (needsHexadecimal(value) ? hexadecimalString(value) : own(value));
}

/** A byte array as a binary string, one character a byte. */
function toBinary(bytes: Uint8Array): string {
  let out = '';
  for (let at = 0; at < bytes.length; at += CHUNK) out += String.fromCharCode(...bytes.subarray(at, at + CHUNK));
  return out;
}

/** A binary string as bytes. */
function toBytes(text: string): Uint8Array {
  const bytes = new Uint8Array(text.length);
  for (let at = 0; at < text.length; at++) bytes[at] = text.charCodeAt(at);
  return bytes;
}

/** The table of addresses of a file: where it starts, the length of its head, its entries, and the object of the information. */
interface Table {
  readonly position: number;
  readonly headLength: number;
  readonly entries: readonly { readonly offset: number; readonly kind: string }[];
  readonly info: number;
}

/** Reads the table of addresses from the end of the file, as a strict reader does; an unexpected end of file is an error. */
function readTable(text: string): Table {
  const end = /startxref\s+(\d+)\s+%%EOF\s*$/.exec(text.slice(-128));
  if (end === null) throw new Error('PDF: no startxref at the end of the file');
  const position = Number(end[1]);
  const head = /^xref\r?\n0 (\d+)\r?\n/.exec(text.slice(position, position + 40));
  if (head === null) throw new Error('PDF: startxref does not point to the table of addresses');
  const entries = Array.from({ length: Number(head[1]) }, (_unused, id) => {
    const at = position + head[0].length + id * ENTRY;
    const entry = /^(\d{10}) \d{5} ([nf]) ?\r?\n$/.exec(text.slice(at, at + ENTRY));
    if (entry === null || text.length < at + ENTRY) throw new Error(`PDF: entry ${String(id)} of the table is not ${String(ENTRY)} bytes`);
    return { offset: Number(entry[1]), kind: entry[2] ?? '' };
  });
  const info = /\/Info (\d+) 0 R/.exec(text.slice(position + head[0].length + entries.length * ENTRY));
  if (info === null) throw new Error('PDF: no information object in the trailer');
  return { position, headLength: head[0].length, entries, info: Number(info[1]) };
}

/** The literal title of the information object, which jsPDF writes after its producer; found where the object starts, never by a search through the file. */
function literalTitle(text: string, start: number, id: number): { readonly at: number; readonly length: number } {
  const pattern = /\d+ 0 obj\s*<<\s*\/Producer \((?:[^)\\]|\\[\s\S])*\)\s*\/Title (\((?:[^)\\]|\\[\s\S])*\))/y;
  pattern.lastIndex = start;
  const found = pattern.exec(text);
  if (found === null || !found[0].startsWith(`${String(id)} 0 obj`)) throw new Error('PDF: the information object does not hold a literal title after its producer');
  const value = found[1] ?? '';
  return { at: start + found[0].length - value.length, length: value.length };
}

/**
 * The retouch of the title: the information object holds it in hexadecimal when its literal form would carry a bare
 * line end; the address of each object after it and the position of the table move by the length gained. Any other
 * title, and the file of such a title, are returned as they are. An unexpected end of file is an error.
 */
export function retouchTitle(bytes: Uint8Array, title: string): Uint8Array {
  if (!needsHexadecimal(title)) return bytes;
  const text = toBinary(bytes);
  const table = readTable(text);
  const entry = table.entries[table.info];
  if (entry?.kind !== 'n' || !text.startsWith(`${String(table.info)} 0 obj`, entry.offset)) throw new Error('PDF: the address of the information object does not point to it');
  const place = literalTitle(text, entry.offset, table.info);
  const hexadecimal = hexadecimalString(title);
  const delta = hexadecimal.length - place.length;
  const entriesAt = table.position + table.headLength;
  const moved = table.entries.map((item) => (item.kind === 'n' && item.offset > entry.offset ? item.offset + delta : item.offset));
  const rewritten = table.entries.map((_item, id) => String(moved[id]).padStart(OFFSET_DIGITS, '0') + text.slice(entriesAt + id * ENTRY + OFFSET_DIGITS, entriesAt + (id + 1) * ENTRY)).join('');
  const trailer = text.slice(entriesAt + table.entries.length * ENTRY).replace(/(startxref\s+)\d+(\s+%%EOF\s*)$/, (_all, before: string, after: string) => `${before}${String(table.position + delta)}${after}`);
  return toBytes(text.slice(0, place.at) + hexadecimal + text.slice(place.at + place.length, entriesAt) + rewritten + trailer);
}

/**
 * The file of a document, the string of its bookmarks and its title safe for any reader. The title is the one given to
 * `setProperties`; every PDF of the exports ends through here.
 */
export function pdfBlob(doc: JsPdf, title: string): Blob {
  safeOutline(doc);
  const bytes = new Uint8Array(doc.output('arraybuffer'));
  return new Blob([retouchTitle(bytes, title) as BlobPart], { type: 'application/pdf' });
}
