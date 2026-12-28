// fontSubset.test.ts
// ADR 139, 154: the reduction of each font of REDUCED_FONTS at the build: its repertoire computed from the encoding its entry names (strict decoding, user area and control characters left out, the same rule for a Chinese encoding), the characters each reduced face carries as jsPDF reads them, the stop on a required character a face does not carry, the same bytes at each pass and their frozen SHA-256, the tables and names kept, no reserved name of the licence in a record that names the font (read quoted or not, found in camel case, as one word or by one of its words), the subsetter module of decision 139, every object of it released after each pass and after a failure, and every module the tool reaches, import by import, writing no file, running no program, reaching no network.

import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, posix } from 'node:path';
import { TextDecoder } from 'node:util';
import ts from 'typescript';
import { REDUCED_FONTS } from '../vite.config.ts';
import { carriedCharacters } from './fontCoverage.ts';
import { reduceFont, repertoire, sourceFilesOf, SUBSETTER_FILE, subsetFace, subsetterOf, type ReducedFont, type Subsetter } from './fontSubset.ts';

const resolve = createRequire(import.meta.url).resolve;
const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
const named = (code: number): string => `U+${code.toString(16).toUpperCase().padStart(4, '0')}`;
const range = (first: number, last: number): number[] => Array.from({ length: last - first + 1 }, (_, index) => first + index);

/** A value of a map that the test knows is there. */
function need<K, V>(map: ReadonlyMap<K, V>, key: K): V {
  const value = map.get(key);
  if (value === undefined) throw new Error(`Nothing under ${String(key)}.`);
  return value;
}

/** What the measure of lot 0 and decision 139 (points 1, 2 and 4) fix for a reduced font: changed only with the tool, the package or the repertoire, and that change written. */
interface Frozen {
  readonly repertoire: number;
  readonly carried: number;
  readonly lacking: readonly number[];
  readonly emptyDrawings: readonly number[];
  readonly glyphs: number;
  readonly faces: readonly [{ readonly bytes: number; readonly sha256: string }, { readonly bytes: number; readonly sha256: string }];
  /** How many names the licence files of its package reserve, counted by a person who read them; the names themselves are never written. */
  readonly reservedNames: number;
}

const FROZEN: Readonly<Record<string, Frozen>> = {
  'noto-sans-jp': {
    repertoire: 7575,
    carried: 7574,
    lacking: [0x2252],
    emptyDrawings: [0x20, 0xa0, 0x3000],
    glyphs: 7575,
    faces: [
      { bytes: 2_325_004, sha256: '31837760f07193ff7c99696e7ce1331c8b09d8a82d2d2a108214d2af1bc7f6f8' },
      { bytes: 2_320_848, sha256: '7dbbc7deaed82b52d5820428f4461e4d957648439dc5574a68b8efc2d4a8f9d6' },
    ],
    reservedNames: 1,
  },
};

const frozenOf = (font: ReducedFont): Frozen => need(new Map(Object.entries(FROZEN)), font.id);

/** The font as jsPDF opens it when it writes: its sub-table of Unicode and the length of each drawing. */
interface OpenedFont {
  readonly cmap: { readonly unicode: { readonly codeMap: Readonly<Record<string, number>> } };
  readonly loca: { lengthOf(glyph: number): number };
}

/** The tables of a font in the order of its directory: tag, offset and length. */
function directoryOf(bytes: Uint8Array): { readonly tag: string; readonly offset: number; readonly length: number }[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return Array.from({ length: view.getUint16(4) }, (_, index) => {
    const at = 12 + 16 * index;
    return { tag: String.fromCharCode(...bytes.subarray(at, at + 4)), offset: view.getUint32(at + 8), length: view.getUint32(at + 12) };
  });
}

/** A record of the table name: its name id and its text. */
interface NameRecord {
  readonly id: number;
  readonly text: string;
}

