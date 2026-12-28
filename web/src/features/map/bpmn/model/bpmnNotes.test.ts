// bpmnNotes.test.ts
// The notes of the workshop in the BPMN 2.0 diagram (lot 13, 13.28): each a text annotation, associated with its step or its flow, those of the map without one; written after every flow element and drawn, with the details or without; an empty note left out; on 200 maps drawn at random, no note on a form, a flow or a label, each association from its note to what it is on, clear of the flows; a map without a note drawn as before; hidden, a map and the details carried in it are those of a map without a note.

import { i18next, loadLanguage, type Translate } from '../../../../shared/i18n/i18n.ts';
import { PMAP_FORMAT, type PmapDocument, type PmapNote, type PmapStep } from '../../../../shared/pmap.ts';
import { geometryFaults, moddleRead, xsdErrors } from '../../../../test/bpmnChecks.ts';
import { randomMap } from '../../../../test/randomMaps.ts';
import { TRANSLATED_COPY } from '../../../../test/translatedProject.ts';
import { FREE_BAND, STEP_HEIGHT } from '../../model/geometry/constants.ts';
import type { Point, Rect } from '../../model/geometry/grid.ts';
import { estimateMeasure } from '../../model/textSize.ts';
import { bpmnOf, type BpmnCompileOptions } from './bpmnCompile.ts';
import { MIN_FLOW_CLEARANCE } from './bpmnLayout.ts';
import type { BpmnDefinitions, BpmnDiagram } from './bpmnModel.ts';
import { bpmnXml } from './bpmnXml.ts';

const t: Translate = (key, options) => i18next.t(key, options);
const options = (language: string, withDetails = true): BpmnCompileOptions => ({
  language, withSubProcesses: true, withDetails, mapTitle: 'Carte', classification: null, summary: null, exporterVersion: '3.6.0', t: i18next.getFixedT(language),
});

beforeAll(async () => { await loadLanguage('ja'); });
beforeEach(async () => { await i18next.changeLanguage('fr'); });

const noteOf = (text: string, ja?: string): PmapNote => ({ text, needs_review: true, ...(ja === undefined ? {} : { translations: { ja } }) });

/** The children of the process of a file, by their tag, in their order. */
function childrenOf(xml: string): { readonly tag: string; readonly element: Element }[] {
  const process = new DOMParser().parseFromString(xml, 'application/xml').getElementsByTagName('bpmn:process')[0];
  return [...(process?.children ?? [])].map((element) => ({ tag: element.tagName, element }));
}
const ARTIFACTS = ['bpmn:textAnnotation', 'bpmn:association'];

