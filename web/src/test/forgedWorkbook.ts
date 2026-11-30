// forgedWorkbook.ts
// Workbooks written by hand for the tests of the bounds of a workbook read in the page (CYB-01): a ZIP archive whose entries, declared sizes, rows and ranges are what a test asks, the loads of exceljs counted, and guards that stop at once a walk of rows beyond the grid of Excel or a range of the whole grid developed by exceljs.

import { once } from 'node:events';
import { createRequire } from 'node:module';
import { createDeflateRaw, deflateRawSync } from 'node:zlib';
import ExcelJS from 'exceljs';

/** An entry of an archive: its name, its method (0 stored, 8 deflated), its bytes as stored, the size and the check its directory declares. */
export interface ForgedEntry {
  readonly name: string;
  readonly method: 0 | 8;
  readonly packed: Uint8Array;
  readonly size: number;
  readonly crc: number;
}

const CRC_TABLE = Array.from({ length: 256 }, (_, index) => {
  let crc = index;
  for (let bit = 0; bit < 8; bit++) crc = (crc & 1) === 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  return crc >>> 0;
});

const crc32 = (bytes: Uint8Array): number => {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
};

/** An entry deflated, its size and its check those of its content. */
export function deflated(name: string, content: string): ForgedEntry {
  const data = new TextEncoder().encode(content);
  return { name, method: 8, packed: new Uint8Array(deflateRawSync(data)), size: data.length, crc: crc32(data) };
}

/** An entry stored as it is. */
export function stored(name: string, content: string): ForgedEntry {
  const data = new TextEncoder().encode(content);
  return { name, method: 0, packed: data, size: data.length, crc: crc32(data) };
}

/** The deflated stream of `size` zero bytes, written a megabyte at a time: the content of a bomb, never held whole. */
export async function zerosDeflated(size: number): Promise<Uint8Array> {
  const deflate = createDeflateRaw({ level: 9 });
  const chunks: Buffer[] = [];
  deflate.on('data', (chunk: Buffer) => chunks.push(chunk));
  const ended = once(deflate, 'end');
  const block = Buffer.alloc(1024 * 1024);
  for (let left = size; left > 0; left -= block.length) deflate.write(left >= block.length ? block : block.subarray(0, left));
  deflate.end();
  await ended;
  return new Uint8Array(Buffer.concat(chunks));
}

/** The ZIP archive of the entries: each its local header and its bytes, then the central directory and its end (APPNOTE.TXT 4.3). */
export function zipOf(entries: readonly ForgedEntry[]): ArrayBuffer {
  const names = entries.map((entry) => new TextEncoder().encode(entry.name));
  const locals = entries.reduce((sum, entry, index) => sum + 30 + (names[index]?.length ?? 0) + entry.packed.length, 0);
  const directory = names.reduce((sum, name) => sum + 46 + name.length, 0);
  const bytes = new Uint8Array(locals + directory + 22);
  const view = new DataView(bytes.buffer);
  let local = 0;
  let central = locals;
  entries.forEach((entry, index) => {
    const name = names[index] ?? new Uint8Array();
    const header = (at: number, signature: number, shift: number) => {
      view.setUint32(at, signature, true);
      view.setUint16(at + 4 + shift, 20, true);
      view.setUint16(at + 8 + shift, entry.method, true);
      view.setUint32(at + 14 + shift, entry.crc, true);
      view.setUint32(at + 18 + shift, entry.packed.length, true);
      view.setUint32(at + 22 + shift, entry.size, true);
      view.setUint16(at + 26 + shift, name.length, true);
    };
    header(local, 0x04034b50, 0);
    bytes.set(name, local + 30);
    bytes.set(entry.packed, local + 30 + name.length);
    header(central, 0x02014b50, 2);
    view.setUint16(central + 4, 20, true);
    view.setUint32(central + 42, local, true);
    bytes.set(name, central + 46);
    local += 30 + name.length + entry.packed.length;
    central += 46 + name.length;
  });
  view.setUint32(central, 0x06054b50, true);
  view.setUint16(central + 8, entries.length, true);
  view.setUint16(central + 10, entries.length, true);
  view.setUint32(central + 12, directory, true);
  view.setUint32(central + 16, locals, true);
  return bytes.buffer;
}

