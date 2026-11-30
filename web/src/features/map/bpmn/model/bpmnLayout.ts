// bpmnLayout.ts
// The drawing of a BPMN diagram (BPMNDI), the one of the map (ADR 106): the grid and the routing of the map give the cells and the paths, each form centred in the cell of its step, the ends of each flow brought onto the edge of its form; the band of the details under each row, where the documents and the notes hang.

import type { PmapMap, PmapStep } from '../../../../shared/pmap.ts';
import { COLUMN_WIDTH, FREE_BAND, FREE_COLUMNS, GATEWAY_LABEL, ROW_HEIGHT, STEP_HEIGHT, STEP_WIDTH, streamCardTop, UNDER_STEP } from '../../model/geometry/constants.ts';
import { gridOf, mapWidth, rowTop, stepBox, type Grid, type Point, type Rect } from '../../model/geometry/grid.ts';
import type { RoutedFlow, RoutingStep, Side, StepKind } from '../../model/geometry/routing/model.ts';
import { layoutFlows } from '../../model/geometry/routing/routing.ts';
import type { UnderSide } from '../../model/geometry/routing/under.ts';
import { edgeLabelSize, estimateMeasure, gatewayLabelSize } from '../../model/textSize.ts';
import { compacted, cutsOf, dropOf, takenSpans, type CutRow, type RowGrowth } from './bpmnCompact.ts';
import type { MappedProcess } from './bpmnMapping.ts';
import type { BpmnAnnotation, BpmnDiagram, BpmnEdge, BpmnNode, BpmnNodeKind, BpmnShape } from './bpmnModel.ts';
import { placedColumns } from './bpmnPlacement.ts';

/** The band of the title of a pool, and of the name of a lane, on their left, as the modellers draw them. */
export const POOL_BAND = 30;
export const LANE_BAND = 30;

/**
 * The base band under each row when the details are drawn: holds one row of documents and notes under a step and the
 * label of a gateway (36 px at most); rows needing more document rows grow by `DATA_ROW_PITCH` each, and rows without
 * details are cut back to the height of the map (bpmnCompact.ts, F-229).
 */
export const DETAIL_BAND = 80;

/** The sizes of the forms of BPMN: a gateway, an event, a document, a store; a task takes the box of its step. */
export const GATEWAY_SIZE = 50;
export const EVENT_SIZE = 36;
export const DATA_SIZE = { width: 30, height: 38 } as const;
export const STORE_SIZE = { width: 36, height: 36 } as const;

/**
 * The name of a document or a store written under its form (BpmnShapes.tsx, R8, F-229): centred on it, 90 px wide
 * (matching bpmn-js DEFAULT_LABEL_SIZE), two lines of 12 px at most, 2 px under the form.
 */
export const DATA_NAME = { width: 90, lines: 2, top: 2, line: 12 } as const;
const DATA_NAME_HEIGHT = DATA_NAME.top + DATA_NAME.lines * DATA_NAME.line;

/** Number of document or note slots side by side on one detail row under a step (F-229). */
const SLOTS_PER_ROW = 2;

/**
 * Half-gap around the column axis (7 px -> 14 px >= 12 px between left and right names) and horizontal slot pitch
 * (104 px): outer edges sit at `axis +/- 97`, strictly inside the third inter-column aisle track (`axis +/- 98`, F-229).
 */
const DATA_HALF_GAP = 7;
const DATA_NAME_GAP = 2 * DATA_HALF_GAP;
export const DATA_SLOT = DATA_NAME.width + DATA_NAME_GAP;

/** Vertical gap from a step bottom to its first detail row, and between consecutive rows of documents (F-229). */
const DETAIL_TOP = 10;
const DATA_ROW_GAP = 12;
export const DATA_ROW_PITCH = DATA_SIZE.height + DATA_NAME_HEIGHT + DATA_ROW_GAP;

/** Size of the open pain-point note under a step: one right-hand slot beside a document, or 120 px centred alone. */
const NOTE_SIZE = { width: DATA_NAME.width, alone: 120, height: 44 } as const;

/** Minimum parallel clearance kept between an association segment and any sequence-flow segment (F-229). */
export const MIN_FLOW_CLEARANCE = 10;

/** Horizontal offset from the column axis for central lower-row data associations when no sequence flow runs near the axis. */
const CORRIDOR_OFFSET = 3;

/**
 * Outer margin corridor (`axis +/- 99`) for lower-row data associations when a sequence flow runs near the axis:
 * 2 px outside the 90 px document names (`axis +/- 97`) and 11 px inside single-flow inter-column aisles (`axis +/- 110`).
 */
const OUTER_CORRIDOR_OFFSET = DATA_HALF_GAP + DATA_NAME.width + 2;
const INTER_ROW_BEND = DATA_ROW_GAP / 2;

