// fontSubset.ts
// ADR 139, 154: the reduction of a font of the PDF at the build: its repertoire computed from its entry (printable ASCII, Latin-1, what the encoding it names decodes from one and two bytes, strictly, the user area and control characters left out, the characters added), the subsetter of HarfBuzz (harfbuzz-subset.wasm of harfbuzzjs, of the SHA-256 of decision 139, importing nothing) keeping the tables jsPDF reads and the names 0 to 7, 13 and 14, every object of it released after each pass, a failure included, a block it cannot allocate stopping the pass, then one glyph a character, and the required characters checked on the bytes produced, in each face, as jsPDF reads them. Reads no file, writes none.

import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { TextDecoder } from 'node:util';
import { carriedCharacters } from './fontCoverage.ts';
import { splitGlyphs } from './fontGlyphSplit.ts';

/** A face of a reduced font: the file of its package read, and its name in the document. */
export interface ReducedFace {
  readonly file: string;
  readonly name: string;
}

/**
 * An entry of the list of the reduced fonts of the build (ADR 154, point 6): the id of the font, its package, its two
 * faces (regular, then bold), the encoding of its repertoire, the characters added to it, those each reduced face must
 * carry, and the reason its package is served.
 */
export interface ReducedFont {
  readonly id: string;
  readonly package: string;
  readonly faces: readonly [ReducedFace, ReducedFace];
  readonly encoding: string;
  readonly added: readonly number[];
  readonly required: readonly number[];
  readonly reason: string;
}

/** The exports of the module of the subsetter the tool calls (the C interface of HarfBuzz, pointers as numbers). */
export interface Subsetter {
  readonly memory: WebAssembly.Memory;
  readonly _initialize: () => void;
  readonly malloc: (size: number) => number;
  readonly free: (at: number) => void;
  readonly hb_blob_create: (data: number, length: number, mode: number, user: number, destroy: number) => number;
  readonly hb_blob_destroy: (blob: number) => void;
  readonly hb_blob_get_data: (blob: number, length: number) => number;
  readonly hb_blob_get_length: (blob: number) => number;
  readonly hb_face_create: (blob: number, index: number) => number;
  readonly hb_face_destroy: (face: number) => void;
  readonly hb_face_reference_blob: (face: number) => number;
  readonly hb_set_add: (set: number, value: number) => void;
  readonly hb_set_clear: (set: number) => void;
  readonly hb_subset_input_create_or_fail: () => number;
  readonly hb_subset_input_destroy: (input: number) => void;
  readonly hb_subset_input_unicode_set: (input: number) => number;
  readonly hb_subset_input_set: (input: number, kind: number) => number;
  readonly hb_subset_input_set_flags: (input: number, flags: number) => void;
  readonly hb_subset_or_fail: (face: number, input: number) => number;
}

/** The module of the subsetter, by its path in its package (decision 139, point 2). */
export const SUBSETTER_FILE = 'harfbuzzjs/dist/harfbuzz-subset.wasm';

/** The SHA-256 of the module measured at lot 0 and written in decision 139 (point 2): other bytes are never run. */
const SUBSETTER_SHA256 = '62415fe6bad92ef16f3e5d2dbed6c66a4adec7f5a59c6d27084811c92cce1ba5';

/** The tables jsPDF does not read, for shaping or vertical writing: dropped, so that no glyph enters by a closure of layout. */
const DROPPED_TABLES = ['GSUB', 'GPOS', 'GDEF', 'BASE', 'STAT', 'vhea', 'vmtx', 'VORG', 'gasp', 'DSIG'];

/** The names kept: copyright, family, style, unique id, full name, version, PostScript name, trademark, licence and its address. */
const KEPT_NAMES = [0, 1, 2, 3, 4, 5, 6, 7, 13, 14];

/** hb_memory_mode_t: the bytes of the font are read where they are, never written. */
const MEMORY_READONLY = 1;
/** hb_subset_sets_t: the tables to drop, the names to keep. */
const SETS = { dropTables: 3, names: 4 } as const;
/** hb_subset_flags_t: no hinting, jsPDF writes outlines only. */
const NO_HINTING = 0x1;

const resolve = createRequire(import.meta.url).resolve;

const named = (code: number): string => `U+${code.toString(16).toUpperCase().padStart(4, '0')}`;

/** The two files of the package of a reduced font, regular then bold. */
export function sourceFilesOf(font: ReducedFont): readonly [string, string] {
  const [regular, bold] = font.faces;
  return [resolve(`${font.package}/${regular.file}`), resolve(`${font.package}/${bold.file}`)];
}

/**
 * The repertoire of a font, in order (ADR 154, point 1): printable ASCII, Latin-1, each character the encoding of the
 * entry decodes from one or two bytes, strictly (an invalid sequence is refused, never the replacement character), the
 * user area and control characters left out, and the characters the entry adds. The tool names no encoding.
 */