/** The archive whose central record `index` points at the bytes of the record `shared`: two entries of one content, the overlap of a bomb. */
export function sharingBytes(archive: ArrayBuffer, index: number, shared: number): ArrayBuffer {
  const copy = archive.slice(0);
  const view = new DataView(copy);
  const offsets: number[] = [];
  for (let at = view.getUint32(copy.byteLength - 6, true); view.getUint32(at, true) === 0x02014b50; at += 46 + view.getUint16(at + 28, true)) offsets.push(at);
  view.setUint32((offsets[index] ?? 0) + 42, view.getUint32((offsets[shared] ?? 0) + 42, true), true);
  return copy;
}

// The namespaces of the parts are names that no reader fetches; no address is written in the sources of the interface
// (architecture rule Shipped_code_calls_no_external_address), so their root is the one of the relation types of exceljs.
const RELATION_TYPES = createRequire(import.meta.url)('exceljs/lib/xlsx/rel-type.js') as { readonly OfficeDocument: string };
const ROOT = RELATION_TYPES.OfficeDocument.slice(0, RELATION_TYPES.OfficeDocument.indexOf('/officeDocument/'));
const MAIN = `${ROOT}/spreadsheetml/2006/main`;
const RELATIONS = `${ROOT}/officeDocument/2006/relationships`;
const PACKAGE = `${ROOT}/package/2006`;

/** A row of cells of inline text at their references: `row(3, ['A3', 'x'])`. */
export const row = (number: number, ...cells: readonly (readonly [string, string])[]): string =>
  `<row r="${String(number)}">${cells.map(([reference, text]) => `<c r="${reference}" t="inlineStr"><is><t>${text}</t></is></c>`).join('')}</row>`;

/** A sheet forged: its name, the XML of its rows, and the elements of the sheet before its rows (`<cols>`) and after them (`<mergeCells>`, `<dataValidations>`). */
export interface ForgedSheet {
  readonly name: string;
  readonly rows: string;
  readonly before?: string;
  readonly after?: string;
}

/**
 * The parts of a workbook whose sheets are given, as exceljs reads a file of Excel, each written by `write` (deflated by
 * default), the elements of the workbook after its sheets (`<definedNames>`), then the entries added.
 */
