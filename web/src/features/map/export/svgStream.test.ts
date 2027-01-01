// svgStream.test.ts
// The cartouches of the value stream in the image SVG of a map (3.7, E.2 and E.5): the one of a decision a flow runs across is painted after the flows, the others before them as the canvas does; the columns of a cartouche follow its numbers, measured in the font the image is written in (the margin of the file downloaded included), and no case passes its column.

import { i18next, loadLanguage, type Translate } from '../../../shared/i18n/i18n.ts';
import { flowBackMap, quantified } from '../../../test/streamMaps.ts';
import { layoutMap, type MapLayout } from '../model/mapLayout.ts';
import { cardBox, cardColumns, CARD_HALF, TIGHT_SPACES } from '../model/streamCard.ts';
import { estimateMeasure, type TextMeasure } from '../model/textSize.ts';
import type { Schema } from '../../../api/client.ts';
import { mapSvg, withArial, type SvgLook } from './svg.ts';
import { svgIcons, type SvgIcons } from './svgIcons.ts';

const look: SvgLook = {
  surface: '#ffffff', laneOdd: '#fefefe', laneEven: '#f5f5f5', laneSeparator: '#e8e8ec', border: '#e3e4e8', text: '#1d1d1f', textMuted: '#6b6e76',
  accentStrong: '#4343b8', edge: '#80858e', frameLabelBg: '#eeeefb', dangerMuted: '#b4554d', warningSoft: '#fff3dd', warningText: '#8a5300', warningGraphic: '#c27400',
  raci: { A: '#a00001', S: '#a00002', C: '#a00003', I: '#a00004' },
  pastels: ['#f00001', '#f00002', '#f00003', '#f00004', '#f00005', '#f00006', '#f00007', '#f00008'],
  inks: ['#100001', '#100002', '#100003', '#100004', '#100005', '#100006', '#100007', '#100008'],
};

let icons: SvgIcons;

beforeAll(async () => {
  icons = await svgIcons();
  for (const language of ['en', 'ja', 'zh']) await loadLanguage(language);
});

const textsIn = (language: string): Translate => i18next.getFixedT(language);

function drawn(map: ReturnType<typeof flowBackMap>, language = 'fr', officeMargin = false, late: readonly string[] = []): { layout: MapLayout; body: Element[] } {
  const t = textsIn(language);
  const layout = layoutMap(map, language, estimateMeasure, { language, workdayHours: 7, t });
  const svg = mapSvg(layout, { look, t, measure: estimateMeasure, icons, codes: true, pictos: true, raci: false, stream: true, title: 'VIS', caption: '', fonts: null, copy: null, languages: { shown: language, ui: language }, officeMargin,
    // The flows a note put over a step meets are painted after the steps and the notes: named here, with no note drawn.
    notes: late.length === 0 ? null : { layout: { figures: [], bounds: { x: 0, y: 0, width: 0, height: 0 }, crossing: new Set(late) }, look: { ground: '#fff7c2', border: '#8f7400', text: '#1d1d1e' } } });
  const document = new DOMParser().parseFromString(svg, 'image/svg+xml');
  expect(document.getElementsByTagName('parsererror')).toHaveLength(0);
  return { layout, body: [...(document.querySelector('svg > g')?.children ?? [])] };
}

const figureOf = (layout: MapLayout, id: string) => layout.steps.find((figure) => figure.step.id === id) as MapLayout['steps'][number];

/** The group of the cartouche of a step, found by the place of its frame. */
function cardGroup(layout: MapLayout, body: readonly Element[], id: string): Element {
  const box = cardBox(figureOf(layout, id));
  const group = body.find((each) => each.getAttribute('class') === 'stream' && each.querySelector('rect')?.getAttribute('x') === String(box.x + 0.5) && each.querySelector('rect')?.getAttribute('y') === String(box.y + 0.5));
  if (group === undefined) throw new Error(`No cartouche of ${id}.`);
  return group;
}

const ranksOf = (body: readonly Element[], name: string): number[] => body.flatMap((each, index) => (each.getAttribute('class') === name ? [index] : []));

