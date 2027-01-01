// streamCards.test.tsx
// The cartouches of the value stream layer on the canvas (3.7, E.2 and E.5): the one of a decision a flow runs across is a node over the flows, the others stay under them; the columns of a cartouche follow its numbers, tightened when they must.

import { act } from '@testing-library/react';
import { i18next, loadLanguage } from '../../../shared/i18n/i18n.ts';
import { showEditor } from '../../../test/editor.tsx';
import { flowBackMap, quantified } from '../../../test/streamMaps.ts';
import { layoutMap } from '../model/mapLayout.ts';
import { CARD_HALF } from '../model/streamCard.ts';
import { estimateMeasure } from '../model/textSize.ts';
import { cardIdOf, flowElements, VIEW_ONLY, type CardNode } from './flowElements.ts';

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

const writing = (language: string) => ({ language, workdayHours: 7, t: i18next.getFixedT(language) });

const cardsOf = (map: ReturnType<typeof flowBackMap>, language = 'fr'): Map<string, CardNode> =>
  new Map(flowElements(layoutMap(map, language, estimateMeasure, writing(language)), VIEW_ONLY).nodes.filter((node): node is CardNode => node.type === 'card').map((node) => [node.id, node]));

describe('the node of a cartouche (3.7, E.2)', () => {
  it('over the flows for the decision a flow back runs across, under them for the others: the flow passes under the cartouche', () => {
    const cards = cardsOf(quantified(flowBackMap()));
    expect([...cards].map(([id, node]) => [id, node.zIndex])).toEqual([[cardIdOf('a'), -1], [cardIdOf('g'), 0], [cardIdOf('b'), -1], [cardIdOf('c'), -1]]);
    expect([...cards.values()].every((node) => node.selectable === false && node.draggable === false && node.focusable === false)).toBe(true);
  });

  it('under the flows for a decision whose cartouche no flow runs across', () => {
    const map = flowBackMap();
    const cards = cardsOf(quantified({ ...map, flows: map.flows.filter((flow) => flow.id !== 'back') }));
    expect([...cards.values()].map((node) => node.zIndex)).toEqual([-1, -1, -1, -1]);
  });
});

describe('the columns of a cartouche on the canvas (3.7, E.5)', () => {
  it('the node carries the columns of its figure', async () => {
    await loadLanguage('en');
    const cards = cardsOf(quantified(flowBackMap(), { a: { throughput: 44.4 }, b: { throughput: 44.4, fte: null } }), 'en');
    expect(cards.get(cardIdOf('a'))?.data.columns.tight).toBe(true);
    expect(cards.get(cardIdOf('b'))?.data.columns.tight).toBe(false);
    expect(cards.get(cardIdOf('b'))?.data.columns.first).toBeGreaterThan(CARD_HALF);
    expect(cards.get(cardIdOf('c'))?.data.columns).toEqual({ first: CARD_HALF, tight: false });
  });

  it('a cartouche whose number of three figures needs more than half is drawn with a wider first column, the others as the mockup', async () => {
    const { canvas, editor } = await showEditor(quantified(flowBackMap(), { a: { throughput: 44.4, fte: null } }));
    act(() => {
      editor.preferences.getState().set('showValueStream', true);
    });
    const [wide, usual] = ['VIS-E001', 'VIS-E003'].map((code) => canvas.querySelector<HTMLElement>(`[data-testid="stream-card-${code}"]`));
    expect(wide?.querySelector('[data-testid="stream-case-throughput"]')).toHaveTextContent('44,4/mois');
    const first = /^(\d+)px 1fr$/.exec(wide?.style.gridTemplateColumns ?? '')?.[1];
    expect(Number(first)).toBeGreaterThan(CARD_HALF);
    expect(wide).not.toHaveClass('is-tight');
    expect(usual?.style.gridTemplateColumns).toBe('');
    expect(usual).not.toHaveClass('is-tight');
  });

  it('a cartouche whose two columns do not hold their cases together is tightened', async () => {
    await loadLanguage('en');
    await i18next.changeLanguage('en');
    const { canvas, editor } = await showEditor(quantified(flowBackMap(), { a: { throughput: 44.4, fte: 0.04 } }));
    act(() => {
      editor.preferences.getState().set('showValueStream', true);
    });
    expect(canvas.querySelector('[data-testid="stream-card-VIS-E001"]')).toHaveClass('is-tight');
    expect(canvas.querySelector('[data-testid="stream-card-VIS-E003"]')).not.toHaveClass('is-tight');
  });
});