export function forgedWorkbook(sheets: readonly ForgedSheet[], added: readonly ForgedEntry[] = [],
  write: (name: string, content: string) => ForgedEntry = deflated, book = ''): ArrayBuffer {
  const xml = '<?xml version="1.0" encoding="UTF-8"?>';
  const types = sheets.map((_, index) => `<Override PartName="/xl/worksheets/sheet${String(index + 1)}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`);
  const listed = sheets.map((sheet, index) => `<sheet name="${sheet.name}" sheetId="${String(index + 1)}" r:id="rId${String(index + 1)}"/>`);
  const targets = sheets.map((_, index) => `<Relationship Id="rId${String(index + 1)}" Type="${RELATIONS}/worksheet" Target="worksheets/sheet${String(index + 1)}.xml"/>`);
  return zipOf([
    write('[Content_Types].xml', `${xml}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>`
      + `<Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${types.join('')}</Types>`),
    write('_rels/.rels', `${xml}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${RELATIONS}/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    write('xl/workbook.xml', `${xml}<workbook xmlns="${MAIN}" xmlns:r="${RELATIONS}"><sheets>${listed.join('')}</sheets>${book}</workbook>`),
    write('xl/_rels/workbook.xml.rels', `${xml}<Relationships xmlns="${PACKAGE}/relationships">${targets.join('')}</Relationships>`),
    ...sheets.map((sheet, index) => write(`xl/worksheets/sheet${String(index + 1)}.xml`,
      `${xml}<worksheet xmlns="${MAIN}">${sheet.before ?? ''}<sheetData>${sheet.rows}</sheetData>${sheet.after ?? ''}</worksheet>`)),
    ...added,
  ]);
}

const FORGED_ROWS = row(1, ['A1', 'ID'], ['B1', 'Étape']) + row(2, ['A2', '1'], ['B2', 'Saisir']);
const merged = (reference: string) => ({ after: `<mergeCells count="1"><mergeCell ref="${reference}"/></mergeCells>` });
const validated = (range: string) => ({ after: `<dataValidations count="1"><dataValidation type="list" allowBlank="1" sqref="${range}"><formula1>"oui,non"</formula1></dataValidation></dataValidations>` });
const widened = (max: number) => ({ before: `<cols><col min="1" max="${String(max)}" width="18" customWidth="1"/></cols>` });
const named = (range: string) => `<definedNames><definedName name="Plage">Feuil1!${range}</definedName></definedNames>`;

/** The two rows of each of the ranged workbooks, as a sheet gives them. */
export const RANGED_ROWS: readonly (readonly string[])[] = [['ID', 'Étape'], ['1', 'Saisir']];

/**
 * The workbooks of the ranges exceljs develops cell by cell at its load (second reading of CYB-01), each of a few hundred
 * bytes and the same two rows: those of the whole grid, and those a workbook of Excel ordinarily carries.
 */
export const RANGED_WORKBOOKS = {
  colsBeyondTheGrid: forgedWorkbook([{ name: 'Feuil1', rows: FORGED_ROWS, ...widened(2_000_000_000) }]),
  mergeOfTheGrid: forgedWorkbook([{ name: 'Feuil1', rows: FORGED_ROWS, ...merged('A1:XFD1048576') }]),
  validationOfTheGrid: forgedWorkbook([{ name: 'Feuil1', rows: FORGED_ROWS, ...validated('A1:XFD1048576') }]),
  nameOfTheGrid: forgedWorkbook([{ name: 'Feuil1', rows: FORGED_ROWS }], [], deflated, named('$A$1:$XFD$1048576')),
  colsOfTheGrid: forgedWorkbook([{ name: 'Feuil1', rows: FORGED_ROWS, ...widened(16_384) }]),
  ordinaryMerge: forgedWorkbook([{ name: 'Feuil1', rows: FORGED_ROWS, ...merged('C1:D2') }]),
  validationOfAColumn: forgedWorkbook([{ name: 'Feuil1', rows: FORGED_ROWS, ...validated('B2:B1048576') }]),
  nameOfAColumn: forgedWorkbook([{ name: 'Feuil1', rows: FORGED_ROWS }], [], deflated, named('$B$2:$B$1048576')),
  /** Rows 3 to 5 002 each its text in A merged over A and B: 5 000 ordinary merges. */
  manyMerges: forgedWorkbook([{
    name: 'Feuil1', rows: FORGED_ROWS + Array.from({ length: 5000 }, (_, index) => row(index + 3, [`A${String(index + 3)}`, `L${String(index + 3)}`])).join(''),
    after: `<mergeCells count="5000">${Array.from({ length: 5000 }, (_, index) => `<mergeCell ref="A${String(index + 3)}:B${String(index + 3)}"/>`).join('')}</mergeCells>`,
  }]),
  /** The whole grid merged 2 000 times over: merges that overlap, which exceljs refused. */
  overlappingMerges: forgedWorkbook([{ name: 'Feuil1', rows: FORGED_ROWS, after: `<mergeCells count="2000">${'<mergeCell ref="A1:XFD1048576"/>'.repeat(2000)}</mergeCells>` }]),
} as const;

/** The most rows of a sheet of Excel: a walk of the rows of a sheet beyond it is the defect of CYB-01, never a workbook. */
const GRID_ROWS = 1_048_576;

interface Walked {
  readonly rowCount: number;
  eachRow: (this: Walked, ...args: unknown[]) => void;
}

/**
 * Stops at once a walk of the rows of a sheet beyond the grid of Excel, which on the code before CYB-01 runs billions of steps
 * and fills the memory of the tests; gives back the function that removes the guard.
 */
export function guardRowWalks(): () => void {
  const sheet = Object.getPrototypeOf(new ExcelJS.Workbook().addWorksheet('probe')) as Walked;
  const walk = sheet.eachRow;
  sheet.eachRow = function guarded(...args: unknown[]) {
    if (this.rowCount > GRID_ROWS) throw new Error(`a sheet of ${String(this.rowCount)} rows walked`);
    walk.apply(this, args);
  };
  return () => {
    sheet.eachRow = walk;
  };
}

interface Span {
  readonly top: number;
  readonly left: number;
  readonly bottom: number;
  readonly right: number;
}

const areaOf = (span: Span): number => (span.bottom - span.top + 1) * (span.right - span.left + 1);

/** Replaces a function of exceljs by one that throws before a range of more than `GRID_ROWS` cells is developed; gives back the restoring. */
function tripped(owner: object, key: string, tooLarge: (...args: never[]) => boolean): () => void {
  const functions = owner as Record<string, unknown>;
  const original = functions[key] as (...args: unknown[]) => unknown;
  functions[key] = function guarded(this: unknown, ...args: never[]) {
    if (tooLarge.apply(this, args)) throw new Error(`a range of the whole grid developed by ${key}`);
    return original.apply(this, args);
  };
  return () => {
    functions[key] = original;
  };
}

/**
 * Stops at once each of the four places where exceljs develops a range cell by cell at its load (second reading of CYB-01):
 * the widths of columns past the grid (`Column.fromModel`), a merge (`_mergeCellsInternal`), the addresses of a validation
 * (`Range.forEachAddress`) and the cells of a defined name (`CellMatrix.addCellEx`), beyond the cells of a column of Excel;
 * gives back the function that removes the guards.
 */
export function guardRangeWalks(): () => void {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet('probe');
  sheet.mergeCells('A1:B2');
  book.definedNames.add('probe!$A$1', 'probe');
  const merges = Object.values((sheet as unknown as { _merges: Record<string, object> })._merges);
  const matrices = Object.values((book.definedNames as unknown as { matrixMap: Record<string, object> }).matrixMap);
  const column = sheet.getColumn(1).constructor as unknown as { fromModel: (sheet: unknown, cols?: readonly { readonly max: number }[]) => unknown };
  const restores = [
    tripped(column, 'fromModel', (_sheet: unknown, cols?: readonly { readonly max: number }[]) => (cols ?? []).some((col) => col.max > 16_384)),
    tripped(Object.getPrototypeOf(sheet) as { _mergeCellsInternal: unknown }, '_mergeCellsInternal', (span: Span) => areaOf(span) > GRID_ROWS),
    tripped(Object.getPrototypeOf(merges[0]) as { forEachAddress: unknown }, 'forEachAddress', function walked(this: Span) { return areaOf(this) > GRID_ROWS; }),
    tripped(Object.getPrototypeOf(matrices[0]) as { addCellEx: unknown }, 'addCellEx', (span: Partial<Span>) => span.top !== undefined && areaOf(span as Span) > GRID_ROWS),
  ];
  return () => {
    for (const restore of restores) restore();
  };
}

/** The spy of the loads of exceljs: a workbook refused before it is read never reaches it. */
export function spyLoads() {
  const xlsx = Object.getPrototypeOf(new ExcelJS.Workbook().xlsx) as Pick<ExcelJS.Xlsx, 'load'>;
  return vi.spyOn(xlsx, 'load');
}
