// lineBreak.ts
// The one rule that breaks the lines of a text and abridges them, for every writing (decision 147): the classes of characters read from their data file, never a language, and held even where a piece is cut by force, a character a writing with spaces shares with another read as its own; the graphemes counted; the measure given by the caller, a full-width closing bracket measured half wide at the end of a line; the one table of the wide characters.

import classes from './lineBreak.classes.json';

/** The width of a text, in the unit of the caller: pixels, millimetres or characters. */
export type Measure = (text: string) => number;

/** A piece a line never breaks inside, and whether a space follows it in its text. */
export interface Piece {
  readonly text: string;
  readonly space: boolean;
}

/** A line laid: its text, and where it ends: at a space it dropped, at a hyphen it added, or between two characters. */
export interface Row {
  readonly text: string;
  readonly end: 'space' | 'hyphen' | 'none';
}

/** How a text is laid: the hyphen added where a word of a writing with spaces is cut by force; a piece too wide left whole. */
export interface LayOptions {
  readonly hyphen?: string;
  readonly whole?: boolean;
}

/** The zero width space, the Unicode mark of a place a line breaks without a space: an export writes it there for its reading back. */
export const BREAK_WITHOUT_SPACE = '\u{200B}';

const ELLIPSIS = '\u{2026}';

/**
 * The characters drawn about one em wide: Hangul jamo and syllables, the CJK punctuation, kana, ideographs and Yi, the
 * full-width forms, the ideographic planes; never the half-width forms (F-227, decision 147).
 */
const WIDE = /^[\u{1100}-\u{115F}\u{2E80}-\u{A4CF}\u{AC00}-\u{D7A3}\u{F900}-\u{FAFF}\u{FE30}-\u{FE4F}\u{FF00}-\u{FF60}\u{FFE0}-\u{FFE6}\u{20000}-\u{3FFFD}]/u;

/** True for a character, or a grapheme by its first character, drawn one em wide. */
export const isWide = (character: string): boolean => WIDE.test(character);

const GRAPHEMES = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const WORDS = new Intl.Segmenter(undefined, { granularity: 'word' });

/** The graphemes of a text: a letter with its marks, an emoji with its modifier, each one. */
export const graphemesOf = (text: string): string[] => Array.from(GRAPHEMES.segment(text), (part) => part.segment);

/**
 * A class of characters as a pattern of the flag v: Unicode scripts, by their extensions, and ranges of code points, less
 * the characters a writing with spaces shares with them (the middle dot of a French word stays a Latin sign).
 */
function classOf(scripts: readonly string[], ranges: readonly string[] = []): string {
  const parts = [...scripts.map((script) => `\\p{scx=${script}}`), ...ranges.map((range) => range.split('-').map((hex) => `\\u{${hex}}`).join('-'))];
  const shared = classes.withSpaces.map((script) => `\\p{scx=${script}}`);
  return `[[${parts.join('')}]--[${shared.join('')}]]`;
}

const BY_CHARACTER = classOf(classes.breakBetweenCharacters.scripts, classes.breakBetweenCharacters.ranges);
const BY_WORD = classOf(classes.breakBetweenWords.scripts);
const BREAKS_BY_CHARACTER = new RegExp(`^${BY_CHARACTER}`, 'v');
const BREAKS_BY_WORD = new RegExp(`^${BY_WORD}`, 'v');
/** A text with none of these characters breaks only at its spaces. */
const BREAKING = new RegExp(`${BY_CHARACTER}|${BY_WORD}`, 'v');
const WORD_WRITING = new RegExp(BY_WORD, 'v');

const setOf = (signs: string): ReadonlySet<string> => new Set(Array.from(signs));
const NO_START = setOf(classes.noStart);
const NO_END = setOf(classes.noEnd);
const CODE_HYPHEN = setOf(classes.codeHyphen);
const PREFIX = setOf(classes.prefix);
const SUFFIX = setOf(classes.suffix);
const INSIDE_NUMBER = setOf(classes.insideNumber);
const CLOSING_HALF_WIDE = setOf(classes.closingHalfWide);
const DOUBLED: ReadonlyMap<string, number> = new Map(classes.doubled.flatMap((group, index) => Array.from(group, (sign): [string, number] => [sign, index])));
const DIGIT = /^\p{Nd}/u;
const SPACE = /^\s/u;

/** The first character of a grapheme: the one its class is read from. */
const first = (grapheme: string | undefined): string => (grapheme === undefined ? '' : String.fromCodePoint(grapheme.codePointAt(0) ?? 0));