describe('the notes of the workshop as text annotations', () => {
  it('each in the language shown, associated with its step or its flow, the one of the map alone', () => {
    const { process } = bpmnOf(TRANSLATED_COPY, options('ja'));
    const step = process.nodes.find((node) => node.stepId === 'PAI-E001')?.id;
    expect(process.notes.map((note) => [note.text, note.link?.elementId ?? null])).toEqual([['壁の記録', null], ['長すぎる', step], ['Papier perdu', process.flows[0]?.id]]);
  });

  it('are written after every flow element of the process, drawn each with its form and its line, valid for the schemas', async () => {
    for (const withDetails of [true, false]) {
      const definitions = bpmnOf(TRANSLATED_COPY, options('ja', withDetails));
      const xml = bpmnXml(definitions);
      const tags = childrenOf(xml).map((child) => child.tag);
      const first = tags.findIndex((tag) => ARTIFACTS.includes(tag));
      expect(first).toBeGreaterThan(0);
      expect(tags.slice(first).every((tag) => ARTIFACTS.includes(tag))).toBe(true);
      const drawing = definitions.diagrams[0] as BpmnDiagram;
      expect(definitions.process.notes.filter((note) => drawing.shapes.filter((shape) => shape.elementId === note.id).length !== 1)).toEqual([]);
      expect(definitions.process.notes.filter((note) => note.link !== null && drawing.edges.filter((edge) => edge.elementId === note.link?.associationId).length !== 1)).toEqual([]);
      expect(await xsdErrors(xml)).toEqual([]);
      expect((await moddleRead(xml)).warnings).toEqual([]);
    }
  });

  it('an empty note writes nothing, a text of several lines and of signs of XML is written whole', async () => {
    const hostile = 'Ligne une\n<b>deux</b> & "trois"';
    const copy: PmapDocument = { ...TRANSLATED_COPY, map: { ...TRANSLATED_COPY.map, notes: [noteOf(''), noteOf('  \n '), noteOf(hostile)], flows: [], steps: [{ id: 'PAI-E001', lane: 'c1', label: 'Saisir', column: 0, notes: [noteOf(' ')] }] } };
    const xml = bpmnXml(bpmnOf(copy, options('fr')));
    const annotations = childrenOf(xml).filter((child) => child.tag === 'bpmn:textAnnotation');
    expect(annotations.map((child) => child.element.textContent.trim())).toEqual([hostile]);
    expect(childrenOf(xml).some((child) => child.tag === 'bpmn:association')).toBe(false);
    expect(await xsdErrors(xml)).toEqual([]);
  });

  it('is drawn as wide as its words, on the side its line comes from, so that the line reaches them', () => {
    const definitions = bpmnOf(TRANSLATED_COPY, options('fr'));
    const [diagram] = definitions.diagrams;
    const shapeOf = (text: string) => diagram?.shapes.find((shape) => shape.elementId === definitions.process.notes.find((note) => note.text === text)?.id)?.bounds;
    for (const text of ['Trop long', 'Papier perdu']) expect(shapeOf(text)?.width, text).toBeLessThan(estimateMeasure(text, { size: 11, weight: 400 }) * 1.3 + 12);
    // The note of the flow hangs on the left of its line: its right side is the one that meets it.
    const flowNote = definitions.process.notes.find((note) => note.text === 'Papier perdu');
    const line = diagram?.edges.find((edge) => edge.elementId === flowNote?.link?.associationId)?.waypoints.at(-1);
    expect(line?.x).toBeCloseTo((shapeOf('Papier perdu')?.x ?? 0) + (shapeOf('Papier perdu')?.width ?? 0), 5);
  });

  it('of the detail of a step stay in its sub-process, on its own drawing', async () => {
    const detail = { lanes: [{ id: 'd1', name: 'Détail' }], steps: [{ id: 'D1', lane: 'd1', label: 'Ouvrir', column: 0, notes: [noteOf('Dans le détail')] }], flows: [], notes: [noteOf('Sur le détail')] };
    const copy: PmapDocument = { ...TRANSLATED_COPY, map: { ...TRANSLATED_COPY.map, notes: [], steps: (TRANSLATED_COPY.map.steps ?? []).map((step, index) => (index === 1 ? { ...step, sub_map: detail } : step)) } };
    const definitions = bpmnOf(copy, options('fr'));
    const child = definitions.process.nodes.find((node) => node.stepId === 'PAI-E002')?.detail;
    expect(child?.notes.map((note) => note.text)).toEqual(['Sur le détail', 'Dans le détail']);
    expect((child?.notes ?? []).every((note) => definitions.diagrams[1]?.shapes.some((shape) => shape.elementId === note.id))).toBe(true);
    expect(definitions.diagrams.flatMap((diagram) => geometryFaults(definitions, diagram))).toEqual([]);
    expect(await xsdErrors(bpmnXml(definitions))).toEqual([]);
  });
});

/** A map drawn at random made a .pmap, with notes or without: two on the map, up to three on a step, one or two on a flow, a pain point here and there. */
function noted(seed: number, withNotes: boolean): PmapDocument {
  const map = randomMap(seed);
  const texts = ['Trop long', 'Le relevé arrive toujours après la clôture, il faut le relancer deux fois', '時間表が遅れて届くので、毎月二回督促しています。', 'Une ligne\nUne autre'];
  const notesFor = (index: number, count: number): PmapNote[] => Array.from({ length: count }, (_, rank) => noteOf(texts[(seed + index + rank) % texts.length] ?? ''));
  const tasks = map.steps.filter((step) => step.type === 'task');
  const steps = map.steps.map((step, index): PmapStep => {
    const at = tasks.findIndex((task) => task.id === step.id);
    const producer = at > 0 && at % 3 === 1 ? tasks[at - 1] : undefined;
    return {
      id: step.id, lane: step.laneId, label: `Étape ${step.id}`, type: step.type, column: step.column, row: step.row,
      ...(at >= 0 && at % 3 === 0 ? { sheet: { outputs: [{ id: `${step.id}-S`, name: `Document ${step.id}` }] } } : producer === undefined ? {} : { sheet: { uses: [{ document: `${producer.id}-S`, pain_point: 'Incomplet' }] } }),
      ...(withNotes && index % 2 === 0 ? { notes: notesFor(index, 1 + ((seed + index) % 3)) } : {}),
    };
  });
  return {
    format: PMAP_FORMAT, version: '1.7', project: { name: 'Hasard', language: 'fr' },
    map: {
      lanes: [...map.lanes].sort((a, b) => a.order - b.order).map((lane) => ({ id: lane.id, name: `Couloir ${lane.id}` })), steps,
      flows: map.flows.map((flow, index) => ({
        source: flow.sourceId, target: flow.targetId, ...(flow.label === null ? {} : { label: 'oui' }), ...(withNotes && index % 3 === 0 ? { notes: notesFor(index, 1 + (index % 2)) } : {}),
      })),
      ...(withNotes ? { notes: notesFor(0, 2) } : {}),
    },
  };
}

