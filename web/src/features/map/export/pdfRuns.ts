// pdfRuns.ts
// The runs of fonts of a line of a PDF (ADR 154, points 2 to 5, amended twice on 20/12/2026): the candidates a language allows, by locale.pdf_fonts, in its order; Inter for a line it carries whole and for every letter it carries, a candidate for what Inter lacks, a unit of signs alone in the first candidate that carries it whole, a number glued behind a word by the letter Inter lacks right after it, a common character glued to a letter by the font of that letter, another by the character of another script after it, read one code point at a time; a line drawn whole when a character has no font, a combining mark is left, a tab, a control character or a character beyond the basic plane; the width of a line by its runs; the faces a list of texts asks. Pure: no document, no jsPDF.

import { languageValue } from '../../../shared/i18n/languageData.ts';

/** Whether a font carries a character, one code point. */
export type Carries = (character: string) => boolean;

/** Inter and the reduced fonts of the build, each by whether it carries a character, the reduced ones by their identifier. */
export interface PdfFontSet {
  readonly inter: Carries;
  readonly reduced: Readonly<Record<string, Carries | undefined>>;
}

/** A run of a line: its text and its font, a reduced font by its identifier, null for Inter. */
export interface FontRun {
  readonly font: string | null;
  readonly text: string;
}

/** A face of a font: the regular or the bold. */
export type RunFace = 'regular' | 'bold';

/** A face of a reduced font a document asks. */
export interface AskedFace {
  readonly font: string;
  readonly face: RunFace;
}

/** The extract of the languages a value is read in (`virtual:language-data` unless another is given). */
type LanguageData = Parameters<typeof languageValue>[2];

/** The property of a language that names the fonts its texts may be written in beside Inter, its value without any, the separator of several (ADR 154, point 2). */
const PDF_FONTS = 'locale.pdf_fonts';
const NONE = 'none';
const SEPARATOR = '|';

/**
 * The reduced fonts a language allows, in the order its value names them: none for the value `none`, for a language
 * without a file, a file without the key, a language empty or not given (Inter alone, the rest drawn); a font the build
 * does not have is no candidate. Read text by text, never once for a document.
 */
function candidatesOf(language: string | undefined, fonts: PdfFontSet, data?: LanguageData): string[] {
  const value = language === undefined ? null : languageValue(language, PDF_FONTS, data);
  if (value === null || value.trim() === NONE) return [];
  const named = value.split(SEPARATOR).map((font) => font.trim());
  return named.filter((font, rank) => fonts.reduced[font] !== undefined && named.indexOf(font) === rank);
}

/** The characters shared by the scripts (digits, spaces, punctuation, signs) and those that take the script of the one before. */
const SHARED = /^[\p{Script=Common}\p{Script=Inherited}]$/u;

/** A character that draws its line whole whatever the fonts: a control character (a tab among them), a combining mark left after the recomposition (ADR 148, point 4). */
const GUARDED = /^[\p{Cc}\p{M}]$/u;

/** The last code point of the basic plane: a character beyond it draws its line (ADR 148, point 4). */
const LAST_BASIC = 0xffff;

/** Whether a character, one code point, draws its line whole whatever the fonts carry. */
const guarded = (character: string): boolean => GUARDED.test(character) || (character.codePointAt(0) ?? 0) > LAST_BASIC;

/** The font a character takes among the candidates, Inter first (null), in their order; undefined when none carries it. */
function firstCarrying(character: string, fonts: PdfFontSet, candidates: readonly string[]): string | null | undefined {
  if (fonts.inter(character)) return null;
  return candidates.find((font) => fonts.reduced[font]?.(character) === true);
}

/** Whether a font of a run, Inter (null) or a reduced font, carries a character. */
const carriedBy = (font: string | null, character: string, fonts: PdfFontSet): boolean => (font === null ? fonts.inter(character) : fonts.reduced[font]?.(character) === true);

/** The mark of a shared character Inter carries, whose font is chosen by the characters round it. */
const BY_NEIGHBOURS = Symbol('by neighbours');

/** A white space, which ends a unit of a line (ADR 154, amendment of 20/12/2026). */
const SPACE = /^\p{White_Space}$/u;

/** An opening bracket or quotation mark; a quotation mark; a mark of punctuation neither opening nor closing by its class. */
const OPENING = /^[\p{Ps}\p{Pi}]$/u;
const QUOTATION = /^\p{Quotation_Mark}$/u;
const OTHER_PUNCTUATION = /^\p{Po}$/u;

