// bpmnProperties.test.ts
// The BPMN 2.0 diagram on 300 maps drawn at random (ADR 106, as the routing on its 500): no form on another, each in its lane, each flow ending on its forms, with and without the details; a sample of them valid for the official schemas; texts a person may type escaped so that a modeller reads them as written.

import { i18next, type Translate } from '../../../../shared/i18n/i18n.ts';
import { PMAP_FORMAT, type PmapDocument, type PmapStep } from '../../../../shared/pmap.ts';
import { geometryFaults, moddleRead, xsdErrors } from '../../../../test/bpmnChecks.ts';
import { randomMap, seeded } from '../../../../test/randomMaps.ts';
import { AISLE, COLUMN_WIDTH, LEFT_MARGIN } from '../../model/geometry/constants.ts';
import { bpmnOf, type BpmnCompileOptions } from './bpmnCompile.ts';
import { DATA_NAME, DATA_ROW_PITCH, LANE_BAND, MIN_FLOW_CLEARANCE, POOL_BAND } from './bpmnLayout.ts';
import type { BpmnDefinitions, BpmnDiagram, BpmnEdge } from './bpmnModel.ts';
import { bpmnXml } from './bpmnXml.ts';

const t: Translate = (key, options) => i18next.t(key, options);

const options = (withDetails: boolean): BpmnCompileOptions => ({
  language: 'fr', withSubProcesses: true, withDetails, mapTitle: 'Carte', classification: null, summary: null, exporterVersion: '3.3.0', t,
});

/** A map drawn at random made a .pmap: its lanes, its steps on their cells, its flows; a document and a pain point on one task in three. */
export function randomPmap(seed: number): PmapDocument {
  const map = randomMap(seed);
  const random = seeded(seed + 7);
  const tasks = map.steps.filter((step) => step.type === 'task');
  const steps: PmapStep[] = map.steps.map((step) => ({ id: step.id, lane: step.laneId, label: `Étape ${step.id}`, type: step.type, column: step.column, row: step.row }));
  tasks.forEach((task, index) => {
    const next = tasks[index + 1];
    if (index % 3 !== 0 || next === undefined) return;
    const producer = steps.findIndex((step) => step.id === task.id);
    const user = steps.findIndex((step) => step.id === next.id);
    const document = `${task.id}-S1`;
    steps[producer] = { ...steps[producer] as PmapStep, sheet: { outputs: [{ id: document, name: `Document ${task.id}`, medium: random() < 0.3 ? 'software' : 'file' }] } };
    steps[user] = { ...steps[user] as PmapStep, sheet: { uses: [{ document, pain_point: 'Incomplet', lost_hours_per_month: 1 }] } };
  });
  return {
    format: PMAP_FORMAT, version: '1.5', project: { name: 'Hasard', language: 'fr' },
    map: {
      lanes: [...map.lanes].sort((a, b) => a.order - b.order).map((lane) => ({ id: lane.id, name: `Couloir ${lane.id}` })),
      steps,
      flows: map.flows.map((flow) => ({ source: flow.sourceId, target: flow.targetId, ...(flow.label === null ? {} : { label: 'oui' }) })),
    },
  };
}

const SEEDS = Array.from({ length: 300 }, (_, index) => index + 1);

/** A random map where tasks carry 0 to 6 documents (outputs, external inputs, uses) and open pain points, triggering multi-row details (F-229). */
function denseRandomPmap(seed: number): PmapDocument {
  const base = randomPmap(seed);
  const random = seeded(seed + 101);
  const steps = (base.map.steps ?? []).map((step) => {
    if ((step.type ?? 'task') !== 'task') return step;
    const extraOut = Math.floor(random() * 5);
    const extraIn = random() < 0.4 ? 1 : 0;
    const outputs = [
      ...(step.sheet?.outputs ?? []),
      ...Array.from({ length: extraOut }, (_, index) => ({
        id: `${step.id}-X${String(index + 1)}`,
        name: `Document détaillé ${step.id} #${String(index + 1)}`,
        medium: random() < 0.3 ? 'software' as const : 'file' as const,
      })),
    ];
    const inputs = [
      ...(step.sheet?.inputs ?? []),
      ...Array.from({ length: extraIn }, (_, index) => ({
        name: `Entrée externe ${step.id} #${String(index + 1)}`,
        medium: 'file' as const,
      })),
    ];
    if (outputs.length === 0 && inputs.length === 0) return step;
    return { ...step, sheet: { ...step.sheet, ...(outputs.length > 0 ? { outputs } : {}), ...(inputs.length > 0 ? { inputs } : {}) } };
  });
  return { ...base, map: { ...base.map, steps } };
}

