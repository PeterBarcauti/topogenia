// fontCoverage.test.ts
// ADR 139, 148, 154: the table of the characters a font of the PDF carries, served by the plugin as `virtual:font-coverage`: the characters of the base plane its sub-table cmap of format 4 gives a glyph other than 0, drawn or a space or ignorable, never a combining mark, as jsPDF reads them; the two weights of a font carry the same characters, else the build stops, a reduced font read from the bytes the build produced; the plugin names no language.

import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ts from 'typescript';
import { REDUCED_FONTS, reducedFaces } from '../vite.config.ts';
import { carriedCharacters, coverageModule, coverageOf, PDF_FONTS, rangesOf } from './fontCoverage.ts';
import { splitGlyphs } from './fontGlyphSplit.ts';
import { repertoire, sourceFilesOf, SUBSETTER_FILE, subsetFace, subsetterOf } from './fontSubset.ts';

const resolve = createRequire(import.meta.url).resolve;
const [regularFile, boldFile] = PDF_FONTS.inter.map((file) => resolve(file));
const regular = new Uint8Array(readFileSync(regularFile ?? ''));
const bold = new Uint8Array(readFileSync(boldFile ?? ''));

const u16 = (value: number): number[] => [(value >> 8) & 0xff, value & 0xff];
const u32 = (value: number): number[] => [...u16(Math.floor(value / 0x10000)), ...u16(value & 0xffff)];

/** A segment of a sub-table of format 4: its first and last codes, and the glyph of its first code (by a delta) or its glyphs one by one. */
interface Segment {
  readonly first: number;
  readonly last: number;
  readonly glyph?: number;
  readonly glyphs?: readonly number[];
}

/** A sub-table of format 4 laid out as the specification writes it, its segments in order, the last one of 0xFFFF added. */
function format4(segments: readonly Segment[]): number[] {
  const all = [...segments].sort((a, b) => a.first - b.first).concat({ first: 0xffff, last: 0xffff, glyph: 0 });
  const glyphArray: number[] = [];
  const offsets = all.map((segment, index) => {
    if (segment.glyphs === undefined) return 0;
    const offset = 2 * (all.length - index) + 2 * glyphArray.length;
    glyphArray.push(...segment.glyphs);
    return offset;
  });
  const deltas = all.map((segment) => (segment.glyphs === undefined ? ((segment.glyph ?? 0) - segment.first) & 0xffff : 0));
  const body = [...all.flatMap((segment) => u16(segment.last)), ...u16(0), ...all.flatMap((segment) => u16(segment.first)), ...deltas.flatMap(u16), ...offsets.flatMap(u16), ...glyphArray.flatMap(u16)];
  return [...u16(4), ...u16(14 + body.length), ...u16(0), ...u16(2 * all.length), ...u16(0), ...u16(0), ...u16(0), ...body];
}

/** A TrueType file of the tables given, each at its offset in the directory, padded to four bytes. */
function trueType(tables: Readonly<Record<string, readonly number[]>>): Uint8Array {
  const tags = Object.keys(tables).sort();
  let offset = 12 + 16 * tags.length;
  const [records, data]: [number[], number[]] = [[], []];
  for (const tag of tags) {
    const table = tables[tag] ?? [];
    records.push(...Array.from(tag, (letter) => letter.charCodeAt(0)), ...u32(0), ...u32(offset), ...u32(table.length));
    const padded = [...table, ...Array<number>((4 - (table.length % 4)) % 4).fill(0)];
    data.push(...padded);
    offset += padded.length;
  }
  return Uint8Array.from([...u32(0x00010000), ...u16(tags.length), ...u16(0), ...u16(0), ...u16(0), ...records, ...data]);
}

/**
 * A font made here: glyph 0 and glyphs 1 and 3 drawn, glyph 2 empty. Its first sub-table (Macintosh, format 0) gives `D`,
 * its sub-table jsPDF reads (Windows Unicode, format 4) the segments given, a later one (Unicode, format 4) gives `Z`.
 */
function sampleFont(segments: readonly Segment[]): Uint8Array {
  const macintosh = [...u16(0), ...u16(262), ...u16(0), ...Array.from({ length: 256 }, (_, code) => (code === 0x44 ? 1 : 0))];
  const subtables = [{ platform: 1, encoding: 0, data: macintosh }, { platform: 3, encoding: 1, data: format4(segments) }, { platform: 0, encoding: 3, data: format4([{ first: 0x5a, last: 0x5a, glyph: 1 }]) }];
  let at = 4 + 8 * subtables.length;
  const records = subtables.flatMap((table) => {
    const record = [...u16(table.platform), ...u16(table.encoding), ...u32(at)];
    at += table.data.length;
    return record;
  });
  return trueType({
    cmap: [...u16(0), ...u16(subtables.length), ...records, ...subtables.flatMap((table) => table.data)],
    head: [...Array<number>(50).fill(0), ...u16(0), ...u16(0)],
    maxp: [...u32(0x5000), ...u16(4)],
    loca: [0, 2, 4, 4, 6].flatMap(u16),
    glyf: Array<number>(12).fill(1),
  });
}