/** An opening bracket or quotation mark, or a straight quotation mark, neither opening nor closing: it goes with what follows it. */
const opening = (character: string): boolean => OPENING.test(character) || (QUOTATION.test(character) && OTHER_PUNCTUATION.test(character));

/**
 * The font of each character that stands in a unit of signs alone (ADR 154, amendment of 20/12/2026): a stretch of the
 * line without white space, made of shared characters alone, one of which Inter does not carry, takes the first
 * candidate, in order, that carries it whole; undefined for the other characters, and for a unit no candidate carries whole.
 */
function unitFonts(characters: readonly string[], fonts: PdfFontSet, candidates: readonly string[]): (string | undefined)[] {
  const units: (string | undefined)[] = characters.map(() => undefined);
  let start = 0;
  for (let end = 0; end <= characters.length; end++) {
    if (end < characters.length && !SPACE.test(characters[end] ?? ' ')) continue;
    const unit = characters.slice(start, end);
    if (unit.length > 0 && unit.every((character) => SHARED.test(character)) && unit.some((character) => !fonts.inter(character))) {
      const font = candidates.find((candidate) => unit.every((character) => fonts.reduced[candidate]?.(character) === true));
      if (font !== undefined) units.fill(font, start, end);
    }
    start = end + 1;
  }
  return units;
}

/** A digit; a sign between two digits of a number; a sign or a currency glued at the head of a number; a letter (ADR 154, amendment r2 of 20/12/2026). */
const DIGIT = /^\p{Nd}$/u;
const INNER = /^[,.:/]$/u;
const HEAD = /^[+\u2212\u00B1\p{Sc}]$/u;
const LETTER = /^\p{L}$/u;

/** The fewest letters of a word a number glued behind it may leave for the letter after it: a single letter glued to a number is a reference (a size, a key, a step). */
const WORD = 2;

/** The rank past the number whose first digit stands at a rank: past its digits and the signs between two of them. */
function numberEnd(characters: readonly string[], start: number): number {
  let end = start + 1;
  while (DIGIT.test(characters[end] ?? '') || (INNER.test(characters[end] ?? '') && DIGIT.test(characters[end + 1] ?? ''))) end += DIGIT.test(characters[end] ?? '') ? 1 : 2;
  return end;
}

/**
 * The font of each character of a number that goes with the letter after it (ADR 154, amendment r2 of 20/12/2026): a
 * number glued behind a word (two letters or more Inter carries, at the head of the line or after a white space, an
 * opening or a straight mark, or a character Inter does not carry) and right before a letter Inter does not carry takes
 * the font of that letter, the first candidate that carries it, when that font carries the whole number, its head sign
 * or currency included; undefined for the other characters. Behind a single letter, a sign or a digit, a number is part
 * of a code; before a punctuation mark, it stays with what it is glued to.
 */
function counterFonts(characters: readonly string[], fonts: PdfFontSet, candidates: readonly string[]): (string | undefined)[] {
  const counted: (string | undefined)[] = characters.map(() => undefined);
  const letter = (character: string | undefined): boolean => character !== undefined && !SHARED.test(character) && fonts.inter(character);
  let index = 0;
  while (index < characters.length) {
    if (!DIGIT.test(characters[index] ?? '')) {
      index += 1;
      continue;
    }
    const end = numberEnd(characters, index);
    const start = HEAD.test(characters[index - 1] ?? '') ? index - 1 : index;
    let word = start;
    while (letter(characters[word - 1])) word -= 1;
    const before = characters[word - 1];
    const standing = before === undefined || SPACE.test(before) || opening(before) || !fonts.inter(before);
    const next = characters[end] ?? '';
    const font = LETTER.test(next) ? firstCarrying(next, fonts, candidates) : undefined;
    if (start - word >= WORD && standing && typeof font === 'string' && characters.slice(start, end).every((character) => carriedBy(font, character, fonts))) counted.fill(font, start, end);
    index = end;
  }
  return counted;
}

