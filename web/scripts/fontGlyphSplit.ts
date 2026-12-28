// fontGlyphSplit.ts
// ADR 139, 154: one glyph a character in a reduced TrueType face, because jsPDF keeps one character a glyph for the copy and the search (the last one written wins): each character after the first of a shared glyph gets a copy of its outline and metrics, added by increasing code point; glyf, loca (long), hmtx, maxp, hhea and a single cmap sub-table of format 4 are rewritten, the tables in the order of their tags, every checksum and head.checkSumAdjustment computed, the dates of head left as they were; a face whose table post names its glyphs, or that would pass 65 535 glyphs, is refused.

/** A character given a copy of the glyph it shared: its code point, the glyph it shared, its own glyph. */
export interface GlyphCopy {
  readonly code: number;
  readonly of: number;
  readonly glyph: number;
}

/** A face after the split: its bytes, and the copies added. */
export interface SplitFace {
  readonly bytes: Uint8Array;
  readonly copies: readonly GlyphCopy[];
}

type Tables = Map<string, Uint8Array>;

const viewOf = (bytes: Uint8Array): DataView => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/** The tables of a TrueType file by tag, each a copy of its bytes. */
function tablesOf(bytes: Uint8Array): Tables {
  const view = viewOf(bytes);
  const tables: Tables = new Map();
  for (let index = 0; index < view.getUint16(4); index++) {
    const at = 12 + 16 * index;
    const offset = view.getUint32(at + 8);
    tables.set(String.fromCharCode(...bytes.subarray(at, at + 4)), bytes.slice(offset, offset + view.getUint32(at + 12)));
  }
  return tables;
}

/** A table the split needs; a face without it stops the build. */
function tableOf(tables: Tables, tag: string): Uint8Array {
  const table = tables.get(tag);
  if (table === undefined) throw new Error(`The face has no table ${tag}.`);
  return table;
}

/** The glyph of each character of the sub-table of format 4 for Windows Unicode (platform 3, encoding 1); a later segment overwrites an earlier one. */
function charactersOf(cmap: Uint8Array): Map<number, number> {
  const view = viewOf(cmap);
  for (let index = 0; index < view.getUint16(2); index++) {
    const at = view.getUint32(8 + 8 * index);
    if (view.getUint16(4 + 8 * index) !== 3 || view.getUint16(6 + 8 * index) !== 1 || view.getUint16(at) !== 4) continue;
    const segments = view.getUint16(at + 6) / 2;
    const [ends, starts] = [at + 14, at + 16 + 2 * segments];
    const [deltas, offsets] = [starts + 2 * segments, starts + 4 * segments];
    const characters = new Map<number, number>();
    for (let segment = 0; segment < segments; segment++) {
      const [end, start, delta, range] = [view.getUint16(ends + 2 * segment), view.getUint16(starts + 2 * segment), view.getInt16(deltas + 2 * segment), view.getUint16(offsets + 2 * segment)];
      for (let code = start; code <= end && code !== 0xffff; code++) {
        const raw = range === 0 ? code : view.getUint16(offsets + 2 * segment + range + 2 * (code - start));
        const glyph = range !== 0 && raw === 0 ? 0 : (raw + delta) & 0xffff;
        if (glyph !== 0) characters.set(code, glyph);
      }
    }
    return characters;
  }
  throw new Error('The face has no cmap sub-table of format 4 for Windows Unicode.');
}

/** A segment of the sub-table: its first and last codes, and a constant delta or the glyph of each code. */
interface Segment {
  readonly start: number;
  end: number;
  readonly delta: number;
  readonly glyphs: readonly number[] | null;
}