describe('the order of the cartouches and the flows in the image (3.7, E.2)', () => {
  it('the cartouche of the decision a flow runs across is painted after the flows and before the steps, the others before the flows', () => {
    const { layout, body } = drawn(quantified(flowBackMap()));
    const [flows, steps] = [ranksOf(body, 'flow'), ranksOf(body, 'step')];
    const crossed = body.indexOf(cardGroup(layout, body, 'g'));
    expect(crossed).toBeGreaterThan(Math.max(...flows));
    expect(crossed).toBeLessThan(Math.min(...steps));
    for (const id of ['a', 'b', 'c']) expect(body.indexOf(cardGroup(layout, body, id))).toBeLessThan(Math.min(...flows));
    expect(ranksOf(body, 'stream')).toHaveLength(4);
  });

  it('a flow painted after the steps, for a note it meets, still passes under the cartouche it runs across (review m3)', () => {
    const { layout, body } = drawn(quantified(flowBackMap()), 'fr', false, ['back']);
    const [flows, steps] = [ranksOf(body, 'flow'), ranksOf(body, 'step')];
    // The flow back is the one painted after the steps.
    expect(flows.filter((rank) => rank > Math.max(...steps))).toHaveLength(1);
    expect(body.indexOf(cardGroup(layout, body, 'g'))).toBeGreaterThan(Math.max(...flows));
    for (const id of ['a', 'b', 'c']) expect(body.indexOf(cardGroup(layout, body, id))).toBeLessThan(Math.min(...flows));
    expect(ranksOf(body, 'stream')).toHaveLength(4);
  });

  it('a flow painted after the steps that runs across no cartouche leaves the order as it was', () => {
    const { layout, body } = drawn(quantified(flowBackMap()), 'fr', false, ['f1']);
    const [flows, steps] = [ranksOf(body, 'flow'), ranksOf(body, 'step')];
    const crossed = body.indexOf(cardGroup(layout, body, 'g'));
    expect(crossed).toBeLessThan(Math.min(...steps));
    expect(flows.filter((rank) => rank < crossed)).toHaveLength(3);
  });

  it('every cartouche before the flows when no flow runs across one', () => {
    const map = flowBackMap();
    const { body } = drawn(quantified({ ...map, flows: map.flows.filter((flow) => flow.id !== 'back') }));
    expect(Math.max(...ranksOf(body, 'stream'))).toBeLessThan(Math.min(...ranksOf(body, 'flow')));
  });
});