/** Inset from the rounded corners of a form and vertical bend offset for an off-form association. */
const NOTE_ATTACH_INSET = 10;
const NOTE_BEND_OFFSET = 4;

/** Highest `LOOP` track offset above the bottom boundary of a row (`tracks.ts`, `DETOUR` max = 26 px). */
export const HIGHEST_LOOP_TRACK = 26;

/** Lowest y inside row 0 of a detail band: a row-0 document label (166 px) or a note under a 2-line gateway label (172 px). */
const ROW_ZERO_MAX_BOTTOM = Math.max(
  FREE_BAND + STEP_HEIGHT + DETAIL_TOP + DATA_SIZE.height + DATA_NAME_HEIGHT,
  FREE_BAND + STEP_HEIGHT + streamCardTop(GATEWAY_LABEL.lines * GATEWAY_LABEL.lineHeight) + NOTE_SIZE.height,
);

/**
 * Vertical offset inside a row where extra room opens for 2+ document rows (173 px): strictly below `ROW_ZERO_MAX_BOTTOM`
 * (172 px) and strictly above the highest bottom loop track (`ROW_HEIGHT + DETAIL_BAND - HIGHEST_LOOP_TRACK = 174` px).
 */
export const EXPAND_AT = (ROW_ZERO_MAX_BOTTOM + (ROW_HEIGHT + DETAIL_BAND - HIGHEST_LOOP_TRACK)) / 2;

/** The size of the form of a node: its step box for an activity, a square for a gateway, a circle for an event. */
export function formSize(kind: BpmnNodeKind): { width: number; height: number } {
  if (kind.endsWith('Gateway')) return { width: GATEWAY_SIZE, height: GATEWAY_SIZE };
  if (kind.endsWith('Event')) return { width: EVENT_SIZE, height: EVENT_SIZE };
  return { width: STEP_WIDTH, height: STEP_HEIGHT };
}

/** The form of a node, centred in the box of its step. */
export const formIn = (box: Rect, kind: BpmnNodeKind): Rect => {
  const size = formSize(kind);
  return { x: box.x + (box.width - size.width) / 2, y: box.y + (box.height - size.height) / 2, width: size.width, height: size.height };
};

const moved = (rect: Rect, dx: number): Rect => ({ ...rect, x: rect.x + dx });

/** An end of a flow brought from the side of the box of its step onto the edge of its form, along the side it leaves by. */
function onForm(point: Point, side: Side, form: Rect): Point {
  if (side === 'left') return { x: form.x, y: point.y };
  if (side === 'right') return { x: form.x + form.width, y: point.y };
  if (side === 'top') return { x: point.x, y: form.y };
  return { x: point.x, y: form.y + form.height };
}

/** The points of a routed flow: its orthogonal line, or its loop under the line made a broken line (BPMNDI draws no curve). */
function pointsOf(flow: RoutedFlow): Point[] {
  if (flow.curve === null) return [...flow.points];
  const { start, end, low } = flow.curve;
  return [start, { x: start.x, y: low }, { x: end.x, y: low }, end];
}

/** The kind of a step for the routing, its label under it measured for a gateway. */
function routingStepOf(step: PmapStep, column: number, name: string): RoutingStep {
  const type: StepKind = step.type ?? 'task';
  const gateway = type === 'decision' || type === 'parallel' || type === 'inclusive';
  const below = gateway ? gatewayLabelSize(name, estimateMeasure) : undefined;
  return { id: step.id, laneId: step.lane, column, row: step.row ?? 0, type, ...(below === undefined ? {} : { below }) };
}

/** What is placed for one map: its grid, its routed flows, the side of what hangs under each step, its steps placed. */
interface Placed {
  readonly grid: Grid;
  readonly steps: readonly RoutingStep[];
  readonly flows: readonly RoutedFlow[];
  readonly under: ReadonlyMap<string, UnderSide>;
}

function place(mapped: MappedProcess, withDetails: boolean): Placed {
  const map: PmapMap = mapped.map;
  const steps = map.steps ?? [];
  const columns = placedColumns(map);
  const nodes = new Map(mapped.process.nodes.map((node) => [node.stepId, node]));
  const routing = steps.map((step) => routingStepOf(step, columns.get(step.id) ?? 0, nodes.get(step.id)?.name ?? step.label));
  const lanes = map.lanes.map((lane, order) => ({ id: lane.id, order }));
  const flows = (map.flows ?? []).map((flow, index) => {
    const name = mapped.process.flows[index]?.name ?? null;
    const route = flow.route === undefined ? undefined : {
      ...(flow.route.from === undefined ? {} : { source: flow.route.from }), ...(flow.route.to === undefined ? {} : { target: flow.route.to }),
      ...(flow.route.via === undefined ? {} : { via: 'lane' in flow.route.via ? { laneId: flow.route.via.lane, row: flow.route.via.row, ...(flow.route.via.edge === undefined ? {} : { edge: flow.route.via.edge }) } : flow.route.via }),
    };
    return { id: String(index), sourceId: flow.source, targetId: flow.target, label: name === null ? null : edgeLabelSize(name, 0, estimateMeasure), ...(route === undefined ? {} : { route }) };
  });
  const below = withDetails ? DETAIL_BAND : 0;
  const { flows: routed, under } = layoutFlows({ lanes, steps: routing, flows, below });
  return { grid: gridOf(lanes, routing, below), steps: routing, flows: routed, under };
}

