// subtitles.ts
// A sentence cut into subtitles of two lines (ADR 097): by the columns its characters take, at a space or after a punctuation, where the one rule of the lines lets a line break, a piece it cannot break cut by force as the rule cuts it, never inside a grapheme (decision 147); shared by the script, which cuts, and by the times, which read.

import { breaksOf, graphemesOf, isWide, layRows, takesHyphen } from '../../../../shared/text/lineBreak.ts';

/** The columns of a subtitle: two lines of 42 (Netflix, French and English); a wide character takes two. */
const SUBTITLE_MAX = 84;

/** The punctuation of the scripts written without spaces: a piece may end right after one. */
const FULL_WIDTH_SIGN = /[、。，；：！？]/u;

const LETTER = /\p{L}/u;

/** A punctuation mark of any writing, by its Unicode category: a closing bracket or quote among them. */
const PUNCTUATION = /^\p{P}/u;

/** The columns of one character (a code point): two for a wide character of the one table, and beyond the basic plane (rare ideographs, pictographs). */
const columnsOf = (character: string): number => ((character.codePointAt(0) ?? 0) > 0xffff || isWide(character) ? 2 : 1);

/** The columns a text takes on the screen. */
export function widthOf(text: string): number {
  let width = 0;
  for (const character of text) width += columnsOf(character);
  return width;
}

/** How many of the first graphemes fit in the columns given: one at least, so that a cut always moves on. */
function fitting(graphemes: readonly string[], max: number): number {
  let width = 0;
  let count = 0;
  for (const grapheme of graphemes) {
    width += widthOf(grapheme);
    if (width > max) break;
    count += 1;
  }
  return Math.max(1, count);
}

/** True for the point of an initial or of a one-letter abbreviation (« M. Martin », « z. B. »): no place to cut. */
const afterInitial = (head: readonly string[], index: number): boolean =>
  head[index] === '.' && LETTER.test(head[index - 1] ?? '') && (index < 2 || head[index - 2] === ' ');

/**
 * Where a piece that ends on the full-width sign at `index` ends: right after it, or after the punctuation that follows it
 * and before which the rule lets no line break (the closing bracket after a full stop), at the first place the rule lets a
 * line break, within the columns of the head; -1 where there is none.
 */
function afterSign(head: readonly string[], breaks: readonly boolean[], index: number): number {
  let end = index + 1;
  while (end < head.length && breaks[end] !== true && PUNCTUATION.test(head[end] ?? '')) end += 1;
  return end < head.length && breaks[end] === true ? end : -1;
}

/** The last place a piece may end on a punctuation, and the sign it ends on: a sign followed by a space, or a full-width sign the rule lets a line break after, with the closing signs that follow it; none without one. */
function lastSign(head: readonly string[], breaks: readonly boolean[]): { readonly sign: number; readonly end: number } | undefined {
  for (let index = head.length - 2; index >= 0; index -= 1) {
    const character = head[index] ?? '';
    const end = FULL_WIDTH_SIGN.test(character) ? afterSign(head, breaks, index) : -1;
    if (end > 0) return { sign: index, end };
    if ([',', ';', ':', '.', '!', '?'].includes(character) && head[index + 1] === ' ' && !afterInitial(head, index)) return { sign: index, end: index + 1 };
  }
  return undefined;
}

/** The last place at or before `fit` where the rule lets a line break; none where there is none. */
function lastBreak(breaks: readonly boolean[], fit: number): number | undefined {
  for (let at = fit; at > 0; at -= 1) if (breaks[at] === true) return at;
  return undefined;
}

/**
 * Where a piece with no place to break in its columns is cut by force: a word of a writing with spaces where it must, at
 * the end of the columns, as before; a piece holding a character of a writing without spaces where the one rule cuts it
 * by force, a sign kept with the character it may not leave (decision 147).
 */
function forcedCut(rest: readonly string[], fit: number, max: number): number {
  if (takesHyphen(rest.slice(0, fit + 1).join(''))) return fit;
  const count = graphemesOf(layRows(rest.join(''), max, widthOf)[0]?.text ?? '').length;
  return count > 0 ? count : fit;
}

/**
 * A sentence cut into subtitles of two lines at most: after a punctuation when one stands in the second half of the
 * piece, else at a space, else where the rule of the lines lets it break, a piece it cannot break cut by force as the
 * rule cuts it; always between two graphemes, always where the rule permits when it permits somewhere.
 */
export function chunksOf(line: string, max = SUBTITLE_MAX): string[] {
  const pieces: string[] = [];
  let rest = graphemesOf(line.trim());
  while (widthOf(rest.join('')) > max) {
    const fit = fitting(rest, max);
    const head = rest.slice(0, fit + 1);
    const breaks = breaksOf(rest);
    const sign = lastSign(head, breaks);
    const space = head.lastIndexOf(' ');
    const cut = sign !== undefined && sign.sign >= fit * 0.4 ? sign.end : space > 0 ? space : lastBreak(breaks, fit) ?? forcedCut(rest, fit, max);
    pieces.push(rest.slice(0, cut).join('').trim());
    rest = graphemesOf(rest.slice(cut).join('').trim());
  }
  return rest.length === 0 ? pieces : [...pieces, rest.join('')];
}