/** Expected document references for every activity of a map, matching bpmnMapping.ts. */
function expectedDataCount(document: PmapDocument): number {
  return (document.map.steps ?? []).reduce((sum, step) => {
    const kind = step.type ?? 'task';
    if (kind !== 'task' && step.sub_map === undefined) return sum;
    return sum + (step.sheet?.outputs?.length ?? 0) + (step.sheet?.inputs?.length ?? 0) + (step.sheet?.uses?.length ?? 0);
  }, 0);
}

/** Label and spacing faults on document references and notes of one diagram (F-229): 90 px labels inside their lane body, at least 12 px apart. */
function detailFaults(definitions: BpmnDefinitions, diagram: BpmnDiagram): string[] {
  const faults: string[] = [];
  const laneIds = new Set(definitions.process.lanes.map((lane) => lane.id));
  const dataIds = new Set(definitions.process.references.map((reference) => reference.id));
  const noteIds = new Set(definitions.process.annotations.map((note) => note.id));
  const lanes = diagram.shapes.filter((shape) => laneIds.has(shape.elementId));
  const dataShapes = diagram.shapes.filter((shape) => dataIds.has(shape.elementId));
  const noteShapes = diagram.shapes.filter((shape) => noteIds.has(shape.elementId));
  for (const shape of dataShapes) {
    const label = shape.label;
    if (label === undefined || label.width !== 90) faults.push(`${shape.elementId}: label width ${String(label?.width)}`);
    else if (!lanes.some((lane) => label.x >= lane.bounds.x + LANE_BAND - 0.5 && label.y >= lane.bounds.y - 0.5
      && label.x + label.width <= lane.bounds.x + lane.bounds.width + 0.5 && label.y + label.height <= lane.bounds.y + lane.bounds.height + 0.5))
      faults.push(`${shape.elementId}: label out of lane body`);
  }
  const verticalOverlap = (a: { y: number; height: number }, b: { y: number; height: number }) => a.y < b.y + b.height - 0.5 && b.y < a.y + a.height - 0.5;
  const horizontalGap = (a: { x: number; width: number }, b: { x: number; width: number }) =>
    a.x < b.x ? b.x - (a.x + a.width) : a.x - (b.x + b.width);
  dataShapes.forEach((first, index) => {
    const a = first.label;
    if (a === undefined) return;
    dataShapes.slice(index + 1).forEach((second) => {
      const b = second.label;
      if (b !== undefined && verticalOverlap(a, b) && horizontalGap(a, b) < 12 - 0.5)
        faults.push(`${first.elementId}/${second.elementId}: label gap ${String(horizontalGap(a, b))}`);
    });
    for (const note of noteShapes)
      if (verticalOverlap(a, note.bounds) && horizontalGap(a, note.bounds) < 12 - 0.5)
        faults.push(`${first.elementId}/${note.elementId}: note gap ${String(horizontalGap(a, note.bounds))}`);
  });
  return faults;
}

/** Checks that no orthogonal segment of a data association crosses another document icon, its 90 px label, or a note (F-229). */
function dataEdgeFaults(definitions: BpmnDefinitions, diagram: BpmnDiagram): string[] {
  const linkOwner = new Map<string, string>();
  for (const node of definitions.process.nodes)
    for (const link of [...node.inputs, ...node.outputs]) linkOwner.set(link.id, link.referenceId);
  const dataIds = new Set(definitions.process.references.map((reference) => reference.id));
  const noteIds = new Set(definitions.process.annotations.map((note) => note.id));
  const obstacles = diagram.shapes.flatMap((shape) => {
    if (dataIds.has(shape.elementId)) return [{ id: shape.elementId, rect: shape.bounds }, ...(shape.label === undefined ? [] : [{ id: shape.elementId, rect: shape.label }])];
    return noteIds.has(shape.elementId) ? [{ id: shape.elementId, rect: shape.bounds }] : [];
  });
  const faults: string[] = [];
  for (const edge of diagram.edges) {
    const owner = linkOwner.get(edge.elementId);
    if (owner === undefined) continue;
    edge.waypoints.slice(1).forEach((to, index) => {
      const from = edge.waypoints[index];
      if (from === undefined) return;
      const [x1, x2, y1, y2] = [Math.min(from.x, to.x), Math.max(from.x, to.x), Math.min(from.y, to.y), Math.max(from.y, to.y)];
      for (const obstacle of obstacles) {
        if (obstacle.id === owner) continue;
        const { x, y, width, height } = obstacle.rect;
        if (x1 < x + width - 0.5 && x2 > x + 0.5 && y1 < y + height - 0.5 && y2 > y + 0.5)
          faults.push(`${edge.elementId} crosses ${obstacle.id}`);
      }
    });
  }
  return faults;
}

