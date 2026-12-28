// svg.test.ts
// The image SVG of a map (plan 3.1, L7) and its presentation stage mode (ADR 097): every lane, step, flow and head drawn from the layout, the labels, codes, pictograms and badges as the preferences ask, the value stream under the steps, the line of the classification, and the spotlight rings, lit strokes and opacities of a presentation scene; nothing a reader of Word or PowerPoint would not draw, every number finite; the copy read back whole; the same layout giving the same text.

import type { Schema } from '../../../api/client.ts';
import { i18next, loadLanguage, type Translate } from '../../../shared/i18n/i18n.ts';
import { flowOf, laneOf, mapOf, sampleMap, stepOf, streamOf } from '../../../test/maps.ts';
import { labelAtTheLimit, STEP_ROOM, stepLabelLines } from '../../../test/officeLabels.ts';
import { copyMetadata, pmapOfSvg } from '../../project/files/svgCopy.ts';
import { FORMAT } from '../../project/files/tableImport.ts';
import { LANE_HEADER_WIDTH } from '../model/geometry/constants.ts';
import { layoutMap } from '../model/mapLayout.ts';
import { estimateMeasure, wrapLines } from '../model/textSize.ts';
import { arialMeasure, graphemes, officeMeasure } from './arialWidth.ts';
import { mapSvg, svgSize, svgStageFrame, type SvgLook, type SvgSpot } from './svg.ts';
import { svgIcons, type SvgIcons } from './svgIcons.ts';

const t: Translate = (key, options) => i18next.t(key, options);

/** Colours of the tests, each one apart so that a piece is found by its colour. */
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
});

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

const pen = (overrides: Partial<Parameters<typeof mapSvg>[1]> = {}) => ({
  look, t, measure: estimateMeasure, icons, codes: true, pictos: true, raci: false, stream: false, title: 'VIS - Visites', caption: 'Classification : Interne', fonts: null, copy: null, languages: { shown: 'fr', ui: 'fr' }, ...overrides,
});

/** The image read back as a document of its own. */
function documentOf(svg: string): Document {
  const document = new DOMParser().parseFromString(svg, 'image/svg+xml');
  expect(document.getElementsByTagName('parsererror')).toHaveLength(0);
  return document;
}

const count = (document: Document, selector: string): number => document.querySelectorAll(selector).length;
const texts = (document: Document): string[] => [...document.querySelectorAll('text')].map((text) => text.textContent);

const spot = (overrides: Partial<SvgSpot> = {}): SvgSpot => ({
  dim: true,
  presented: null,
  lit: new Set<string>(),
  litFlows: new Set<string>(),
  ahead: new Set<string>(),
  visited: new Set<string>(),
  visitedFlows: new Set<string>(),
  ...overrides,
});

