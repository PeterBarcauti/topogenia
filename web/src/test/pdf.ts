// pdf.ts
// A PDF of the exports read back in the tests: the faces of Inter from the package on the disk, the faces of the reduced fonts as the plugin of the build serves them to the tests, each text decoded by the table of its font, the strings of its information; page by page, each with its own size, its texts, images and links, and the bookmarks of the file.

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { PdfFontSource, PdfFonts } from '../features/map/export/pdf.ts';

const load = createRequire(import.meta.url);
const resolve = load.resolve;

/** The two faces as the application reads them (one character a byte), from the package installed. */
export function interFonts(): PdfFonts {
  const read = (face: string) => readFileSync(resolve(`inter-font/ttf/Inter-${face}.ttf`)).toString('latin1');
  return { regular: read('Regular'), bold: read('Bold') };
}

/** The module of the reduced faces, `virtual:pdf-fonts`. */
type ReducedFacesModule = (typeof import('virtual:pdf-fonts'))['default'];

/** The bytes an address of the module of the faces carries under the tests: a data URL in base 64, never a file written. */
function bytesAt(address: string): Uint8Array {
  const base64 = /^data:font\/ttf;base64,([A-Za-z0-9+/]*=*)$/.exec(address)?.[1];
  if (base64 === undefined) throw new Error('The address of a reduced face is not the data of the face.');
  return new Uint8Array(Buffer.from(base64, 'base64'));
}

/**
 * The bytes of the faces of each reduced font, regular then bold, under its id, as the plugin of the build (web/vite.config.ts)
 * serves them to the tests by `virtual:pdf-fonts`, or as another module of the faces given carries them.
 */
export async function servedReducedFaces(module?: ReducedFacesModule): Promise<Readonly<Record<string, readonly [Uint8Array, Uint8Array]>>> {
  const fonts = module ?? (await import('virtual:pdf-fonts')).default;
  return Object.fromEntries(Object.entries(fonts).flatMap(([id, faces]) => (faces === undefined ? [] : [[id, [bytesAt(faces.regular.address), bytesAt(faces.bold.address)] as const]])));
}

/** The reduced faces the plugin serves to the tests, decoded once a file of tests. */
let served: ReturnType<typeof servedReducedFaces> | undefined;

/** The source of the fonts of the tests: Inter from the disk, the faces of the reduced fonts as the plugin serves them, each reading of a reduced face kept, `font/face`, in its order. */
export interface TestFontSource extends PdfFontSource {
  readonly reads: readonly string[];
}

/** The source of the fonts the PDFs of the tests are written with (ADR 154, point 4): what the application reads, from the disk and the plugin, never a file of the application. */
export function fontSource(): TestFontSource {
  const reads: string[] = [];
  const reducedFace = async (font: string, face: 'regular' | 'bold'): Promise<string> => {
    reads.push(`${font}/${face}`);
    served ??= servedReducedFaces();
    const faces = (await served)[font];
    if (faces === undefined) throw new Error(`The reduced font ${font} has no faces.`);
    return Buffer.from(faces[face === 'bold' ? 1 : 0]).toString('latin1');
  };
  return { ...interFonts(), reducedFace, reads };
}

/** The extract of the languages, `virtual:language-data`. */
type LanguageData = (typeof import('virtual:language-data'))['default'];

/** The value of locale.pdf_fonts a fragment gives, read as data: the journeys load this reader, and the loader of Playwright refuses a JSON module imported without its attribute. */
const fontsOf = (fragment: string): string => (load(fragment) as { readonly locale: { readonly pdf_fonts: string } }).locale.pdf_fonts;

/** The values of locale.pdf_fonts the fragments of the task 3.5 give, by language. */
const PDF_FONTS: Readonly<Record<string, string>> = {
  fr: fontsOf('../shared/i18n/fragments/36-lot3-t5.fr.json'), en: fontsOf('../shared/i18n/fragments/36-lot3-t5.en.json'), ja: fontsOf('../shared/i18n/fragments/36-lot3-t5.ja.json'),
};

/**
 * The extract of the languages as the files read once the fragments of the task 3.5 are merged: locale.pdf_fonts of the
 * fragment where the file lacks it, the value of the file kept where it has one; the other languages unchanged, their
 * fallback none until their files carry it. For `vi.mock('virtual:language-data', ...)`.
 */
