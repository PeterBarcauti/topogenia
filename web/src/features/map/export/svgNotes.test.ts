// svgNotes.test.ts
// The workshop notes in the image SVG of a map (3.6, lot 13): drawn inside the window of the image, under the flows, in concrete colours, their texts escaped and in their own direction; no mark « to review » nor « stale »; the image of the 3.5 without them; five hundred notes in finite numbers; the notes of a scene of a presentation.

import { i18next, type Translate } from '../../../shared/i18n/i18n.ts';
import { ARABIC_NOTE, crowdedMap, JAPANESE_NOTE, NOTES_MAX, notedMap, noteOf, reviewedMap, XML_NOTE } from '../../../test/mapNotes.ts';
import { sampleMap } from '../../../test/maps.ts';
import { layoutMap } from '../model/mapLayout.ts';
import { layoutNotes } from '../model/noteLayout.ts';
import { estimateMeasure } from '../model/textSize.ts';
import { viewBoxOf } from './project/mapRaster.ts';
import { mapSvg, svgSize, svgStageFrame, type SvgLook, type SvgSpot } from './svg.ts';
import { svgIcons, type SvgIcons } from './svgIcons.ts';

type Map = ReturnType<typeof sampleMap>;

const t: Translate = (key, options) => i18next.t(key, options);

const look: SvgLook = {
  surface: '#ffffff', laneOdd: '#fefefe', laneEven: '#f5f5f5', laneSeparator: '#e8e8ec', border: '#e3e4e8', text: '#1d1d1f', textMuted: '#6b6e76',
  accentStrong: '#4343b8', edge: '#80858e', frameLabelBg: '#eeeefb', dangerMuted: '#b4554d', warningSoft: '#fff3dd', warningText: '#8a5300', warningGraphic: '#c27400',
  raci: { A: '#a00001', S: '#a00002', C: '#a00003', I: '#a00004' },
  pastels: Array(8).fill('#f00001'), inks: Array(8).fill('#100001'),
};
const noteLook = { ground: '#fff7c2', border: '#8f7400', text: '#1d1d1e' };

let icons: SvgIcons;

beforeAll(async () => {
  icons = await svgIcons();
});

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

const layoutOf = (map: Map, language = 'fr') => layoutMap(map, language, estimateMeasure);
const notesOf = (map: Map, language = 'fr') => layoutNotes(map.notes, layoutOf(map, language), language, estimateMeasure);

/** The image of a map with its notes, in the language given. */
function drawn(map: Map, overrides: Partial<Parameters<typeof mapSvg>[1]> = {}, language = 'fr'): string {
  const layout = notesOf(map, language);
  return mapSvg(layoutOf(map, language), {
    look, t, measure: estimateMeasure, icons, codes: true, pictos: true, raci: false, stream: false, title: 'VIS - Visites', caption: 'Classification : Interne', fonts: null, copy: null,
    languages: { shown: language, ui: 'fr' }, notes: layout === null ? null : { layout, look: noteLook }, ...overrides,
  });
}

function documentOf(svg: string): Document {
  const document = new DOMParser().parseFromString(svg, 'image/svg+xml');
  expect(document.getElementsByTagName('parsererror')).toHaveLength(0);
  return document;
}

/** The box of each card of note drawn, in the window of the image: its rectangle moved by the origin of the drawing. */
function cardsOf(svg: string) {
  const document = documentOf(svg);
  const [x = 0, y = 0] = (/translate\(([-\d.]+) ([-\d.]+)\)/.exec(document.querySelector('svg > g')?.getAttribute('transform') ?? '')?.slice(1) ?? []).map(Number);
  return [...document.querySelectorAll('g.note > rect')].map((rect) => {
    const [left = 0, top = 0, width = 0, height = 0] = ['x', 'y', 'width', 'height'].map((name) => Number(rect.getAttribute(name)));
    return { left: left + x, top: top + y, right: left + x + width, bottom: top + y + height };
  });
}

const spot = (overrides: Partial<SvgSpot> = {}): SvgSpot => ({
  dim: true, presented: null, lit: new Set(), litFlows: new Set(), ahead: new Set(), visited: new Set(), visitedFlows: new Set(), ...overrides,
});