/** The records of the table name: their name id and their text, in UTF-16 for Unicode and Windows, a byte a character for Macintosh. */
function namesOf(bytes: Uint8Array): NameRecord[] {
  const table = directoryOf(bytes).find((entry) => entry.tag === 'name');
  if (table === undefined) return [];
  const view = new DataView(bytes.buffer, bytes.byteOffset + table.offset, table.length);
  const strings = view.getUint16(4);
  return Array.from({ length: view.getUint16(2) }, (_, index) => {
    const at = 6 + 12 * index;
    const [platform, length, offset] = [view.getUint16(at), view.getUint16(at + 8), view.getUint16(at + 10)];
    const raw = Array.from({ length }, (_, k) => view.getUint8(strings + offset + k));
    const text = platform === 1 ? String.fromCharCode(...raw) : String.fromCharCode(...Array.from({ length: length / 2 }, (_, k) => ((raw[2 * k] ?? 0) << 8) | (raw[2 * k + 1] ?? 0)));
    return { id: view.getUint16(at + 6), text };
  });
}

const QUOTED = /["'\u2018\u201c]([^"'\u2019\u201d]+)["'\u2019\u201d]/g;

/**
 * The names a licence of the Open Font License reserves: after "Reserved Font Name" (or "Names") and a space, up to the
 * end of the sentence or of the paragraph, each name quoted or not (the model of the licence writes it without quotes),
 * separated by commas or "and". The definition ("Reserved Font Name" refers to) and the condition (the Reserved Font
 * Name(s)) are not followed by a space, and reserve nothing.
 */
function reservedNamesOf(licence: string): string[] {
  return [...licence.matchAll(/Reserved\s+Font\s+Names?\s+((?:(?!\.(?:\s|$)|\n[ \t]*\n)[\s\S])+)/gi)].flatMap((match) => {
    const clause = match[1] ?? '';
    const unquoted = clause.replace(QUOTED, ',').split(/,|\band\b/).map((part) => part.trim()).filter((part) => part.length > 0);
    return [...[...clause.matchAll(QUOTED)].map((quoted) => quoted[1] ?? ''), ...unquoted];
  });
}

/** The words of a text, in lower case: cut at what is neither a letter nor a digit, between a lower and an upper case letter, before the capital that starts a word after capitals (JPRegular), and between letters and digits. */
const wordsOf = (text: string): string[] => text
  .replace(/(?<=\p{Ll})(?=\p{Lu})|(?<=\p{Lu})(?=\p{Lu}\p{Ll})|(?<=\p{L})(?=\p{N})|(?<=\p{N})(?=\p{L})/gu, ' ')
  .split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 0).map((word) => word.toLowerCase());

/**
 * Whether a text uses a reserved name: the whole name, its spaces and case aside, as words of the text that follow each
 * other (a PostScript name has no space, and writes it in camel case), or one of the words of the name alone as a word
 * of the text (the FAQ of the licence, section 5.4: no word of a reserved name, though a part of a word may be used).
 */
function usesReserved(text: string, name: string): boolean {
  const words = wordsOf(text);
  const whole = wordsOf(name).join('');
  const runs = words.flatMap((_, start) => words.slice(start).map((_word, length) => words.slice(start, start + length + 1).join('')));
  return runs.includes(whole) || name.split(/[^\p{L}\p{N}]+/u).some((word) => word.length > 0 && words.includes(word.toLowerCase()));
}

/** The records that name the font (OpenType: family, subfamily, unique id, full name, PostScript name, PostScript CID name, and the typographic, compatible, WWS and variation names); the notices of copyright (0) and trademark (7) and the licence (13, 14) quote the reserved name and stay, as clause 2 of the licence asks. */
const NAMING_IDS = [1, 2, 3, 4, 6, 16, 17, 18, 20, 21, 22, 25];

/** The ids of the records that name the font and use a reserved name. */
const namingWith = (records: readonly NameRecord[], reserved: readonly string[]): number[] =>
  records.filter((record) => NAMING_IDS.includes(record.id) && reserved.some((name) => usesReserved(record.text, name))).map((record) => record.id);

/** What a module asks of another: its path, whether TypeScript erases it (import type, export type), and the bindings it takes ('*': all of it, by a namespace, a default, a side effect or a re-export of everything). */
interface ModuleImport {
  readonly from: string;
  readonly erased: boolean;
  readonly names: readonly string[];
}

