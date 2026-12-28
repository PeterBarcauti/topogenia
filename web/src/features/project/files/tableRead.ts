// tableRead.ts
// The rows of a table to open as a process (plan 3.1, L5): a CSV of the RFC 4180, its separator read on its first line, its text decoded by the shared function of the files received (ADR 149, point 4), or the sheets of a workbook read by exceljs loaded on demand, the values computed and never the formulas; a workbook given to exceljs only within the bounds of a file opened, its size, its archive and its grid (CYB-01).

import type { Workbook } from 'exceljs';
import { OPENED_BYTES_MAX } from './collection.ts';
import { TableError } from './tableImport.ts';

/**
 * The bounds of a workbook read in the page (CYB-01), those the application already applies to a file opened: its bytes, the
 * largest file the opening reads (`OPENED_BYTES_MAX`, the request of the host `PmapApi.OpeningLimit`); its entries, those of
 * an Office file the host reads for its text (`OfficeLimits.Default.MaxEntries`); its entries inflated, all of them, the most
 * the host inflates for one entry of such a file (`OfficeLimits.Default.Entry`: the page holds every entry at once); the
 * number of its last row, 20 000 rows under a header, the lines of a Mermaid diagram opened (`mermaidImport.ts`); the cells
 * of a row, those of the widest sheet the application writes, its RACI matrix: a code, a label and the 200 lanes of a map
 * (format-pmap.md 2.3). A workbook of translations has more rows, those the host takes, given to {@link boundedWorkbook}.
 */
export const WORKBOOK_BOUNDS = { bytes: OPENED_BYTES_MAX, entries: 10_000, inflated: 64 * 1024 * 1024, rows: 20_000 + 1, cells: 2 + 200 } as const;

/** A sheet as rows of texts, its name kept. */
export interface TableSheet {
  readonly name: string;
  readonly rows: readonly (readonly string[])[];
}

/** Rows without the empty ones that end them. */
const withoutEmptyEnd = (rows: string[][]): string[][] => {
  let end = rows.length;
  while (end > 0 && (rows[end - 1] ?? []).length === 0) end--;
  return rows.slice(0, end);
};

/** The separators a CSV may use, the first that splits its first line the most. */
const SEPARATORS = [';', ',', '\t'] as const;

/** The separator of a CSV: the one found most often outside quotes on its first line; the semicolon of Excel in French by default. */
export function separatorOf(text: string): string {
  const line = text.split(/\r?\n/, 1)[0] ?? '';
  let quoted = false;
  const counts = new Map<string, number>(SEPARATORS.map((separator) => [separator, 0]));
  for (const char of line) {
    if (char === '"') quoted = !quoted;
    else if (!quoted && counts.has(char)) counts.set(char, (counts.get(char) ?? 0) + 1);
  }
  return [...counts.entries()].reduce<[string, number]>((best, entry) => (entry[1] > best[1] ? entry : best), [';', 0])[0];
}

/** The rows of a CSV (RFC 4180): fields in quotes, a quote doubled inside, line ends inside a quoted field; an empty line kept empty, so that each row keeps its line, the empty ones at the end left out. */
export function csvRows(text: string, separator = separatorOf(text)): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const end = () => {
    row.push(field);
    field = '';
  };
  for (let index = 0; index < text.length; index++) {
    const char = text[index] ?? '';
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        field += '"';
        index++;
      } else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"' && field === '') quoted = true;
    else if (char === separator) end();
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[index + 1] === '\n') index++;
      end();
      rows.push(row);
      row = [];
    } else field += char;
  }
  if (field !== '' || row.length > 0) {
    end();
    rows.push(row);
  }
  return withoutEmptyEnd(rows.map((cells) => (cells.some((cell) => cell.trim() !== '') ? cells : [])));
}

/**
 * A date of a cell: a duration of Excel (`[h]:mm`, a date of its epoch of 1899) in hours, which a delay reads; a day in ISO;
 * nothing for a date out of range.
 */
function dateText(date: Date): string {
  const time = date.getTime();
  if (!Number.isFinite(time)) return '';
  if (date.getUTCFullYear() < 1900) return `${String(Math.round(((time - Date.UTC(1899, 11, 30)) / 3_600_000) * 100) / 100)} h`;
  return date.toISOString().slice(0, 10);
}