export function withPdfFonts(module: { readonly default: LanguageData }): { readonly default: LanguageData } {
  const merged = Object.fromEntries(Object.entries(module.default).map(([language, texts]) => {
    const fonts = PDF_FONTS[language];
    if (fonts === undefined || texts === undefined) return [language, texts];
    const locale = typeof texts['locale'] === 'object' ? texts['locale'] : {};
    return [language, { ...texts, locale: { pdf_fonts: fonts, ...locale } }];
  }));
  return { default: merged };
}

/** The mark of a string in UTF-16 (big end first), and the character of a glyph without a character. */
const UTF16_MARK = String.fromCharCode(0xfe, 0xff);
const NOT_A_CHARACTER = String.fromCharCode(0xfffd);

/** One millimetre in points, the unit of the page of a PDF. */
export const POINT = 72 / 25.4;

/** A text drawn: its face (the name of its font), size, grey, place in millimetres from the top left corner, and its characters. */
export interface PdfText {
  readonly face: string;
  readonly size: number;
  readonly grey: number;
  readonly x: number;
  readonly y: number;
  readonly text: string;
}

/** The body of an object of the file. */
const objectOf = (pdf: string, number: string | undefined): string => new RegExp(`(?:^|\\n)${number ?? 'none'} 0 obj\\n([\\s\\S]*?)\\nendobj`).exec(pdf)?.[1] ?? '';

/** The name of a font resource and the characters of its glyphs, read from its table ToUnicode. */
function fontOf(pdf: string, resource: string): { readonly face: string; readonly glyphs: ReadonlyMap<string, string> } {
  const body = objectOf(pdf, new RegExp(`/${resource} (\\d+) 0 R`).exec(pdf)?.[1]);
  const table = objectOf(pdf, /\/ToUnicode (\d+) 0 R/.exec(body)?.[1]);
  const glyphs = new Map([...table.matchAll(/<([0-9a-f]{4})><([0-9a-f]{4,8})>/gi)].map((entry) => {
    const units = (entry[2] ?? '').match(/.{4}/g) ?? [];
    return [(entry[1] ?? '').toLowerCase(), String.fromCharCode(...units.map((unit) => parseInt(unit, 16)))] as const;
  }));
  return { face: /\/BaseFont \/([\w-]+)/.exec(body)?.[1] ?? '', glyphs };
}

/** A text drawn and what it was drawn with: the resource of its font and its glyphs, four hexadecimal digits each. */
interface DrawnText {
  readonly text: PdfText;
  readonly resource: string;
  readonly glyphs: readonly string[];
}

/** Each text drawn in a stream of contents, in its order, with its font and its glyphs, on a page of the height given. */
function drawnTextsIn(pdf: string, contents: string, pageHeight: number): DrawnText[] {
  const texts = /BT\n\/(F\d+) ([\d.]+) Tf\n[\d.]+ TL\n([\d.]+) g\n([\d.]+) ([\d.]+) Td\n<([0-9a-f]*)> Tj\nET/g;
  return [...contents.matchAll(texts)].map((match) => {
    const resource = match[1] ?? '';
    const font = fontOf(pdf, resource);
    const glyphs = (match[6] ?? '').match(/.{4}/g) ?? [];
    const text = {
      face: font.face, size: Number(match[2]), grey: Number(match[3]), x: Number(match[4]) / POINT, y: pageHeight - Number(match[5]) / POINT,
      text: glyphs.map((glyph) => font.glyphs.get(glyph.toLowerCase()) ?? NOT_A_CHARACTER).join(''),
    };
    return { text, resource, glyphs };
  });
}

/** Each text drawn in a stream of contents, in its order, its glyphs turned back into characters, on a page of the height given. */
function textsIn(pdf: string, contents: string, pageHeight: number): PdfText[] {
  return drawnTextsIn(pdf, contents, pageHeight).map((drawn) => drawn.text);
}

/** Each text drawn, in the order of the page, its glyphs turned back into characters; the pages all of one height. */
export function pdfTexts(pdf: string, pageHeight = 297): PdfText[] {
  return textsIn(pdf, pdf, pageHeight);
}