/** What a module imports and re-exports, and what in it loads or runs code or reaches the network. */
interface ModuleUses {
  readonly imports: readonly ModuleImport[];
  readonly runs: readonly string[];
}

/** The bindings an import or a re-export takes, those TypeScript erases left out. */
function bindingsOf(node: ts.ImportDeclaration | ts.ExportDeclaration): readonly string[] {
  if (ts.isImportDeclaration(node)) {
    const clause = node.importClause;
    const bindings = clause?.namedBindings;
    if (clause === undefined || clause.name !== undefined || bindings === undefined || !ts.isNamedImports(bindings)) return ['*'];
    return bindings.elements.filter((element) => !element.isTypeOnly).map((element) => (element.propertyName ?? element.name).text);
  }
  const clause = node.exportClause;
  if (clause === undefined || !ts.isNamedExports(clause)) return ['*'];
  return clause.elements.filter((element) => !element.isTypeOnly).map((element) => (element.propertyName ?? element.name).text);
}

/** The global functions and constructors that load or run code or reach the network. */
const RUNNING = ['eval', 'fetch', 'require', 'Function', 'WebSocket', 'XMLHttpRequest', 'Worker'];

/** The imports and re-exports of a module, and in it: import(), import = require, a call of a global of RUNNING, a require that createRequire makes for anything but its resolve. */
function importsOf(text: string): ModuleUses {
  const imports: ModuleImport[] = [];
  const runs: string[] = [];
  const visit = (node: ts.Node): void => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier !== undefined && ts.isStringLiteral(node.moduleSpecifier)) {
      const clause = ts.isImportDeclaration(node) ? node.importClause : undefined;
      const erased = ts.isImportDeclaration(node) ? clause !== undefined && ts.isTypeOnlyImportDeclaration(clause) : node.isTypeOnly;
      imports.push({ from: node.moduleSpecifier.text, erased, names: bindingsOf(node) });
    }
    if (ts.isImportEqualsDeclaration(node)) runs.push(node.getText());
    if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
      const callee = node.expression;
      const name = ts.isIdentifier(callee) ? callee.text : ts.isPropertyAccessExpression(callee) ? callee.name.text : '';
      if (callee.kind === ts.SyntaxKind.ImportKeyword || RUNNING.includes(name)) runs.push(node.getText());
      if (name === 'createRequire' && !(ts.isPropertyAccessExpression(node.parent) && node.parent.name.text === 'resolve')) runs.push(node.getText());
    }
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile('module.ts', text, ts.ScriptTarget.Latest, true));
  return { imports, runs };
}

/** The two modules of the tool (ADR 154, point 6): they receive the bytes of the fonts and of the subsetter, and read no file. */
const TOOL = ['fontSubset.ts', 'fontGlyphSplit.ts'];

/**
 * The modules of Node a module the tool reaches may load, and the bindings it may take of each: hashes, the decoding of
 * text, the resolution of a file (createRequire, for its resolve only: it loads nothing), and the reading of a file,
 * outside the tool only, as the plugin of the table of the characters carried reads the font files when vite loads it.
 * Nothing that writes, runs a program or reaches the network. A module named by a relative path is followed and holds
 * to the same rule; an import that TypeScript erases runs nothing.
 */
const ALLOWED: Readonly<Record<string, readonly string[]>> = { 'node:crypto': ['createHash'], 'node:util': ['TextDecoder'], 'node:module': ['createRequire'], 'node:fs': ['readFileSync'] };

/** What breaks the rule in a module: what loads or runs code, a module of Node not allowed or one of its bindings not allowed, a reading in the tool. */
function breachesOf(file: string, uses: ModuleUses, tool: boolean): string[] {
  const refused = uses.imports.filter((use) => {
    if (use.erased || use.from.startsWith('.')) return false;
    const allowed = tool && use.from === 'node:fs' ? [] : ALLOWED[use.from];
    return allowed === undefined || use.names.some((name) => !allowed.includes(name));
  });
  return [...uses.runs, ...refused.map((use) => `${use.from} {${use.names.join(', ')}}`)].map((breach) => `${file}: ${breach}`);
}