/** The text of a cell of exceljs: its value, the result of its formula, its rich text joined, the text of its link, a date in ISO. */
export function cellText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (value instanceof Date) return dateText(value);
  if (typeof value === 'object') {
    const cell = value as { result?: unknown; richText?: readonly { text: string }[]; text?: unknown };
    if ('result' in cell) return cellText(cell.result);
    if (cell.richText !== undefined) return cell.richText.map((part) => part.text).join('');
    if ('text' in cell) return cellText(cell.text);
  }
  return '';
}

const unreadable = () => new TableError('files.unreadable');

/** The signatures of the records of a ZIP archive (APPNOTE.TXT 4.3.7, 4.3.12, 4.3.16) and the mark of a field of ZIP64. */
const LOCAL_HEADER = 0x04034b50;
const CENTRAL_HEADER = 0x02014b50;
const DIRECTORY_END = 0x06054b50;
const WIDE = 0xffffffff;

/**
 * An entry as the central directory gives it: its name as JSZip reads it (that of its local header, in UTF-8), its method, its
 * bytes stored, its size once inflated, where its local header and its bytes start, where its central record starts and its length.
 */
interface ArchiveEntry {
  readonly name: string;
  readonly method: number;
  readonly packed: number;
  readonly size: number;
  readonly local: number;
  readonly start: number;
  readonly central: number;
  readonly record: number;
}

/**
 * The entry whose central record starts at `at`, its local header checked; TableError for an entry JSZip (which exceljs reads
 * with) would read otherwise or not at all: encrypted, of a method other than stored or deflated, of a field of ZIP64, a stored
 * entry whose sizes differ, or bytes outside the entries.
 */
function entryAt(view: DataView, at: number, directory: number): ArchiveEntry {
  const [flags, method] = [view.getUint16(at + 8, true), view.getUint16(at + 10, true)];
  const [packed, size, local] = [view.getUint32(at + 20, true), view.getUint32(at + 24, true), view.getUint32(at + 42, true)];
  if ((flags & 1) !== 0 || (method !== 0 && method !== 8) || [packed, size, local].includes(WIDE) || (method === 0 && packed !== size)) throw unreadable();
  if (local + 30 > directory || view.getUint32(local, true) !== LOCAL_HEADER) throw unreadable();
  const named = view.getUint16(local + 26, true);
  const start = local + 30 + named + view.getUint16(local + 28, true);
  if (start + packed > directory) throw unreadable();
  const record = 46 + view.getUint16(at + 28, true) + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  const name = new TextDecoder().decode(new Uint8Array(view.buffer, view.byteOffset + local + 30, named));
  return { name, method, packed, size, local, start, central: at, record };
}

/**
 * The entries of an archive read from its central directory, found where JSZip finds it (the last signature of its end), its
 * records each after the other up to that end; TableError for more entries than the bound, for a ZIP64 or a split archive, or
 * for a directory that does not end where its end says.
 */
function entriesOf(view: DataView): ArchiveEntry[] {
  let end = view.byteLength - 4;
  while (end >= 0 && view.getUint32(end, true) !== DIRECTORY_END) end--;
  if (end < 0 || end + 22 > view.byteLength || end + 22 + view.getUint16(end + 20, true) > view.byteLength) throw unreadable();
  const counts = [4, 6, 8, 10].map((field) => view.getUint16(end + field, true));
  const [size, directory] = [view.getUint32(end + 12, true), view.getUint32(end + 16, true)];
  const count = counts[3] ?? 0;
  if (counts.includes(0xffff) || size === WIDE || directory === WIDE || directory + size !== end || count > WORKBOOK_BOUNDS.entries) throw unreadable();
  const entries: ArchiveEntry[] = [];
  let at = directory;
  for (let index = 0; index < count; index++) {
    if (at + 46 > end || view.getUint32(at, true) !== CENTRAL_HEADER) throw unreadable();
    const entry = entryAt(view, at, directory);
    entries.push(entry);
    at += entry.record;
  }
  if (at !== end) throw unreadable();
  return entries;
}

/** The bytes fed at a time to the inflation: deflate makes 1 032 bytes of one at most, so a slice inflates to some 16 MB at most. */
const SLICE = 16 * 1024;