/** An image drawn on a page: the filter of its object (`DCTDecode` for a JPEG, `FlateDecode` for a PNG), its box in millimetres from the top left corner. */
export interface PdfImage {
  readonly filter: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** A page of the file: its size in millimetres read from its own MediaBox, its texts read with its own height, its images, the pages its links go to (from 1). */
export interface PdfPage {
  readonly width: number;
  readonly height: number;
  readonly texts: PdfText[];
  readonly images: PdfImage[];
  readonly links: number[];
}

/** The numbers of the objects of the pages, in their order. */
const pageObjects = (pdf: string): string[] => [...(/\/Type \/Pages\n\/Kids \[([^\]]*)\]/.exec(pdf)?.[1] ?? '').matchAll(/(\d+) 0 R/g)].map((match) => match[1] ?? '');

/** The images of a stream of contents: each placement and the filter of the object its resource names. */
function imagesIn(pdf: string, contents: string, pageHeight: number): PdfImage[] {
  return [...contents.matchAll(/([\d.]+) 0 0 ([\d.]+) ([\d.]+) ([\d.]+) cm\n\/(I\d+) Do/g)].map((match) => {
    const [width, height, x, y] = [1, 2, 3, 4].map((index) => Number(match[index]) / POINT) as [number, number, number, number];
    const object = objectOf(pdf, new RegExp(`/${match[5] ?? 'none'} (\\d+) 0 R`).exec(pdf)?.[1]);
    return { filter: /\/Filter \/(\w+)/.exec(object)?.[1] ?? '', x, y: pageHeight - y - height, width, height };
  });
}

/** Each page of the file in its order: its size, its texts, images and links read on that page alone. */
export function pdfPages(pdf: string): PdfPage[] {
  const pages = pageObjects(pdf);
  return pages.map((number) => {
    const body = objectOf(pdf, number);
    const [, , width = 0, height = 0] = (/\/MediaBox \[([^\]]*)\]/.exec(body)?.[1] ?? '').trim().split(/\s+/).map(Number);
    const contents = objectOf(pdf, /\/Contents (\d+) 0 R/.exec(body)?.[1]);
    const links = [...body.matchAll(/\/Dest \[(\d+) 0 R/g)].map((match) => pages.indexOf(match[1] ?? '') + 1);
    const millimetres = height / POINT;
    return { width: width / POINT, height: millimetres, texts: textsIn(pdf, contents, millimetres), images: imagesIn(pdf, contents, millimetres), links };
  });
}

/** The width of each glyph of a font in thousandths of its size, read in the /W of its descendant font, and the width of the others (/DW). */
function widthsOf(pdf: string, resource: string): (glyph: string) => number {
  const body = objectOf(pdf, new RegExp(`/${resource} (\\d+) 0 R`).exec(pdf)?.[1]);
  const descendant = objectOf(pdf, /\/DescendantFonts \[(\d+) 0 R\]/.exec(body)?.[1]);
  const widths = new Map([...(/\/W \[([^\n]*)\]\n/.exec(descendant)?.[1] ?? '').matchAll(/(\d+) \[([\d.]+)\]/g)].map((entry) => [Number(entry[1]), Number(entry[2])] as const));
  const otherwise = Number(/\/DW (\d+)/.exec(descendant)?.[1] ?? 0);
  return (glyph) => widths.get(parseInt(glyph, 16)) ?? otherwise;
}

/** A run of a line read back: a text drawn, with its width in millimetres read in the /W of its font. */
export interface PdfRun extends PdfText {
  readonly width: number;
}

/** A line read back: its runs joined, its text, its left, baseline and width in millimetres. */
export interface PdfLine {
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly runs: readonly PdfRun[];
}

/** How far apart, in millimetres, the end of a run and the start of the next may be read on one line beyond the widths of /W: the rounding of the coordinates of jsPDF. */
const JOINED = 0.01;

/**
 * The lines of each page, its texts drawn joined into lines (ADR 154, point 5): a text joins the line before it when it
 * follows it in the stream, on the same baseline, placed where the line ends, the width of each run read in the /W of
 * its font. A line of one run is one text drawn. jsPDF writes in /W the width of each glyph to a thousandth of its size
 * and places a run by its exact width: the end of a run is read within a thousandth of its size a glyph.
 */
