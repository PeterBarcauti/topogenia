// bpmnCompact.test.ts
// The rows of a BPMN drawing as low as what they hold (trial of the 3.3): a cut only where nothing is drawn across the width, the clearance kept, its band at most; a row without a detail back to the height of the map, one with a document keeping its band.

import { i18next, type Translate } from '../../../../shared/i18n/i18n.ts';
import { PMAP_FORMAT, type PmapDocument } from '../../../../shared/pmap.ts';
import { ROW_HEIGHT } from '../../model/geometry/constants.ts';
import { CLEARANCE, compacted, cutsOf, dropOf, liftOf } from './bpmnCompact.ts';
import { bpmnOf } from './bpmnCompile.ts';
import { DATA_ROW_PITCH, DETAIL_BAND, EXPAND_AT, HIGHEST_LOOP_TRACK } from './bpmnLayout.ts';
import type { BpmnDiagram } from './bpmnModel.ts';

const t: Translate = (key, options) => i18next.t(key, options);

const bottomOf = (diagram: BpmnDiagram | undefined, elementId: string): number => {
  const shape = diagram?.shapes.find((candidate) => candidate.elementId === elementId);
  return shape === undefined ? Number.NaN : shape.bounds.y + shape.bounds.height;
};

/** Two lanes of one task each, the first with a document when asked. */
const twoLanes = (document: boolean): PmapDocument => ({
  format: PMAP_FORMAT, version: '1.5', project: { name: 'Essai', language: 'fr' },
  map: {
    lanes: [{ id: 'L1', name: 'Un' }, { id: 'L2', name: 'Deux' }],
    steps: [
      { id: 'E1', lane: 'L1', label: 'Préparer', column: 0, ...(document ? { sheet: { outputs: [{ id: 'E1-S1', name: 'Bon', medium: 'file' as const }] } } : {}) },
      { id: 'E2', lane: 'L2', label: 'Valider', column: 1 },
    ],
    flows: [{ source: 'E1', target: 'E2' }],
  },
});

const drawing = (pmap: PmapDocument, withDetails: boolean) =>
  bpmnOf(pmap, { language: 'fr', withSubProcesses: false, withDetails, mapTitle: 'Essai', classification: null, summary: null, exporterVersion: '3.3.0', t });

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

describe('the cuts of the rows', () => {
  it('cut the free spans only, the clearance kept round what is drawn, the band at most', () => {
    const cuts = cutsOf([{ span: { top: 0, bottom: 100 }, most: 50 }], [{ top: 10, bottom: 20 }, { top: 90, bottom: 90 }]);
    expect(cuts).toEqual([{ top: 28, bottom: 78 }]);
    expect(cutsOf([{ span: { top: 0, bottom: 100 }, most: 80 }], [{ top: 10, bottom: 20 }, { top: 90, bottom: 90 }])).toEqual([{ top: 0, bottom: 2 }, { top: 28, bottom: 82 }, { top: 98, bottom: 100 }]);
    expect(cutsOf([{ span: { top: 0, bottom: 100 }, most: 0 }], [])).toEqual([]);
  });

  it('lift what is under a cut by its height, a point within it to its top', () => {
    const lift = liftOf([{ top: 10, bottom: 30 }, { top: 50, bottom: 60 }]);
    expect([5, 10, 20, 30, 55, 70].map(lift)).toEqual([5, 10, 10, 10, 30, 40]);
  });

  it('drops what sits at or below a row growth by its added height (F-229)', () => {
    const drop = dropOf([{ at: 173, by: 76 }, { at: 373, by: 152 }]);
    expect([100, 172, 173, 200, 372, 373, 500].map(drop)).toEqual([100, 172, 249, 276, 448, 601, 728]);
  });

  it('keep two things drawn twice the clearance apart', () => {
    const [cut] = cutsOf([{ span: { top: 0, bottom: 200 }, most: 200 }], [{ top: 0, bottom: 40 }, { top: 150, bottom: 150 }]);
    const lift = liftOf(cut === undefined ? [] : [cut]);
    expect(lift(150) - lift(40)).toBe(2 * CLEARANCE);
  });

  it('change nothing without a cut', () => {
    const diagram: BpmnDiagram = { id: 'D', planeId: 'P', elementId: 'C', name: 'N', shapes: [], edges: [] };
    expect(compacted(diagram, [])).toBe(diagram);
  });
});