/** Every module reached from one, by its imports and re-exports of relative paths that TypeScript does not erase, in the order they are met. */
function reachedFrom(entry: string): Map<string, ModuleUses> {
  const reached = new Map<string, ModuleUses>();
  const waiting = [entry];
  for (let file = waiting.shift(); file !== undefined; file = waiting.shift()) {
    if (reached.has(file)) continue;
    const uses = importsOf(readFileSync(join(import.meta.dirname, file), 'utf8'));
    reached.set(file, uses);
    const here = posix.dirname(file);
    waiting.push(...uses.imports.filter((use) => !use.erased && use.from.startsWith('.')).map((use) => posix.join(here, use.from)));
  }
  return reached;
}

const subsetterBytes = new Uint8Array(readFileSync(resolve(SUBSETTER_FILE)));
const sourcesOf = (font: ReducedFont): readonly [Uint8Array, Uint8Array] => {
  const [regular, bold] = sourceFilesOf(font);
  return [new Uint8Array(readFileSync(regular)), new Uint8Array(readFileSync(bold))];
};
const sources = new Map(REDUCED_FONTS.map((font) => [font.id, sourcesOf(font)] as const));
const reduced = new Map<string, readonly [Uint8Array, Uint8Array]>();
let subsetter: Subsetter;
let open: (bytes: Uint8Array) => OpenedFont;

/** The first font of the list, which the tests of a single pass use. */
function firstFont(): ReducedFont {
  const font = REDUCED_FONTS[0];
  if (font === undefined) throw new Error('No reduced font.');
  return font;
}

beforeAll(async () => {
  const { jsPDF } = await import('jspdf');
  open = (bytes) => (jsPDF.API as unknown as { TTFFont: { open(data: Uint8Array): OpenedFont } }).TTFFont.open(bytes);
  subsetter = await subsetterOf(subsetterBytes);
  for (const font of REDUCED_FONTS) reduced.set(font.id, reduceFont(subsetter, font, need(sources, font.id)));
}, 120_000);