const segmentsOf = (edge: BpmnEdge) =>
  edge.waypoints.slice(1).flatMap((to, index) => {
    const from = edge.waypoints[index];
    return from === undefined ? [] : [{ from, to }];
  });

/** Checks that every document or note association segment keeps at least `MIN_FLOW_CLEARANCE` (10 px) from parallel sequence-flow segments (F-229). */
function associationFlowFaults(definitions: BpmnDefinitions, diagram: BpmnDiagram): string[] {
  const flowIds = new Set(definitions.process.flows.map((flow) => flow.id));
  const assocIds = new Set([
    ...definitions.process.nodes.flatMap((node) => [...node.inputs, ...node.outputs].map((link) => link.id)),
    ...definitions.process.annotations.map((note) => note.associationId),
  ]);
  const flowSegments = diagram.edges.filter((edge) => flowIds.has(edge.elementId)).flatMap((edge) =>
    segmentsOf(edge).map((segment) => ({ id: edge.elementId, ...segment })));
  const faults: string[] = [];
  for (const edge of diagram.edges) {
    if (!assocIds.has(edge.elementId)) continue;
    for (const { from: a1, to: a2 } of segmentsOf(edge)) {
      const aVert = Math.abs(a1.x - a2.x) < 0.5;
      const aHoriz = Math.abs(a1.y - a2.y) < 0.5;
      for (const { id: flowId, from: f1, to: f2 } of flowSegments) {
        if (aVert && Math.abs(f1.x - f2.x) < 0.5 && Math.abs((a1.x + a2.x) / 2 - (f1.x + f2.x) / 2) < MIN_FLOW_CLEARANCE - 0.05) {
          const overlap = Math.min(Math.max(a1.y, a2.y), Math.max(f1.y, f2.y)) - Math.max(Math.min(a1.y, a2.y), Math.min(f1.y, f2.y));
          if (overlap > 0.5) faults.push(`${edge.elementId} within 10 px of ${flowId} (x=${String(a1.x)} vs ${String(f1.x)})`);
        } else if (aHoriz && Math.abs(f1.y - f2.y) < 0.5 && Math.abs((a1.y + a2.y) / 2 - (f1.y + f2.y) / 2) < MIN_FLOW_CLEARANCE - 0.05) {
          const overlap = Math.min(Math.max(a1.x, a2.x), Math.max(f1.x, f2.x)) - Math.max(Math.min(a1.x, a2.x), Math.min(f1.x, f2.x));
          if (overlap > 0.5) faults.push(`${edge.elementId} within 10 px of ${flowId} (y=${String(a1.y)} vs ${String(f1.y)})`);
        }
      }
    }
  }
  return faults;
}

/** Counts sequence flow segments crossing document labels or notes, separating the first three aisle tracks (<= 12 px from aisle centre). */
function flowDetailCrossings(definitions: BpmnDefinitions, diagram: BpmnDiagram): { thirdTrackOrCloser: string[]; deeper: string[] } {
  const flowIds = new Set(definitions.process.flows.map((flow) => flow.id));
  const dataIds = new Set(definitions.process.references.map((reference) => reference.id));
  const noteIds = new Set(definitions.process.annotations.map((note) => note.id));
  const boxes = diagram.shapes.flatMap((shape) => {
    if (dataIds.has(shape.elementId) && shape.label !== undefined) return [{ id: shape.elementId, rect: shape.label }];
    return noteIds.has(shape.elementId) ? [{ id: shape.elementId, rect: shape.bounds }] : [];
  });
  const aisleBase = POOL_BAND + LANE_BAND + LEFT_MARGIN - AISLE;
  const thirdTrackOrCloser: string[] = [];
  const deeper: string[] = [];
  for (const edge of diagram.edges) {
    if (!flowIds.has(edge.elementId)) continue;
    for (const { from, to } of segmentsOf(edge)) {
      const [x1, x2, y1, y2] = [Math.min(from.x, to.x), Math.max(from.x, to.x), Math.min(from.y, to.y), Math.max(from.y, to.y)];
      const vert = Math.abs(from.x - to.x) < 0.5;
      const nearestAisle = aisleBase + Math.round((from.x - aisleBase) / COLUMN_WIDTH) * COLUMN_WIDTH;
      const withinThreeAisleTracks = vert && Math.abs(from.x - nearestAisle) <= 12.5;
      for (const box of boxes) {
        const { x, y, width, height } = box.rect;
        if (x1 < x + width - 0.5 && x2 > x + 0.5 && y1 < y + height - 0.5 && y2 > y + 0.5)
          (withinThreeAisleTracks ? thirdTrackOrCloser : deeper).push(`${edge.elementId} crosses ${box.id} at x=${String(from.x)}`);
      }
    }
  }
  return { thirdTrackOrCloser, deeper };
}