/** Space (empty), A, B (glyph 0), C (empty, not a space), é, the combining acute (drawn), the zero width space (empty), the ideographic space (empty). */
const SEGMENTS: readonly Segment[] = [
  { first: 0x20, last: 0x20, glyph: 2 }, { first: 0x41, last: 0x43, glyphs: [1, 0, 2] }, { first: 0xe9, last: 0xe9, glyph: 3 },
  { first: 0x301, last: 0x301, glyph: 1 }, { first: 0x200b, last: 0x200b, glyph: 2 }, { first: 0x3000, last: 0x3000, glyph: 2 },
];

/** The font as jsPDF opens it when it writes: its sub-table of Unicode and the length of each drawing. */
interface OpenedFont {
  readonly cmap: { readonly unicode: { readonly codeMap: Readonly<Record<string, number>> } };
  readonly loca: { lengthOf(glyph: number): number };
}

describe('the table of the characters a font carries (ADR 139, 148)', () => {
  it('the table of a font holds the base-plane characters of its format 4 sub-table with a glyph other than 0, drawn or a space or ignorable, never a combining mark', async () => {
    // The sub-table jsPDF reads, by its segments of deltas and of glyphs: B has glyph 0, C an empty drawing, the acute is a mark; D and Z are in other sub-tables.
    expect(carriedCharacters(sampleFont(SEGMENTS))).toEqual([0x20, 0x41, 0xe9, 0x200b, 0x3000]);
    expect(rangesOf([0x20, 0x41, 0x42, 0x43, 0xe9, 0x200b])).toEqual([[0x20, 0x20], [0x41, 0x43], [0xe9, 0xe9], [0x200b, 0x200b]]);
    // Inter as jsPDF itself reads it when it writes, the same rule applied: 2 474 characters with a glyph, the 197 marks left out.
    const { jsPDF } = await import('jspdf');
    const opened = (jsPDF.API as unknown as { TTFFont: { open(data: Uint8Array): OpenedFont } }).TTFFont.open(regular);
    const glyphs = Object.entries(opened.cmap.unicode.codeMap).map(([code, glyph]) => [Number(code), glyph] as const).filter(([, glyph]) => glyph > 0);
    const marks = glyphs.filter(([code]) => /^\p{M}$/u.test(String.fromCodePoint(code)));
    const read = glyphs.filter(([code, glyph]) => !/^\p{M}$/u.test(String.fromCodePoint(code))
      && (opened.loca.lengthOf(glyph) > 0 || /^[\p{Zs}\p{Default_Ignorable_Code_Point}]$/u.test(String.fromCodePoint(code)))).map(([code]) => code);
    expect([glyphs.length, marks.length]).toEqual([2474, 197]);
    expect(carriedCharacters(regular)).toEqual(read.sort((a, b) => a - b));
    expect(read).toHaveLength(2277);
    // The spaces and the ignorables of an empty drawing are carried; a mark, a character Inter lacks, a tab, a character past the base plane are not.
    const carried = new Set(carriedCharacters(regular));
    expect([0x20, 0xa0, 0x202f, 0x200b, 0xfeff, 0x41, 0xe9].every((code) => carried.has(code))).toBe(true);
    expect([0x301, 0x34f, 0x22ef, 0x25ce, 0x9, 0x3000, 0x3042, 0x1f12f].some((code) => carried.has(code))).toBe(false);
  });

  it('the two weights carry the same characters, else the build stops', () => {
    const other = sampleFont([...SEGMENTS, { first: 0x5a, last: 0x5a, glyph: 1 }]);
    expect(() => coverageOf({ sample: [sampleFont(SEGMENTS), other] })).toThrow('The two weights of the font sample do not carry the same characters (U+005A).');
    expect(coverageOf({ sample: [sampleFont(SEGMENTS), sampleFont(SEGMENTS)] })).toEqual({ sample: [[0x20, 0x20], [0x41, 0x41], [0xe9, 0xe9], [0x200b, 0x200b], [0x3000, 0x3000]] });
    // Through the files the plugin reads, each watched; Inter, its two weights alike, is served.
    const folder = mkdtempSync(join(tmpdir(), 'font-coverage-'));
    try {
      writeFileSync(join(folder, 'regular.ttf'), sampleFont(SEGMENTS));
      writeFileSync(join(folder, 'bold.ttf'), other);
      expect(() => coverageModule({ sample: [join(folder, 'regular.ttf'), join(folder, 'bold.ttf')] }, () => undefined, {})).toThrow('do not carry the same characters');
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
    const watched: string[] = [];
    const module = coverageModule({ inter: [regularFile ?? '', boldFile ?? ''] }, (file) => watched.push(file), {});
    expect(watched).toEqual([regularFile, boldFile]);
    expect(carriedCharacters(bold)).toEqual(carriedCharacters(regular));
    expect(module).toBe(`export default ${JSON.stringify({ inter: rangesOf(carriedCharacters(regular)) })};\n`);
  });

  it('the plugin names no language', () => {
    const codes = readdirSync(join(import.meta.dirname, '..', 'src', 'shared', 'i18n', 'locales')).filter((name) => name.endsWith('.json')).map((name) => name.replace(/\.json$/, ''));
    /** The strings a script writes that name a language: a code of a language file, or the name of its file. */
    const named = (source: string, known: readonly string[]): string[] => {
      const found: string[] = [];
      const visit = (node: ts.Node): void => {
        if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateLiteralToken(node))
          && known.some((code) => node.text === code || node.text.includes(`${code}.json`))) found.push(node.text);
        ts.forEachChild(node, visit);
      };
      visit(ts.createSourceFile('probe.ts', source, ts.ScriptTarget.Latest, true));
      return found;
    };
    expect(codes.length).toBeGreaterThan(10);
    expect(named(readFileSync(join(import.meta.dirname, 'fontCoverage.ts'), 'utf8'), codes)).toEqual([]);
    // The detector is proven: a code, the name of a file, in a string or a template.
    expect(named("const first = 'ja'; const file = `${dir}/zh.json`; const word = 'japan';", ['ja', 'zh'])).toEqual(['ja', '/zh.json']);
  });
});