describe('the repertoire of a reduced font and the characters its faces carry (ADR 139, 154)', () => {
  it('the repertoire holds the 7 575 code points of printable ASCII, Latin-1, the one- and two-byte codes of the encoding the entry names, the user area and control characters left out, and its added characters', () => {
    const outside = (codes: readonly number[]): string[] => codes.filter((code) => code === 0xfffd || /^[\p{Cc}\p{Co}]$/u.test(String.fromCodePoint(code))).map(named);
    for (const font of REDUCED_FONTS) {
      const codes = repertoire(font);
      const held = new Set(codes);
      expect(codes).toHaveLength(frozenOf(font).repertoire);
      expect(codes).toEqual([...held].sort((a, b) => a - b));
      expect([...range(0x20, 0x7e), ...range(0xa0, 0xff), ...font.added, ...font.required].filter((code) => !held.has(code)).map(named)).toEqual([]);
      // Strict decoding: an invalid sequence is never the replacement character; no control character, nothing of the user area.
      expect(outside(codes)).toEqual([]);
      // Each code one byte decodes enters, but a control character: the one-byte part of the encoding, read here byte by byte.
      const decoder = new TextDecoder(font.encoding, { fatal: true });
      const oneByte = range(0, 0xff).flatMap((byte) => {
        try {
          return Array.from(decoder.decode(Uint8Array.of(byte)), (text) => text.codePointAt(0) ?? 0);
        } catch {
          return [];
        }
      });
      expect(oneByte.filter((code) => !/^\p{Cc}$/u.test(String.fromCodePoint(code)) && !held.has(code)).map(named)).toEqual([]);
      expect(oneByte.filter((code) => /^\p{Cc}$/u.test(String.fromCodePoint(code))).length).toBeGreaterThan(0);
    }
    // The entry of the PDF: Windows-31J decodes F0 40 to the user area, left out; its half-width katakana are one byte.
    const noto = new Set(repertoire({ encoding: 'shift_jis', added: [] }));
    expect(new TextDecoder('shift_jis', { fatal: true }).decode(Uint8Array.of(0xf0, 0x40)).codePointAt(0)).toBe(0xe000);
    expect([noto.has(0xe000), noto.has(0xff61), noto.has(0x8fd9)]).toEqual([false, true, false]);
    // Another family, by the same rule and no line of code: a Chinese encoding gives its own ideographs, not the katakana of another.
    const chinese = repertoire({ encoding: 'gbk', added: [] });
    expect(outside(chinese)).toEqual([]);
    expect([chinese.includes(0x8fd9), chinese.includes(0xff61), chinese.length > 20_000]).toEqual([true, false, true]);
  });

  it('each reduced face carries every character of the repertoire its original face carries, and no other', () => {
    for (const font of REDUCED_FONTS) {
      const frozen = frozenOf(font);
      const asked = new Set(repertoire(font));
      font.faces.forEach((_, index) => {
        const [original, face] = [need(sources, font.id)[index] ?? new Uint8Array(), need(reduced, font.id)[index] ?? new Uint8Array()];
        const carried = carriedCharacters(face);
        expect(carried).toEqual(carriedCharacters(original).filter((code) => asked.has(code)));
        expect([...asked].filter((code) => !carried.includes(code)).map(named)).toEqual(frozen.lacking.map(named));
        // Read by jsPDF itself: the glyphs of the face, and the characters it carries with an empty drawing, its spaces.
        const opened = open(face);
        const codeMap = Object.entries(opened.cmap.unicode.codeMap).map(([code, glyph]) => [Number(code), glyph] as const).filter(([, glyph]) => glyph > 0);
        const empty = codeMap.filter(([, glyph]) => opened.loca.lengthOf(glyph) === 0).map(([code]) => code);
        expect([carried.length, new DataView(face.buffer, face.byteOffset).getUint16((directoryOf(face).find((entry) => entry.tag === 'maxp')?.offset ?? 0) + 4)]).toEqual([frozen.carried, frozen.glyphs]);
        expect(empty.map(named)).toEqual(frozen.emptyDrawings.map(named));
      });
    }
  });
});

describe('the stop of the build, the passes and the bytes of the reduced faces (ADR 139, 154)', () => {
  it('the reduction stops when a required character is not carried with a glyph in one of the two faces it produces', () => {
    const font = firstFont();
    const [regular, bold] = need(sources, font.id);
    const [lacking] = frozenOf(font).lacking;
    if (lacking === undefined) throw new Error('No character the font lacks.');
    // A character of the repertoire the original face lacks: asked of the subsetter, never carried by the bytes produced.
    const asking = { ...font, required: [...font.required, lacking] };
    expect(repertoire(asking)).toContain(lacking);
    expect(() => reduceFont(subsetter, asking, [regular, bold])).toThrow(`The face ${font.faces[0].name} of the reduced font ${font.id} does not carry the required characters ${named(lacking)}.`);
    // The second face is checked as well: in place of the bold one, a face that lacks a character the first one carries (Inter, which has no kana).
    const inter = new Uint8Array(readFileSync(resolve('inter-font/ttf/Inter-Bold.ttf')));
    const kana = { ...font, required: [0x3042] };
    expect(carriedCharacters(need(reduced, font.id)[0])).toContain(0x3042);
    expect(() => reduceFont(subsetter, kana, [regular, inter])).toThrow(`The face ${font.faces[1].name} of the reduced font ${font.id} does not carry the required characters U+3042.`);
    expect(reduceFont(subsetter, kana, [regular, bold]).map(sha256)).toEqual(need(reduced, font.id).map(sha256));
  });

  it('two passes in one process give the same bytes', () => {
    for (const font of REDUCED_FONTS) {
      const again = reduceFont(subsetter, font, need(sources, font.id));
      expect(again.map(sha256)).toEqual(need(reduced, font.id).map(sha256));
      expect(again.map((face) => face.length)).toEqual(need(reduced, font.id).map((face) => face.length));
    }
  });

  it('each object of the subsetter is released before the next pass of the same process: its heap is as it was', async () => {
    const font = firstFont();
    const [regular] = need(sources, font.id);
    const fresh = await subsetterOf(subsetterBytes);
    const codes = repertoire(font);
    // A small block takes the first free address of the heap; a block larger than the font, the first hole that holds it.
    const mark = (): readonly [number, number, number] => {
      const [small, large] = [fresh.malloc(16), fresh.malloc(2 * regular.length)];
      fresh.free(small);
      fresh.free(large);
      return [small, large, fresh.memory.buffer.byteLength];
    };
    const before = mark();
    const after = [1, 2, 3].map(() => {
      subsetFace(fresh, regular, codes);
      return mark();
    });
    const [first] = after;
    expect(after.map(([small]) => small)).toEqual([before[0], before[0], before[0]]);
    expect(after.map(([, large]) => large)).toEqual([first?.[1], first?.[1], first?.[1]]);
    expect(after.map(([, , memory]) => memory)).toEqual([before[2], before[2], before[2]]);
  });

  it('the two reduced faces keep their frozen SHA-256', () => {
    expect(REDUCED_FONTS.map((font) => font.id)).toEqual(Object.keys(FROZEN));
    for (const font of REDUCED_FONTS) {
      expect(need(reduced, font.id).map((face) => ({ bytes: face.length, sha256: sha256(face) }))).toEqual(frozenOf(font).faces);
    }
  });
});

