// fontCoverage.ts
// ADR 139, 148, 154: the plugin of vite that serves `virtual:font-coverage` to the build, the development and the tests: for each font of the PDF, the ranges of the characters it carries as jsPDF writes them, the characters of the base plane its sub-table cmap of format 4 gives a glyph other than 0, drawn or a space or ignorable, never a combining mark; Inter read from its font files at each load and watched, each reduced font from the bytes of the faces the build produced; the two weights of a font carry the same characters, else the build stops.

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { Plugin } from 'vite';

/** The name the interface imports the table by. */
export const FONT_COVERAGE = 'virtual:font-coverage';
const RESOLVED = `\0${FONT_COVERAGE}`;

/** The fonts the PDF writes with, each by its two weights, the regular then the bold, as the packages name their files. */
export const PDF_FONTS = { inter: ['inter-font/ttf/Inter-Regular.ttf', 'inter-font/ttf/Inter-Bold.ttf'] } as const satisfies Readonly<Record<string, readonly [string, string]>>;

/** A range of characters carried, its first and its last code points. */
export type CharacterRange = [number, number];

/** A font read as jsPDF reads it: a byte past the end of the file reads 0. */
interface FontBytes {
  readonly u16: (at: number) => number;
  readonly u32: (at: number) => number;
  readonly tables: ReadonlyMap<string, { readonly offset: number; readonly length: number }>;
}

/** The bytes of a font and its directory of tables, a later table of a name taking the place of an earlier one, as jsPDF reads it. */
function fontBytes(bytes: Uint8Array): FontBytes {
  const byte = (at: number): number => bytes[at] ?? 0;
  const u16 = (at: number): number => (byte(at) << 8) | byte(at + 1);
  const u32 = (at: number): number => u16(at) * 0x10000 + u16(at + 2);
  const tables = new Map<string, { offset: number; length: number }>();
  for (let index = 0, count = u16(4); index < count; index++) {
    const record = 12 + 16 * index;
    tables.set(String.fromCharCode(byte(record), byte(record + 1), byte(record + 2), byte(record + 3)), { offset: u32(record + 8), length: u32(record + 12) });
  }
  return { u16, u32, tables };
}

/** The offset of a table of the font; a font without it stops the build. */
function tableOf(font: FontBytes, tag: string): { readonly offset: number; readonly length: number } {
  const table = font.tables.get(tag);
  if (table === undefined) throw new Error(`The font has no table ${tag}.`);
  return table;
}

/** The glyph of each code of the sub-table jsPDF reads: the first of platform 3, encoding 1, or of platform 0, of format 4; a later segment overwrites an earlier one. */
function glyphsOf(font: FontBytes): Map<number, number> {
  const { u16, u32 } = font;
  const cmap = tableOf(font, 'cmap').offset;
  const records = Array.from({ length: u16(cmap + 2) }, (_, index) => cmap + 4 + 8 * index);
  const formatOf = (at: number): number => u16(cmap + u32(at + 4));
  const record = records.find((at) => formatOf(at) === 4 && ((u16(at) === 3 && u16(at + 2) === 1) || u16(at) === 0));
  if (record === undefined) throw new Error('The font has no sub-table cmap of format 4 for Unicode.');
  const table = cmap + u32(record + 4);
  const segments = u16(table + 6) / 2;
  const ends = table + 14;
  const [starts, deltas, offsets] = [ends + 2 * segments + 2, ends + 4 * segments + 2, ends + 6 * segments + 2];
  const glyphArray = ends + 8 * segments + 2;
  const count = (u16(table + 2) - (glyphArray - table)) / 2;
  const glyphs = new Map<number, number>();
  for (let segment = 0; segment < segments; segment++) {
    const [first, last, delta, offset] = [u16(starts + 2 * segment), u16(ends + 2 * segment), u16(deltas + 2 * segment), u16(offsets + 2 * segment)];
    for (let code = Math.min(first, last); code <= Math.max(first, last); code++) {
      const index = offset / 2 + (code - first) - (segments - segment);
      const listed = Number.isInteger(index) && index >= 0 && index < count ? u16(glyphArray + 2 * index) : 0;
      glyphs.set(code, (offset === 0 ? code + delta : listed === 0 ? 0 : listed + delta) & 0xffff);
    }
  }
  return glyphs;
}