/** The shape of a node, and the label written under a gateway or an event. */
function nodeShape(node: BpmnNode, box: Rect, step: RoutingStep, ids: (key: string) => string): BpmnShape {
  const form = formIn(box, node.kind);
  const gateway = node.kind.endsWith('Gateway');
  const event = node.kind.endsWith('Event');
  const size = gateway ? step.below : event ? gatewayLabelSize(node.name, estimateMeasure) : undefined;
  const label = size === undefined ? undefined : { x: box.x + (box.width - size.width) / 2, y: form.y + form.height + UNDER_STEP.gatewayLabel, width: size.width, height: size.height };
  return {
    id: ids(node.id), elementId: node.id, bounds: form,
    ...(node.kind === 'subProcess' ? { expanded: false } : {}), ...(node.kind === 'exclusiveGateway' ? { markerVisible: true } : {}),
    ...(label === undefined ? {} : { label }),
  };
}

/** Splits the document references of a node into rows of `slotsPerRow` slots, a note taking row 0 right (or row 0 alone when `slotsPerRow === 1`). */
function referenceRows<T>(references: readonly T[], hasNote: boolean, slotsPerRow = SLOTS_PER_ROW): T[][] {
  if (references.length === 0) return [];
  const first = slotsPerRow - (hasNote ? 1 : 0);
  const rows: T[][] = first > 0 ? [references.slice(0, first)] : [[]];
  for (let cursor = Math.max(0, first); cursor < references.length; cursor += slotsPerRow)
    rows.push(references.slice(cursor, cursor + slotsPerRow));
  return rows;
}

/** Horizontal centre and side of a document slot within its column, optionally widened on one side to open an interior corridor. */
function slotOf(axis: number, side: UnderSide, count: number, index: number, reservedRight: boolean, shift = 0): { cx: number; slotSide: UnderSide } {
  const leftShift = shift < 0 ? shift : 0;
  const rightShift = shift > 0 ? shift : 0;
  if (reservedRight) return { cx: axis - DATA_SLOT / 2 + leftShift, slotSide: 'left' };
  if (count === SLOTS_PER_ROW) return index === 0 ? { cx: axis - DATA_SLOT / 2 + leftShift, slotSide: 'left' } : { cx: axis + DATA_SLOT / 2 + rightShift, slotSide: 'right' };
  if (side === 'centre' && shift === 0) return { cx: axis, slotSide: 'centre' };
  const chosen = side === 'centre' ? (shift < 0 ? 'left' : 'right') : side;
  return chosen === 'left' ? { cx: axis - DATA_SLOT / 2 + leftShift, slotSide: 'left' } : { cx: axis + DATA_SLOT / 2 + rightShift, slotSide: 'right' };
}

/** Bounds of an open pain-point note: in the right-hand slot beside documents, or clear of a bottom flow alone. */
function noteRect(axis: number, top: number, side: UnderSide, hasDocuments: boolean, shift = 0): Rect {
  const rightShift = shift > 0 ? shift : 0;
  const leftShift = shift < 0 ? shift : 0;
  if (hasDocuments) return { x: axis + DATA_HALF_GAP + rightShift, y: top, width: NOTE_SIZE.width, height: NOTE_SIZE.height };
  if (side === 'centre' && shift === 0) return { x: axis - NOTE_SIZE.alone / 2, y: top, width: NOTE_SIZE.alone, height: NOTE_SIZE.height };
  const x = side === 'left' ? axis - DATA_HALF_GAP - NOTE_SIZE.width + leftShift : axis + DATA_HALF_GAP + rightShift;
  return { x, y: top, width: NOTE_SIZE.width, height: NOTE_SIZE.height };
}

interface Segment {
  readonly from: Point;
  readonly to: Point;
}

const segmentsOfPoints = (points: readonly Point[]): Segment[] =>
  points.slice(1).flatMap((to, index) => {
    const from = points[index];
    return from === undefined ? [] : [{ from, to }];
  });