describe('the subsetter after a failure (ADR 139, 154)', () => {
  it('a block the subsetter cannot allocate stops the pass before any byte is written', async () => {
    const fresh = await subsetterOf(subsetterBytes);
    const font = Uint8Array.from(range(1, 16));
    const low = new Uint8Array(fresh.memory.buffer).slice(0, 4096);
    // malloc gives 0 when it cannot allocate: the bytes of the font are never copied to the address 0 of the module.
    const failing: Subsetter = { ...fresh, malloc: () => 0 };
    expect(() => subsetFace(failing, font, repertoire(firstFont()))).toThrow('The subsetter could not allocate 16 bytes for the font.');
    expect(new Uint8Array(fresh.memory.buffer).slice(0, 4096)).toEqual(low);
  });

  it('a pass that fails after the subsetter made its result still releases every object it made', async () => {
    const font = firstFont();
    const [regular] = need(sources, font.id);
    const fresh = await subsetterOf(subsetterBytes);
    const [made, released] = [new Map<string, number[]>(), new Map<string, number[]>()];
    const note = (book: Map<string, number[]>, kind: string, at: number): number => {
      book.set(kind, [...(book.get(kind) ?? []), at]);
      return at;
    };
    // Each object made and each one released, by kind; the reading of the length of the result fails, once it is made.
    const spy: Subsetter = {
      ...fresh,
      malloc: (size) => note(made, 'block', fresh.malloc(size)),
      free: (at) => { note(released, 'block', at); fresh.free(at); },
      hb_blob_create: (...args) => note(made, 'blob', fresh.hb_blob_create(...args)),
      hb_face_reference_blob: (face) => note(made, 'blob', fresh.hb_face_reference_blob(face)),
      hb_blob_destroy: (blob) => { note(released, 'blob', blob); fresh.hb_blob_destroy(blob); },
      hb_face_create: (blob, index) => note(made, 'face', fresh.hb_face_create(blob, index)),
      hb_subset_or_fail: (face, input) => note(made, 'face', fresh.hb_subset_or_fail(face, input)),
      hb_face_destroy: (face) => { note(released, 'face', face); fresh.hb_face_destroy(face); },
      hb_subset_input_create_or_fail: () => note(made, 'input', fresh.hb_subset_input_create_or_fail()),
      hb_subset_input_destroy: (input) => { note(released, 'input', input); fresh.hb_subset_input_destroy(input); },
      hb_blob_get_length: () => { throw new Error('The length of the result cannot be read.'); },
    };
    expect(() => subsetFace(spy, regular, repertoire(font))).toThrow('The length of the result cannot be read.');
    const sorted = (book: Map<string, number[]>): (readonly [string, number[]])[] =>
      [...book].map(([kind, list]) => [kind, [...list].sort((a, b) => a - b)] as const).sort(([a], [b]) => (a < b ? -1 : 1));
    expect(sorted(made).map(([kind, list]) => [kind, list.length])).toEqual([['blob', 2], ['block', 1], ['face', 2], ['input', 1]]);
    expect(sorted(released)).toEqual(sorted(made));
  });
});