/** True for two signs of one doubled group, which a line never parts: a run of them, whatever its length, stays whole. */
const doubles = (before: string, after: string): boolean => DOUBLED.has(before) && DOUBLED.get(before) === DOUBLED.get(after);

/** True where the two graphemes around `at` belong to a number: two digits, a sign and its digit, a separator between two digits. */
function inNumber(graphemes: readonly string[], at: number): boolean {
  const [before, after] = [first(graphemes[at - 1]), first(graphemes[at])];
  if (DIGIT.test(before)) return DIGIT.test(after) || SUFFIX.has(after) || (INSIDE_NUMBER.has(after) && DIGIT.test(first(graphemes[at + 1])));
  if (PREFIX.has(before)) return DIGIT.test(after);
  return INSIDE_NUMBER.has(before) && DIGIT.test(after) && DIGIT.test(first(graphemes[at - 2]));
}

/** True where a line may break before the grapheme at `at`, no space around: `starts` the offsets of the graphemes, `words` those of the words of the segmenter. */
function mayBreak(graphemes: readonly string[], at: number, starts: readonly number[], words: ReadonlySet<number>): boolean {
  const [before, after] = [first(graphemes[at - 1]), first(graphemes[at])];
  if (NO_START.has(after) || NO_END.has(before) || inNumber(graphemes, at) || doubles(before, after)) return false;
  if (BREAKS_BY_WORD.test(before) || BREAKS_BY_WORD.test(after)) return words.has(starts[at] ?? -1);
  return BREAKS_BY_CHARACTER.test(before) || BREAKS_BY_CHARACTER.test(after);
}

/** For each grapheme of a text, whether a line may break before it: at a space, or where the rule lets two characters part; never before the first. */
export function breaksOf(graphemes: readonly string[]): boolean[] {
  const starts: number[] = [];
  let offset = 0;
  for (const grapheme of graphemes) {
    starts.push(offset);
    offset += grapheme.length;
  }
  const text = graphemes.join('');
  // The writings without spaces between their words break where the segmenter of the browser ends a word, no language given.
  const words = new Set(WORD_WRITING.test(text) ? Array.from(WORDS.segment(text), (part) => part.index) : []);
  return graphemes.map((grapheme, at) => at > 0 && (SPACE.test(grapheme) || SPACE.test(graphemes[at - 1] ?? '') || mayBreak(graphemes, at, starts, words)));
}

/** A piece, and whether its word holds a character of a writing without spaces: the piece then holds one or stands beside one. */
interface WordPiece extends Piece {
  readonly spacelessWord: boolean;
}

/** The pieces of a text a line never breaks inside, each with the writing of its word: see `piecesOf`. */
function wordPiecesOf(text: string): WordPiece[] {
  const pieces: WordPiece[] = [];
  for (const word of text.split(/\s+/u)) {
    if (word === '') continue;
    const last = pieces.pop();
    if (last !== undefined) pieces.push({ ...last, space: true });
    if (!BREAKING.test(word)) {
      pieces.push({ text: word, space: false, spacelessWord: false });
      continue;
    }
    const graphemes = graphemesOf(word);
    const breaks = breaksOf(graphemes);
    let start = 0;
    for (let at = 1; at <= graphemes.length; at++) {
      if (at < graphemes.length && breaks[at] !== true) continue;
      pieces.push({ text: graphemes.slice(start, at).join(''), space: false, spacelessWord: true });
      start = at;
    }
  }
  return pieces;
}

/** The pieces of a text a line never breaks inside, in their order, its spaces folded: a word of a writing with spaces is one. */
export function piecesOf(text: string): Piece[] {
  return wordPiecesOf(text).map(({ text: piece, space }) => ({ text: piece, space }));
}

/** Pieces written back as a text: a space after each piece a space followed, but the last. */
export const joinPieces = (pieces: readonly Piece[]): string => pieces.map((piece, index) => (piece.space && index < pieces.length - 1 ? `${piece.text} ` : piece.text)).join('');

/** True for a line that holds in the width: a full-width closing bracket ending it, its last grapheme read whole, measured half wide, as the screen trims it. */
export function holds(line: string, width: number, measure: Measure): boolean {
  const full = measure(line);
  if (full <= width) return true;
  const last = graphemesOf(line).at(-1) ?? '';
  return CLOSING_HALF_WIDE.has(first(last)) && full - measure(last) / 2 <= width;
}

/** True for a piece of a writing with spaces between its words, which takes a hyphen when cut by force; never one of a writing without them. */
export const takesHyphen = (piece: string): boolean => !BREAKING.test(piece);