export function pdfLines(pdf: string): PdfLine[][] {
  return pageObjects(pdf).map((number) => {
    const body = objectOf(pdf, number);
    const height = Number((/\/MediaBox \[([^\]]*)\]/.exec(body)?.[1] ?? '').trim().split(/\s+/)[3] ?? 0) / POINT;
    const lines: PdfLine[] = [];
    let rounding = 0;
    for (const drawn of drawnTextsIn(pdf, objectOf(pdf, /\/Contents (\d+) 0 R/.exec(body)?.[1]), height)) {
      const width = drawn.glyphs.reduce((sum, glyph) => sum + widthsOf(pdf, drawn.resource)(glyph), 0) * drawn.text.size / 1000 / POINT;
      const run = { ...drawn.text, width };
      const last = lines.at(-1);
      const joined = last !== undefined && Math.abs(last.y - run.y) < JOINED && Math.abs(last.x + last.width - run.x) <= rounding + JOINED;
      rounding = drawn.glyphs.length * drawn.text.size / 1000 / POINT;
      if (last !== undefined && joined) {
        lines[lines.length - 1] = { ...last, text: last.text + run.text, width: run.x + width - last.x, runs: [...last.runs, run] };
      } else lines.push({ text: run.text, x: run.x, y: run.y, width, runs: [run] });
    }
    return lines;
  });
}

/** The escapes of a literal string, by the letter after the backslash. */
const ESCAPES: Readonly<Record<string, string>> = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' };

/**
 * A string of the file as a strict reader reads it. A literal in parentheses: a backslash and a line end is a
 * continuation (nothing), a bare line end (CR, LF or CRLF) is one LF, an escape gives its character, a backslash and up
 * to three octal digits a byte. A string in hexadecimal: its pairs of digits are the bytes. Then UTF-16 after its mark,
 * else one byte a character.
 */
function decoded(raw: string): string {
  const bytes = raw.startsWith('<')
    ? (raw.slice(1, -1).replace(/\s/g, '').match(/../g) ?? []).map((pair) => String.fromCharCode(parseInt(pair, 16))).join('')
    : raw.slice(1, -1).replace(/\\(\r\n|\r|\n)|\\([0-7]{1,3})|\\([\s\S])|\r\n?|\n/g, (all, _continued: string | undefined, octal: string | undefined, escaped: string | undefined) => {
      if (octal !== undefined) return String.fromCharCode(parseInt(octal, 8));
      if (escaped !== undefined) return ESCAPES[escaped] ?? escaped;
      return all.startsWith('\\') ? '' : '\n';
    });
  if (!bytes.startsWith(UTF16_MARK)) return bytes;
  const units = bytes.slice(2).match(/[\s\S]{2}/g) ?? [];
  return String.fromCharCode(...units.map((pair) => pair.charCodeAt(0) * 256 + pair.charCodeAt(1)));
}

/** A string of the file as written, in parentheses or in hexadecimal, up to its end. */
const STRING = String.raw`(\((?:[^)\\]|\\[\s\S])*\)|<[0-9A-Fa-f\s]*>)`;

/** A string of the information of the file (`/Title`, `/Creator`), read in its dictionary as a strict reader reads it. */
export function pdfInfo(pdf: string, key: string): string {
  const info = objectOf(pdf, /\/Info (\d+) 0 R/.exec(pdf)?.[1]);
  const raw = new RegExp(`/${key} ${STRING}`).exec(info)?.[1];
  return raw === undefined ? '' : decoded(raw);
}

/** A bookmark of the file: its title, its level (0 at the top), the page it goes to (from 1). */
export interface PdfBookmark {
  readonly title: string;
  readonly level: number;
  readonly page: number;
}

/** The bookmarks of the file, the tree read depth first: each under its parent, in the order of the parent. */
export function pdfOutline(pdf: string): PdfBookmark[] {
  const pages = pageObjects(pdf);
  const items = [...pdf.matchAll(new RegExp(String.raw`(\d+) 0 obj\r?\n<<\r?\n/Title ${STRING}\r?\n/Parent (\d+) 0 R[\s\S]*?/Dest \[(\d+) 0 R`, 'g'))]
    .map((match) => ({ id: match[1] ?? '', title: decoded(match[2] ?? ''), parent: match[3] ?? '', page: pages.indexOf(match[4] ?? '') + 1 }));
  const known = new Set(items.map((item) => item.id));
  const below = (parent: string, level: number): PdfBookmark[] => items.filter((item) => item.parent === parent)
    .flatMap((item) => [{ title: item.title, level, page: item.page }, ...below(item.id, level + 1)]);
  const root = items.find((item) => !known.has(item.parent))?.parent;
  return root === undefined ? [] : below(root, 0);
}