const laneHeights = (definitions: BpmnDefinitions): Map<string, number> => {
  const diagram = definitions.diagrams[0];
  const ids = new Set(definitions.process.lanes.map((lane) => lane.id));
  return new Map((diagram?.shapes ?? []).filter((shape) => ids.has(shape.elementId)).map((shape) => [shape.elementId, shape.bounds.height]));
};

/** Verifies that adding four documents to one task grows only its lane within 2 * DATA_ROW_PITCH, leaving other lanes unchanged (F-229). */
function growthFaults(seed: number): string[] {
  const base = randomPmap(seed);
  if (base.map.lanes.length < 2) return [];
  const target = (base.map.steps ?? []).find((step) => (step.type ?? 'task') === 'task');
  if (target === undefined) return [];
  const expanded: PmapDocument = {
    ...base,
    map: {
      ...base.map,
      steps: (base.map.steps ?? []).map((step) => (step.id !== target.id ? step : {
        ...step,
        sheet: {
          ...step.sheet,
          outputs: [
            ...(step.sheet?.outputs ?? []),
            ...Array.from({ length: 4 }, (_, index) => ({ id: `${step.id}-G${String(index + 1)}`, name: `Document ajouté ${String(index + 1)}` })),
          ],
        },
      })),
    },
  };
  const before = bpmnOf(base, { ...options(true), withSubProcesses: false });
  const after = bpmnOf(expanded, { ...options(true), withSubProcesses: false });
  const [hBefore, hAfter] = [laneHeights(before), laneHeights(after)];
  const targetLane = before.process.lanes.find((lane) => lane.laneKey === target.lane)?.id;
  const issues: string[] = [];
  for (const [laneId, heightBefore] of hBefore) {
    const heightAfter = hAfter.get(laneId) ?? 0;
    if (laneId === targetLane) {
      if (heightAfter < heightBefore + DATA_ROW_PITCH)
        issues.push(`${laneId} grew less than one row (${String(heightBefore)} -> ${String(heightAfter)})`);
      if (heightAfter > heightBefore + 2 * DATA_ROW_PITCH)
        issues.push(`${laneId} grew past two rows (${String(heightBefore)} -> ${String(heightAfter)})`);
    } else if (heightAfter !== heightBefore) {
      issues.push(`unrelated ${laneId} changed (${String(heightBefore)} -> ${String(heightAfter)})`);
    }
  }
  return issues.map((issue) => `seed ${String(seed)}: ${issue}`);
}

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