export function repertoire(font: Pick<ReducedFont, 'encoding' | 'added'>): number[] {
  const decoder = new TextDecoder(font.encoding, { fatal: true });
  const codes = new Set<number>(font.added);
  for (let code = 0x20; code <= 0x7e; code++) codes.add(code);
  for (let code = 0xa0; code <= 0xff; code++) codes.add(code);
  const take = (bytes: Uint8Array): void => {
    let text: string;
    try {
      text = decoder.decode(bytes);
    } catch {
      return;
    }
    const code = text.codePointAt(0);
    if (code !== undefined && String.fromCodePoint(code) === text && !/^[\p{Cc}\p{Co}]$/u.test(text)) codes.add(code);
  };
  for (let first = 0; first <= 0xff; first++) {
    take(Uint8Array.of(first));
    for (let second = 0; second <= 0xff; second++) take(Uint8Array.of(first, second));
  }
  return [...codes].sort((a, b) => a - b);
}

/** The subsetter from the bytes of its module, refused unless they have the SHA-256 of decision 139; it imports nothing. */
export async function subsetterOf(bytes: Uint8Array): Promise<Subsetter> {
  const found = createHash('sha256').update(bytes).digest('hex');
  if (found !== SUBSETTER_SHA256) throw new Error(`The subsetter module has not the SHA-256 of decision 139 (${found}).`);
  const { instance } = await WebAssembly.instantiate(new Uint8Array(bytes), {});
  const subsetter = instance.exports as unknown as Subsetter;
  subsetter._initialize();
  return subsetter;
}

/** Adds the values to a set of the subsetter. */
function fill(subsetter: Subsetter, set: number, values: Iterable<number>): void {
  for (const value of values) subsetter.hb_set_add(set, value);
}

const tagOf = (tag: string): number => Array.from(tag).reduce((value, letter) => value * 0x100 + letter.charCodeAt(0), 0);

/**
 * One pass of the subsetter: the face reduced to the codes, the tables jsPDF reads and the names kept, no hinting. Every
 * object it makes is released before it returns, a failure included, so that the next pass finds the heap as it was; a
 * block it cannot allocate stops the pass before any byte is written.
 */
export function subsetFace(subsetter: Subsetter, font: Uint8Array, codes: readonly number[]): Uint8Array {
  const hb = subsetter;
  const pointer = hb.malloc(font.length);
  if (pointer === 0) throw new Error(`The subsetter could not allocate ${font.length} bytes for the font.`);
  try {
    new Uint8Array(hb.memory.buffer).set(font, pointer);
    const blob = hb.hb_blob_create(pointer, font.length, MEMORY_READONLY, 0, 0);
    const face = hb.hb_face_create(blob, 0);
    hb.hb_blob_destroy(blob);
    const input = hb.hb_subset_input_create_or_fail();
    try {
      if (input === 0) throw new Error('The subsetter could not make its input.');
      fill(hb, hb.hb_subset_input_unicode_set(input), codes);
      fill(hb, hb.hb_subset_input_set(input, SETS.dropTables), DROPPED_TABLES.map(tagOf));
      const names = hb.hb_subset_input_set(input, SETS.names);
      hb.hb_set_clear(names);
      fill(hb, names, KEPT_NAMES);
      hb.hb_subset_input_set_flags(input, NO_HINTING);
      const reduced = hb.hb_subset_or_fail(face, input);
      if (reduced === 0) throw new Error('The subsetter failed.');
      try {
        const result = hb.hb_face_reference_blob(reduced);
        try {
          const data = hb.hb_blob_get_data(result, 0);
          return new Uint8Array(hb.memory.buffer).slice(data, data + hb.hb_blob_get_length(result));
        } finally {
          hb.hb_blob_destroy(result);
        }
      } finally {
        hb.hb_face_destroy(reduced);
      }
    } finally {
      if (input !== 0) hb.hb_subset_input_destroy(input);
      hb.hb_face_destroy(face);
    }
  } finally {
    hb.free(pointer);
  }
}

/**
 * The two reduced faces of a font, regular then bold: its repertoire, a pass of the subsetter, one glyph a character;
 * a face that does not carry each required character, read from its bytes as jsPDF reads them, stops the build.
 */
export function reduceFont(subsetter: Subsetter, font: ReducedFont, sources: readonly [Uint8Array, Uint8Array]): readonly [Uint8Array, Uint8Array] {
  const codes = repertoire(font);
  const reduce = (index: 0 | 1): Uint8Array => {
    const { bytes } = splitGlyphs(subsetFace(subsetter, sources[index], codes));
    const carried = new Set(carriedCharacters(bytes));
    const lacking = font.required.filter((code) => !carried.has(code));
    if (lacking.length > 0) throw new Error(`The face ${font.faces[index].name} of the reduced font ${font.id} does not carry the required characters ${lacking.map(named).join(', ')}.`);
    return bytes;
  };
  return [reduce(0), reduce(1)];
}
