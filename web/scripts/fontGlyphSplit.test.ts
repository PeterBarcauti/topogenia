// fontGlyphSplit.test.ts
// ADR 139, 154: one glyph a character in each face the subsetter gives for the fonts of REDUCED_FONTS, read as jsPDF reads it: no glyph serving two characters and one cmap sub-table of format 4, each character keeping its drawing and its advance, the copies added by increasing code point, the tables in the order of their tags with every checksum right, the dates of the head table untouched.

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { REDUCED_FONTS } from '../vite.config.ts';
import { splitGlyphs, type SplitFace } from './fontGlyphSplit.ts';
import { repertoire, sourceFilesOf, SUBSETTER_FILE, subsetFace, subsetterOf } from './fontSubset.ts';

const resolve = createRequire(import.meta.url).resolve;
const viewOf = (bytes: Uint8Array): DataView => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/** The font as jsPDF opens it when it writes: its sub-table of Unicode, its offsets of drawings and its metrics. */
interface OpenedFont {
  readonly cmap: { readonly unicode: { readonly codeMap: Readonly<Record<string, number>> } };
  readonly loca: { indexOf(glyph: number): number; lengthOf(glyph: number): number };
  readonly hmtx: { forGlyph(glyph: number): { readonly advance: number; readonly lsb: number } };
}

/** A record of the directory of tables: tag, checksum, offset, length. */
interface TableRecord {
  readonly tag: string;
  readonly checksum: number;
  readonly offset: number;
  readonly length: number;
}

function directoryOf(bytes: Uint8Array): TableRecord[] {
  const view = viewOf(bytes);
  return Array.from({ length: view.getUint16(4) }, (_, index) => {
    const at = 12 + 16 * index;
    return { tag: String.fromCharCode(...bytes.subarray(at, at + 4)), checksum: view.getUint32(at + 4), offset: view.getUint32(at + 8), length: view.getUint32(at + 12) };
  });
}

function tableOf(bytes: Uint8Array, tag: string): Uint8Array {
  const record = directoryOf(bytes).find((entry) => entry.tag === tag);
  if (record === undefined) throw new Error(`No table ${tag}.`);
  return bytes.subarray(record.offset, record.offset + record.length);
}

/** The sum of the big-endian 32-bit words of some bytes, padded with zeros to four. */
function checksumOf(bytes: Uint8Array): number {
  const padded = new Uint8Array(Math.ceil(bytes.length / 4) * 4);
  padded.set(bytes);
  const view = viewOf(padded);
  let sum = 0;
  for (let at = 0; at < padded.length; at += 4) sum = (sum + view.getUint32(at)) >>> 0;
  return sum;
}

/** The glyph jsPDF gives each character it reads, glyph 0 left out. */
const glyphsOf = (font: OpenedFont): Map<number, number> =>
  new Map(Object.entries(font.cmap.unicode.codeMap).map(([code, glyph]) => [Number(code), glyph] as const).filter(([, glyph]) => glyph > 0));

const glyphCountOf = (bytes: Uint8Array): number => viewOf(tableOf(bytes, 'maxp')).getUint16(4);

/** The outline of a glyph as its bytes in the table glyf. */
const drawingOf = (bytes: Uint8Array, font: OpenedFont, glyph: number): Uint8Array =>
  tableOf(bytes, 'glyf').subarray(font.loca.indexOf(glyph), font.loca.indexOf(glyph) + font.loca.lengthOf(glyph));

/** The same outline: the bytes of the first one, padded with zeros to four bytes as the split aligns each glyph. */
const sameDrawing = (before: Uint8Array, after: Uint8Array): boolean =>
  after.length === Math.ceil(before.length / 4) * 4 && before.every((byte, index) => after[index] === byte) && after.subarray(before.length).every((byte) => byte === 0);