/** The glyphs of the font: their number, and whether each is drawn, its outline in the table glyf not empty as the table loca gives its length. */
function glyphTable(font: FontBytes): { readonly count: number; readonly drawn: (glyph: number) => boolean } {
  const { u16, u32 } = font;
  const long = u16(tableOf(font, 'head').offset + 50) !== 0;
  const loca = tableOf(font, 'loca');
  const entries = Math.ceil(loca.length / (long ? 4 : 2));
  const at = (glyph: number): number => (long ? u32(loca.offset + 4 * glyph) : 2 * u16(loca.offset + 2 * glyph));
  return { count: u16(tableOf(font, 'maxp').offset + 4), drawn: (glyph) => glyph + 1 < entries && at(glyph + 1) - at(glyph) > 0 };
}

/** The characters a font carries as jsPDF writes them, in order: a glyph other than 0, drawn or a space or ignorable, never a combining mark (ADR 148, point 4). */
export function carriedCharacters(bytes: Uint8Array): number[] {
  const font = fontBytes(bytes);
  const glyphs = glyphTable(font);
  return [...glyphsOf(font)].filter(([code, glyph]) => {
    const character = String.fromCodePoint(code);
    if (glyph === 0 || glyph >= glyphs.count || /^\p{M}$/u.test(character)) return false;
    return glyphs.drawn(glyph) || /^[\p{Zs}\p{Default_Ignorable_Code_Point}]$/u.test(character);
  }).map(([code]) => code).sort((a, b) => a - b);
}

/** The ranges of characters following each other, from characters in order. */
export function rangesOf(codes: readonly number[]): CharacterRange[] {
  const ranges: CharacterRange[] = [];
  for (const code of codes) {
    const last = ranges.at(-1);
    if (last !== undefined && last[1] + 1 === code) last[1] = code;
    else ranges.push([code, code]);
  }
  return ranges;
}

const named = (code: number): string => `U+${code.toString(16).toUpperCase().padStart(4, '0')}`;

/** The table of each font from the bytes of its two weights; two weights that do not carry the same characters stop the build, naming the first that differ. */
export function coverageOf(fonts: Readonly<Record<string, readonly [Uint8Array, Uint8Array]>>): Record<string, CharacterRange[]> {
  return Object.fromEntries(Object.entries(fonts).map(([name, [regular, bold]]) => {
    const [first, second] = [carriedCharacters(regular), carriedCharacters(bold)];
    const [inFirst, inSecond] = [new Set(first), new Set(second)];
    const differ = [...first.filter((code) => !inSecond.has(code)), ...second.filter((code) => !inFirst.has(code))].sort((a, b) => a - b);
    if (differ.length > 0) {
      const listed = differ.slice(0, 8).map(named).join(', ');
      throw new Error(`The two weights of the font ${name} do not carry the same characters (${listed}${differ.length > 8 ? ', …' : ''}).`);
    }
    return [name, rangesOf(first)];
  }));
}

/** The two faces of each font by its name, the regular then the bold, as bytes. */
export type FontFaces = Readonly<Record<string, readonly [Uint8Array, Uint8Array]>>;

/**
 * The code of the table: the fonts read from their files, each file read given to `watch`, and the reduced fonts from
 * the bytes of the faces the build produced (ADR 154, point 6), their two weights compared alike. A reduced font of the
 * name of a font read from its files stops the build.
 */
export function coverageModule(files: Readonly<Record<string, readonly [string, string]>>, watch: (file: string) => void, reduced: FontFaces): string {
  const taken = Object.keys(reduced).filter((name) => Object.hasOwn(files, name));
  if (taken.length > 0) throw new Error(`A reduced font takes the name of a font of the PDF read from its files: ${taken.join(', ')}.`);
  for (const weights of Object.values(files)) weights.forEach(watch);
  const fonts = Object.fromEntries(Object.entries(files).map(([name, [regular, bold]]) => [name, [new Uint8Array(readFileSync(regular)), new Uint8Array(readFileSync(bold))] as const]));
  return `export default ${JSON.stringify(coverageOf({ ...fonts, ...reduced }))};\n`;
}

/**
 * The plugin: resolves `virtual:font-coverage` and gives it the table of the fonts of the PDF, in every mode of vite;
 * the faces of the reduced fonts come from `reduced`, which keeps them in memory (web/vite.config.ts).
 */
export function fontCoverage(reduced: () => Promise<FontFaces>): Plugin {
  const resolve = createRequire(import.meta.url).resolve;
  const files = Object.fromEntries(Object.entries(PDF_FONTS).map(([name, [regular, bold]]) => [name, [resolve(regular), resolve(bold)] as const]));
  return {
    name: 'font-coverage',
    resolveId: (source) => (source === FONT_COVERAGE ? RESOLVED : null),
    async load(id) {
      if (id !== RESOLVED) return null;
      const faces = await reduced();
      return coverageModule(files, (file) => { this.addWatchFile(file); }, faces);
    },
  };
}