describe('the table of a reduced font, from the bytes the build produced (ADR 139, 154)', () => {
  it('the build stops when the two faces of a reduced font do not carry the same characters, read from the bytes produced', async () => {
    const font = REDUCED_FONTS[0];
    if (font === undefined) throw new Error('No reduced font.');
    const [reducedRegular, reducedBold] = (await reducedFaces())[font.id] ?? [new Uint8Array(), new Uint8Array()];
    const inter = { inter: [regularFile ?? '', boldFile ?? ''] as const };
    // The two faces the build produced carry the same characters: their table beside Inter's, Inter's files alone watched.
    const watched: string[] = [];
    expect(coverageModule(inter, (file) => watched.push(file), { [font.id]: [reducedRegular, reducedBold] }))
      .toBe(`export default ${JSON.stringify({ inter: rangesOf(carriedCharacters(regular)), [font.id]: rangesOf(carriedCharacters(reducedRegular)) })};\n`);
    expect(watched).toEqual([regularFile, boldFile]);
    // A bold face produced by the tool from a repertoire without the characters the entry adds: the build stops, naming them.
    const subsetter = await subsetterOf(new Uint8Array(readFileSync(resolve(SUBSETTER_FILE))));
    const narrower = splitGlyphs(subsetFace(subsetter, new Uint8Array(readFileSync(sourceFilesOf(font)[1])), repertoire({ ...font, added: [] }))).bytes;
    const kept = new Set(carriedCharacters(narrower));
    const lacking = carriedCharacters(reducedRegular).filter((code) => !kept.has(code));
    expect(lacking.length).toBeGreaterThan(0);
    expect(lacking.every((code) => font.added.includes(code))).toBe(true);
    const names = lacking.map((code) => `U+${code.toString(16).toUpperCase().padStart(4, '0')}`).join(', ');
    expect(() => coverageModule(inter, () => undefined, { [font.id]: [reducedRegular, narrower] })).toThrow(`The two weights of the font ${font.id} do not carry the same characters (${names}).`);
    expect(() => coverageModule(inter, () => undefined, { [font.id]: [narrower, reducedBold] })).toThrow(`The two weights of the font ${font.id} do not carry the same characters (${names}).`);
    // A reduced font never takes the place of a font read from its files.
    expect(() => coverageModule(inter, () => undefined, { inter: [reducedRegular, reducedBold] })).toThrow('A reduced font takes the name of a font of the PDF read from its files: inter.');
  }, 120_000);
});