describe('the tables and names of the reduced faces (ADR 139, 154)', () => {
  it('the kept tables are those jsPDF reads and the kept names 0 to 7, 13 and 14', () => {
    for (const font of REDUCED_FONTS) {
      need(sources, font.id).forEach((original, index) => {
        const face = need(reduced, font.id)[index] ?? new Uint8Array();
        expect(directoryOf(face).map((entry) => entry.tag)).toEqual(['OS/2', 'cmap', 'glyf', 'head', 'hhea', 'hmtx', 'loca', 'maxp', 'name', 'post']);
        expect([...new Set(namesOf(face).map((record) => record.id))].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 13, 14]);
        // The original face had more: tables of shaping and of vertical writing, names of its designers.
        expect(['GSUB', 'GPOS', 'vmtx'].every((tag) => directoryOf(original).some((entry) => entry.tag === tag))).toBe(true);
        expect(namesOf(original).some((record) => record.id === 9)).toBe(true);
      });
    }
  });

  it('no reserved name read in the licence file of the package is a name of the reduced font', () => {
    for (const font of REDUCED_FONTS) {
      const folder = dirname(resolve(`${font.package}/package.json`));
      const licences = readdirSync(folder).filter((file) => /^(licen[cs]e|ofl)/i.test(file));
      const reserved = licences.flatMap((file) => reservedNamesOf(readFileSync(join(folder, file), 'utf8')));
      // As many names as a person counted in the licence: a name the reading misses or adds is seen.
      expect(reserved).toHaveLength(frozenOf(font).reservedNames);
      for (const face of need(reduced, font.id)) {
        const records = namesOf(face);
        expect(namingWith(records, reserved)).toEqual([]);
        expect(records.filter((record) => NAMING_IDS.includes(record.id)).length).toBeGreaterThan(3);
        // The detector is proven on the face itself: its notice of copyright quotes the reserved name, kept as the licence asks.
        expect(records.some((record) => record.id === 0 && reserved.some((name) => usesReserved(record.text, name)))).toBe(reserved.length > 0);
      }
    }
  });

  it('a reserved name is read quoted or not, and found in camel case, written as one word or by one of its words alone, in each record that names the font', () => {
    expect(reservedNamesOf('(c) 2020 Contoso, with Reserved Font Name \u2018Alpha\u2019. Copyright 2021, with Reserved Font Names "Beta" and "Gamma Two".')).toEqual(['Alpha', 'Beta', 'Gamma Two']);
    // The model of the licence writes the name without quotes; a list may mix both, and break across lines.
    expect(reservedNamesOf('Copyright (c) 2022, Contoso, with Reserved Font Name Delta Moon.')).toEqual(['Delta Moon']);
    expect(reservedNamesOf('with Reserved Font Names "Epsilon" and Zeta.\nwith Reserved Font Names Eta, Theta and Iota\n\nThis Font Software is licensed under the SIL Open Font License.')).toEqual(['Epsilon', 'Zeta', 'Eta', 'Theta', 'Iota']);
    expect(reservedNamesOf('with Reserved Font Names "Kappa"\nand "Lambda".')).toEqual(['Kappa', 'Lambda']);
    // The definition and the condition of the licence reserve nothing.
    expect(reservedNamesOf('"Reserved Font Name" refers to any names specified as such after the copyright statement(s).\n3) No Modified Version of the Font Software may use the Reserved Font\nName(s) unless explicit written permission is granted.')).toEqual([]);
    // A PostScript name has no space: the name is found in camel case, written as one word, or by one of its words alone; never in a part of a word.
    expect([
      usesReserved('DeltaMoonSansJP-Regular', 'Delta'),
      usesReserved('DeltaMoonSansJP-Regular', 'Delta Moon'),
      usesReserved('Delta Moon Sans', 'DeltaMoon'),
      usesReserved('NotoMoonSans-Bold', 'Delta Moon'),
      usesReserved('NotoSansJP-Regular', 'Delta'),
      usesReserved('Deltaform Sans', 'Delta'),
    ]).toEqual([true, true, true, true, false, false]);
    // Each record that names the font is read, the PostScript CID name (20) among them; the notices of copyright and trademark stay.
    const records = [0, 1, 4, 6, 7, 20, 25].map((id) => ({ id, text: id === 0 ? 'with Reserved Font Name Delta' : id === 7 ? 'Delta is a trademark of Contoso.' : 'DeltaSansJP-Regular' }));
    expect(namingWith(records, ['Delta'])).toEqual([1, 4, 6, 20, 25]);
  });
});