/** The bytes a deflated entry inflates to, counted as they come and stopped at the first byte beyond `size`; null beyond it, short of it, or for bytes that are no deflate. */
async function inflated(data: Uint8Array<ArrayBuffer>, size: number): Promise<Uint8Array<ArrayBuffer> | null> {
  const stream = new DecompressionStream('deflate-raw');
  const writer = stream.writable.getWriter();
  const reader = stream.readable.getReader();
  const fed = (async () => {
    for (let at = 0; at < data.length; at += SLICE) await writer.write(data.subarray(at, at + SLICE));
    await writer.close();
  })().catch(() => undefined);
  const content = new Uint8Array(size);
  let filled = 0;
  try {
    for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
      if (filled + chunk.value.byteLength > size) {
        await reader.cancel();
        return null;
      }
      content.set(chunk.value, filled);
      filled += chunk.value.byteLength;
    }
    return filled === size ? content : null;
  } catch {
    return null;
  } finally {
    await fed;
  }
}

/**
 * The elements of a sheet whose ranges exceljs develops cell by cell at its load, left unread by it (second reading of
 * CYB-01): the widths of columns and the validations of cells, from which no reading takes a value; the merges, which the
 * reading of a table reads itself, clipped to the grid (`mergesOf`).
 */
const IGNORED_NODES: readonly string[] = ['cols', 'mergeCells', 'dataValidations'];

/** The name of the tags of the defined names (`definedName`, `definedNames`), whose ranges exceljs develops cell by cell, renamed with their first letter. */
const DEFINED_NAME = new TextEncoder().encode('definedName');
const [LESS_THAN, SLASH, RENAMED] = [0x3c, 0x2f, 0x78];

/**
 * A copy of the bytes of an entry whose tags of defined names are renamed, their length kept (`<definedNames>` becomes
 * `<xefinedNames>`): exceljs knows them no longer and develops none of their ranges, the readings taking none; null when
 * the entry has none. Any entry, whatever its name: a tag in a comment renamed changes nothing.
 */
function withoutDefinedNames(content: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer> | null {
  let renamed: Uint8Array<ArrayBuffer> | null = null;
  for (let at = indexOfBytes(content, DEFINED_NAME, 0); at >= 0; at = indexOfBytes(content, DEFINED_NAME, at + 1)) {
    if (content[at - 1] === LESS_THAN || (content[at - 1] === SLASH && content[at - 2] === LESS_THAN)) {
      renamed ??= content.slice();
      renamed[at] = RENAMED;
    }
  }
  return renamed;
}

/** Where a sequence of bytes first stands in a content from `from`; -1 when it does not. */
function indexOfBytes(content: Uint8Array, sequence: Uint8Array, from: number): number {
  for (let at = content.indexOf(sequence[0] ?? 0, from); at >= 0; at = content.indexOf(sequence[0] ?? 0, at + 1))
    if (sequence.every((code, index) => content[at + index] === code)) return at;
  return -1;
}

const SPACES: ReadonlySet<number | undefined> = new Set([0x20, 0x09, 0x0a, 0x0d]);
const [EQUALS, QUOTE, APOSTROPHE, GREATER_THAN] = [0x3d, 0x22, 0x27, 0x3e];
const ENTITIES: Readonly<Record<string, string>> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };

