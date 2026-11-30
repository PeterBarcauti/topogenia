// arialWidth.ts
// The widths of the characters of Arial, the font every diagram of the exports is drawn in (mermaid.ts): a text measured the same way on every computer, so that the same map always gives the same diagram (plan 3.1, rendu Mermaid).

import type { TextMeasure } from '../model/textSize.ts';

/** The advance of the characters of Arial, in thousandths of an em, by groups of the same width (its metrics are those of Helvetica). */
const GROUPS: readonly (readonly [number, string])[] = [
  [222, "ijl'‘’"], [260, '|'], [278, ' ft!,./:;I[\\]·'], [333, 'r()-`{}“”'], [469, '*^"'], [500, 'cksvxyzJ'],
  [556, 'abdeghnopqu0123456789$#?_L«»–'], [584, '+<=>~'], [611, 'FTZ'], [667, 'ABEKPSVXY&'], [722, 'CDHNRUw'], [778, 'GOQ'],
  [833, 'Mm'], [889, '%æ'], [944, 'Wœ'], [1000, '…\u2014ÆŒ'], [1015, '@'],
];

/**
 * The advance of the characters of Arial bold (its metrics are those of Helvetica bold), what Word and PowerPoint write a
 * text of weight 600 and more in: wider than the regular, the lowercase letters above all (n 611 for 556).
 */
const BOLD_GROUPS: readonly (readonly [number, string])[] = [
  [238, "'"], [278, ' ijl‘’,./\\I·'], [280, '|'], [333, 'ft!:;[]()-`'], [389, 'r{}'], [474, '"*'], [500, 'z“”'],
  [556, 'acesvxykJ0123456789$#_«»–'], [584, '+<=>~^'], [611, 'bdghnopquFLTZ?'], [667, 'EPSVXY'], [722, 'ABCDHKNRU&'],
  [778, 'GOQw'], [833, 'M'], [889, 'm%æ'], [944, 'Wœ'], [975, '@'], [1000, '…\u2014ÆŒ'],
];

/** The weight from which a text is written in Arial bold, as a browser chooses between the two faces. */
const BOLD_WEIGHT = 600;

/** The characters of a text as a reader sees them: a letter with its accents, a cluster of emoji, one each. */
const SEGMENTER = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

export const graphemes = (text: string): string[] => Array.from(SEGMENTER.segment(text), (part) => part.segment);

const widthsOf = (groups: typeof GROUPS) => new Map(groups.flatMap(([width, characters]) => graphemes(characters).map((character) => [character, width] as const)));
const WIDTHS = widthsOf(GROUPS);
const BOLD_WIDTHS = widthsOf(BOLD_GROUPS);

/** A character of a wide script (Chinese, Japanese, Korean, the forms of full width): one em, and a line may break before it. */
export const WIDE_CHARACTER = /[\u1100-\u11FF\u2E80-\u9FFF\uA960-\uA97F\uAC00-\uD7FF\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFFEF]/u;

/**
 * The advance of a character in a face: its own; a letter with an accent, that of its letter; a character of a wide script,
 * one em; another letter (Cyrillic, Greek...), on the wide side of the letters of the face, so that a text is never
 * measured too short.
 */
function advance(character: string, bold: boolean): number {
  const widths = bold ? BOLD_WIDTHS : WIDTHS;
  const known = widths.get(character) ?? widths.get(character.normalize('NFD').charAt(0));
  if (known !== undefined) return known;
  if (WIDE_CHARACTER.test(character)) return 1000;
  if (bold) return character === character.toLowerCase() ? 667 : 833;
  return character === character.toLowerCase() ? 611 : 778;
}

/** The width of a text written in Arial, in pixels: in Arial bold from a weight of 600. */
export const arialMeasure: TextMeasure = (text, font) => {
  const bold = font.weight >= BOLD_WEIGHT;
  return (graphemes(text).reduce((sum, character) => sum + advance(character, bold), 0) * font.size) / 1000;
};
