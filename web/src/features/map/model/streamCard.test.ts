// streamCard.test.ts
// The cartouche of the value stream layer: the one of a decision a flow runs across is drawn over the flows, the others stay under them (3.7, E.2); the width of its first column follows its numbers (3.7, E.5).

import type { Schema } from '../../../api/client.ts';
import { i18next, loadLanguage } from '../../../shared/i18n/i18n.ts';
import { flowOf, laneOf, mapOf, stepOf } from '../../../test/maps.ts';
import { flowBackMap, quantified } from '../../../test/streamMaps.ts';
import { STREAM_CARD } from './geometry/constants.ts';
import type { Point, Rect } from './geometry/grid.ts';
import { layoutMap, type MapLayout } from './mapLayout.ts';
import { cardBox, cardColumns, crossedCards, CARD_HALF, CASE_SPACES, TIGHT_SPACES } from './streamCard.ts';
import { estimateMeasure } from './textSize.ts';
import type { StreamCase } from './valueStream.ts';

const t = i18next.getFixedT('fr');
const writing = { language: 'fr', workdayHours: 7, t };

/** A map laid out under the value stream layer, every step of it quantified. */
const banded = (map: Schema<'MapView'>): MapLayout => layoutMap(quantified(map), 'fr', estimateMeasure, writing);

const figureOf = (layout: MapLayout, id: string) => {
  const figure = layout.steps.find((each) => each.step.id === id);
  if (figure === undefined) throw new Error(`No step ${id}.`);
  return figure;
};

const routeOf = (layout: MapLayout, id: string) => {
  const flow = layout.flows.find((each) => each.route.id === id);
  if (flow === undefined) throw new Error(`No flow ${id}.`);
  return flow.route;
};

/** Whether a horizontal piece of an orthogonal line lies inside a rectangle. */
function runsAcross(points: readonly Point[], box: Rect): boolean {
  return points.slice(1).some((point, index) => {
    const before = points[index] as Point;
    return before.y === point.y && point.y > box.y && point.y < box.y + box.height && Math.min(before.x, point.x) < box.x + box.width && Math.max(before.x, point.x) > box.x;
  });
}

const flowBack = flowBackMap;

describe('the cartouche of a decision a flow runs across (3.7, E.2)', () => {
  it('hangs under the label of the decision, lower than the one of a task: where the tracks of the free band run', () => {
    const layout = banded(flowBack());
    const [decision, task] = [cardBox(figureOf(layout, 'g')), cardBox(figureOf(layout, 'a'))];
    expect([decision.width, decision.height]).toEqual([STREAM_CARD.width, STREAM_CARD.height]);
    expect(decision.y).toBeGreaterThan(task.y);
    // The geometry of the defect: the flow back runs across the cartouche of the decision, and across the one of no task.
    const back = routeOf(layout, 'back');
    expect(back.targetSide).toBe('bottom');
    expect(runsAcross(back.points, decision)).toBe(true);
    for (const id of ['a', 'b', 'c']) expect(runsAcross(back.points, cardBox(figureOf(layout, id)))).toBe(false);
  });

  it('is the only one drawn over the flows: the flow passes under it, the others keep the flows over them', () => {
    expect([...crossedCards(banded(flowBack()))]).toEqual(['g']);
  });

  it('stays under the flows when its only flow reaches its bottom point straight along the line between its cases', () => {
    const straight = mapOf({
      lanes: [laneOf('l1', 0), laneOf('l2', 1)],
      steps: [stepOf('a', 'l1', 0), stepOf('g', 'l1', 1, { type: 'decision', label: 'Conforme ?' }), stepOf('b', 'l2', 1)],
      flows: [flowOf('f1', 'a', 'g'), flowOf('up', 'b', 'g')],
    });
    const layout = banded(straight);
    expect(routeOf(layout, 'up').targetSide).toBe('bottom');
    expect([...crossedCards(layout)]).toEqual([]);
  });

  it('is drawn over the curve of a loop that leaves or reaches the decision on its line, which bends through its cases', () => {
    const curved = mapOf({
      lanes: [laneOf('l1', 0)],
      steps: [stepOf('a', 'l1', 0), stepOf('g', 'l1', 1, { type: 'decision', label: 'Conforme ?' }), stepOf('b', 'l1', 3)],
      flows: [flowOf('f1', 'a', 'g'), flowOf('f2', 'g', 'b', { label: 'oui' }), flowOf('back', 'b', 'g')],
    });
    const layout = banded(curved);
    expect(routeOf(layout, 'back').curve).not.toBeNull();
    expect([...crossedCards(layout)]).toEqual(['g']);
  });

  it('none without the value stream layer, where no cartouche hangs', () => {
    expect([...crossedCards(layoutMap(flowBack(), 'fr', estimateMeasure))]).toEqual([]);
  });
});