describe('the BPMN 2.0 diagram on 300 maps drawn at random', () => {
  it('puts no form on another, each in its lane, each flow ending on its forms, with the details', () => {
    const faults = SEEDS.flatMap((seed) => {
      const definitions = bpmnOf(randomPmap(seed), options(true));
      return definitions.diagrams.flatMap((diagram) => geometryFaults(definitions, diagram).map((fault) => `seed ${String(seed)}: ${fault}`));
    });
    expect(faults).toEqual([]);
  });

  it('does as much without the details', () => {
    const faults = SEEDS.flatMap((seed) => {
      const definitions = bpmnOf(randomPmap(seed), options(false));
      return definitions.diagrams.flatMap((diagram) => geometryFaults(definitions, diagram).map((fault) => `seed ${String(seed)}: ${fault}`));
    });
    expect(faults).toEqual([]);
  });

  it('draws every document with 90 px names at least 12 px apart and zero overlap across 300 multi-document maps (F-229)', () => {
    expect(DATA_NAME.width).toBe(90);
    expect(MIN_FLOW_CLEARANCE).toBeGreaterThanOrEqual(10);
    const thirdTrackHits: string[] = [];
    const deeperHits: string[] = [];
    const faults = SEEDS.flatMap((seed) => {
      const document = denseRandomPmap(seed);
      const definitions = bpmnOf(document, { ...options(true), withSubProcesses: false });
      const diagram = definitions.diagrams[0];
      if (diagram === undefined) return [`seed ${String(seed)}: missing diagram`];
      const drawn = new Set(diagram.shapes.map((shape) => shape.elementId));
      const crossings = flowDetailCrossings(definitions, diagram);
      thirdTrackHits.push(...crossings.thirdTrackOrCloser.map((hit) => `seed ${String(seed)}: ${hit}`));
      deeperHits.push(...crossings.deeper.map((hit) => `seed ${String(seed)}: ${hit}`));
      const issues = [
        ...geometryFaults(definitions, diagram),
        ...detailFaults(definitions, diagram),
        ...dataEdgeFaults(definitions, diagram),
        ...associationFlowFaults(definitions, diagram),
        ...(definitions.process.references.length === expectedDataCount(document) ? [] : [`references ${String(definitions.process.references.length)} !== ${String(expectedDataCount(document))}`]),
        ...definitions.process.references.filter((reference) => !drawn.has(reference.id)).map((reference) => `omitted ${reference.id}`),
        ...definitions.process.annotations.filter((note) => !drawn.has(note.id)).map((note) => `omitted ${note.id}`),
      ];
      return issues.map((issue) => `seed ${String(seed)}: ${issue}`);
    });
    expect(faults).toEqual([]);
    expect(thirdTrackHits).toEqual([]);
    expect(deeperHits).toEqual([]);
  });

  it('grows only the lane whose row needs extra document rows, keeping every other lane at its height (F-229)', () => {
    expect(SEEDS.flatMap(growthFaults)).toEqual([]);
  });

  it('writes files valid for the official schemas and read without a warning, on one map in ten', async () => {
    for (const seed of SEEDS.filter((seed) => seed % 10 === 0)) {
      const xml = bpmnXml(bpmnOf(denseRandomPmap(seed), options(true)));
      expect(await xsdErrors(xml), `seed ${String(seed)}`).toEqual([]);
      expect((await moddleRead(xml)).warnings, `seed ${String(seed)}`).toEqual([]);
    }
    // About 3 s alone, beyond 15 s when the whole suite runs on a loaded computer: thirty validations against the schemas.
  }, 60_000);
});