describe('a drawing with the details', () => {
  it('draws a map without a document or a note as low as without the details', () => {
    expect(bottomOf(drawing(twoLanes(false), true).diagrams[0], 'Lane_L2')).toBe(bottomOf(drawing(twoLanes(false), false).diagrams[0], 'Lane_L2'));
  });

  it('keeps the band of a row with a document, and gives it back in a row without', () => {
    const [low] = drawing(twoLanes(false), false).diagrams;
    const [high] = drawing(twoLanes(true), true).diagrams;
    const first = (diagram: BpmnDiagram | undefined) => bottomOf(diagram, 'Lane_L1');
    expect(first(high)).toBeGreaterThan(first(low) + 30);
    expect(bottomOf(high, 'Lane_L2') - first(high)).toBe(bottomOf(low, 'Lane_L2') - first(low));
  });

  it('grows a row for a second and third row of documents while leaving rows without details untouched (F-229)', () => {
    const many = (count: number): PmapDocument => ({
      format: PMAP_FORMAT, version: '1.5', project: { name: 'Essai', language: 'fr' },
      map: {
        lanes: [{ id: 'L1', name: 'Un' }, { id: 'L2', name: 'Deux' }],
        steps: [
          {
            id: 'E1', lane: 'L1', label: 'Préparer', column: 0,
            sheet: { outputs: Array.from({ length: count }, (_, index) => ({ id: `E1-S${String(index + 1)}`, name: `Document numéro ${String(index + 1)}`, medium: 'file' as const })) },
          },
          { id: 'E2', lane: 'L2', label: 'Valider', column: 1 },
        ],
        flows: [{ source: 'E1', target: 'E2' }],
      },
    });
    const [bare] = drawing(many(0), false).diagrams;
    const [oneRow] = drawing(many(2), true).diagrams;
    const [twoRows] = drawing(many(4), true).diagrams;
    const [threeRows] = drawing(many(5), true).diagrams;
    const bareSecond = bottomOf(bare, 'Lane_L2') - bottomOf(bare, 'Lane_L1');
    expect(bottomOf(twoRows, 'Lane_L1')).toBe(bottomOf(oneRow, 'Lane_L1') + DATA_ROW_PITCH);
    expect(bottomOf(threeRows, 'Lane_L1')).toBe(bottomOf(twoRows, 'Lane_L1') + DATA_ROW_PITCH);
    // The second lane has no document nor note: its height never changes whatever the first lane holds.
    expect(bottomOf(oneRow, 'Lane_L2') - bottomOf(oneRow, 'Lane_L1')).toBe(bareSecond);
    expect(bottomOf(twoRows, 'Lane_L2') - bottomOf(twoRows, 'Lane_L1')).toBe(bareSecond);
    expect(bottomOf(threeRows, 'Lane_L2') - bottomOf(threeRows, 'Lane_L1')).toBe(bareSecond);
  });
});