/** An attribute value as an XML parser gives it: its entities and its references of characters replaced. */
function attributeValue(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes).replace(/&(#x[0-9a-f]{1,6}|#[0-9]{1,7}|[a-z]+);/gi, (whole, name: string) => {
    if (!name.startsWith('#')) return ENTITIES[name] ?? whole;
    const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
    return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}

/**
 * The attributes of the start tag whose name ends at `from` and where it ends: names, `=`, values in quotes or apostrophes;
 * null for a tag that does not read so, undefined for a value never closed (the rest is no XML).
 */
function attributesAt(content: Uint8Array, from: number): { readonly attributes: ReadonlyMap<string, string>; readonly end: number } | null | undefined {
  const attributes = new Map<string, string>();
  let at = from;
  if (!SPACES.has(content[at]) && content[at] !== SLASH && content[at] !== GREATER_THAN) return null;
  for (;;) {
    while (SPACES.has(content[at])) at++;
    if (at >= content.length) return undefined;
    if (content[at] === SLASH || content[at] === GREATER_THAN) return { attributes, end: at };
    const start = at;
    while (at < content.length && !SPACES.has(content[at]) && ![EQUALS, GREATER_THAN, SLASH].includes(content[at] ?? 0)) at++;
    const name = new TextDecoder().decode(content.subarray(start, at));
    while (SPACES.has(content[at])) at++;
    if (content[at] !== EQUALS || name === '') return null;
    at++;
    while (SPACES.has(content[at])) at++;
    const quote = content[at];
    if (quote !== QUOTE && quote !== APOSTROPHE) return null;
    const close = content.indexOf(quote, at + 1);
    if (close < 0) return undefined;
    attributes.set(name, attributeValue(content.subarray(at + 1, close)));
    at = close + 1;
  }
}

/** The attributes of each start tag of an element in a content (`<mergeCell ref="A1:B2"/>`), each byte read a bounded number of times. */
function tagsOf(content: Uint8Array, element: string): ReadonlyMap<string, string>[] {
  const opening = new TextEncoder().encode(`<${element}`);
  const tags: ReadonlyMap<string, string>[] = [];
  for (let at = indexOfBytes(content, opening, 0); at >= 0;) {
    const tag = attributesAt(content, at + opening.length);
    if (tag === undefined) break;
    if (tag !== null) tags.push(tag.attributes);
    at = indexOfBytes(content, opening, tag === null ? at + 1 : tag.end);
  }
  return tags;
}

/** A merge of a sheet clipped to the grid of the bounds: its first and last row and column, counted from 1. */
export interface Merge {
  readonly top: number;
  readonly left: number;
  readonly bottom: number;
  readonly right: number;
}

const CORNER = /^\$?([A-Z]{1,3})\$?([1-9][0-9]{0,6})$/;
/** The number of a column by its letters (`A` is 1, `GT` is 202). */
function columnOf(letters: string): number {
  let column = 0;
  for (let index = 0; index < letters.length; index++) column = column * 26 + letters.charCodeAt(index) - 64;
  return column;
}

/** The merge of a reference (`A1:B2`, `$A$1:$B$2`) clipped to the rows and the cells of the bounds; null for no range of two corners or for one wholly outside the grid. */
function clippedMerge(reference: string): Merge | null {
  const corners = reference.split(':').map((corner) => CORNER.exec(corner));
  const [first, last] = corners;
  if (corners.length !== 2 || first?.[1] === undefined || first[2] === undefined || last?.[1] === undefined || last[2] === undefined) return null;
  const [rows, columns] = [[Number(first[2]), Number(last[2])], [columnOf(first[1]), columnOf(last[1])]];
  const [top, left] = [Math.min(...rows), Math.min(...columns)];
  if (top > WORKBOOK_BOUNDS.rows || left > WORKBOOK_BOUNDS.cells) return null;
  return { top, left, bottom: Math.min(Math.max(...rows), WORKBOOK_BOUNDS.rows), right: Math.min(Math.max(...columns), WORKBOOK_BOUNDS.cells) };
}

/** The parts of a workbook its sheets are found by, named as exceljs names them; a part of a sheet as exceljs tells one. */
const [WORKBOOK_PART, RELATIONS_PART, SHEET_PART] = ['xl/workbook.xml', 'xl/_rels/workbook.xml.rels', /xl\/worksheets\/sheet(\d+)[.]xml/];

/**
 * The merges of each sheet by the name exceljs gives it, as exceljs finds a sheet: each sheet of the workbook, its relation,
 * the part its target names, the name cut at 31 characters; a sheet without merges left out.
 */
function mergesBySheet(workbook: Uint8Array, relations: Uint8Array, sheets: ReadonlyMap<string, readonly Merge[]>): Map<string, readonly Merge[]> {
  const targets = new Map(tagsOf(relations, 'Relationship').map((relation) => [relation.get('Id') ?? '', relation.get('Target') ?? '']));
  const merges = new Map<string, readonly Merge[]>();
  for (const sheet of tagsOf(workbook, 'sheet')) {
    const target = targets.get(sheet.get('r:id') ?? '');
    const found = target === undefined ? undefined : sheets.get(`xl/${target.replace(/^(\s|\/xl\/)+/, '')}`);
    if (found !== undefined && found.length > 0) merges.set((sheet.get('name') ?? '').slice(0, 31), found);
  }
  return merges;
}

/**
 * The cells each merge covers given the text of its first cell, as exceljs gave them (a lane merged over the rows of its
 * steps names each of them), the rows a merge reaches made; TableError for merges that overlap, which exceljs refused. Each
 * cell of the grid is written once at most: the work is bounded by the grid, whatever the number of merges.
 */
function withMerges(rows: (string[] | undefined)[], merges: readonly Merge[]): void {
  const width = merges.reduce((most, merge) => Math.max(most, merge.right), 0);
  const covered = new Uint8Array(width * merges.reduce((most, merge) => Math.max(most, merge.bottom), 0));
  for (const merge of merges) {
    const text = rows[merge.top - 1]?.[merge.left - 1] ?? '';
    for (let row = merge.top; row <= merge.bottom; row++) {
      const cells = (rows[row - 1] ??= []);
      for (let column = merge.left; column <= merge.right; column++) {
        const at = (row - 1) * width + column - 1;
        if (covered[at] === 1) throw unreadable();
        covered[at] = 1;
        cells[column - 1] = text;
      }
    }
  }
}

let crcTable: Uint32Array | null = null;

/** The CRC-32 of a content stored (APPNOTE.TXT 4.4.7). */
function crc32(content: Uint8Array): number {
  crcTable ??= Uint32Array.from({ length: 256 }, (_, index) => {
    let crc = index;
    for (let bit = 0; bit < 8; bit++) crc = (crc & 1) !== 0 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
    return crc >>> 0;
  });
  let crc = 0xffffffff;
  for (let at = 0; at < content.length; at++) crc = (crcTable[(crc ^ (content[at] ?? 0)) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** The fields of a local header (`shift` 0) or of a central record (`shift` 2) made those of a content stored as it is, without a data descriptor. */
function storedAs(header: Uint8Array<ArrayBuffer>, shift: number, content: Uint8Array): void {
  const view = new DataView(header.buffer);
  view.setUint16(6 + shift, view.getUint16(6 + shift, true) & ~0x0008, true);
  view.setUint16(8 + shift, 0, true);
  view.setUint32(14 + shift, crc32(content), true);
  view.setUint32(18 + shift, content.length, true);
  view.setUint32(22 + shift, content.length, true);
}

/**
 * The archive written again, each entry in the order of its directory: as it was, its local header, name and bytes copied,
 * or stored as it is for an entry whose content is renamed; then the directory, its records copied with their new places.
 */
function rebuilt(bytes: Uint8Array<ArrayBuffer>, entries: readonly ArchiveEntry[], renamed: ReadonlyMap<ArchiveEntry, Uint8Array<ArrayBuffer>>): ArrayBuffer {
  const parts: Uint8Array[] = [];
  const records: Uint8Array[] = [];
  let offset = 0;
  for (const entry of entries) {
    const content = renamed.get(entry);
    const local = bytes.slice(entry.local, entry.start);
    const record = bytes.slice(entry.central, entry.central + entry.record);
    if (content !== undefined) {
      storedAs(local, 0, content);
      storedAs(record, 2, content);
    }
    new DataView(record.buffer).setUint32(42, offset, true);
    const data = content ?? bytes.subarray(entry.start, entry.start + entry.packed);
    parts.push(local, data);
    records.push(record);
    offset += local.length + data.length;
  }
  const end = new Uint8Array(22);
  const view = new DataView(end.buffer);
  view.setUint32(0, DIRECTORY_END, true);
  view.setUint16(8, entries.length, true);
  view.setUint16(10, entries.length, true);
  view.setUint32(12, records.reduce((sum, record) => sum + record.length, 0), true);
  view.setUint32(16, offset, true);
  const all = [...parts, ...records, end];
  const archive = new Uint8Array(all.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of all) {
    archive.set(part, at);
    at += part.length;
  }
  return archive.buffer;
}

/**
 * The bytes exceljs reads, once the archive is one JSZip reads as here, of entries few enough and apart from each other (the
 * overlap of a bomb inflates one content many times), each inflating to the size it declares and all within the bound;
 * written again when an entry carries defined names; with the merges of its sheets read from their parts. TableError otherwise.
 */
async function checkedArchive(bytes: Uint8Array<ArrayBuffer>): Promise<{ readonly loaded: ArrayBuffer; readonly merges: Map<string, readonly Merge[]> }> {
  const entries = entriesOf(new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength));
  if (entries.reduce((sum, entry) => sum + entry.size, 0) > WORKBOOK_BOUNDS.inflated) throw unreadable();
  const spans = entries.map((entry) => [entry.local, entry.start + entry.packed] as const).sort((one, other) => one[0] - other[0]);
  if (spans.some(([from], index) => index > 0 && from < (spans[index - 1]?.[1] ?? 0))) throw unreadable();
  const renamed = new Map<ArchiveEntry, Uint8Array<ArrayBuffer>>();
  const parts = new Map<string, Uint8Array>();
  const sheets = new Map<string, readonly Merge[]>();
  for (const entry of entries) {
    const stored = bytes.subarray(entry.start, entry.start + entry.packed);
    const content = entry.method === 8 ? await inflated(stored, entry.size) : stored;
    if (content === null) throw unreadable();
    const path = entry.name.replace(/^\//, '');
    if (path === WORKBOOK_PART || path === RELATIONS_PART) parts.set(path, content);
    else if (SHEET_PART.test(path)) sheets.set(path, tagsOf(content, 'mergeCell').map((tag) => clippedMerge(tag.get('ref') ?? '')).filter((merge) => merge !== null));
    const neutral = withoutDefinedNames(content);
    if (neutral !== null) renamed.set(entry, neutral);
  }
  const merges = mergesBySheet(parts.get(WORKBOOK_PART) ?? new Uint8Array(), parts.get(RELATIONS_PART) ?? new Uint8Array(), sheets);
  return { loaded: renamed.size === 0 ? bytes.buffer : rebuilt(bytes, entries, renamed), merges };
}

/** Whether a workbook written here could be read back: its size and its entries inflated within the bounds. */
export function readableBack(bytes: ArrayBuffer): boolean {
  return bytes.byteLength <= WORKBOOK_BOUNDS.bytes && entriesOf(new DataView(bytes)).reduce((sum, entry) => sum + entry.size, 0) <= WORKBOOK_BOUNDS.inflated;
}

/** TableError unless each sheet ends within the rows given and each of its rows within the cells of the bounds, both read without walking a row. */
function checkGrid(book: Workbook, rows: number): void {
  for (const sheet of book.worksheets) {
    const last = sheet.rowCount;
    if (last > rows) throw unreadable();
    for (let number = 1; number <= last; number++) if ((sheet.findRow(number)?.cellCount ?? 0) > WORKBOOK_BOUNDS.cells) throw unreadable();
  }
}

/** A workbook read within its bounds: that of exceljs, and the merges of its sheets by their name, clipped to the grid, which exceljs left unread. */
export interface BoundedWorkbook {
  readonly book: Workbook;
  readonly merges: ReadonlyMap<string, readonly Merge[]>;
}

/**
 * A workbook (.xlsx) read by exceljs, loaded on demand, once its size, its archive and its grid are within the bounds (CYB-01),
 * the ranges exceljs would develop cell by cell left unread and the merges read here (second reading): TableError
 * `files.open_too_large` for a file too large, `files.unreadable` for an archive or a grid beyond them. The number of the last
 * row is the one of the bounds unless the reader of the workbook names its own.
 */
export async function boundedWorkbook(bytes: ArrayBuffer, rows: number = WORKBOOK_BOUNDS.rows): Promise<BoundedWorkbook> {
  if (bytes.byteLength > WORKBOOK_BOUNDS.bytes) throw new TableError('files.open_too_large', { max: WORKBOOK_BOUNDS.bytes / (1024 * 1024) });
  const { loaded, merges } = await checkedArchive(new Uint8Array(bytes));
  const { default: ExcelJS } = await import('exceljs');
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(loaded, { ignoreNodes: [...IGNORED_NODES] });
  checkGrid(book, rows);
  return { book, merges };
}

/**
 * The sheets of a workbook (.xlsx) within its bounds, each as rows of texts, the cells of a merge given the text of its first
 * cell; exceljs loaded only when a workbook is opened.
 */
export async function workbookSheets(bytes: ArrayBuffer): Promise<TableSheet[]> {
  const { book, merges } = await boundedWorkbook(bytes);
  return book.worksheets.map((sheet) => {
    // Each row at its number, the empty ones kept empty: an uncertainty names the line of the sheet.
    const rows: (string[] | undefined)[] = [];
    sheet.eachRow((row, number) => {
      const values = Array.isArray(row.values) ? row.values.slice(1) : [];
      rows[number - 1] = values.map((value) => cellText(value).trim());
    });
    withMerges(rows, merges.get(sheet.name) ?? []);
    return { name: sheet.name, rows: withoutEmptyEnd(Array.from(rows, (cells) => (cells !== undefined && cells.some((cell) => cell !== '') ? cells : []))) };
  });
}