const SEEDS = Array.from({ length: 200 }, (_, index) => index + 1);
interface Segment { readonly from: Point; readonly to: Point }
const segmentsOf = (points: readonly Point[]): Segment[] => points.slice(1).flatMap((to, index) => (points[index] === undefined ? [] : [{ from: points[index], to }]));
const boxOf = ({ from, to }: Segment): Rect => ({ x: Math.min(from.x, to.x), y: Math.min(from.y, to.y), width: Math.abs(from.x - to.x), height: Math.abs(from.y - to.y) });
const meet = (a: Rect, b: Rect): boolean => a.x < b.x + b.width - 0.5 && b.x < a.x + a.width - 0.5 && a.y < b.y + b.height - 0.5 && b.y < a.y + a.height - 0.5;
const holds = (rect: Rect, point: Point, slack = 1): boolean =>
  point.x >= rect.x - slack && point.x <= rect.x + rect.width + slack && point.y >= rect.y - slack && point.y <= rect.y + rect.height + slack;
/** Whether two segments run beside each other closer than what is kept from a flow. */
function beside(a: Segment, b: Segment): boolean {
  const [first, second] = [boxOf(a), boxOf(b)];
  const run = (from: number, length: number, other: number, otherLength: number) => Math.min(from + length, other + otherLength) - Math.max(from, other);
  if (first.width < 0.5 && second.width < 0.5) return Math.abs(first.x - second.x) < MIN_FLOW_CLEARANCE - 0.05 && run(first.y, first.height, second.y, second.height) > 0.5;
  if (first.height < 0.5 && second.height < 0.5) return Math.abs(first.y - second.y) < MIN_FLOW_CLEARANCE - 0.05 && run(first.x, first.width, second.x, second.width) > 0.5;
  return false;
}

/** The faults of the notes of a drawing, written for a reader. */
function noteFaults(definitions: BpmnDefinitions, diagram: BpmnDiagram): string[] {
  const { notes, flows, nodes } = definitions.process;
  const shapes = new Map(diagram.shapes.map((shape) => [shape.elementId, shape]));
  const edges = new Map(diagram.edges.map((edge) => [edge.elementId, edge]));
  const drawnFlows = flows.flatMap((flow) => { const edge = edges.get(flow.id); return edge === undefined ? [] : [edge]; });
  const forms = nodes.flatMap((node) => { const shape = shapes.get(node.id); return shape === undefined ? [] : [{ id: node.id, rect: shape.bounds }]; });
  const labels = [...drawnFlows, ...diagram.shapes].flatMap((item) => (item.label === undefined ? [] : [item.label]));
  return notes.flatMap((note) => {
    const rect = shapes.get(note.id)?.bounds;
    if (rect === undefined) return [`${note.id}: not drawn`];
    const faults: string[] = [];
    for (const edge of drawnFlows) if (segmentsOf(edge.waypoints).some((segment) => meet(boxOf(segment), rect))) faults.push(`${note.id}: crossed by ${edge.elementId}`);
    if (labels.some((label) => meet(label, rect))) faults.push(`${note.id}: on a label`);
    if (note.link === null) return faults;
    const line = edges.get(note.link.associationId)?.waypoints ?? [];
    const [first, last] = [line[0], line.at(-1)];
    if (first === undefined || last === undefined) return [...faults, `${note.id}: no line`];
    if (!holds(rect, last)) faults.push(`${note.id}: a line that does not leave its note`);
    const form = shapes.get(note.link.elementId)?.bounds;
    const flow = edges.get(note.link.elementId);
    const on = flow === undefined ? form !== undefined && holds(form, first) : segmentsOf(flow.waypoints).some((segment) => holds(boxOf(segment), first)) || (flow.label !== undefined && holds(flow.label, first));
    if (!on) faults.push(`${note.id}: a line that does not reach ${note.link.elementId}`);
    // The line of a note stays in the row of its step: it never goes down into the next one to meet its flow there.
    const step = shapes.get(nodes.find((node) => node.stepId === note.stepId)?.id ?? '')?.bounds;
    if (step === undefined || first.y > step.y + step.height / 2 + STEP_HEIGHT / 2 + FREE_BAND) faults.push(`${note.id}: a line that goes down through the next row`);
    for (const segment of segmentsOf(line)) {
      for (const edge of drawnFlows) if (segmentsOf(edge.waypoints).some((other) => beside(segment, other))) faults.push(`${note.id}: its line beside ${edge.elementId}`);
      for (const other of forms) if (other.id !== note.link.elementId && meet(boxOf(segment), other.rect)) faults.push(`${note.id}: its line on ${other.id}`);
      for (const other of notes) { const box = shapes.get(other.id)?.bounds; if (other.id !== note.id && box !== undefined && meet(boxOf(segment), box)) faults.push(`${note.id}: its line on ${other.id}`); }
    }
    return faults;
  });
}