/**
 * True where a piece cut by force may part before its grapheme at `at`: never beside the hyphen of a code (decision 147,
 * point 5); in a piece of a word holding a character of a writing without spaces, never between two signs of a doubled
 * group; in a piece holding one, never before a sign that never starts a line nor after one that never ends it.
 */
function mayCut(graphemes: readonly string[], at: number, spaced: boolean, spacelessWord: boolean): boolean {
  const [before, after] = [first(graphemes[at - 1]), first(graphemes[at])];
  if (CODE_HYPHEN.has(before) || CODE_HYPHEN.has(after) || (spacelessWord && doubles(before, after))) return false;
  return spaced || (!NO_START.has(after) && !NO_END.has(before));
}

/**
 * Where a piece is cut by force: the last place it may part whose head holds in the width with the hyphen; failing one, the
 * first place it may part, its head passing the width (a sign keeps the character it may not leave, a doubled pair stays
 * whole); none where it may part nowhere.
 */
function cutPlace(graphemes: readonly string[], width: number, measure: Measure, hyphen: string, spaced: boolean, spacelessWord: boolean): number | undefined {
  let held: number | undefined;
  let opened: number | undefined;
  for (let at = 1; at < graphemes.length; at++) {
    if (!mayCut(graphemes, at, spaced, spacelessWord)) continue;
    opened ??= at;
    if (!holds(`${graphemes.slice(0, at).join('')}${hyphen}`, width, measure)) break;
    held = at;
  }
  return held ?? opened;
}

/**
 * A piece wider than the width cut by force where it may part, the hyphen given after each part but the last; left whole
 * where it may part nowhere. `spacelessWord`: its word holds a character of a writing without spaces.
 */
function cutByForce(piece: string, spacelessWord: boolean, width: number, measure: Measure, hyphen: string): string[] {
  const spaced = takesHyphen(piece);
  const parts: string[] = [];
  let rest = graphemesOf(piece);
  while (rest.length > 1 && !holds(rest.join(''), width, measure)) {
    const at = cutPlace(rest, width, measure, hyphen, spaced, spacelessWord);
    if (at === undefined) break;
    parts.push(`${rest.slice(0, at).join('')}${hyphen}`);
    rest = rest.slice(at);
  }
  return [...parts, rest.join('')];
}

/**
 * The lines of a text at a width, piece by piece: a line goes on while it holds; a piece wider than an empty line is cut by
 * force where it may part (a word of a writing with spaces then takes the hyphen given), or left whole when asked; a sign
 * that never starts a line keeps the character before it, and a run of doubled signs stays whole, the line passing the
 * width at worst.
 */
export function layRows(text: string, width: number, measure: Measure, options: LayOptions = {}): Row[] {
  const rows: Row[] = [];
  let [line, gap] = ['', false];
  for (const piece of wordPiecesOf(text)) {
    const joined = `${line}${gap ? ' ' : ''}${piece.text}`;
    if (line !== '' && holds(joined, width, measure)) line = joined;
    else {
      if (line !== '') rows.push({ text: line, end: gap ? 'space' : 'none' });
      line = piece.text;
      if (options.whole !== true && !holds(line, width, measure)) {
        const hyphen = takesHyphen(line) ? (options.hyphen ?? '') : '';
        const parts = cutByForce(line, piece.spacelessWord, width, measure, hyphen);
        line = parts.pop() ?? '';
        rows.push(...parts.map((part): Row => ({ text: part, end: hyphen === '' ? 'none' : 'hyphen' })));
      }
    }
    gap = piece.space;
  }
  if (line !== '') rows.push({ text: line, end: 'none' });
  return rows;
}

/** The lines of a text at a width, by the one rule (decision 147). */
export const breakLines = (text: string, width: number, measure: Measure, options: LayOptions = {}): string[] => layRows(text, width, measure, options).map((row) => row.text);

/**
 * A text cut short to hold in the width with an ellipsis after it, a grapheme at a time, its spaces at the end left out;
 * `least` graphemes kept whatever the width, the ellipsis alone at worst by default.
 */
export function abridge(text: string, width: number, measure: Measure, least = 0): string {
  const kept = graphemesOf(text.trimEnd());
  while (kept.length > least && measure(`${kept.join('')}${ELLIPSIS}`) > width) {
    kept.pop();
    while (kept.length > least && SPACE.test(kept.at(-1) ?? '')) kept.pop();
  }
  return `${kept.join('').trimEnd()}${ELLIPSIS}`;
}