const caseOf = (kind: StreamCase['kind'], value: string | null, unit = ''): StreamCase =>
  ({ kind, quantity: value === null ? null : { value, unit }, computed: false, draft: false, formula: [] });

/** The four cases of a cartouche: cases a month and lead time in its first column, work and people in its second. */
const cases = (throughput: [string, string], fte: [string, string] | null = ['0,04', 'ETP']): StreamCase[] => [
  caseOf('throughput', ...throughput), caseOf('work', '4', 'min'), caseOf('lead', '3', 'min'), fte === null ? caseOf('fte', null) : caseOf('fte', ...fte),
];

/** What a case needs to be written whole: its padding on each side, its icon of 11 px, a gap before its value and before its unit. */
const need = (value: string, unit: string, spaces = CASE_SPACES): number =>
  2 * spaces.padding + 11 + spaces.gap + estimateMeasure(value, { size: 11, weight: 600 }) + spaces.gap + estimateMeasure(unit, { size: 10, weight: 400 });

describe('the columns of a cartouche, by its numbers (3.7, E.5)', () => {
  it('two halves while every case holds in its half: the cartouche of the mockup', () => {
    expect(cardColumns(cases(['40', '/mois']), estimateMeasure)).toEqual({ first: CARD_HALF, tight: false });
    expect(cardColumns(cases(['9', '/month'], null), estimateMeasure)).toEqual({ first: CARD_HALF, tight: false });
  });

  it.each([
    ['French', '44,4', '/mois', '\u2013'], ['English', '44.4', '/month', '\u2013'], ['Japanese', '44.4', '\u4ef6\uff0f\u6708', '\u2013'], ['Chinese', '44.4', '\u4ef6/\u6708', '\u2013'],
  ])('a wider first column for a number of three figures whose unit was cut, in %s: the second one leaves it the room', (_, value, unit) => {
    const columns = cardColumns(cases([value, unit], null), estimateMeasure);
    expect(need(value, unit) + 1).toBeGreaterThan(CARD_HALF);
    expect(columns.tight).toBe(false);
    expect(columns.first).toBeGreaterThanOrEqual(need(value, unit) + 1);
    // The second column keeps what its own cases need.
    expect(2 * CARD_HALF - columns.first).toBeGreaterThanOrEqual(need('4', 'min'));
  });

  it.each([['English', '44.4', '/month', 'FTE'], ['Japanese', '44.4', '\u4ef6\uff0f\u6708', 'FTE']])('tightened cases when the two columns do not hold theirs together, in %s: every case written whole', (_, value, unit, fte) => {
    const columns = cardColumns(cases([value, unit], ['0.04', fte]), estimateMeasure);
    expect(need(value, unit) + 1 + need('0.04', fte)).toBeGreaterThan(2 * CARD_HALF);
    expect(columns.tight).toBe(true);
    expect(columns.first).toBeGreaterThanOrEqual(need(value, unit, TIGHT_SPACES) + 1);
    expect(2 * CARD_HALF - columns.first).toBeGreaterThanOrEqual(need('0.04', fte, TIGHT_SPACES));
  });

  it('a narrower first column when the second one needs more than its half and the first one less', () => {
    const columns = cardColumns([caseOf('throughput', '5', '/m'), caseOf('work', '1 234,5', 'h'), caseOf('lead', '3', 'min'), caseOf('fte', '0,04', 'ETP')], estimateMeasure);
    expect(columns.tight).toBe(false);
    expect(columns.first).toBeLessThan(CARD_HALF);
    expect(2 * CARD_HALF - columns.first).toBeGreaterThanOrEqual(need('1 234,5', 'h'));
    expect(columns.first).toBeGreaterThanOrEqual(need('3', 'min') + 1);
  });

  it('shared by what each column needs when both need more than the cartouche holds even tightened, none left without room', () => {
    const columns = cardColumns([caseOf('throughput', '1 234,56', '/month'), caseOf('work', '1 234,5', 'hours'), caseOf('lead', '3', 'min'), caseOf('fte', '0,04', 'FTE')], estimateMeasure);
    expect(columns.tight).toBe(true);
    expect(columns.first).toBeGreaterThan(CARD_HALF);
    expect(columns.first).toBeLessThan(2 * CARD_HALF - 40);
  });

  it('the layout gives each cartouche its columns, measured as its figures are written', async () => {
    await loadLanguage('en');
    const map = quantified(flowBack(), { a: { throughput: 44.4, fte: null }, b: { throughput: 9, fte: null } });
    const layout = layoutMap(map, 'en', estimateMeasure, { language: 'en', workdayHours: 7, t: i18next.getFixedT('en') });
    expect(figureOf(layout, 'a').streamColumns.first).toBeGreaterThan(CARD_HALF);
    expect(figureOf(layout, 'b').streamColumns).toEqual({ first: CARD_HALF, tight: false });
  });
});