describe('a note the drawing has no place for', () => {
  it('is left out of the file as any other element absent from the diagram: a copy without a lane, a flow that leaves no step', () => {
    const step: PmapStep = { id: 'PAI-E001', lane: 'c1', label: 'Saisir', column: 0 };
    const without: PmapDocument = { ...TRANSLATED_COPY, map: { lanes: [], steps: [], flows: [], notes: [noteOf('Sans couloir')] } };
    const orphan: PmapDocument = { ...TRANSLATED_COPY, map: { ...TRANSLATED_COPY.map, notes: [], steps: [step], flows: [{ source: 'PAI-E404', target: 'PAI-E001', notes: [noteOf('Sans origine')] }] } };
    for (const copy of [without, orphan]) {
      const definitions = bpmnOf(copy, options('fr'));
      const drawn = new Set(definitions.diagrams.flatMap((diagram) => diagram.shapes.map((shape) => shape.elementId)));
      expect(definitions.process.notes.filter((note) => !drawn.has(note.id))).toEqual([]);
      expect(bpmnXml(definitions)).not.toContain('textAnnotation');
    }
  });
});

describe('the notes hidden', () => {
  it('the map and the maps carried below it are drawn and written as if none had a note', () => {
    const nested = (withNotes: boolean): PmapDocument => {
      const [top, below] = [noted(3, withNotes), noted(7, withNotes)];
      return { ...top, map: { ...top.map, steps: (top.map.steps ?? []).map((step, index) => (index === 1 ? { ...step, sub_map: below.map } : step)) } };
    };
    const hidden = bpmnOf(nested(true), { ...options('fr'), hideNotes: true });
    expect(hidden.diagrams).toHaveLength(2);
    expect(hidden).toEqual(bpmnOf(nested(false), options('fr')));
    expect(bpmnXml(hidden)).toBe(bpmnXml(bpmnOf(nested(false), options('fr'))));
    expect(bpmnOf(nested(true), { ...options('fr'), hideNotes: false })).toEqual(bpmnOf(nested(true), options('fr')));
  });
});

describe('the drawing of the notes on 200 maps drawn at random', { timeout: 60_000 }, () => {
  it.each([[true], [false]])('no note on a form, a flow or a label, each line from its note to what it is on, the details drawn: %s', (withDetails) => {
    const faults = SEEDS.flatMap((seed) => {
      const definitions = bpmnOf(noted(seed, true), { ...options('fr', withDetails), t });
      const diagram = definitions.diagrams[0] as BpmnDiagram;
      const { map } = noted(seed, true);
      const written = (map.notes ?? []).length + [...(map.steps ?? []), ...(map.flows ?? [])].reduce((sum, item) => sum + (item.notes ?? []).length, 0);
      const missing = definitions.process.notes.length === written && written >= 2 ? [] : [`${String(definitions.process.notes.length)} notes of ${String(written)}`];
      return [...missing, ...geometryFaults(definitions, diagram), ...noteFaults(definitions, diagram)].map((fault) => `seed ${String(seed)}: ${fault}`);
    });
    expect(faults).toEqual([]);
  });

  it('moves nothing sideways, and draws a map without a note as it was', () => {
    for (const seed of SEEDS.filter((each) => each % 10 === 0)) {
      const [without, withNotes] = [false, true].map((each) => bpmnOf(noted(seed, each), { ...options('fr'), t }));
      const places = (definitions: BpmnDefinitions | undefined) => {
        const known = new Set(without?.diagrams[0]?.shapes.map((shape) => shape.elementId));
        return definitions?.diagrams[0]?.shapes.filter((shape) => known.has(shape.elementId)).map((shape) => [shape.elementId, shape.bounds.x, shape.bounds.width]);
      };
      expect(places(withNotes)).toEqual(places(without));
      expect(without?.process.notes).toEqual([]);
    }
  });
});