describe('the margin of the measure for Word and PowerPoint (F-92)', () => {
  // Word and PowerPoint do not read the fonts an SVG carries: they write its texts in Arial, wider than Inter. Only the
  // file .svg downloaded asks for the margin (officeMargin); every image the browser draws keeps the canvas measure.
  const label = { size: 13, weight: 500 };
  const wide = () => mapOf({ lanes: [laneOf('l1', 0)], steps: [stepOf('s1', 'l1', 0, { label: 'WWWW MMMM WWWW MMMM WWWW MMMM' })] });
  const onLane = (name: string) => mapOf({ lanes: [laneOf('l1', 0, { name })], steps: [stepOf('s1', 'l1', 0, { label: 'Saisir' })] });
  const laneLines = (svg: string) => [...documentOf(svg).querySelectorAll('g.lane text[font-weight="600"]')].map((line) => line.textContent);

  it('each line of the label of a step measured in Arial holds in the card, as wrapped in the file .svg', () => {
    const svg = mapSvg(layoutMap(wide(), 'fr', estimateMeasure), pen({ codes: false, officeMargin: true }));
    const lines = stepLabelLines(svg);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.filter((line) => arialMeasure(line, label) > STEP_ROOM)).toEqual([]);
  });

  it('leaves a label short enough in Arial as the canvas wraps it', () => {
    expect(stepLabelLines(mapSvg(layoutMap(sampleMap(), 'fr', estimateMeasure), pen({ codes: false, officeMargin: true })))).toEqual(['Demande reçue', 'Vérifier la demande', 'Conforme ?', 'Facture émise']);
  });

  it('an image the browser draws (no margin asked: the poster, the PDF of the project) keeps the whole label the canvas shows', () => {
    const text = labelAtTheLimit(estimateMeasure);
    const map = mapOf({ lanes: [laneOf('l1', 0)], steps: [stepOf('s1', 'l1', 0, { label: text })] });
    const canvas = wrapLines(text, STEP_ROOM, estimateMeasure, label);
    expect(stepLabelLines(mapSvg(layoutMap(map, 'fr', estimateMeasure), pen({ codes: false })))).toEqual(canvas);
    expect(stepLabelLines(mapSvg(layoutMap(map, 'fr', estimateMeasure), pen({ codes: false, officeMargin: false })))).toEqual(canvas);
    // The file .svg takes its margin: the same label on lines that each hold in the card in Arial.
    const office = stepLabelLines(mapSvg(layoutMap(map, 'fr', estimateMeasure), pen({ codes: false, officeMargin: true })));
    expect(office).not.toEqual(canvas);
    expect(office.filter((line) => arialMeasure(line, label) > STEP_ROOM)).toEqual([]);
  });

  it('measures a text of weight 600 and more in the widths of Arial bold, wider than the regular', () => {
    // The advances of Helvetica bold (n, o, u, d 611, the space 278), written here apart from the table of the code.
    expect([arialMeasure('n', { size: 1000, weight: 400 }), arialMeasure('n', { size: 1000, weight: 500 }), arialMeasure('n', { size: 1000, weight: 600 }), arialMeasure('n', { size: 1000, weight: 700 })]).toEqual([556, 556, 611, 611]);
    expect(arialMeasure('W M', { size: 1000, weight: 700 })).toBe(944 + 278 + 833);
  });

  it('each line of a long name of a lane, in weight 600, holds in its 151 px in Arial bold in the file .svg', () => {
    const bold = (text: string) => graphemes(text).reduce((sum, character) => sum + (character === ' ' ? 278 : 611), 0) * 13 / 1000;
    const name = 'nnnnnnnnnn ooooooooo uuuuuuuuuu ddddddddd';
    const lines = laneLines(mapSvg(layoutMap(onLane(name), 'fr', estimateMeasure), pen({ officeMargin: true })));
    expect(lines.join(' ')).toBe(name);
    expect(lines.filter((line) => bold(line) > 151)).toEqual([]);
  });
});

