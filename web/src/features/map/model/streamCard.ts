// streamCard.ts
// The cartouche the value stream layer hangs under a step, as a figure: its box, whether a flow runs across it off the line between its cases (it is then drawn over the flows), and the width of its first column by what its cases write (spec 14.5, 3.7 E.2 and E.5).

import { STEP_HEIGHT, STEP_WIDTH, STREAM_CARD } from './geometry/constants.ts';
import type { Point, Rect } from './geometry/grid.ts';
import { isGateway } from './geometry/routing/model.ts';
import type { MapLayout, StepFigure } from './mapLayout.ts';
import { traceOf } from '../presenter/model/route.ts';
import type { TextFont, TextMeasure } from './textSize.ts';
import type { StreamCase } from './valueStream.ts';

/** Half of the inside of a cartouche, its border of 1 px taken off: the width of each of its columns in the mockup. */
export const CARD_HALF = (STREAM_CARD.width - 2) / 2;

/** The box of the cartouche of a step: centred on its axis, under it, under the label of a gateway. */
export function cardBox(figure: Pick<StepFigure, 'box' | 'streamTop'>): Rect {
  return { x: figure.box.x + (STEP_WIDTH - STREAM_CARD.width) / 2, y: figure.box.y + STEP_HEIGHT + figure.streamTop, width: STREAM_CARD.width, height: STREAM_CARD.height };
}

/** How far from the line between its cases a flow may run in a cartouche and still be read as running along it. */
const ALONG = 1;

/** Whether a piece of a flow, from a point to the next, lies in a cartouche elsewhere than along the line between its cases. */
function across(a: Point, b: Point, card: Rect): boolean {
  const inside = Math.min(a.x, b.x) < card.x + card.width && Math.max(a.x, b.x) > card.x && Math.min(a.y, b.y) < card.y + card.height && Math.max(a.y, b.y) > card.y;
  const middle = card.x + card.width / 2;
  return inside && (Math.abs(a.x - middle) > ALONG || Math.abs(b.x - middle) > ALONG);
}

/**
 * The gateways whose cartouche a flow runs across. A cartouche hangs under its step, under the flows, and the flows run
 * under it (spec 14.5): a flow by the bottom point of its step runs along the line between its cases and stays seen. The
 * one of a gateway hangs lower, under its label, where the tracks of the free band and the curve of a loop run: a flow
 * that crosses its cases passes under it, the cartouche drawn over the flows (3.7, E.2). The drawing of the flows is the
 * one of 3.0.2, unchanged (ADR 091).
 */
export function crossedCards(layout: Pick<MapLayout, 'steps' | 'flows'>): Set<string> {
  const crossed = new Set<string>();
  const cards = layout.steps.filter((figure) => figure.stream?.kind === 'card' && isGateway(figure.step)).map((figure) => [figure.step.id, cardBox(figure)] as const);
  if (cards.length === 0) return crossed;
  for (const { route } of layout.flows) {
    // The curve of a loop is read on its trace, cut into short pieces; an orthogonal line on its own points.
    const points = route.curve === null ? route.points : traceOf(route).points;
    for (const [id, card] of cards)
      if (!crossed.has(id) && points.slice(1).some((point, index) => across(points[index] as Point, point, card))) crossed.add(id);
  }
  return crossed;
}

/** The spaces of a case, as the style sheet and the image lay it: its padding on each side, its icon, the gap before its value and before its unit. */
export interface CaseSpaces {
  readonly padding: number;
  readonly icon: number;
  readonly gap: number;
}

/** The case of the mockup, and the one of a cartouche whose two columns do not hold their cases together: tighter. */
export const CASE_SPACES: CaseSpaces = { padding: 5, icon: 11, gap: 3 };
export const TIGHT_SPACES: CaseSpaces = { padding: 3, icon: 11, gap: 2 };

const VALUE: TextFont = { size: 11, weight: 600 };
const UNIT: TextFont = { size: 10, weight: 400 };

/** The columns of a cartouche: the width of the first one, the second one taking the rest, and whether its cases are tightened. */
export interface CardColumns {
  readonly first: number;
  readonly tight: boolean;
}

/** The columns of the mockup: two halves. */
export const EVEN_COLUMNS: CardColumns = { first: CARD_HALF, tight: false };

/** The spaces of the cases of a cartouche, by its columns. */
export const spacesOf = (columns: CardColumns): CaseSpaces => (columns.tight ? TIGHT_SPACES : CASE_SPACES);

/** The width a case needs to be written whole; a dash for an unknown value. */
function caseWidth(item: StreamCase | undefined, measure: TextMeasure, spaces: CaseSpaces): number {
  const text = item === undefined || item.quantity === null ? measure('\u2013', UNIT) : measure(item.quantity.value, VALUE) + spaces.gap + measure(item.quantity.unit, UNIT);
  return 2 * spaces.padding + spaces.icon + spaces.gap + text;
}

/** What each column needs to write its two cases whole; the first one carries the line between the two (1 px). */
function needs(cases: readonly StreamCase[], measure: TextMeasure, spaces: CaseSpaces): readonly [number, number] {
  const width = (index: number) => Math.ceil(caseWidth(cases[index], measure, spaces));
  return [Math.max(width(0), width(2)) + 1, Math.max(width(1), width(3))];
}

/**
 * The columns of a cartouche by what its cases write (3.7, E.5): two halves, as the mockup, while each one holds its
 * cases; else the one that needs more than its half takes the room the other leaves; else the cases are tightened; and
 * when even so both need more than the cartouche holds, the room is shared by what each one needs. The cartouche keeps
 * its width, which the drawing of the flows counts on.
 */
export function cardColumns(cases: readonly StreamCase[], measure: TextMeasure): CardColumns {
  const whole = 2 * CARD_HALF;
  const [first, second] = needs(cases, measure, CASE_SPACES);
  if (first <= CARD_HALF && second <= CARD_HALF) return EVEN_COLUMNS;
  if (first + second <= whole) return { first: first > CARD_HALF ? first : whole - second, tight: false };
  const [tightFirst, tightSecond] = needs(cases, measure, TIGHT_SPACES);
  if (tightFirst + tightSecond <= whole) return { first: tightFirst + Math.floor((whole - tightFirst - tightSecond) / 2), tight: true };
  return { first: Math.round((whole * tightFirst) / (tightFirst + tightSecond)), tight: true };
}