/** A TrueType file written here, not by the tool: empty glyphs, one long metric, each character its own segment of format 4 (the sentinel last), and a table post of the version given. */
function syntheticFont(glyphs: number, characters: ReadonlyMap<number, number>, post: number): Uint8Array {
  const table = (length: number, write: (view: DataView) => void): Uint8Array => {
    const bytes = new Uint8Array(length);
    write(viewOf(bytes));
    return bytes;
  };
  const codes = [...[...characters.keys()].sort((a, b) => a - b), 0xffff];
  const segments = codes.length;
  const tables: readonly (readonly [string, Uint8Array])[] = [
    ['cmap', table(28 + 8 * segments, (view) => {
      [0, 1, 3, 1].forEach((value, index) => { view.setUint16(2 * index, value); });
      view.setUint32(8, 12);
      [4, 16 + 8 * segments, 0, 2 * segments].forEach((value, index) => { view.setUint16(12 + 2 * index, value); });
      codes.forEach((code, index) => {
        view.setUint16(26 + 2 * index, code);
        view.setUint16(28 + 2 * segments + 2 * index, code);
        view.setUint16(28 + 4 * segments + 2 * index, ((characters.get(code) ?? 0) - code + 0x10000) % 0x10000);
      });
    })],
    ['glyf', new Uint8Array(0)],
    ['head', table(54, (view) => { view.setUint32(0, 0x00010000); view.setUint32(12, 0x5f0f3cf5); view.setUint16(18, 1000); view.setInt16(50, 1); })],
    ['hhea', table(36, (view) => { view.setUint32(0, 0x00010000); view.setUint16(34, 1); })],
    ['hmtx', table(2 + 2 * glyphs, (view) => { view.setUint16(0, 500); })],
    ['loca', new Uint8Array(4 * (glyphs + 1))],
    ['maxp', table(6, (view) => { view.setUint32(0, 0x00005000); view.setUint16(4, glyphs); })],
    ['post', table(32, (view) => { view.setUint32(0, post); })],
  ];
  const sizes = tables.map(([, bytes]) => Math.ceil(bytes.length / 4) * 4);
  const font = new Uint8Array(12 + 16 * tables.length + sizes.reduce((sum, size) => sum + size, 0));
  const view = viewOf(font);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, tables.length);
  let offset = 12 + 16 * tables.length;
  tables.forEach(([tag, bytes], index) => {
    const at = 12 + 16 * index;
    for (let k = 0; k < 4; k++) font[at + k] = tag.charCodeAt(k);
    view.setUint32(at + 8, offset);
    view.setUint32(at + 12, bytes.length);
    font.set(bytes, offset);
    offset += sizes[index] ?? 0;
  });
  return font;
}

const faces: { readonly name: string; readonly before: Uint8Array; readonly after: SplitFace }[] = [];
let open: (bytes: Uint8Array) => OpenedFont;

beforeAll(async () => {
  const { jsPDF } = await import('jspdf');
  open = (bytes) => (jsPDF.API as unknown as { TTFFont: { open(data: Uint8Array): OpenedFont } }).TTFFont.open(bytes);
  const subsetter = await subsetterOf(new Uint8Array(readFileSync(resolve(SUBSETTER_FILE))));
  for (const font of REDUCED_FONTS) {
    const codes = repertoire(font);
    sourceFilesOf(font).forEach((file, index) => {
      const before = subsetFace(subsetter, new Uint8Array(readFileSync(file)), codes);
      faces.push({ name: font.faces[index === 0 ? 0 : 1].name, before, after: splitGlyphs(before) });
    });
  }
}, 120_000);

describe('one glyph a character in a reduced face, read as jsPDF reads it (ADR 139, 154)', () => {
  it('after the split no glyph serves two characters and the font has one cmap sub-table, of format 4', () => {
    expect(faces.length).toBe(2 * REDUCED_FONTS.length);
    for (const { before, after } of faces) {
      const [input, output] = [glyphsOf(open(before)), glyphsOf(open(after.bytes))];
      // Before, glyphs served two characters (the space and the no-break space among them); after, none, and no character is lost.
      expect(input.size - new Set(input.values()).size).toBeGreaterThan(0);
      expect(input.get(0x20)).toBe(input.get(0xa0));
      expect(output.size - new Set(output.values()).size).toBe(0);
      expect([...output.keys()]).toEqual([...input.keys()]);
      // One sub-table, of format 4, for Unicode and for Windows Unicode; its segments by increasing end code, the last one 0xFFFF.
      const cmap = viewOf(tableOf(after.bytes, 'cmap'));
      const records = Array.from({ length: cmap.getUint16(2) }, (_, index) => [cmap.getUint16(4 + 8 * index), cmap.getUint16(6 + 8 * index), cmap.getUint32(8 + 8 * index)] as const);
      expect(records.map(([platform, encoding]) => [platform, encoding])).toEqual([[0, 3], [3, 1]]);
      expect(new Set(records.map(([, , offset]) => offset)).size).toBe(1);
      const at = records[0]?.[2] ?? 0;
      expect(cmap.getUint16(at)).toBe(4);
      const segments = cmap.getUint16(at + 6) / 2;
      const ends = Array.from({ length: segments }, (_, index) => cmap.getUint16(at + 14 + 2 * index));
      const starts = Array.from({ length: segments }, (_, index) => cmap.getUint16(at + 16 + 2 * segments + 2 * index));
      expect(ends.every((end, index) => index === 0 || end > (ends[index - 1] ?? 0))).toBe(true);
      expect([ends.at(-1), starts.at(-1)]).toEqual([0xffff, 0xffff]);
    }
  });

  it('a character that shared a glyph keeps its drawing and its advance', () => {
    for (const { before, after } of faces) {
      const [first, second] = [open(before), open(after.bytes)];
      const [input, output] = [glyphsOf(first), glyphsOf(second)];
      const users = new Map<number, number>();
      for (const glyph of input.values()) users.set(glyph, (users.get(glyph) ?? 0) + 1);
      const shared = [...input].filter(([, glyph]) => (users.get(glyph) ?? 0) > 1).map(([code]) => code);
      expect(shared.length).toBeGreaterThan(3);
      // Every character, and first those that shared a glyph: the same outline, the same advance and side bearing.
      const changed = [...output].filter(([code, glyph]) => {
        const was = input.get(code) ?? 0;
        return !sameDrawing(drawingOf(before, first, was), drawingOf(after.bytes, second, glyph))
          || JSON.stringify(second.hmtx.forGlyph(glyph)) !== JSON.stringify(first.hmtx.forGlyph(was));
      });
      expect(changed).toEqual([]);
      expect(shared.every((code) => drawingOf(after.bytes, second, output.get(code) ?? 0).length > 0 || second.hmtx.forGlyph(output.get(code) ?? 0).advance > 0)).toBe(true);
    }
  });
});