/** Whether an orthogonal association segment runs parallel within `MIN_FLOW_CLEARANCE` of any sequence-flow segment. */
function nearSequenceFlow(segment: Segment, flowSegments: readonly Segment[]): boolean {
  const { from: a1, to: a2 } = segment;
  const vert = Math.abs(a1.x - a2.x) < 0.5;
  const horiz = Math.abs(a1.y - a2.y) < 0.5;
  for (const { from: f1, to: f2 } of flowSegments) {
    if (vert && Math.abs(f1.x - f2.x) < 0.5 && Math.abs((a1.x + a2.x) / 2 - (f1.x + f2.x) / 2) < MIN_FLOW_CLEARANCE - 0.05) {
      if (Math.min(Math.max(a1.y, a2.y), Math.max(f1.y, f2.y)) - Math.max(Math.min(a1.y, a2.y), Math.min(f1.y, f2.y)) > 0.5)
        return true;
    } else if (horiz && Math.abs(f1.y - f2.y) < 0.5 && Math.abs((a1.y + a2.y) / 2 - (f1.y + f2.y) / 2) < MIN_FLOW_CLEARANCE - 0.05) {
      if (Math.min(Math.max(a1.x, a2.x), Math.max(f1.x, f2.x)) - Math.max(Math.min(a1.x, a2.x), Math.min(f1.x, f2.x)) > 0.5)
        return true;
    }
  }
  return false;
}

const clearOfFlows = (points: readonly Point[], flowSegments: readonly Segment[]): boolean =>
  segmentsOfPoints(points).every((segment) => !nearSequenceFlow(segment, flowSegments));

/** Candidate orthogonal paths from a lower-row document to its step bottom, ordered from central corridor to outer margins. */
function lowerRowCandidates(bounds: Rect, form: Rect, axis: number, slotSide: UnderSide, shift: number): Point[][] {
  const bottomY = form.y + form.height;
  const cx = bounds.x + bounds.width / 2;
  const midY = bounds.y + bounds.height / 2;
  const bendY = bottomY + NOTE_BEND_OFFSET;
  const gapY = bounds.y - INTER_ROW_BEND;
  const leftOuterX = axis - OUTER_CORRIDOR_OFFSET + (shift < 0 ? shift : 0);
  const rightOuterX = axis + OUTER_CORRIDOR_OFFSET + (shift > 0 ? shift : 0);
  const leftAttachX = form.x + NOTE_ATTACH_INSET;
  const rightAttachX = form.x + form.width - NOTE_ATTACH_INSET;
  if (shift !== 0) {
    const corridorX = axis + Math.sign(shift) * (DATA_HALF_GAP + Math.abs(shift) - 1);
    const innerX = slotSide === 'left' ? bounds.x + bounds.width : bounds.x;
    return [
      [{ x: innerX, y: midY }, { x: corridorX, y: midY }, { x: corridorX, y: bottomY }],
      [{ x: cx, y: bounds.y }, { x: cx, y: gapY }, { x: corridorX, y: gapY }, { x: corridorX, y: bottomY }],
    ];
  }
  if (slotSide === 'centre') {
    return [
      [{ x: cx, y: bounds.y }, { x: cx, y: bottomY }],
      [{ x: cx, y: bounds.y }, { x: cx, y: gapY }, { x: leftOuterX, y: gapY }, { x: leftOuterX, y: bendY }, { x: leftAttachX, y: bendY }, { x: leftAttachX, y: bottomY }],
      [{ x: cx, y: bounds.y }, { x: cx, y: gapY }, { x: rightOuterX, y: gapY }, { x: rightOuterX, y: bendY }, { x: rightAttachX, y: bendY }, { x: rightAttachX, y: bottomY }],
    ];
  }
  const left = slotSide === 'left';
  const innerX = left ? bounds.x + bounds.width : bounds.x;
  const outerIconX = left ? bounds.x : bounds.x + bounds.width;
  const centralX = axis + (left ? -CORRIDOR_OFFSET : CORRIDOR_OFFSET);
  const [sameOuterX, sameAttachX] = left ? [leftOuterX, leftAttachX] : [rightOuterX, rightAttachX];
  const [oppOuterX, oppAttachX] = left ? [rightOuterX, rightAttachX] : [leftOuterX, leftAttachX];
  return [
    [{ x: innerX, y: midY }, { x: centralX, y: midY }, { x: centralX, y: bottomY }],
    [{ x: outerIconX, y: midY }, { x: sameOuterX, y: midY }, { x: sameOuterX, y: bendY }, { x: sameAttachX, y: bendY }, { x: sameAttachX, y: bottomY }],
    [{ x: cx, y: bounds.y }, { x: cx, y: gapY }, { x: oppOuterX, y: gapY }, { x: oppOuterX, y: bendY }, { x: oppAttachX, y: bendY }, { x: oppAttachX, y: bottomY }],
  ];
}

