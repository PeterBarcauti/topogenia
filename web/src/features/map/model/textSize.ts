// textSize.ts
// The size of the texts the routing must keep clear: the label box of a flow and the label written under a gateway (B-3.4-35, AR-57); a text held in a width on a few lines, cut by an ellipsis (R8).

import { EDGE_LABEL, GATEWAY_LABEL } from './geometry/constants.ts';
import type { Size } from './geometry/routing/model.ts';

/** A font as the measure needs it: its size in pixels and its weight. */
export interface TextFont {
  readonly size: number;
  readonly weight: number;
}

/** The width of a text written in a font, in pixels. */
export type TextMeasure = (text: string, font: TextFont) => number;

/** The average width of a character, in ems, where no canvas can measure (a page not drawn, the unit tests). */
const AVERAGE_CHARACTER = 0.56;

/**
 * The characters drawn about one em wide: Hangul jamo and syllables, the CJK punctuation, kana and ideographs, the
 * full-width forms (F-227: a long Japanese label passed the task of the BPMN view, measured as Latin letters).
 */
const WIDE = /[\u1100-\u115F\u2E80-\u303F\u3040-\u9FFF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFF60\uFFE0-\uFFE6]/u;

/** One em a wide character, the average width for the others (counted in code units, as before for every other text). */
export const estimateMeasure: TextMeasure = (text, font) => {
  let ems = 0;
  for (const character of text) ems += WIDE.test(character) ? 1 : character.length * AVERAGE_CHARACTER;
  return ems * font.size;
};

/** The family of the texts of the canvas, as the style sheets write it (tokens.css `--font-sans`). */
const FONT_FAMILY = "'Inter Variable', 'Segoe UI Variable', system-ui, sans-serif";

/**
 * The measure of the browser: a canvas writes the text in the font of the page; where the canvas is not available, the
 * estimate. The widths are kept, the same texts coming back at each drawing of the map.
 */
export function canvasMeasure(): TextMeasure {
  let context: CanvasRenderingContext2D | null;
  try {
    context = document.createElement('canvas').getContext('2d');
  } catch {
    context = null;
  }
  if (context === null) return estimateMeasure;
  const known = new Map<string, number>();
  const pen = context;
  return (text, font) => {
    const key = `${String(font.weight)}/${String(font.size)}/${text}`;
    const cached = known.get(key);
    if (cached !== undefined) return cached;
    pen.font = `${String(font.weight)} ${String(font.size)}px ${FONT_FAMILY}`;
    const width = pen.measureText(text).width;
    known.set(key, width);
    return width;
  };
}

/** Japanese closing and pause punctuation that must not open a wrapped line (F-227). */
const NO_LINE_START = new Set(['。', '、', '）', '」', '』']);

/**
 * Splits a piece before a character that cannot open a line by moving the last allowed character (and any forbidden marks
 * after it) onto the next line, as long as that next piece still holds in the width (F-227).
 */
function breakBeforeForbidden(piece: readonly string[], next: string, width: number, measure: TextMeasure, font: TextFont): [string, string[]] | null {
  for (let at = piece.length - 1; at > 0; at--) {
    const candidate = piece[at];
    if (candidate === undefined || NO_LINE_START.has(candidate)) continue;
    const tail = [...piece.slice(at), next];
    if (measure(tail.join(''), font) > width) return null;
    return [piece.slice(0, at).join(''), tail];
  }
  return null;
}

/** A word wider than the width, cut into pieces that hold in it, as the style sheet breaks it (`overflow-wrap: anywhere`). */
function pieces(word: string, width: number, measure: TextMeasure, font: TextFont): string[] {
  if (measure(word, font) <= width) return [word];
  const cut: string[] = [];
  let piece: string[] = [];
  for (const character of word) {
    if (piece.length > 0 && measure(piece.join('') + character, font) > width) {
      const pulled = NO_LINE_START.has(character) ? breakBeforeForbidden(piece, character, width, measure, font) : null;
      if (pulled !== null) {
        cut.push(pulled[0]);
        piece = pulled[1];
      } else {
        cut.push(piece.join(''));
        piece = [character];
      }
    } else piece.push(character);
  }
  if (piece.length > 0) cut.push(piece.join(''));
  return cut;
}