describe('the image SVG of a map (plan 3.1, L7)', () => {
  it('draws each lane, step, flow and its head, each label, and the line of the classification, nothing a reader of Office would not draw', () => {
    const layout = layoutMap(sampleMap(), 'fr', estimateMeasure);
    const svg = mapSvg(layout, pen());
    const document = documentOf(svg);
    expect([count(document, 'g.lane'), count(document, 'g.step'), count(document, 'g.flow'), count(document, 'path.head'), count(document, 'g.flow-label')]).toEqual([2, 4, 4, 4, 3]);
    expect(texts(document)).toEqual(expect.arrayContaining(['Commercial', 'Comptabilité', 'Demande reçue', 'Vérifier la demande', 'Conforme ?', 'Facture émise', 'VIS-E001', 'oui', 'non', 'Classification : Interne']));
    expect([document.documentElement.getAttribute('width'), document.documentElement.getAttribute('height')]).toEqual([String(svgSize(layout).width), String(svgSize(layout).height)]);
    expect(document.querySelector('title')?.textContent).toBe('VIS - Visites');
    expect([count(document, 'foreignObject'), count(document, 'script'), count(document, 'image'), count(document, 'use'), count(document, 'marker')]).toEqual([0, 0, 0, 0, 0]);
    expect(svg).not.toMatch(/var\(|url\(|NaN|Infinity|undefined|\bon\w+=/);
  });

  it('writes the codes, the pictograms, the RACI badges and the badges of a detailed step as the preferences ask', () => {
    const map = sampleMap({ raci: [{ step_id: 's2', lane_id: 'l2', role: 'A' }] });
    const steps = map.steps.map((step) => (step.id === 's2' ? { ...step, sub_map_id: 'm2', sub_map_empty: false, sheet: { ...step.sheet, duration_minutes: 45, frequency: 'daily' as const },
      markers: { documents: [{ name: 'Devis', direction: 'output' as const }], pain_points: [{ code: 'VIS-P01', description: 'Lent' }] } } : step));
    const document = documentOf(mapSvg(layoutMap({ ...map, steps } as typeof map, 'fr', estimateMeasure), pen({ raci: true })));
    expect(texts(document)).toEqual(expect.arrayContaining([t('map.detailed'), t('map.frequencies.daily'), '45 min', 'A Comptabilité', '1']));
    const bare = documentOf(mapSvg(layoutMap({ ...map, steps } as typeof map, 'fr', estimateMeasure), pen({ codes: false, pictos: false })));
    expect(texts(bare).filter((text) => /^VIS-E\d+$/.test(text) || text === '45 min' || text.startsWith('A '))).toEqual([]);
  });

  it('draws the value stream under the steps with its layer on, and the headcount of the lanes', () => {
    const stream = { language: 'fr', workdayHours: 7, t };
    const figures: Schema<'StepStream'> = {
      step_id: '', throughput: 120, entry: null, entry_volume: null, inflows: [], opened_by: null, executions: null, basis: 'none', work_minutes: null, work_origin: 'none',
      lead_hours: null, lead_origin: 'none', expected_lead_hours: null, work_per_case_minutes: null, charge_hours: null, fte: null, human: true, from_draft: false,
    };
    const steps = Object.fromEntries(['s1', 's2', 's4'].map((id) => [id, { ...figures, step_id: id }]));
    const lanes = { l1: { lane_id: 'l1', headcount: null, human: true, charge_hours: 3, fte: 0.02, charge_complete: true } };
    const layout = layoutMap(sampleMap({ value_stream: streamOf({ steps, lanes }) }), 'fr', estimateMeasure, stream);
    const document = documentOf(mapSvg(layout, pen({ stream: true })));
    expect(count(document, 'g.stream')).toBe(3);
    expect(texts(document)).toEqual(expect.arrayContaining([t('stream.entry_missing'), t('stream.exit')]));
    expect(texts(document)).toEqual(expect.arrayContaining([t('stream.lane.headcount_missing')]));
  });

  it('draws every type of step, a loop and labels of every length with finite numbers only', () => {
    const map = mapOf({
      lanes: [laneOf('l1', 0, { name: 'Une équipe au nom bien plus long que la marge ne le permet sur une ligne' }), laneOf('l2', 1)],
      steps: ['start', 'task', 'decision', 'parallel', 'inclusive', 'wait', 'end'].map((type, column) =>
        stepOf(`s${String(column)}`, column % 2 === 0 ? 'l1' : 'l2', column, { type: type as 'task', label: `${type} ${'mot '.repeat(column * 4)}`.trim() })),
      flows: [flowOf('f1', 's0', 's1'), flowOf('f2', 's1', 's2'), flowOf('f3', 's2', 's1', { label: 'non, reprendre la demande depuis le début' }), flowOf('f4', 's2', 's3', { label: 'oui' }),
        flowOf('f5', 's3', 's4'), flowOf('f6', 's4', 's5'), flowOf('f7', 's5', 's6'), flowOf('f8', 's4', 's4')],
    });
    const svg = mapSvg(layoutMap(map, 'fr', estimateMeasure), pen({ raci: true }));
    const document = documentOf(svg);
    expect([count(document, 'g.step'), count(document, 'polygon')]).toEqual([7, 3]);
    expect(count(document, 'path.head')).toBe(count(document, 'g.flow'));
    const numbers = [...document.querySelectorAll('*')].flatMap((element) => ['x', 'y', 'width', 'height', 'rx', 'ry', 'cx', 'cy', 'r'].map((name) => element.getAttribute(name)).filter((value) => value !== null));
    expect(numbers.filter((value) => !Number.isFinite(Number(value)))).toEqual([]);
    // The paths too: the flow of a step to itself (f8), which the host never keeps, is left out rather than written broken.
    expect([...document.querySelectorAll('path')].map((path) => path.getAttribute('d') ?? '').filter((d) => /NaN|Infinity/.test(d))).toEqual([]);
    expect(count(document, 'g.flow')).toBe(7);
    expect(texts(document).some((text) => text.endsWith('…'))).toBe(true);
  });

  it('carries the copy of the map in its metadata, read back whole by the opening, and gives the same text for the same layout', () => {
    const layout = layoutMap(sampleMap(), 'fr', estimateMeasure);
    const pmap = JSON.stringify({ format: FORMAT, version: '1.3', project: { code: 'VIS', name: 'Visites « été »' } });
    const svg = mapSvg(layout, pen({ copy: copyMetadata(pmap) }));
    expect(pmapOfSvg(svg)).toBe(pmap);
    expect(mapSvg(layout, pen())).toBe(mapSvg(layoutMap(sampleMap(), 'fr', estimateMeasure), pen()));
    expect(() => pmapOfSvg(mapSvg(layout, pen()))).toThrow('files.svg.no_copy');
  });

  it('matches its reference for the sample map', async () => {
    await expect(mapSvg(layoutMap(sampleMap(), 'fr', estimateMeasure), pen({ raci: true }))).toMatchFileSnapshot('./references/sample-map.svg');
  });
});

describe('the marks of the layer « Analysis » (plan 3.1, Makigami M1, M3, M9)', () => {
  const analysisLook = { handoff: '#c20001', badgeBg: '#c20002', badgeFg: '#c20003', mediaBreak: '#c20004', classes: { value_added: '#c20005', necessary: '#c20006', waste: '#c20007' } };

  it('draws a handoff in its colour and thickness, the class of a step by its band, a break of medium by its dashes, the handoffs of a detail in the place of « Détaillée »', () => {
    const map = sampleMap();
    const steps = map.steps.map((step) => (step.id === 's2' ? { ...step, sub_map_id: 'm2', sub_map_empty: false } : step));
    const layout = layoutMap({ ...map, steps }, 'fr', estimateMeasure);
    const marks = { handoffs: new Map([['f3', 1]]), detailed: { s2: 3 }, classes: { s2: 'waste' as const, s3: 'necessary' as const }, breaks: new Set(['s3']) };
    const document = documentOf(mapSvg(layout, pen({ analysis: { marks, look: analysisLook } })));
    const strokes = [...document.querySelectorAll('g.flow > path:not(.head)')].map((path) => `${path.getAttribute('stroke') ?? ''} ${path.getAttribute('stroke-width') ?? ''}`);
    expect(strokes.filter((stroke) => stroke.startsWith('#c20001'))).toEqual(['#c20001 3']);
    expect(strokes.filter((stroke) => stroke === `${look.edge} 1.6`)).toHaveLength(3);
    expect(count(document, 'path.head[fill="#c20001"]')).toBe(1);
    expect([...document.querySelectorAll('path.value')].map((band) => band.getAttribute('fill'))).toEqual(['#c20007', '#c20006']);
    expect(count(document, 'rect[stroke="#c20004"][stroke-dasharray]')).toBe(1);
    expect(count(document, 'rect[fill="#c20002"]')).toBe(1);
    expect(texts(document)).toContain('3');
    expect(texts(document)).not.toContain(t('map.detailed'));
  });

  it('keeps the frequency of a detailed step under it, where it stands without the layer, when its handoffs take the place of « Détaillée » (audit 3.1 V3, U6)', () => {
    const map = sampleMap();
    const steps = map.steps.map((step) => (step.id === 's2' ? { ...step, sub_map_id: 'm2', sub_map_empty: false, sheet: { ...step.sheet, frequency: 'daily' as const } } : step));
    const layout = layoutMap({ ...map, steps }, 'fr', estimateMeasure);
    const marks = { handoffs: new Map<string, number>(), detailed: { s2: 3 }, classes: {}, breaks: new Set<string>() };
    const marked = documentOf(mapSvg(layout, pen({ analysis: { marks, look: analysisLook } })));
    const frequency = (document: Document) => [...document.querySelectorAll('text')].find((text) => text.textContent === t('map.frequencies.daily'))?.outerHTML;
    expect([texts(marked).includes('3'), texts(marked).includes(t('map.detailed'))]).toEqual([true, false]);
    expect(frequency(marked)).toBeDefined();
    expect(frequency(marked)).toBe(frequency(documentOf(mapSvg(layout, pen()))));
  });

  it('leaves the image as it was without them', () => {
    const layout = layoutMap(sampleMap(), 'fr', estimateMeasure);
    const plain = mapSvg(layout, pen());
    expect(mapSvg(layout, pen({ analysis: null }))).toBe(plain);
    expect(plain).not.toContain('#c2000');
    const none = { handoffs: new Map<string, number>(), detailed: {}, classes: {}, breaks: new Set<string>() };
    expect(mapSvg(layout, pen({ analysis: { marks: none, look: analysisLook } }))).toBe(plain);
  });
});

describe('presentation stage SVG mode (ADR 097)', () => {
  it('keeps static SVG byte-for-byte identical when presentation is null, and frames the stage without static lane headers, caption or layout warnings', () => {
    const warningMap = mapOf({
      lanes: [laneOf('l1', 0), laneOf('l2', 1)],
      steps: [stepOf('s1', 'l1', 0, { type: 'task', label: 'Orphan step' }), stepOf('s2', 'l2', 1, { type: 'end', label: 'Done' })],
      flows: [],
      warnings: [{ code: 'orphan_step', step_id: 's1' }],
    });
    const layout = layoutMap(warningMap, 'fr', estimateMeasure);
    expect(mapSvg(layout, pen({ presentation: null }))).toBe(mapSvg(layout, pen()));
    expect(texts(documentOf(mapSvg(layout, pen())))).toContain('!');
    const stage = svgStageFrame(layout, 40);
    expect(stage).toEqual({
      width: Math.ceil(layout.width + LANE_HEADER_WIDTH + 80),
      height: Math.ceil(layout.height + 80),
      originX: 40 + LANE_HEADER_WIDTH,
      originY: 40,
    });
    const svg = mapSvg(layout, pen({
      presentation: { spot: spot({ dim: false }), accent: '#5b5bd6', background: '#f7f7f8', stageMargin: 40 },
    }));
    const document = documentOf(svg);
    expect([document.documentElement.getAttribute('width'), document.documentElement.getAttribute('height')]).toEqual([String(stage.width), String(stage.height)]);
    expect(document.querySelector('svg > rect')?.getAttribute('fill')).toBe('#f7f7f8');
    expect(document.querySelector('svg > g')?.getAttribute('transform')).toBe(`translate(${String(stage.originX)} ${String(stage.originY)})`);
    expect(count(document, 'g.caption')).toBe(0);
    expect(texts(document)).not.toContain('Classification : Interne');
    expect(texts(document)).not.toContain('!');
    expect([...document.querySelectorAll('g.lane')].map((lane) => lane.children.length)).toEqual([2, 2]);
    expect(texts(document)).toEqual(['VIS-E001', 'Orphan step', 'VIS-E002', 'Done']);
  });

  it('lights a presented card with its gap and ink ring on top, thickens a lit gateway diamond, and styles lit, ahead, visited and faded flows and steps', () => {
    const layout = layoutMap(sampleMap(), 'fr', estimateMeasure);
    const sceneSpot = spot({
      dim: true, presented: 's2', lit: new Set(['s3']), litFlows: new Set(['f2']),
      ahead: new Set(['f4']), visited: new Set(['s1']), visitedFlows: new Set(['f1']),
    });
    const document = documentOf(mapSvg(layout, pen({ presentation: { spot: sceneSpot, accent: '#5b5bd6' } })));
    const stepGroups = [...document.querySelectorAll('g.step')];
    expect(stepGroups).toHaveLength(4);
    const lastStep = stepGroups.at(-1);
    expect(lastStep?.textContent).toContain('VIS-E002');
    expect(lastStep?.getAttribute('opacity')).toBeNull();
    expect(lastStep?.querySelectorAll('rect.spot-ring')).toHaveLength(1);
    expect(lastStep?.querySelectorAll('rect.spot-gap')).toHaveLength(1);
    const gatewayGroup = stepGroups.find((group) => group.textContent.includes('VIS-E003'));
    expect(gatewayGroup?.querySelector('polygon')?.getAttribute('stroke-width')).toBe('3');
    expect(gatewayGroup?.querySelectorAll('rect.spot-ring')).toHaveLength(0);
    expect(stepGroups.find((group) => group.textContent.includes('VIS-E001'))?.getAttribute('opacity')).toBe('0.62');
    expect(stepGroups.find((group) => group.textContent.includes('VIS-E004'))?.getAttribute('opacity')).toBe('0.22');
    // Flows in layout order: f1 visited (0.62), f2 lit (accent #5b5bd6, width 2.5), f4 ahead (full opacity), f3 faded (0.45).
    const flowGroups = [...document.querySelectorAll('g.flow')];
    expect(flowGroups.map((group) => group.getAttribute('opacity'))).toEqual(['0.62', null, null, '0.45']);
    const litPath = flowGroups[1]?.querySelector('path:not(.head)');
    expect([litPath?.getAttribute('stroke'), litPath?.getAttribute('stroke-width')]).toEqual(['#5b5bd6', '2.5']);
    expect(flowGroups[1]?.querySelector('path.head')?.getAttribute('fill')).toBe('#5b5bd6');
    const labelGroups = [...document.querySelectorAll('g.flow-label')];
    expect(labelGroups.map((group) => group.getAttribute('opacity'))).toEqual([null, null, '0.45']);
    const presentedGateway = documentOf(mapSvg(layout, pen({
      presentation: { spot: spot({ dim: true, presented: 's3' }), accent: '#5b5bd6' },
    })));
    expect(presentedGateway.querySelector('polygon')?.getAttribute('stroke-width')).toBe('4');
  });
});

describe('presentation stage spotlight invariants and overrides (I-svg2)', () => {
  it('paints the detailed step stack card under its lit or presented ring (M1) and draws a 2 px ring on lit cards', () => {
    const base = sampleMap();
    const detailedSteps = base.steps.map((step) => (step.id === 's2' ? { ...step, sub_map_id: 'm2', sub_map_empty: false } : step));
    const layout = layoutMap({ ...base, steps: detailedSteps }, 'fr', estimateMeasure);
    const s2Box = layout.steps.find((figure) => figure.step.id === 's2')?.box;
    expect(s2Box).toBeDefined();

    const litDoc = documentOf(mapSvg(layout, pen({ presentation: { spot: spot({ dim: true, lit: new Set(['s2']) }), accent: '#5b5bd6' } })));
    const litGroup = [...litDoc.querySelectorAll('g.step')].find((group) => group.textContent.includes('VIS-E002'));
    const litRects = [...(litGroup?.querySelectorAll('rect') ?? [])];
    const stackIdx = litRects.findIndex((rect) => Number(rect.getAttribute('x')) === (s2Box?.x ?? 0) + 3.5);
    const ringIdx = litRects.findIndex((rect) => rect.classList.contains('spot-ring'));
    const mainIdx = litRects.findIndex((rect) => Number(rect.getAttribute('x')) === (s2Box?.x ?? 0) && Number(rect.getAttribute('width')) === 170);
    expect([stackIdx >= 0, stackIdx < ringIdx, ringIdx < mainIdx]).toEqual([true, true, true]);
    expect([Number(litRects[ringIdx]?.getAttribute('x')), Number(litRects[ringIdx]?.getAttribute('width'))]).toEqual([(s2Box?.x ?? 0) - 2, 174]);

    const presDoc = documentOf(mapSvg(layout, pen({ presentation: { spot: spot({ dim: true, presented: 's2' }), accent: '#5b5bd6' } })));
    const presRects = [...(presDoc.querySelectorAll('g.step:last-of-type > rect'))];
    const pStack = presRects.findIndex((rect) => Number(rect.getAttribute('x')) === (s2Box?.x ?? 0) + 3.5);
    const pRing = presRects.findIndex((rect) => rect.classList.contains('spot-ring'));
    const pGap = presRects.findIndex((rect) => rect.classList.contains('spot-gap'));
    expect([pStack >= 0, pStack < pRing, pRing < pGap]).toEqual([true, true, true]);
  });

  it('keeps full opacity without rings when dim is false on a map with flows, honours custom opacities, and guards stageMargin', () => {
    const layout = layoutMap(sampleMap(), 'fr', estimateMeasure);
    const undimmed = documentOf(mapSvg(layout, pen({
      presentation: { spot: spot({ dim: false, presented: 's2', lit: new Set(['s1']), litFlows: new Set(['f1']) }), accent: '#5b5bd6' },
    })));
    expect(count(undimmed, 'rect.spot-ring')).toBe(0);
    expect([...undimmed.querySelectorAll('g.step, g.flow, g.flow-label')].every((el) => el.getAttribute('opacity') === null)).toBe(true);
    expect([...undimmed.querySelectorAll('g.flow > path:not(.head)')].every((el) => el.getAttribute('stroke') === look.edge)).toBe(true);

    const custom = documentOf(mapSvg(layout, pen({
      presentation: {
        spot: spot({ dim: true, presented: 's2', visited: new Set(['s1']), visitedFlows: new Set(['f1']) }),
        accent: '#5b5bd6', visitedOpacity: 0.75, fadedStepOpacity: 0.15, fadedFlowOpacity: 0.35,
      },
    })));
    expect([...custom.querySelectorAll('g.step')].find((el) => el.textContent.includes('VIS-E001'))?.getAttribute('opacity')).toBe('0.75');
    expect([...custom.querySelectorAll('g.step')].find((el) => el.textContent.includes('VIS-E004'))?.getAttribute('opacity')).toBe('0.15');
    expect([...custom.querySelectorAll('g.flow')].map((el) => el.getAttribute('opacity'))).toEqual(['0.75', '0.35', '0.35', '0.35']);
    expect([...custom.querySelectorAll('g.flow-label')].every((el) => el.getAttribute('opacity') === '0.35')).toBe(true);

    const zeroMargin = svgStageFrame(layout, -25);
    expect([zeroMargin.originX, zeroMargin.originY]).toEqual([LANE_HEADER_WIDTH, 0]);
    const nanMargin = svgStageFrame(layout, Number.NaN);
    const infMargin = svgStageFrame(layout, Number.POSITIVE_INFINITY);
    const defaultMargin = svgStageFrame(layout);
    expect([nanMargin, infMargin]).toEqual([defaultMargin, defaultMargin]);
  });
});

describe('the languages of the image SVG (decision 148, point 3)', () => {
  const english = () => layoutMap(sampleMap(), 'en', estimateMeasure);
  const tagged = (document: Document): string[] => [...document.querySelectorAll('*')].filter((element) => element.hasAttribute('lang')).map((element) => `${element.tagName}:${element.getAttribute('lang') ?? ''}`);

  it('the root declares the language shown, lang and xml:lang', () => {
    const root = documentOf(mapSvg(english(), pen({ languages: { shown: 'en', ui: 'en' } }))).documentElement;
    expect([root.getAttribute('lang'), root.getAttribute('xml:lang')]).toEqual(['en', 'en']);
    const other = documentOf(mapSvg(english(), pen({ languages: { shown: 'ja', ui: 'en' } }))).documentElement;
    expect([other.getAttribute('lang'), other.getAttribute('xml:lang')]).toEqual(['ja', 'ja']);
  });

  it('the groups written in the interface language declare theirs, only where it differs from the root', () => {
    const stream = { language: 'fr', workdayHours: 7, t };
    const layout = layoutMap(sampleMap(), 'fr', estimateMeasure, stream);
    const same = documentOf(mapSvg(layout, pen({ stream: true })));
    expect(tagged(same)).toEqual(['svg:fr']);
    const apart = documentOf(mapSvg(layout, pen({ stream: true, languages: { shown: 'fr', ui: 'ja' } })));
    expect(apart.querySelector('g.caption')?.getAttribute('lang')).toBe('ja');
    expect(apart.querySelector('g.caption')?.getAttribute('xml:lang')).toBe('ja');
    expect([...apart.querySelectorAll('g.stream')].every((group) => group.getAttribute('lang') === 'ja')).toBe(true);
    const types = [...apart.querySelectorAll('g.lane text[font-weight="400"][font-size="12"]')];
    expect(types.length).toBeGreaterThan(0);
    expect(types.every((text) => text.getAttribute('lang') === 'ja')).toBe(true);
    expect([...apart.querySelectorAll('g.lane text[font-size="13"]')].some((text) => text.hasAttribute('lang'))).toBe(false);
  });

  it('a step in another language than the root declares its own', () => {
    const document = documentOf(mapSvg(english(), pen({ languages: { shown: 'en', ui: 'en' } })));
    const lang = (text: string) => [...document.querySelectorAll('text')].find((element) => element.textContent === text)?.getAttribute('lang');
    // Not translated: shown in its language of origin. Translated, or written in the language shown: no attribute.
    expect([lang('Demande reçue'), lang('Conforme ?'), lang('Comptabilité'), lang('non')]).toEqual(['fr', 'fr', 'fr', 'fr']);
    expect([lang('Check the request'), lang('Visits'), lang('yes')]).toEqual([null, null, null]);
  });

  it('numbers follow the language of the texts', () => {
    const layout = english();
    const shared = { ...layout, flows: layout.flows.map((flow) => (flow.route.id === 'f3' ? { ...flow, share: { text: '15 %', remainder: false, unknown: false } } : flow)) };
    const apart = documentOf(mapSvg(shared, pen({ languages: { shown: 'en', ui: 'fr' } })));
    const share = [...apart.querySelectorAll('tspan')].find((span) => span.textContent === '15 %');
    expect([share?.getAttribute('lang'), share?.getAttribute('xml:lang')]).toEqual(['fr', 'fr']);
    const label = share?.parentElement;
    expect(label?.textContent).toBe('yes · 15 %');
    expect(label?.hasAttribute('lang')).toBe(false);
    const together = documentOf(mapSvg(shared, pen({ languages: { shown: 'en', ui: 'en' } })));
    expect([...together.querySelectorAll('tspan')].find((span) => span.textContent === '15 %')?.hasAttribute('lang')).toBe(false);
  });

  it('draws the root without a language where none is given, as a stage does', () => {
    const { languages, ...bare } = pen();
    expect(languages).toBeDefined();
    const document = documentOf(mapSvg(english(), bare));
    expect([document.documentElement.hasAttribute('lang'), tagged(document)]).toEqual([false, []]);
  });
});

describe('the measure for Office takes the widened measure of the cut', () => {
  const kana = 'あいうえおかきくけこさ';
  const label = { size: 13, weight: 500 };
  const onStep = () => mapOf({ lanes: [laneOf('l1', 0)], steps: [stepOf('s1', 'l1', 0, { label: kana })] });
  const room = (measure: (text: string, font: typeof label) => number) => (text: string) => measure(text, label) <= STEP_ROOM;

  it('the Office measure is the widened measure of the cut: eleven wide characters pass the card in Office, not in the browser', () => {
    const plain = stepLabelLines(mapSvg(layoutMap(onStep(), 'fr', estimateMeasure), pen({ codes: false })));
    const office = stepLabelLines(mapSvg(layoutMap(onStep(), 'fr', estimateMeasure), pen({ codes: false, officeMargin: true })));
    expect(plain).toEqual([kana]);
    expect(office.length).toBeGreaterThan(1);
    expect(office.join('')).toBe(kana);
    expect(office.every(room(officeMeasure))).toBe(true);
    expect(room(officeMeasure)(kana)).toBe(false);
  });
});

describe('the share of a flow after its label in the image SVG, by the language of the texts (task 2.22, reprise c)', () => {
  it('joins them by the Japanese middle dot without a space in Japanese', async () => {
    await loadLanguage('ja');
    const layout = layoutMap(sampleMap(), 'ja', estimateMeasure);
    const shared = { ...layout, flows: layout.flows.map((flow) => (flow.route.id === 'f3' ? { ...flow, share: { text: '15 %', remainder: false, unknown: false } } : flow)) };
    const drawn = documentOf(mapSvg(shared, pen({ t: i18next.getFixedT('ja'), languages: { shown: 'ja', ui: 'ja' } })));
    const label = [...drawn.querySelectorAll('tspan')].find((span) => span.textContent === '15 %')?.parentElement;
    expect(label?.textContent).toBe('oui・15 %');
  });
});