/**
 * Orthogonal waypoints of a data association: straight up for row 0, or the first lower-row corridor (`axis +/- 3` when
 * no sequence flow uses the axis, else the outer column margin `axis +/- 99`) keeping at least 10 px from sequence flows.
 */
function dataWaypoints(bounds: Rect, form: Rect, axis: number, rowIndex: number, slotSide: UnderSide, input: boolean,
  shift: number, singleColumn: boolean, flowSegments: readonly Segment[]): Point[] {
  const bottomY = form.y + form.height;
  const cx = bounds.x + bounds.width / 2;
  let fromDoc: Point[];
  if (rowIndex === 0) {
    fromDoc = [{ x: cx, y: bounds.y }, { x: cx, y: bottomY }];
  } else if (singleColumn) {
    const midY = bounds.y + bounds.height / 2;
    const gapY = bounds.y - INTER_ROW_BEND;
    const cxSingle = bounds.x + bounds.width / 2;
    const innerX = bounds.x + bounds.width;
    const candidates = [45, 35, 55, 25, 65].flatMap((dx) => [
      [{ x: innerX, y: midY }, { x: axis + dx, y: midY }, { x: axis + dx, y: bottomY }],
      [{ x: cxSingle, y: bounds.y }, { x: cxSingle, y: gapY }, { x: axis + dx, y: gapY }, { x: axis + dx, y: bottomY }],
    ]);
    fromDoc = candidates.find((candidate) => clearOfFlows(candidate, flowSegments)) ?? candidates[0] ?? [];
  } else {
    const candidates = lowerRowCandidates(bounds, form, axis, slotSide, shift);
    fromDoc = candidates.find((candidate) => clearOfFlows(candidate, flowSegments)) ?? candidates[0] ?? [];
  }
  return input ? fromDoc : [...fromDoc].reverse();
}

/** Association edge from a note to the bottom edge of its node form. */
function noteAssociation(note: BpmnAnnotation, bounds: Rect, form: Rect, ids: (key: string) => string): BpmnEdge {
  const bottomY = form.y + form.height;
  const noteX = bounds.x + bounds.width / 2;
  const attachX = Math.min(form.x + form.width - NOTE_ATTACH_INSET, Math.max(form.x + NOTE_ATTACH_INSET, noteX));
  const bendY = bottomY + NOTE_BEND_OFFSET;
  const waypoints: Point[] = attachX === noteX
    ? [{ x: noteX, y: bounds.y }, { x: noteX, y: bottomY }]
    : [{ x: noteX, y: bounds.y }, { x: noteX, y: bendY }, { x: attachX, y: bendY }, { x: attachX, y: bottomY }];
  return { id: ids(note.associationId), elementId: note.associationId, waypoints };
}

interface NodeDetails {
  readonly shapes: BpmnShape[];
  readonly edges: BpmnEdge[];
}

function buildNodeDetails(mapped: MappedProcess, node: BpmnNode, box: Rect, step: RoutingStep, side: UnderSide,
  shift: number, singleColumn: boolean, flowSegments: readonly Segment[]): { shapes: Omit<BpmnShape, 'id'>[]; edges: Omit<BpmnEdge, 'id'>[] } {
  const note = mapped.process.annotations.find((annotation) => annotation.nodeId === node.id);
  const references = mapped.process.references.filter((reference) => reference.nodeId === node.id);
  if (note === undefined && references.length === 0) return { shapes: [], edges: [] };
  const top = box.y + STEP_HEIGHT + Math.max(DETAIL_TOP, streamCardTop(step.below === undefined ? null : step.below.height));
  const axis = box.x + STEP_WIDTH / 2;
  const form = formIn(box, node.kind);
  const shapes: Omit<BpmnShape, 'id'>[] = [];
  const edges: Omit<BpmnEdge, 'id'>[] = [];
  const rows = referenceRows(references, note !== undefined, singleColumn ? 1 : SLOTS_PER_ROW);
  rows.forEach((row, rowIndex) => {
    row.forEach((reference, colIndex) => {
      const { cx, slotSide } = singleColumn
        ? { cx: axis - DATA_SLOT / 2, slotSide: 'left' as const }
        : slotOf(axis, side, row.length, colIndex, rowIndex === 0 && note !== undefined, shift);
      const size = reference.store ? STORE_SIZE : DATA_SIZE;
      // Align icon bottoms on the row so document and store names sit on the same baseline.
      const y = top + rowIndex * DATA_ROW_PITCH + (DATA_SIZE.height - size.height);
      const bounds: Rect = { x: cx - size.width / 2, y, width: size.width, height: size.height };
      const label: Rect = { x: cx - DATA_NAME.width / 2, y: bounds.y + bounds.height + DATA_NAME.top, width: DATA_NAME.width, height: DATA_NAME.lines * DATA_NAME.line };
      shapes.push({ elementId: reference.id, bounds, label });
      const link = [...node.inputs, ...node.outputs].find((candidate) => candidate.referenceId === reference.id);
      if (link !== undefined) {
        edges.push({ elementId: link.id, waypoints: dataWaypoints(bounds, form, axis, rowIndex, slotSide, node.inputs.includes(link), shift, singleColumn, flowSegments) });
      }
    });
  });
  if (note !== undefined) {
    const bounds = singleColumn
      ? { x: axis - DATA_HALF_GAP - NOTE_SIZE.width, y: top, width: NOTE_SIZE.width, height: NOTE_SIZE.height }
      : noteRect(axis, top, side, references.length > 0, shift);
    const assoc = noteAssociation(note, bounds, form, (key) => key);
    shapes.push({ elementId: note.id, bounds });
    edges.push({ elementId: assoc.elementId, waypoints: assoc.waypoints });
  }
  return { shapes, edges };
}