/** The lines of a text wrapped at a width, word by word; a word longer than the width is cut over several lines. */
export function wrapLines(text: string, width: number, measure: TextMeasure, font: TextFont): string[] {
  const words = text.trim().split(/\s+/).filter((word) => word !== '').flatMap((word) => pieces(word, width, measure, font));
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const candidate = line === '' ? word : `${line} ${word}`;
    // Every piece holds in the width: only a line already started can be too long with one more.
    if (line !== '' && measure(candidate, font) > width) {
      lines.push(line);
      line = word;
    } else line = candidate;
  }
  if (line !== '') lines.push(line);
  return lines;
}

/** A text cut until it holds in the width with an ellipsis after it; the ellipsis alone at worst. */
function shortened(text: string, width: number, measure: TextMeasure, font: TextFont): string {
  let kept = text;
  while (kept !== '' && measure(`${kept}…`, font) > width) kept = kept.slice(0, -1);
  return `${kept.trimEnd()}…`;
}

/**
 * A text held in a width on so many lines at most (R8): wrapped word by word, a word wider than the width cut by an
 * ellipsis rather than broken, the last line shown ending with an ellipsis when some text is left out. No line is wider
 * than the width, as measured.
 */
export function clampLines(text: string, width: number, most: number, measure: TextMeasure, font: TextFont): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.trim().split(/\s+/).filter((piece) => piece !== '')) {
    const candidate = line === '' ? word : `${line} ${word}`;
    if (line === '' || measure(candidate, font) <= width) line = candidate;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line !== '') lines.push(line);
  const held = lines.map((each) => (measure(each, font) <= width ? each : shortened(each, width, measure, font)));
  if (held.length <= most) return held;
  return [...held.slice(0, most - 1), shortened(lines[most - 1] ?? '', width, measure, font)];
}

const EDGE_FONT: TextFont = { size: EDGE_LABEL.fontSize, weight: EDGE_LABEL.fontWeight };
const GATEWAY_FONT: TextFont = { size: GATEWAY_LABEL.fontSize, weight: GATEWAY_LABEL.fontWeight };

/** One pixel more than measured, so that the browser does not wrap a text the measure put on one line. */
const SLACK = 1;

/**
 * The box of the label of a flow: its text wrapped in 110 px at most, then the document icon and its count when the flow
 * carries documents (B-3.4-35, B-3.4-38); null without a text nor documents.
 */
export function edgeLabelSize(text: string, documents: number, measure: TextMeasure): Size | null {
  const words = text.trim();
  if (words === '' && documents === 0) return null;
  const frame = 2 * EDGE_LABEL.paddingX + 2 * EDGE_LABEL.border;
  const badge = documents === 0 ? 0 : EDGE_LABEL.iconSize + EDGE_LABEL.iconGap + measure(String(documents), EDGE_FONT);
  const gap = words !== '' && documents > 0 ? EDGE_LABEL.documentsGap : 0;
  const room = EDGE_LABEL.maxWidth - frame - badge - gap;
  const lines = words === '' ? [] : wrapLines(words, room, measure, EDGE_FONT);
  const textWidth = Math.min(room, Math.max(0, ...lines.map((line) => measure(line, EDGE_FONT))));
  const width = Math.min(EDGE_LABEL.maxWidth, Math.ceil(frame + textWidth + gap + badge + SLACK));
  const height = Math.max(1, lines.length) * EDGE_LABEL.lineHeight + EDGE_LABEL.paddingTop + EDGE_LABEL.paddingBottom + 2 * EDGE_LABEL.border;
  return { width, height };
}

/** The label written under a gateway: two lines at most in 200 px (AR-57); undefined without a label. */
export function gatewayLabelSize(text: string, measure: TextMeasure): Size | undefined {
  const words = text.trim();
  if (words === '') return undefined;
  const room = GATEWAY_LABEL.maxWidth - 2 * GATEWAY_LABEL.paddingX;
  const lines = wrapLines(words, room, measure, GATEWAY_FONT).slice(0, GATEWAY_LABEL.lines);
  const textWidth = Math.min(room, Math.max(...lines.map((line) => measure(line, GATEWAY_FONT))));
  return { width: Math.min(GATEWAY_LABEL.maxWidth, Math.ceil(textWidth + 2 * GATEWAY_LABEL.paddingX + SLACK)), height: lines.length * GATEWAY_LABEL.lineHeight };
}