describe('the tool that makes the reduced faces (ADR 139, 154)', () => {
  it('the subsetter module has the SHA-256 of decision 139', async () => {
    expect(sha256(subsetterBytes)).toBe('62415fe6bad92ef16f3e5d2dbed6c66a4adec7f5a59c6d27084811c92cce1ba5');
    // It imports nothing: it can neither read a file, nor reach the network, nor run a program.
    expect(WebAssembly.Module.imports(new WebAssembly.Module(subsetterBytes))).toEqual([]);
    // Other bytes are refused before they run.
    const altered = subsetterBytes.slice();
    altered[altered.length - 1] = (altered[altered.length - 1] ?? 0) ^ 1;
    await expect(subsetterOf(altered)).rejects.toThrow('The subsetter module has not the SHA-256 of decision 139');
  });

  it('the tool writes no file, runs no program and reaches no network: every module it reaches, import by import, takes only what computes or resolves, and only outside the tool what reads a file', () => {
    const reached = reachedFrom('fontSubset.ts');
    // The modules reached, re-exports included: carriedCharacters brings in the module of the table of the characters carried.
    expect([...reached.keys()]).toEqual(['fontSubset.ts', 'fontCoverage.ts', 'fontGlyphSplit.ts']);
    expect([...reached].flatMap(([file, uses]) => breachesOf(file, uses, TOOL.includes(file)))).toEqual([]);
    // The one reading, written here: that module reads the font files of the table when vite loads it; the tool receives bytes.
    expect([...reached].flatMap(([file, uses]) => uses.imports.filter((use) => use.from === 'node:fs').map((use) => `${file}: ${use.names.join(', ')}`))).toEqual(['fontCoverage.ts: readFileSync']);
    // The rule seen on sample modules: each of these breaks it once, and these hold to it.
    const breaking = [
      "import { writeFileSync } from 'node:fs';",
      "import * as fs from 'node:fs';",
      "import fs from 'node:fs';",
      "import 'node:http';",
      "import { type Plugin } from 'vite';",
      "export { spawn } from 'node:child_process';",
      "export * from 'node:net';",
      "void import('./other.ts');",
      'void fetch(address);',
      "require('node:fs');",
      "createRequire(import.meta.url)('node:fs');",
      "new Function('return 1');",
    ];
    expect(breaking.filter((text) => breachesOf('sample.ts', importsOf(text), false).length !== 1)).toEqual([]);
    expect(breachesOf('sample.ts', importsOf("import { readFileSync } from 'node:fs';"), true)).toEqual(['sample.ts: node:fs {readFileSync}']);
    const holding = ["import { readFileSync } from 'node:fs';", "import type { Plugin } from 'vite';", 'const find = createRequire(import.meta.url).resolve;', "import { createHash } from 'node:crypto';"];
    expect(holding.flatMap((text) => breachesOf('sample.ts', importsOf(text), false))).toEqual([]);
    expect(importsOf("export * from './other.ts';").imports).toEqual([{ from: './other.ts', erased: false, names: ['*'] }]);
  });
});