/** The segments of the characters by increasing code: runs of a constant delta, or a list of glyphs where it is smaller; the sentinel 0xFFFF last. */
function segmentsOf(characters: ReadonlyMap<number, number>): Segment[] {
  const glyph = (code: number): number => characters.get(code) ?? 0;
  const ranges: number[][] = [];
  for (const code of [...characters.keys()].sort((a, b) => a - b)) {
    const last = ranges.at(-1);
    if (last !== undefined && last.at(-1) === code - 1) last.push(code);
    else ranges.push([code]);
  }
  const segments: Segment[] = [];
  for (const range of ranges) {
    const runs: Segment[] = [];
    for (const code of range) {
      const run = runs.at(-1);
      if (run !== undefined && glyph(code) - code === run.delta) run.end = code;
      else runs.push({ start: code, end: code, delta: glyph(code) - code, glyphs: null });
    }
    const [first = 0, last = 0] = [range[0], range.at(-1)];
    if (8 * runs.length <= 8 + 2 * range.length) segments.push(...runs);
    else segments.push({ start: first, end: last, delta: 0, glyphs: range.map(glyph) });
  }
  segments.push({ start: 0xffff, end: 0xffff, delta: 1, glyphs: null });
  return segments;
}

/** The table cmap with a single sub-table of format 4, named for Unicode (platform 0, encoding 3) and for Windows Unicode (3, 1). */
function cmapOf(characters: ReadonlyMap<number, number>): Uint8Array {
  const segments = segmentsOf(characters);
  const count = segments.length;
  const listed = segments.reduce((sum, segment) => sum + (segment.glyphs?.length ?? 0), 0);
  const length = 16 + 8 * count + 2 * listed;
  if (length > 0xffff) throw new Error('The cmap sub-table of format 4 passes 64 KB.');
  const table = new Uint8Array(20 + length);
  const view = viewOf(table);
  [0, 2, 0, 3].forEach((value, index) => { view.setUint16(2 * index, value); });
  view.setUint32(8, 20);
  [3, 1].forEach((value, index) => { view.setUint16(12 + 2 * index, value); });
  view.setUint32(16, 20);
  const power = 2 ** Math.floor(Math.log2(count));
  [4, length, 0, 2 * count, 2 * power, Math.log2(power), 2 * count - 2 * power].forEach((value, index) => { view.setUint16(20 + 2 * index, value); });
  let listedAt = 0;
  segments.forEach((segment, index) => {
    view.setUint16(20 + 14 + 2 * index, segment.end);
    view.setUint16(20 + 16 + 2 * count + 2 * index, segment.start);
    view.setUint16(20 + 16 + 4 * count + 2 * index, segment.glyphs === null ? ((segment.delta % 0x10000) + 0x10000) % 0x10000 : 0);
    const rangeAt = 16 + 6 * count + 2 * index;
    if (segment.glyphs === null) return;
    view.setUint16(20 + rangeAt, 16 + 8 * count + 2 * listedAt - rangeAt);
    segment.glyphs.forEach((glyph, k) => { view.setUint16(20 + 16 + 8 * count + 2 * (listedAt + k), glyph); });
    listedAt += segment.glyphs.length;
  });
  return table;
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

/** The font file from its tables, in the order of their tags, each on four bytes padded with zeros, every checksum and head.checkSumAdjustment computed. */
function assemble(tables: Tables): Uint8Array {
  const tags = [...tables.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const count = tags.length;
  const power = 2 ** Math.floor(Math.log2(count));
  let offset = 12 + 16 * count;
  const placed = tags.map((tag) => {
    const at = offset;
    offset += Math.ceil(tableOf(tables, tag).length / 4) * 4;
    return at;
  });
  const out = new Uint8Array(offset);
  const view = viewOf(out);
  [0x0001, 0x0000, count, 16 * power, Math.log2(power), 16 * count - 16 * power].forEach((value, index) => { view.setUint16(2 * index, value); });
  viewOf(tableOf(tables, 'head')).setUint32(8, 0);
  tags.forEach((tag, index) => {
    const [table, at] = [tableOf(tables, tag), 12 + 16 * index];
    for (let k = 0; k < 4; k++) out[at + k] = tag.charCodeAt(k);
    view.setUint32(at + 4, checksumOf(table));
    view.setUint32(at + 8, placed[index] ?? 0);
    view.setUint32(at + 12, table.length);
    out.set(table, placed[index]);
  });
  view.setUint32((placed[tags.indexOf('head')] ?? 0) + 8, (0xb1b0afba - checksumOf(out)) >>> 0);
  return out;
}

/**
 * The face with one glyph a character: each character after the first of a shared glyph, by increasing code point, gets
 * a copy of that glyph. A face whose table post names its glyphs (any version but 3.0) is refused, its names would no
 * longer match the glyphs; so is a face the copies would take past the 65 535 glyphs maxp and hhea count.
 */
export function splitGlyphs(bytes: Uint8Array): SplitFace {
  const tables = tablesOf(bytes);
  const post = viewOf(tableOf(tables, 'post')).getUint32(0);
  if (post !== 0x00030000) throw new Error(`The face has a table post of version 0x${post.toString(16).padStart(8, '0')}: the split adds glyphs without names, version 3.0 only.`);
  const [head, hhea, maxp] = [viewOf(tableOf(tables, 'head')), viewOf(tableOf(tables, 'hhea')), viewOf(tableOf(tables, 'maxp'))];
  const [glyf, loca, metrics] = [tableOf(tables, 'glyf'), viewOf(tableOf(tables, 'loca')), viewOf(tableOf(tables, 'hmtx'))];
  const glyphs = maxp.getUint16(4);
  const long = head.getInt16(50) === 1;
  const at = (glyph: number): number => (long ? loca.getUint32(4 * glyph) : 2 * loca.getUint16(2 * glyph));
  const longMetrics = hhea.getUint16(34);
  const metric = (glyph: number): readonly [number, number] => (glyph < longMetrics
    ? [metrics.getUint16(4 * glyph), metrics.getInt16(4 * glyph + 2)]
    : [metrics.getUint16(4 * (longMetrics - 1)), metrics.getInt16(4 * longMetrics + 2 * (glyph - longMetrics))]);
  const characters = charactersOf(tableOf(tables, 'cmap'));
  const seen = new Set<number>();
  const copies: GlyphCopy[] = [];
  for (const code of [...characters.keys()].sort((a, b) => a - b)) {
    const glyph = characters.get(code) ?? 0;
    if (!seen.has(glyph)) {
      seen.add(glyph);
      continue;
    }
    copies.push({ code, of: glyph, glyph: glyphs + copies.length });
    characters.set(code, glyphs + copies.length - 1);
  }
  const total = glyphs + copies.length;
  if (total > 0xffff) throw new Error(`The split would give ${total} glyphs, more than the 65535 a TrueType face counts.`);
  const source = (glyph: number): number => (glyph < glyphs ? glyph : (copies[glyph - glyphs]?.of ?? 0));
  const pieces = Array.from({ length: total }, (_, glyph) => glyf.subarray(at(source(glyph)), at(source(glyph) + 1)));
  const offsets = [0];
  for (const piece of pieces) offsets.push((offsets.at(-1) ?? 0) + Math.ceil(piece.length / 4) * 4);
  const outlines = new Uint8Array(offsets.at(-1) ?? 0);
  pieces.forEach((piece, index) => { outlines.set(piece, offsets[index]); });
  const offsetsTable = new Uint8Array(4 * offsets.length);
  offsets.forEach((offset, index) => { viewOf(offsetsTable).setUint32(4 * index, offset); });
  const advances = new Uint8Array(4 * total);
  for (let glyph = 0; glyph < total; glyph++) {
    const [advance, bearing] = metric(source(glyph));
    viewOf(advances).setUint16(4 * glyph, advance);
    viewOf(advances).setInt16(4 * glyph + 2, bearing);
  }
  maxp.setUint16(4, total);
  hhea.setUint16(34, total);
  head.setInt16(50, 1);
  for (const [tag, table] of [['glyf', outlines], ['loca', offsetsTable], ['hmtx', advances], ['cmap', cmapOf(characters)]] as const) tables.set(tag, table);
  return { bytes: assemble(tables), copies };
}