/** The x of the line between the two columns of a cartouche, and of the icons of its four cases. */
function columnsOf(group: Element): { line: number; icons: number[]; texts: string[] } {
  const line = Number(/^M([\d.]+) /.exec(group.querySelector('path[stroke]')?.getAttribute('d') ?? '')?.[1]);
  const icons = [...group.querySelectorAll('svg, g[transform], use')].map((icon) => Number(icon.getAttribute('x') ?? /translate\(([\d.]+)/.exec(icon.getAttribute('transform') ?? '')?.[1]));
  return { line, icons, texts: [...group.querySelectorAll('text')].map((text) => `${text.getAttribute('x') ?? ''}:${text.textContent}`) };
}

describe('the columns of a cartouche in the image (3.7, E.5)', () => {
  it('two halves as before for the numbers that hold in them', () => {
    const { layout, body } = drawn(quantified(flowBackMap()));
    const box = cardBox(figureOf(layout, 'a'));
    expect(columnsOf(cardGroup(layout, body, 'a')).line).toBe(box.x + 75);
  });

  it('the line between the columns and the cases of the second one move with the first column', () => {
    const { layout, body } = drawn(quantified(flowBackMap(), { a: { throughput: 44.4, fte: null } }));
    const figure = figureOf(layout, 'a');
    const box = cardBox(figure);
    expect(figure.streamColumns.first).toBeGreaterThan(CARD_HALF);
    const { line, texts } = columnsOf(cardGroup(layout, body, 'a'));
    expect(line).toBe(box.x + 1 + figure.streamColumns.first);
    // The work, first case of the second column: its value 19 px right of the start of its column.
    expect(texts).toContain(`${String(box.x + 1 + figure.streamColumns.first + 19)}:4`);
    expect(texts).toContain(`${String(box.x + 1 + 19)}:44,4`);
  });

  it('tightened cases are written with their tighter spaces', () => {
    const { layout, body } = drawn(quantified(flowBackMap(), { a: { throughput: 44.4, fte: 0.04 } }), 'en');
    const figure = figureOf(layout, 'a');
    const box = cardBox(figure);
    expect(figure.streamColumns.tight).toBe(true);
    const start = TIGHT_SPACES.padding + TIGHT_SPACES.icon + TIGHT_SPACES.gap;
    const { texts } = columnsOf(cardGroup(layout, body, 'a'));
    expect(texts).toContain(`${String(box.x + 1 + start)}:44.4`);
    expect(texts).toContain(`${String(box.x + 1 + figure.streamColumns.first + start)}:0.04`);
    const unit = estimateMeasure('44.4', { size: 11, weight: 600 });
    expect(texts).toContain(`${String(Math.round((box.x + 1 + start + unit + TIGHT_SPACES.gap) * 100) / 100)}:/month`);
  });
});

/** The measure of the file downloaded in these tests: the wider of the one of the canvas and of the one of Arial (F-92). */
const office: TextMeasure = withArial(estimateMeasure);

/** How far each text of a cartouche ends past the room of its column (0 when it holds): the first one ends before the line between the two, the second one inside the frame. */
function overflows(layout: MapLayout, group: Element, measure: TextMeasure): number[] {
  const box = cardBox(figureOf(layout, 'a'));
  const { line } = columnsOf(group);
  return [...group.querySelectorAll('text')].map((text) => {
    const x = Number(text.getAttribute('x'));
    const end = x + measure(text.textContent, { size: Number(text.getAttribute('font-size')), weight: Number(text.getAttribute('font-weight')) });
    return Math.max(0, Math.round((end - (x < line ? line - 1 : box.x + box.width - 1)) * 100) / 100);
  });
}

type Figures = Partial<Schema<'StepStream'>>;

/** Figures near the half of a cartouche, where the measure of Arial and the one of the canvas part; long ones that no column holds. */
const NEAR: readonly Figures[] = [{ throughput: 4, fte: 12.5 }, { throughput: 44.4, fte: 0.04 }, { throughput: 400, fte: 12.5 }, { throughput: 1234.56, fte: 0.01 }];
const LONG: Figures = { throughput: 123456.7, work_minutes: 74070, lead_hours: 1234.5, fte: 12.5 };

describe('the columns of a cartouche in the file downloaded, measured as it is written (3.7, E.5, review M2)', () => {
  it('the line between the columns stands where the measure of the file puts it, not where the one of the canvas does', () => {
    const map = quantified(flowBackMap(), { a: { throughput: 4, fte: 12.5 } });
    const { layout, body } = drawn(map, 'fr', true);
    const figure = figureOf(layout, 'a');
    if (figure.stream?.kind !== 'card') throw new Error('No cartouche.');
    const columns = cardColumns(figure.stream.cases, office);
    expect(columns).not.toEqual(figure.streamColumns);
    expect(columnsOf(cardGroup(layout, body, 'a')).line).toBe(cardBox(figure).x + 1 + columns.first);
    // The image the browser draws itself (PNG, PDF, poster) keeps the columns of the canvas.
    const plain = drawn(map, 'fr');
    expect(columnsOf(cardGroup(plain.layout, plain.body, 'a')).line).toBe(cardBox(figure).x + 1 + figure.streamColumns.first);
  });

  it.each(['fr', 'en', 'ja', 'zh'])('no case passes its column in the file downloaded, written whole: %s', (language) => {
    for (const figures of NEAR) {
      const { layout, body } = drawn(quantified(flowBackMap(), { a: figures }), language, true);
      const group = cardGroup(layout, body, 'a');
      expect(overflows(layout, group, office), JSON.stringify(figures)).toEqual(overflows(layout, group, office).map(() => 0));
      expect(group.textContent, JSON.stringify(figures)).not.toContain('\u2026');
    }
  });

  it.each(['fr', 'en', 'ja', 'zh'])('figures no column holds are cut short before the line and the frame, in the image and in the file downloaded: %s', (language) => {
    for (const [margin, measure] of [[false, estimateMeasure], [true, office]] as const) {
      const { layout, body } = drawn(quantified(flowBackMap(), { a: LONG }), language, margin);
      const group = cardGroup(layout, body, 'a');
      expect(overflows(layout, group, measure), String(margin)).toEqual(overflows(layout, group, measure).map(() => 0));
      // The cut is said: an ellipsis ends what is not written whole.
      expect(group.textContent).toContain('\u2026');
      // The other cartouches, whose figures hold, are written whole.
      expect(cardGroup(layout, body, 'b').textContent).not.toContain('\u2026');
    }
  });
});