describe('the notes in the window of the image', () => {
  it('without notes, hidden or absent, the image is the one of the 3.5: the same text, the same size', () => {
    const bare = drawn(sampleMap());
    expect(drawn(notedMap(), { notes: null })).toBe(bare);
    expect(drawn(notedMap(), { notes: undefined })).toBe(bare);
    const layout = layoutOf(sampleMap());
    expect(svgSize(layout, null)).toEqual(svgSize(layout));
    expect(svgStageFrame(layout, 64, null)).toEqual(svgStageFrame(layout, 64));
  });

  it('a note 600 units away on each side is inside the window, with its margin; the line of the classification stands under the lowest', () => {
    const map = sampleMap({ notes: [
      noteOf('a', { step_id: 's1', offset_x: -600, offset_y: -600 }), noteOf('b', { step_id: 's4', offset_x: 600, offset_y: 600 }), noteOf('c', { text: 'En-tête' }),
    ] });
    const svg = drawn(map);
    const window = viewBoxOf(svg);
    const bare = viewBoxOf(drawn(sampleMap()));
    expect(window.width).toBeGreaterThan(bare.width);
    expect(window.height).toBeGreaterThan(bare.height + 600);
    const cards = cardsOf(svg);
    expect(cards).toHaveLength(3);
    for (const card of cards) {
      expect(card.left).toBeGreaterThanOrEqual(24);
      expect(card.top).toBeGreaterThanOrEqual(24);
      expect(card.right).toBeLessThanOrEqual(window.width - 24);
      expect(card.bottom).toBeLessThanOrEqual(window.height - 24 - 20 - 24);
    }
    const layout = layoutOf(map);
    expect(svgSize(layout, notesOf(map))).toEqual({ width: window.width, height: window.height });
    const caption = documentOf(svg).querySelector('g.caption text');
    const originY = Number(/translate\([-\d.]+ ([-\d.]+)\)/.exec(svg)?.[1]);
    expect(Number(caption?.getAttribute('y')) + originY).toBeGreaterThan(Math.max(...cards.map((card) => card.bottom)));
  });

  it('writes no variable, no reference, no foreign object and no script, its colours those given', () => {
    const svg = drawn(notedMap());
    expect(svg).not.toMatch(/var\(|foreignObject|<script|url\(|href=/);
    const document = documentOf(svg);
    expect([...document.querySelectorAll('g.note > rect')].map((rect) => [rect.getAttribute('fill'), rect.getAttribute('stroke')])).toEqual(Array(3).fill([noteLook.ground, noteLook.border]));
    expect(new Set([...document.querySelectorAll('g.note text')].map((text) => text.getAttribute('fill')))).toEqual(new Set([noteLook.text]));
  });
});

describe('the texts of the notes', () => {
  it('are in the language shown, the text of origin in its own language when it is not translated', () => {
    const document = documentOf(drawn(notedMap(), {}, 'en'));
    const texts = [...document.querySelectorAll('g.note text')].map((text) => [text.textContent, text.getAttribute('lang')]);
    expect(texts.filter(([text]) => text?.startsWith('Typed again'))).toEqual([[expect.any(String), null]]);
    expect(texts.filter(([text]) => text === 'Par courriel')).toEqual([['Par courriel', 'fr']]);
  });

  it('XML signs are escaped, a tag written in a note stays a text', () => {
    const svg = drawn(sampleMap({ notes: [noteOf('n', { step_id: 's2', text: XML_NOTE })] }));
    const document = documentOf(svg);
    expect(document.querySelectorAll('script')).toHaveLength(0);
    expect([...document.querySelectorAll('g.note text')].map((text) => text.textContent).join('').replace(/\s/g, '')).toBe(XML_NOTE.replace(/\s/g, ''));
  });

  it('an Arabic note takes the direction of its own text and starts on the right of its card', () => {
    const document = documentOf(drawn(sampleMap({ notes: [noteOf('n', { step_id: 's2', text: ARABIC_NOTE, source_language: 'ar' })] })));
    const card = document.querySelector('g.note > rect');
    const lines = [...document.querySelectorAll('g.note text')];
    // Its last line, « 12). », has no letter: only the mark of direction before it keeps its point on the left.
    expect(lines.length).toBeGreaterThan(1);
    for (const line of lines) {
      expect(line.textContent.startsWith('\u200F')).toBe(true);
      expect([line.getAttribute('unicode-bidi'), line.getAttribute('text-anchor'), line.getAttribute('lang')]).toEqual(['plaintext', 'end', 'ar']);
      expect(Number(line.getAttribute('x'))).toBeCloseTo(Number(card?.getAttribute('x')) + Number(card?.getAttribute('width')) - 7.5, 6);
    }
  });

  it('a French note that quotes Arabic keeps its own direction on every line, the one that starts with the Arabic words too', () => {
    const document = documentOf(drawn(sampleMap({ notes: [noteOf('n', { step_id: 's2', text: `Voir la mention :\n${ARABIC_NOTE}` })] })));
    const lines = [...document.querySelectorAll('g.note text')];
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.map((line) => [line.getAttribute('unicode-bidi'), line.getAttribute('text-anchor')]).filter(([bidi, anchor]) => bidi !== null || anchor === 'end')).toEqual([]);
  });

  it('no mark « to review » nor « stale » is ever drawn: the image is the one of the same notes without a mark', () => {
    const marked = reviewedMap();
    const plain = {
      ...marked, lanes: marked.lanes.map((lane) => ({ ...lane, needs_review: false })), steps: marked.steps.map((step) => ({ ...step, needs_review: false })),
      flows: marked.flows.map((flow) => ({ ...flow, needs_review: false })), notes: (marked.notes ?? []).map((note) => ({ ...note, needs_review: false, stale: [] })),
    };
    for (const language of ['fr', 'en']) {
      expect(drawn(marked, {}, language)).toBe(drawn(plain, {}, language));
      expect(drawn(marked, {}, language)).not.toMatch(/à vérifier|à revoir|to review|to check/i);
    }
  });
});

describe('what a note never hides', () => {
  it('the notes are painted under the flows, their labels and the steps', () => {
    const svg = drawn(notedMap());
    expect(svg.lastIndexOf('<g class="note"')).toBeLessThan(svg.indexOf('<g class="flow"'));
    expect(svg.lastIndexOf('<g class="note"')).toBeGreaterThan(svg.lastIndexOf('<g class="lane"'));
  });

  it('a note a person put over a step is painted over it, each flow it meets after it, once', () => {
    const map = sampleMap({ notes: [noteOf('over', { step_id: 's2', offset_x: 40, offset_y: -10, text: 'Posée sur la case et sur la flèche qui en sort' })] });
    const svg = drawn(map);
    const document = documentOf(svg);
    const [under, note] = [svg.lastIndexOf('<g class="step"'), svg.indexOf('<g class="note"')];
    expect(note).toBeGreaterThan(under);
    const crossing = notesOf(map)?.crossing ?? new Set();
    expect(crossing.size).toBeGreaterThan(0);
    expect(svg.slice(note).match(/<g class="flow"/g)).toHaveLength(crossing.size);
    expect(document.querySelectorAll('g.flow')).toHaveLength(4);
    expect(document.querySelectorAll('g.flow-label')).toHaveLength(documentOf(drawn(sampleMap())).querySelectorAll('g.flow-label').length);
  });
});

describe('five hundred notes and the hostile texts', () => {
  it('a sign no file can hold, a control character or half of a pair, is a space: the image opens', () => {
    const card = documentOf(drawn(sampleMap({ notes: [noteOf('n', { step_id: 's2', text: `Avant\u0001après\uD83D fin\uFFFF` })] }))).querySelector('g.note');
    expect(card?.textContent.replace(/\s+/g, ' ').trim()).toBe('Avant après fin');
  });

  it('a map of five hundred notes, one of 2,000 Japanese characters and one in Arabic, is drawn whole in finite numbers', () => {
    const map = crowdedMap();
    const svg = drawn(map);
    expect(svg).not.toMatch(/NaN|Infinity|undefined/);
    const cards = cardsOf(svg);
    expect(cards).toHaveLength(NOTES_MAX);
    const window = viewBoxOf(svg);
    expect(cards.filter((card) => card.left < 0 || card.top < 0 || card.right > window.width || card.bottom > window.height)).toEqual([]);
    expect(svg).toContain(JAPANESE_NOTE.slice(0, 10));
    expect(svg).toContain('unicode-bidi="plaintext"');
  });
});

describe('the notes of a scene of a presentation', () => {
  it('a note takes the light of its step or its flow; the window of the stage holds them all', () => {
    const map = notedMap({ notes: [noteOf('lit', { step_id: 's2' }), noteOf('gone', { step_id: 's1' }), noteOf('far', { step_id: 's4' }), noteOf('flow', { flow_id: 'f3' })] });
    const svg = drawn(map, { presentation: { spot: spot({ presented: 's2', visited: new Set(['s1']) }), accent: '#5b5bd6' } });
    const opacities = [...documentOf(svg).querySelectorAll('g.note')].map((note) => note.getAttribute('opacity'));
    expect(opacities).toEqual([null, '0.62', '0.22', '0.45']);
    const frame = svgStageFrame(layoutOf(map), 64, notesOf(map));
    expect(viewBoxOf(svg)).toEqual({ x: 0, y: 0, width: frame.width, height: frame.height });
    expect(frame.originY).toBeGreaterThan(64);
    expect(svg).not.toContain('class="caption"');
  });

  it('a note a person put over a step stands over the steps in its own scene only: faded, it never veils the step presented', () => {
    const map = sampleMap({ notes: [noteOf('over', { step_id: 's1', offset_x: 40, offset_y: -10, text: 'Posée sur la case et sur la suivante' })] });
    const sceneOf = (presented: string) => drawn(map, { presentation: { spot: spot({ presented }), accent: '#5b5bd6' } });
    const [own, other] = [sceneOf('s1'), sceneOf('s2')];
    expect(own.indexOf('<g class="note"')).toBeGreaterThan(own.lastIndexOf('<g class="step"'));
    expect(other.indexOf('<g class="note"')).toBeGreaterThan(0);
    expect(other.indexOf('<g class="note"')).toBeLessThan(other.indexOf('<g class="step"'));
  });
});