describe('the copies, the tables and the dates of a split face (ADR 139, 154)', () => {
  it('the split adds its copies by increasing code point and writes the tables in the order of their tags, every checksum right', () => {
    for (const { before, after } of faces) {
      const count = glyphCountOf(before);
      const [input, output] = [glyphsOf(open(before)), glyphsOf(open(after.bytes))];
      // The copies: the characters given a new glyph, in the order of their code points, numbered from the first new glyph on.
      const copies = [...output].filter(([, glyph]) => glyph >= count).map(([code, glyph]) => ({ code, of: input.get(code) ?? 0, glyph }));
      expect(copies.length).toBeGreaterThan(0);
      expect(copies.map(({ glyph }) => glyph)).toEqual(copies.map((_, index) => count + index));
      // Each one was a later character of a glyph: an earlier one keeps that glyph.
      expect(copies.every(({ code, of }) => [...input].some(([other, glyph]) => other < code && glyph === of && output.get(other) === of))).toBe(true);
      expect(after.copies).toEqual(copies);
      expect(glyphCountOf(after.bytes)).toBe(count + copies.length);
      // The directory: tags in their binary order, tables on four bytes one after the other, padded with zeros, each checksum right.
      const view = viewOf(after.bytes);
      const records = directoryOf(after.bytes);
      const power = 2 ** Math.floor(Math.log2(records.length));
      expect([view.getUint32(0), view.getUint16(6), view.getUint16(8), view.getUint16(10)]).toEqual([0x00010000, 16 * power, Math.log2(power), 16 * (records.length - power)]);
      expect(records.map(({ tag }) => tag)).toEqual(records.map(({ tag }) => tag).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)));
      let next = 12 + 16 * records.length;
      for (const record of records) {
        expect([record.tag, record.offset]).toEqual([record.tag, next]);
        next = record.offset + Math.ceil(record.length / 4) * 4;
        expect(after.bytes.subarray(record.offset + record.length, next).every((byte) => byte === 0)).toBe(true);
        const table = after.bytes.slice(record.offset, record.offset + record.length);
        if (record.tag === 'head') table.fill(0, 8, 12);
        expect([record.tag, record.checksum]).toEqual([record.tag, checksumOf(table)]);
      }
      expect(next).toBe(after.bytes.length);
      // head.checkSumAdjustment: the whole file sums to the number the specification fixes.
      expect(checksumOf(after.bytes)).toBe(0xb1b0afba);
    }
  });

  it('the split leaves the dates of the head table as they were', () => {
    for (const { before, after } of faces) {
      const [was, is] = [tableOf(before, 'head'), tableOf(after.bytes, 'head')];
      // created and modified, as HarfBuzz gives them: never the hour of the pass.
      expect([...is.subarray(20, 36)]).toEqual([...was.subarray(20, 36)]);
      expect(viewOf(was).getUint32(24) + viewOf(was).getUint32(32)).toBeGreaterThan(0);
      // Nothing else of the table changes but the adjustment of the checksum and the long offsets of loca.
      const masked = (head: Uint8Array): number[] => [...head.slice().fill(0, 8, 12).fill(0, 50, 52)];
      expect(masked(is)).toEqual(masked(was));
      expect(viewOf(is).getInt16(50)).toBe(1);
    }
  });
});

describe('the bounds of a split face (ADR 139, 154)', () => {
  // Two characters on one glyph: the split gives the second its own copy.
  const shared = new Map([[0x41, 1], [0x42, 1]]);

  it('the split stops past 65 535 glyphs, the most maxp and hhea count, and reaches that bound', () => {
    expect(() => splitGlyphs(syntheticFont(0xffff, shared, 0x00030000))).toThrow('The split would give 65536 glyphs, more than the 65535 a TrueType face counts.');
    const reaching = splitGlyphs(syntheticFont(0xfffe, shared, 0x00030000));
    expect([glyphCountOf(reaching.bytes), viewOf(tableOf(reaching.bytes, 'hhea')).getUint16(34), reaching.copies]).toEqual([0xffff, 0xffff, [{ code: 0x42, of: 1, glyph: 0xfffe }]]);
  });

  it('the split refuses a table post that names its glyphs: its version 3.0 only, the one the subsetter writes', () => {
    for (const { before } of faces) expect(viewOf(tableOf(before, 'post')).getUint32(0)).toBe(0x00030000);
    expect(() => splitGlyphs(syntheticFont(3, shared, 0x00020000))).toThrow('The face has a table post of version 0x00020000: the split adds glyphs without names, version 3.0 only.');
    expect(splitGlyphs(syntheticFont(3, shared, 0x00030000)).copies).toEqual([{ code: 0x42, of: 1, glyph: 3 }]);
  });
});