function validShiftedDetails(candidate: { shapes: Omit<BpmnShape, 'id'>[]; edges: Omit<BpmnEdge, 'id'>[] },
  node: BpmnNode, flowSegments: readonly Segment[], minX: number, maxX: number): boolean {
  if (!candidate.edges.every((edge) => clearOfFlows(edge.waypoints, flowSegments))) return false;
  const boxes = candidate.shapes.map((shape) => shape.label ?? shape.bounds);
  if (boxes.some((rect) => rect.x < minX - 0.5 || rect.x + rect.width > maxX + 0.5)) return false;
  const linkOwner = new Map([...node.inputs, ...node.outputs].map((link) => [link.id, link.referenceId]));
  const obstacles = candidate.shapes.flatMap((shape) => [
    { id: shape.elementId, rect: shape.bounds }, ...(shape.label === undefined ? [] : [{ id: shape.elementId, rect: shape.label }]),
  ]);
  for (const edge of candidate.edges) {
    const owner = linkOwner.get(edge.elementId);
    if (owner === undefined) continue;
    for (const { from, to } of segmentsOfPoints(edge.waypoints)) {
      const [x1, x2, y1, y2] = [Math.min(from.x, to.x), Math.max(from.x, to.x), Math.min(from.y, to.y), Math.max(from.y, to.y)];
      if (obstacles.some((obs) => obs.id !== owner && x1 < obs.rect.x + obs.rect.width - 0.5 && x2 > obs.rect.x + 0.5 && y1 < obs.rect.y + obs.rect.height - 0.5 && y2 > obs.rect.y + 0.5))
        return false;
    }
  }
  return !flowSegments.some(({ from, to }) => {
    const [x1, x2, y1, y2] = [Math.min(from.x, to.x), Math.max(from.x, to.x), Math.min(from.y, to.y), Math.max(from.y, to.y)];
    return boxes.some((rect) => x1 < rect.x + rect.width - 0.5 && x2 > rect.x + 0.5 && y1 < rect.y + rect.height - 0.5 && y2 > rect.y + 0.5);
  });
}

function chooseNodeDetails(mapped: MappedProcess, node: BpmnNode, box: Rect, step: RoutingStep, side: UnderSide,
  flowSegments: readonly Segment[], minX: number, maxX: number, allowSingleColumn: boolean): { shapes: Omit<BpmnShape, 'id'>[]; edges: Omit<BpmnEdge, 'id'>[]; single: boolean } {
  const initial = buildNodeDetails(mapped, node, box, step, side, 0, false, flowSegments);
  if (initial.edges.every((edge) => clearOfFlows(edge.waypoints, flowSegments)))
    return { ...initial, single: false };
  for (const shift of [4, -4, 10, -10, 16, -16]) {
    const candidate = buildNodeDetails(mapped, node, box, step, side, shift, false, flowSegments);
    if (validShiftedDetails(candidate, node, flowSegments, minX, maxX))
      return { ...candidate, single: false };
  }
  if (allowSingleColumn) {
    const single = buildNodeDetails(mapped, node, box, step, side, 0, true, flowSegments);
    if (validShiftedDetails(single, node, flowSegments, minX, maxX))
      return { ...single, single: true };
  }
  return { ...initial, single: false };
}

/** Every document and note of one node, widening one column slot only when axis and both outer margins carry flows (F-229). */
function detailsOf(mapped: MappedProcess, node: BpmnNode, box: Rect, step: RoutingStep, side: UnderSide,
  flowSegments: readonly Segment[], minX: number, maxX: number, singleColumn: boolean, ids: (key: string) => string): NodeDetails {
  const chosen = singleColumn
    ? buildNodeDetails(mapped, node, box, step, side, 0, true, flowSegments)
    : chooseNodeDetails(mapped, node, box, step, side, flowSegments, minX, maxX, true);
  return {
    shapes: chosen.shapes.map((shape) => ({ id: ids(shape.elementId), ...shape })),
    edges: chosen.edges.map((edge) => ({ id: ids(edge.elementId), ...edge })),
  };
}

