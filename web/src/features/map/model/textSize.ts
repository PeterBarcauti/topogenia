// textSize.ts
// The size of the texts the routing must keep clear: the label box of a flow and the label written under a gateway (B-3.4-35, AR-57); a text held in a width on a few lines, cut by an ellipsis (R8); the lines cut and abridged by the one rule of the lines, the measure given the language of the text (decision 147).

import { abridge, breakLines, holds, isWide, type Measure } from '../../../shared/text/lineBreak.ts';
import { EDGE_LABEL, GATEWAY_LABEL } from './geometry/constants.ts';
import type { Size } from './geometry/routing/model.ts';

/** A font as the measure needs it: its size in pixels and its weight. */
export interface TextFont {
  readonly size: number;
  readonly weight: number;
}

/** The width of a text written in a font, in pixels; the language of the text, when known, for the forms of its characters. */
export type TextMeasure = (text: string, font: TextFont, language?: string) => number;

/** The average width of a character, in ems, where no canvas can measure (a page not drawn, the unit tests). */
const AVERAGE_CHARACTER = 0.56;

/**
 * One em a wide character of the one table of the module of the lines (F-227: a long Japanese label passed the task of
 * the BPMN view, measured as Latin letters), the average width for the others (counted in code units, as before).
 */
export const estimateMeasure: TextMeasure = (text, font) => {
  let ems = 0;
  for (const character of text) ems += isWide(character) ? 1 : character.length * AVERAGE_CHARACTER;
  return ems * font.size;
};

/** The family of the texts of the canvas, as the style sheets write it (tokens.css `--font-sans`). */
const FONT_FAMILY = "'Inter Variable', 'Segoe UI Variable', system-ui, sans-serif";

/** A context of the canvas told the language of its text: `lang` is not yet in the types of the DOM. */
export type LanguagePen = CanvasRenderingContext2D & { lang: string };

/**
 * Prepares a canvas context to measure or to draw a text: the font of the page, the legible rendering and the language of the
 * text ('inherit' when none is given). The one place these three are set, read by the measure and by the drawing of a line of
 * the PDF, so that the width measured is that of the picture. A canvas gives its state back when its size is set: call it again then.
 */
export function preparePen(pen: LanguagePen, font: TextFont, language?: string): void {
  pen.textRendering = 'optimizeLegibility';
  pen.font = `${String(font.weight)} ${String(font.size)}px ${FONT_FAMILY}`;
  pen.lang = language ?? 'inherit';
}

/**
 * The measure of the browser: a canvas writes the text in the font of the page, in the language of the text when it is
 * given and with the legible rendering (decision 147); where the canvas is not available, the estimate. The widths are
 * kept, the same texts coming back at each drawing of the map.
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
  const pen = context as LanguagePen;
  return (text, font, language) => {
    const key = `${String(font.weight)}/${String(font.size)}/${language ?? ''}/${text}`;
    const cached = known.get(key);
    if (cached !== undefined) return cached;
    preparePen(pen, font, language);
    const width = pen.measureText(text).width;
    known.set(key, width);
    return width;
  };
}

/** The measure of a text in a font and a language, as the module of the lines takes it. */
const measureIn = (measure: TextMeasure, font: TextFont, language: string | undefined): Measure => (text) => measure(text, font, language);

/** The lines of a text wrapped at a width by the one rule of the lines; a piece wider than the width is cut over several lines. */
export function wrapLines(text: string, width: number, measure: TextMeasure, font: TextFont, language?: string): string[] {
  return breakLines(text, width, measureIn(measure, font, language));
}

/**
 * A text held in a width on so many lines at most (R8): wrapped by the one rule of the lines, a piece wider than the width
 * abridged rather than broken, the last line shown ending with an ellipsis when some text is left out. No line is wider
 * than the width, as measured, but by the half of a full-width closing bracket at its end.
 */
export function clampLines(text: string, width: number, most: number, measure: TextMeasure, font: TextFont, language?: string): string[] {
  const by = measureIn(measure, font, language);
  const lines = breakLines(text, width, by, { whole: true });
  const held = lines.map((each) => (holds(each, width, by) ? each : abridge(each, width, by)));
  if (held.length <= most) return held;
  return [...held.slice(0, most - 1), abridge(lines[most - 1] ?? '', width, by)];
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
