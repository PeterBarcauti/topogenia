// officeLabels.ts
// For the tests of the margin of Word (F-92): the label of a step a measure wraps on three lines exactly in its card, and the same measure widened by Arial on more; the lines of the label of each step read back from an image SVG.

import { arialMeasure } from '../features/map/export/arialWidth.ts';
import { wrapLines, type TextMeasure } from '../features/map/model/textSize.ts';

/** The font of the label of a step, and the room of its card: from 14 px to 159 px of its width (svgSteps.ts, cardTextOf). */
export const STEP_LABEL = { size: 13, weight: 500 };
export const STEP_ROOM = 145;

/** A measure widened by Arial, as the file .svg downloaded wraps its texts. */
export const withArial = (measure: TextMeasure): TextMeasure => (text, font) => Math.max(measure(text, font), arialMeasure(text, font));

/** A label of wide letters the measure wraps on three lines exactly in a card, and the measure widened by Arial on four or more. */
export function labelAtTheLimit(measure: TextMeasure): string {
  const words = ['WWW', 'MMM', 'mmm', 'www', 'WMW', 'MWM'];
  for (let count = 3; count < 40; count += 1) {
    const label = Array.from({ length: count }, (_, index) => words[index % words.length]).join(' ');
    if (wrapLines(label, STEP_ROOM, measure, STEP_LABEL).length === 3 && wrapLines(label, STEP_ROOM, withArial(measure), STEP_LABEL).length > 3) return label;
  }
  throw new Error('No label at the limit for this measure.');
}

/** The lines of the labels of the steps of an image SVG, in their order. */
export function stepLabelLines(svg: string): string[] {
  const document = new DOMParser().parseFromString(svg, 'image/svg+xml');
  return [...document.querySelectorAll('g.step text[font-size="13"]')].map((line) => line.textContent);
}

/** The text of an image given to the browser, empty without it. */
export const textOf = async (image: Blob | undefined): Promise<string> => (image === undefined ? '' : new TextDecoder().decode(await image.arrayBuffer()));