/** Shifts a non-frame rectangle vertically by the growth at its midpoint without stretching its height. */
const droppedRect = (rect: Rect, drop: (y: number) => number): Rect => {
  const mid = rect.y + rect.height / 2;
  return { ...rect, y: rect.y + (drop(mid) - mid) };
};

/** The edge of a sequence flow: the path of the map, its ends on the edges of the forms, its label where the map writes it. */
function flowEdge(mapped: MappedProcess, flow: RoutedFlow, boxes: ReadonlyMap<string, Rect>, kinds: ReadonlyMap<string, BpmnNodeKind>,
  offset: number, drop: (y: number) => number, ids: (key: string) => string): BpmnEdge | null {
  const element = mapped.process.flows[Number(flow.id)];
  const [source, target] = [boxes.get(flow.sourceId), boxes.get(flow.targetId)];
  if (element === undefined || source === undefined || target === undefined) return null;
  const points = pointsOf(flow).map((point) => ({ x: point.x + offset, y: drop(point.y) }));
  const first = points[0];
  const last = points.at(-1);
  if (first === undefined || last === undefined || points.length < 2) return null;
  points[0] = onForm(first, flow.sourceSide, formIn(source, kinds.get(flow.sourceId) ?? 'manualTask'));
  points[points.length - 1] = onForm(last, flow.targetSide, formIn(target, kinds.get(flow.targetId) ?? 'manualTask'));
  const label = flow.label === null ? undefined : droppedRect(moved(flow.label, offset), drop);
  return { id: ids(element.id), elementId: element.id, waypoints: points, ...(label === undefined ? {} : { label }) };
}

/** Finds the rare nodes where three-track axis flows and both multi-track aisles simultaneously require single-column stacking. */
function singleColumnNodesOf(mapped: MappedProcess, placed: Placed, steps: ReadonlyMap<string, RoutingStep>,
  offset: number, maxX: number, initialDrop: (y: number) => number, withDetails: boolean): Set<string> {
  const single = new Set<string>();
  if (!withDetails) return single;
  const boxes = new Map<string, Rect>();
  const kinds = new Map<string, BpmnNodeKind>();
  for (const node of mapped.process.nodes) {
    const step = steps.get(node.stepId);
    if (step === undefined) continue;
    const raw = moved(stepBox(placed.grid, step), offset);
    boxes.set(node.stepId, { ...raw, y: initialDrop(raw.y) });
    kinds.set(node.stepId, node.kind);
  }
  const flowSegments = placed.flows.flatMap((flow) => {
    const edge = flowEdge(mapped, flow, boxes, kinds, offset, initialDrop, (key) => key);
    return edge === null ? [] : segmentsOfPoints(edge.waypoints);
  });
  for (const node of mapped.process.nodes) {
    const [step, box] = [steps.get(node.stepId), boxes.get(node.stepId)];
    if (step === undefined || box === undefined) continue;
    if (chooseNodeDetails(mapped, node, box, step, placed.under.get(step.id) ?? 'centre', flowSegments, offset, maxX, true).single)
      single.add(node.id);
  }
  return single;
}

/** Extra vertical space needed by each grid row that holds two or more rows of documents (F-229). */
function rowGrowths(mapped: MappedProcess, grid: Grid, steps: ReadonlyMap<string, RoutingStep>,
  singleColumnNodes: ReadonlySet<string>, withDetails: boolean): RowGrowth[] {
  if (!withDetails) return [];
  const needed = new Map<string, number>();
  for (const node of mapped.process.nodes) {
    const step = steps.get(node.stepId);
    if (step === undefined) continue;
    const refs = mapped.process.references.filter((reference) => reference.nodeId === node.id);
    const hasNote = mapped.process.annotations.some((annotation) => annotation.nodeId === node.id);
    const key = `${step.laneId}:${String(step.row)}`;
    const slots = singleColumnNodes.has(node.id) ? 1 : SLOTS_PER_ROW;
    needed.set(key, Math.max(needed.get(key) ?? 0, referenceRows(refs, hasNote, slots).length));
  }
  const growths: RowGrowth[] = [];
  for (const lane of grid.lanes) {
    const count = grid.rows.get(lane) ?? 1;
    for (let row = 0; row < count; row++) {
      const rows = needed.get(`${lane}:${String(row)}`) ?? 0;
      if (rows > 1) growths.push({ at: rowTop(grid, lane, row) + EXPAND_AT, by: (rows - 1) * DATA_ROW_PITCH });
    }
  }
  return growths;
}