describe('the texts of a .bpmn', () => {
  const hostile = 'A & B <script>"x"</script> \'y\' ]]> \u0007 fin\nligne 2 測試 Тест Δ';
  const document: PmapDocument = {
    format: PMAP_FORMAT, version: '1.5', project: { name: hostile, language: 'fr', glossary: hostile },
    map: {
      lanes: [{ id: 'c 1', name: hostile }],
      steps: [{ id: 'é 1', lane: 'c 1', label: hostile, column: 0, comment: { text: hostile } }, { id: '1é', lane: 'c 1', label: 'Fin', type: 'end', column: 1 }],
      flows: [{ source: 'é 1', target: '1é', label: hostile }],
    },
  };

  it('are escaped for XML 1.0 and read back as written, the characters XML forbids left out', async () => {
    const xml = bpmnXml(bpmnOf(document, options(true)));
    expect(await xsdErrors(xml)).toEqual([]);
    const read = await moddleRead(xml);
    expect(read.warnings).toEqual([]);
    const written = hostile.replace('\u0007', '');
    const names = Object.values(read.elementsById).map((element) => element.name);
    expect(names).toContain(written);
    expect(names.filter((name) => name === written).length).toBeGreaterThanOrEqual(3);
  });

  it('give identifiers that are names of XML, unique in the file, from any identifier of the .pmap', async () => {
    const read = await moddleRead(bpmnXml(bpmnOf(document, options(true))));
    const ids = Object.keys(read.elementsById);
    expect(ids.every((id) => /^[A-Za-z_][A-Za-z0-9_.-]*$/.test(id))).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

const musicSchool: PmapDocument = {
  format: PMAP_FORMAT, version: '1.5', project: { code: 'MUS', name: "Inscription à l'école de musique", language: 'fr' },
  map: {
    lanes: [{ id: 'sec', name: 'Secrétariat' }, { id: 'dir', name: 'Direction' }],
    steps: [
      {
        id: 'S1', lane: 'sec', label: 'Constituer le dossier', column: 0,
        sheet: {
          outputs: [
            { id: 'D1', name: "Fiche d'inscription de l'élève" }, { id: 'D2', name: 'Certificat médical' },
            { id: 'D3', name: "Attestation d'assurance" }, { id: 'D4', name: 'Autorisation parentale signée' },
            { id: 'D5', name: 'Registre des adhérents', medium: 'software' },
          ],
        },
      },
      {
        id: 'S2', lane: 'sec', label: 'Contrôler les pièces', column: 1,
        sheet: { uses: [{ document: 'D1', pain_point: 'Signature manquante' }, { document: 'D2' }, { document: 'D3' }] },
      },
      { id: 'S3', lane: 'dir', label: "Valider l'inscription", column: 2 },
    ],
    flows: [{ source: 'S1', target: 'S2' }, { source: 'S2', target: 'S3' }, { source: 'S2', target: 'S1', label: 'incomplet' }],
  },
};

const instrumentLoan: PmapDocument = {
  format: PMAP_FORMAT, version: '1.5', project: { code: 'PRET', name: "Prêt d'un instrument", language: 'fr' },
  map: {
    lanes: [{ id: 'acc', name: 'Accueil' }, { id: 'ate', name: 'Atelier' }, { id: 'reg', name: 'Régie' }],
    steps: [
      {
        id: 'A', lane: 'acc', label: 'Accueillir la demande', column: 0,
        sheet: {
          outputs: [
            { id: 'A1', name: 'Demande de prêt' }, { id: 'A2', name: "Pièce d'identité" },
            { id: 'A3', name: 'Chèque de caution' }, { id: 'A4', name: 'Fiche de prêt signée' },
          ],
        },
      },
      { id: 'G', lane: 'ate', label: "Recevoir l'instrument", column: 0 },
      { id: 'T', lane: 'reg', label: 'Trier les retours', column: 0 },
      { id: 'B', lane: 'acc', label: 'Inscrire le prêt', column: 1 },
      {
        id: 'V', lane: 'ate', label: "Vérifier l'instrument", column: 1,
        sheet: { outputs: [{ id: 'V1', name: "Fiche d'état de l'instrument" }, { id: 'V2', name: 'Bon de réparation' }] },
      },
      { id: 'R', lane: 'reg', label: "Ranger l'instrument", column: 1 },
    ],
    flows: [
      { source: 'A', target: 'B' }, { source: 'A', target: 'V' }, { source: 'G', target: 'B' },
      { source: 'T', target: 'B' }, { source: 'V', target: 'R', label: 'instrument remis en état' },
    ],
  },
};

const verticalBottomFlow: PmapDocument = {
  format: PMAP_FORMAT, version: '1.5', project: { code: 'VERT', name: 'Flux vertical entre deux couloirs', language: 'fr' },
  map: {
    lanes: [{ id: 'un', name: 'Un' }, { id: 'deux', name: 'Deux' }],
    steps: [
      {
        id: 'P', lane: 'un', label: 'Préparer', column: 0,
        sheet: {
          outputs: [
            { id: 'P1', name: 'Pièce un' }, { id: 'P2', name: 'Pièce deux' },
            { id: 'P3', name: 'Pièce trois' }, { id: 'P4', name: 'Pièce quatre' },
          ],
        },
      },
      { id: 'C', lane: 'deux', label: 'Contrôler', column: 0 },
    ],
    flows: [{ source: 'P', target: 'C' }],
  },
};

describe('the three review maps (music school enrolment, instrument loan, and vertical bottom flow, F-229)', () => {
  it('routes every document and note association at least 10 px clear of sequence flows and aisle tracks on all three maps', () => {
    for (const map of [musicSchool, instrumentLoan, verticalBottomFlow]) {
      const definitions = bpmnOf(map, { ...options(true), withSubProcesses: false });
      const diagram = definitions.diagrams[0];
      if (diagram === undefined) throw new Error('Expected root diagram.');
      expect(geometryFaults(definitions, diagram)).toEqual([]);
      expect(detailFaults(definitions, diagram)).toEqual([]);
      expect(dataEdgeFaults(definitions, diagram)).toEqual([]);
      expect(associationFlowFaults(definitions, diagram)).toEqual([]);
      expect(flowDetailCrossings(definitions, diagram)).toEqual({ thirdTrackOrCloser: [], deeper: [] });
    }
  });
});