describe('the row growth threshold EXPAND_AT (F-229)', () => {
  it('keeps EXPAND_AT strictly between row-zero details or gateway labels and the highest bottom loop track', () => {
    const mapWithGrowth = (firstStepDocs: number): PmapDocument => ({
      format: PMAP_FORMAT, version: '1.5', project: { name: 'Bornes', language: 'fr' },
      map: {
        lanes: [{ id: 'L1', name: 'Un' }, { id: 'L2', name: 'Deux' }],
        steps: [
          {
            id: 'E0', lane: 'L1', label: 'Constituer', column: 0,
            sheet: { outputs: Array.from({ length: firstStepDocs }, (_, index) => ({ id: `E0-D${String(index + 1)}`, name: `Pièce ${String(index + 1)}` })) },
          },
          { id: 'E1', lane: 'L1', label: 'Préparer', column: 1, sheet: { outputs: [{ id: 'D1', name: 'Pièce justificative' }] } },
          { id: 'E2', lane: 'L1', label: 'Contrôler', column: 2, sheet: { uses: [{ document: 'D1', pain_point: 'À vérifier' }] } },
          { id: 'G1', lane: 'L1', label: 'Le dossier complet peut-il être transmis sans réserve ?', type: 'decision', column: 3 },
          { id: 'T2', lane: 'L2', label: 'Archiver', column: 3 },
        ],
        flows: [
          { source: 'E0', target: 'E1' }, { source: 'E1', target: 'E2' }, { source: 'E2', target: 'G1' },
          { source: 'G1', target: 'T2', label: 'oui' }, { source: 'G1', target: 'E0' },
        ],
      },
    });
    const oneRow = drawing(mapWithGrowth(2), true);
    const twoRows = drawing(mapWithGrowth(4), true);
    const [oneDiagram] = oneRow.diagrams;
    const [twoDiagram] = twoRows.diagrams;
    const rowZeroRefIds = new Set(oneRow.process.references.filter((ref) => ref.nodeId !== 'Step_E0').map((ref) => ref.id));
    const noteIds = new Set(oneRow.process.annotations.map((note) => note.id));
    const oneShapes = oneDiagram?.shapes ?? [];
    const docLabelBottom = Math.max(...oneShapes.filter((shape) => rowZeroRefIds.has(shape.elementId))
      .map((shape) => (shape.label === undefined ? 0 : shape.label.y + shape.label.height)));
    const noteBottom = Math.max(...oneShapes.filter((shape) => noteIds.has(shape.elementId))
      .map((shape) => shape.bounds.y + shape.bounds.height));
    const gatewayLabelBottom = Math.max(...oneShapes.filter((shape) => shape.elementId === 'Step_G1')
      .map((shape) => (shape.label === undefined ? 0 : shape.label.y + shape.label.height)));
    expect(docLabelBottom).toBeGreaterThan(0);
    expect(noteBottom).toBeGreaterThan(0);
    expect(gatewayLabelBottom).toBeGreaterThan(0);
    expect(Math.max(docLabelBottom, noteBottom, gatewayLabelBottom)).toBeLessThan(EXPAND_AT);
    expect(EXPAND_AT).toBeLessThan(ROW_HEIGHT + DETAIL_BAND - HIGHEST_LOOP_TRACK);

    const allRefIds = new Set(twoRows.process.references.map((ref) => ref.id));
    const twoRowDocBottom = Math.max(...(twoDiagram?.shapes ?? []).filter((shape) => allRefIds.has(shape.elementId))
      .map((shape) => (shape.label === undefined ? 0 : shape.label.y + shape.label.height)));
    const rowZeroDocBottom = (diagram: BpmnDiagram | undefined) =>
      Math.max(...(diagram?.shapes ?? []).filter((shape) => rowZeroRefIds.has(shape.elementId))
        .map((shape) => (shape.label === undefined ? 0 : shape.label.y + shape.label.height)));
    const gatewayBottom = (diagram: BpmnDiagram | undefined) =>
      Math.max(...(diagram?.shapes ?? []).filter((shape) => shape.elementId === 'Step_G1')
        .map((shape) => (shape.label === undefined ? 0 : shape.label.y + shape.label.height)));
    const verticalFlowLabelY = (diagram: BpmnDiagram | undefined) =>
      diagram?.edges.find((edge) => edge.elementId === 'Flow_G1_to_T2')?.label?.y ?? Number.NaN;
    const loopBottomY = (diagram: BpmnDiagram | undefined) =>
      Math.max(...(diagram?.edges.find((edge) => edge.elementId === 'Flow_G1_to_E0')?.waypoints.map((point) => point.y) ?? [0]));
    expect(rowZeroDocBottom(twoDiagram)).toBe(rowZeroDocBottom(oneDiagram));
    expect(gatewayBottom(twoDiagram)).toBe(gatewayBottom(oneDiagram));
    expect(verticalFlowLabelY(twoDiagram)).toBe(verticalFlowLabelY(oneDiagram));
    expect(loopBottomY(twoDiagram)).toBeGreaterThan(twoRowDocBottom);
    expect(bottomOf(twoDiagram, 'Lane_L2') - bottomOf(twoDiagram, 'Lane_L1')).toBe(
      bottomOf(oneDiagram, 'Lane_L2') - bottomOf(oneDiagram, 'Lane_L1'),
    );
  });
});