/**
 * The drawing of one map on a plane: the frame of its pool (on the root map only) and of its lanes, a shape per node, an
 * edge per flow, the documents and the notes in the band of the details; `offset` is the x of the column 0 minus 30.
 */
export function diagramOf(mapped: MappedProcess, plane: { id: string; planeId: string; elementId: string; name: string; poolId: string | null },
  withDetails: boolean, ids: (key: string) => string): BpmnDiagram {
  const placed = place(mapped, withDetails);
  const offset = (plane.poolId === null ? 0 : POOL_BAND) + LANE_BAND;
  const steps = new Map(placed.steps.map((step) => [step.id, step]));
  const width = contentWidth(placed.steps) + LANE_BAND;
  const laneX = plane.poolId === null ? 0 : POOL_BAND;
  const maxX = laneX + width;
  let drop = dropOf(rowGrowths(mapped, placed.grid, steps, new Set(), withDetails));
  const singleNodes = singleColumnNodesOf(mapped, placed, steps, offset, maxX, drop, withDetails);
  if (singleNodes.size > 0) drop = dropOf(rowGrowths(mapped, placed.grid, steps, singleNodes, withDetails));
  const shapes: BpmnShape[] = [];
  if (plane.poolId !== null) shapes.push({ id: ids(plane.poolId), elementId: plane.poolId, bounds: { x: 0, y: 0, width: width + POOL_BAND, height: drop(placed.grid.height) }, horizontal: true });
  for (const lane of mapped.process.lanes) {
    const origTop = rowTop(placed.grid, lane.laneKey, 0);
    const origBottom = origTop + (placed.grid.rows.get(lane.laneKey) ?? 1) * placed.grid.rowHeight;
    const y = drop(origTop);
    shapes.push({ id: ids(lane.id), elementId: lane.id, bounds: { x: laneX, y, width, height: drop(origBottom) - y }, horizontal: true });
  }
  const boxes = new Map<string, Rect>();
  const kinds = new Map<string, BpmnNodeKind>();
  for (const node of mapped.process.nodes) {
    const step = steps.get(node.stepId);
    if (step === undefined) continue;
    const raw = moved(stepBox(placed.grid, step), offset);
    const box: Rect = { ...raw, y: drop(raw.y) };
    boxes.set(node.stepId, box);
    kinds.set(node.stepId, node.kind);
    shapes.push(nodeShape(node, box, step, ids));
  }
  const edges: BpmnEdge[] = [];
  for (const flow of placed.flows) {
    const edge = flowEdge(mapped, flow, boxes, kinds, offset, drop, ids);
    if (edge !== null) edges.unshift(edge);
  }
  if (withDetails) {
    const flowSegments = edges.flatMap((edge) => segmentsOfPoints(edge.waypoints));
    for (const node of mapped.process.nodes) {
      const [step, box] = [steps.get(node.stepId), boxes.get(node.stepId)];
      if (step === undefined || box === undefined) continue;
      const details = detailsOf(mapped, node, box, step, placed.under.get(step.id) ?? 'centre', flowSegments, offset, maxX, singleNodes.has(node.id), ids);
      shapes.push(...details.shapes);
      edges.push(...details.edges);
    }
  }
  const frames = new Set([...(plane.poolId === null ? [] : [plane.poolId]), ...mapped.process.lanes.map((lane) => lane.id)]);
  return lowRows({ id: plane.id, planeId: plane.planeId, elementId: plane.elementId, name: plane.name, shapes, edges }, placed.grid, drop, frames);
}

/** The rows as the cuts take them: from under the steps of each row down to its bottom, its band at most. */
function cutRows(grid: Grid, drop: (y: number) => number): CutRow[] {
  return grid.lanes.flatMap((lane) => Array.from({ length: grid.rows.get(lane) ?? 1 }, (_, row) => {
    const origTop = rowTop(grid, lane, row);
    const top = drop(origTop);
    return { span: { top: top + FREE_BAND + STEP_HEIGHT, bottom: drop(origTop + grid.rowHeight) }, most: grid.below };
  }));
}

/** The drawing with each row as low as what it holds: the band of the details cut where nothing is drawn (bpmnCompact.ts). */
function lowRows(diagram: BpmnDiagram, grid: Grid, drop: (y: number) => number, frames: ReadonlySet<string>): BpmnDiagram {
  const rects = diagram.shapes.filter((shape) => !frames.has(shape.elementId)).flatMap((shape) => [
    shape.bounds, ...(shape.label === undefined ? [] : [shape.label]),
  ]);
  return compacted(diagram, cutsOf(cutRows(grid, drop), takenSpans(rects, diagram.edges)));
}

/** The width of the steps of a map and of the aisle after its last column, without the free columns the editor offers. */
function contentWidth(steps: readonly RoutingStep[]): number {
  return mapWidth(steps) - FREE_COLUMNS * COLUMN_WIDTH;
}