/**
 * The font of each character of a line, read one code point at a time (ADR 154, point 3, step 2, amended twice on 20/12/2026):
 * a character of a unit of signs alone, the font of its unit; a number glued behind a word, right before a letter Inter
 * does not carry, the font of that letter; a letter Inter carries, Inter; a character Inter does not
 * carry, the first candidate that carries it; a shared character Inter carries, neither a white space nor an opening or a
 * straight mark, right after a letter or after a character that took the font of a letter this way, the font of the
 * character before it if that font carries it; another, the font of the first character of another script after it if
 * that font carries it, at the end of the line the font of the run under way if it carries it, else the first candidate,
 * Inter first, that carries it. Undefined for a character no candidate carries, and for the other cases of a line drawn
 * whole.
 */
function fontsOf(characters: readonly string[], fonts: PdfFontSet, candidates: readonly string[]): (string | null)[] | undefined {
  const own: (string | null | typeof BY_NEIGHBOURS)[] = [];
  for (const character of characters) {
    if (guarded(character)) return undefined;
    const font = SHARED.test(character) && fonts.inter(character) ? BY_NEIGHBOURS : firstCarrying(character, fonts, candidates);
    if (font === undefined) return undefined;
    own.push(font);
  }
  const units = unitFonts(characters, fonts, candidates);
  const counted = counterFonts(characters, fonts, candidates);
  const chosen: (string | null)[] = [];
  const glued: boolean[] = [];
  for (const [index, character] of characters.entries()) {
    const font = units[index] ?? counted[index] ?? own[index] ?? null;
    if (font !== BY_NEIGHBOURS) {
      chosen.push(font);
      glued.push(false);
      continue;
    }
    const before = characters[index - 1];
    const leans = before !== undefined && !SPACE.test(character) && !opening(character) && (!SHARED.test(before) || glued[index - 1] === true);
    const previous = chosen[index - 1];
    if (leans && previous !== undefined && carriedBy(previous, character, fonts)) {
      chosen.push(previous);
      glued.push(true);
      continue;
    }
    const after = characters.findIndex((later, rank) => rank > index && !SHARED.test(later));
    const next = after < 0 ? chosen.at(-1) : own[after];
    const under = next === BY_NEIGHBOURS ? undefined : next;
    chosen.push(under !== undefined && carriedBy(under, character, fonts) ? under : (firstCarrying(character, fonts, candidates) ?? null));
    glued.push(false);
  }
  return chosen;
}

/**
 * The runs of a line in a language (ADR 154, point 3): one run in Inter when Inter carries it whole; else a run for each
 * stretch of characters that take the same font; null when the line is drawn whole. The text comes composed, its soft
 * hyphens left out, as the writing writes it.
 */
export function runsOf(text: string, language: string | undefined, fonts: PdfFontSet, data?: LanguageData): FontRun[] | null {
  const characters = Array.from(text);
  if (characters.every((character) => fonts.inter(character) && !guarded(character))) return [{ font: null, text }];
  const chosen = fontsOf(characters, fonts, candidatesOf(language, fonts, data));
  if (chosen === undefined) return null;
  const runs: { font: string | null; text: string }[] = [];
  for (const [index, character] of characters.entries()) {
    const font = chosen[index] ?? null;
    const last = runs.at(-1);
    if (last?.font === font) last.text += character;
    else runs.push({ font, text: character });
  }
  return runs;
}

/** The width of a line, the sum of the widths of its runs, each measured in its own font (ADR 154, point 5). */
export function runsWidth<Run extends FontRun>(runs: readonly Run[], measure: (run: Run) => number): number {
  return runs.reduce((width, run) => width + measure(run), 0);
}

/** A text a document writes, with its language and its face, as its scan lists it (ADR 154, point 4). */
export interface ScannedText {
  readonly text: string;
  readonly face: RunFace;
  readonly language?: string | undefined;
}

/**
 * The faces of the reduced fonts a list of texts asks, weight by weight: those of their runs, each once, by font then the
 * regular before the bold. A text Inter writes whole, or drawn whole, asks none.
 */
export function facesAsked(texts: readonly ScannedText[], fonts: PdfFontSet, data?: LanguageData): AskedFace[] {
  const asked = new Map<string, Set<RunFace>>();
  for (const { text, face, language } of texts) {
    for (const run of runsOf(text, language, fonts, data) ?? []) if (run.font !== null) asked.set(run.font, (asked.get(run.font) ?? new Set<RunFace>()).add(face));
  }
  return [...asked.keys()].sort().flatMap((font) => (['regular', 'bold'] as const).filter((face) => asked.get(font)?.has(face) === true).map((face) => ({ font, face })));
}
