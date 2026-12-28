// bpmnNotes.ts
// The notes of the workshop in the BPMN diagram (lot 13, 13.28): the text annotations of a map, of its steps and of its flows, and their drawing once the rest is laid out: a room opened above the steps of a row that has notes, which only vertical flows cross, each note beside those, hung on its step or its flow by a line; the notes of the map at the top of its first lane. Nothing already drawn moves sideways, and a map without a note keeps its drawing.

import type { PmapMap, PmapNote } from '../../../../shared/pmap.ts';
import { AISLE, FREE_BAND, STEP_HEIGHT, STEP_WIDTH } from '../../model/geometry/constants.ts';
import type { Point, Rect } from '../../model/geometry/grid.ts';
import { estimateMeasure, wrapLines } from '../../model/textSize.ts';
import type { BpmnIds } from './bpmnIds.ts';
import { LANE_BAND, MIN_FLOW_CLEARANCE } from './bpmnLayout.ts';
import type { BpmnDiagram, BpmnEdge, BpmnNode, BpmnNote, BpmnProcess, BpmnShape } from './bpmnModel.ts';

/** The font of a note, the height of a line, the lines drawn at most (the file has the whole text) and the room around them. */
export const NOTE_TEXT = { size: 11, weight: 400, line: 14, lines: 10, left: 6, right: 4, top: 5 } as const;

/** The widest a note is drawn, and the narrowest it is given a place for. */
const NOTE_WIDTH = 150;
const LEAST_WIDTH = 48;
/** The room between two notes, and at the top and the bottom of a room. */
const NOTE_GAP = 8;
/** What a line of a note keeps from the parallel segments of a flow, and a label from what passes beside it. */
const CLEAR = MIN_FLOW_CLEARANCE;
const LABEL_CLEAR = 3;
/** From the line of a note to the note, from a form up to the bend of a line, and between two lines beside each other. */
const LINE_GAP = 6;
const LINE_PITCH = 4;
const BEND = 4;
/** The heights under a form a line is tried at to reach a flow that leaves it downwards, the best first. */
const UNDER_FORM: readonly number[] = [5, 4, 3, ...Array.from({ length: STEP_HEIGHT / 2 + FREE_BAND }, (_, index) => index + 6), 2];
/** Half of the width a step has for its notes: its column, less the tracks of the aisles beside it. */
const HALF = STEP_WIDTH / 2 + AISLE - 13;
/** How far from the axis of its step a line may go to its flow: the tracks of the aisles beside its column. */
const REACH = HALF + 2 * CLEAR;

/** The lines a note is written on in a width, its own line ends kept, an empty line left out. */
export const noteLinesIn = (text: string, width: number): string[] =>
  text.split('\n').flatMap((part) => wrapLines(part, width - NOTE_TEXT.left - NOTE_TEXT.right, estimateMeasure, NOTE_TEXT));

/** The width a note takes of the one it may have: that of its longest line, with a little to spare for a font wider than the estimate. */
const widthOf = (text: string, width: number): number =>
  Math.min(width, Math.ceil(Math.max(...noteLinesIn(text, width).map((line) => estimateMeasure(line, NOTE_TEXT))) * 1.15) + NOTE_TEXT.left + NOTE_TEXT.right);

const heightOf = (text: string, width: number): number => Math.min(NOTE_TEXT.lines, Math.max(1, noteLinesIn(text, width).length)) * NOTE_TEXT.line + 2 * NOTE_TEXT.top;

/** The notes of a map as text annotations: its own, those of its steps, those of its flows; a blank one is none. */
export function notesOf(map: PmapMap, key: string, nodeIds: ReadonlyMap<string, string>, flowIds: readonly string[], ids: BpmnIds): BpmnNote[] {
  const made = (notes: readonly PmapNote[] | undefined, name: string, elementId: string | null, stepId: string | null): BpmnNote[] =>
    (notes ?? []).filter((note) => note.text.trim() !== '').map((note) => ({
      id: ids.next('Note', name), text: note.text, stepId,
      link: elementId === null ? null : { associationId: ids.next('Association', `Note_${name}`), elementId },
    }));
  return [
    ...made(map.notes, key, null, null),
    ...(map.steps ?? []).flatMap((step) => made(step.notes, step.id, nodeIds.get(step.id) ?? null, step.id)),
    ...(map.flows ?? []).flatMap((flow, index) => made(flow.notes, `${flow.source}_to_${flow.target}`, flowIds[index] ?? null, flow.source)),
  ];
}

interface Segment {
  readonly from: Point;
  readonly to: Point;
}

/** A span of a line, of heights or of widths. */
interface Range {
  readonly from: number;
  readonly to: number;
}

const segmentsOf = (points: readonly Point[]): Segment[] => points.slice(1).flatMap((to, index) => {
  const from = points[index];
  return from === undefined ? [] : [{ from, to }];
});
const isVertical = ({ from, to }: Segment): boolean => Math.abs(from.x - to.x) < 0.5;
const crosses = (segment: Segment, y: number): boolean => Math.min(segment.from.y, segment.to.y) < y - 0.5 && Math.max(segment.from.y, segment.to.y) > y + 0.5;

/** The spans of a width left free by what is taken in it. */
function freeOf(area: Range, taken: readonly Range[]): Range[] {
  const free: Range[] = [];
  let from = area.from;
  for (const block of [...taken].sort((a, b) => a.from - b.from)) {
    if (block.from > from) free.push({ from, to: Math.min(block.from, area.to) });
    from = Math.max(from, block.to);
  }
  if (area.to > from) free.push({ from, to: area.to });
  return free.filter((span) => span.to > span.from);
}

/** A place across the page for some notes: the note, the height its line is at beside it, its line from the bottom of the room on, or a line straight to a flow that crosses the room. */
interface Place {
  readonly x: number;
  readonly width: number;
  /** The abscissa of the line that goes down along the notes; the one of the flow reached straight when `across`. */
  readonly lineX: number;
  readonly across: boolean;
  /** The points of the line under the room, from the room down to what the note is on, as the drawing was before the room. */
  readonly tail: readonly Point[];
}

/** A label drawn, with what it is of. */
interface Label {
  readonly owner: string;
  readonly rect: Rect;
}

/** The drawing before the rooms are opened: what the places are chosen against. */
class Ground {
  constructor(readonly edges: ReadonlyMap<string, BpmnEdge>, private readonly body: Range, private readonly segments: readonly Segment[], private readonly labels: readonly Label[]) {}

  static of(diagram: BpmnDiagram, body: Range): Ground {
    const labels = [...diagram.edges, ...diagram.shapes].flatMap((item) => (item.label === undefined ? [] : [{ owner: item.elementId, rect: item.label }]));
    return new Ground(new Map(diagram.edges.map((edge) => [edge.elementId, edge])), body, diagram.edges.flatMap((edge) => segmentsOf(edge.waypoints)), labels);
  }

  /** What stands near the column of a step, all that its notes and their lines can meet. */
  near(axis: number): Ground {
    const [from, to] = [axis - REACH - CLEAR, axis + REACH + CLEAR];
    return new Ground(this.edges, this.body, this.segments.filter((segment) => Math.max(segment.from.x, segment.to.x) >= from && Math.min(segment.from.x, segment.to.x) <= to),
      this.labels.filter(({ rect }) => rect.x + rect.width >= from && rect.x <= to));
  }

  /** The widths free in a room opened at a height, around the axis of a step: beside the flows that cross it, the labels that stand over it and the lines of notes already placed there. */
  free(axis: number, at: number, used: readonly number[]): Range[] {
    const area = { from: Math.max(this.body.from + 2, axis - HALF), to: Math.min(this.body.to - 2, axis + HALF) };
    const flows = this.segments.filter((segment) => isVertical(segment) && crosses(segment, at)).map(({ from }) => ({ from: from.x - CLEAR, to: from.x + CLEAR }));
    const labels = this.labels.filter(({ rect }) => rect.y < at && rect.y + rect.height > at).map(({ rect }) => ({ from: rect.x - LABEL_CLEAR, to: rect.x + rect.width + LABEL_CLEAR }));
    return freeOf(area, [...flows, ...labels, ...used.map((x) => ({ from: x - LINE_PITCH, to: x + LINE_PITCH }))]);
  }

  /** Whether a line passes clear: no flow beside it closer than what is kept, no label under it but the one of its own flow. */
  clear(points: readonly Point[], own: string | null = null): boolean {
    return segmentsOf(points).every((line) => {
      const vertical = isVertical(line);
      const along = (segment: Segment): Range => (vertical ? { from: Math.min(segment.from.y, segment.to.y), to: Math.max(segment.from.y, segment.to.y) } : { from: Math.min(segment.from.x, segment.to.x), to: Math.max(segment.from.x, segment.to.x) });
      const span = along(line);
      const place = vertical ? line.from.x : line.from.y;
      const beside = this.segments.some((segment) => {
        if (vertical !== isVertical(segment)) return false;
        const other = along(segment);
        return Math.abs((vertical ? segment.from.x : segment.from.y) - place) < CLEAR && Math.min(span.to, other.to) - Math.max(span.from, other.from) > 0.5;
      });
      return !beside && !this.labels.some(({ owner, rect }) => {
        if (owner === own) return false;
        const [low, high, across, thick] = vertical ? [rect.y, rect.y + rect.height, rect.x, rect.width] : [rect.x, rect.x + rect.width, rect.y, rect.height];
        return place > across - LABEL_CLEAR && place < across + thick + LABEL_CLEAR && Math.min(span.to, high) - Math.max(span.from, low) > 0.5;
      });
    });
  }
}

/** The height of the edge of a form over an abscissa: a slope for a gateway, an arc for an event, its top for a task. */
function topAt(kind: BpmnNode['kind'], form: Rect, x: number): number {
  const off = Math.abs(x - form.x - form.width / 2);
  if (kind.endsWith('Gateway')) return form.y + off;
  if (kind.endsWith('Event')) return form.y + form.height / 2 - Math.sqrt(Math.max(0, (form.width / 2) ** 2 - off ** 2));
  return form.y;
}

/** The abscissas of a span tried for a line, from its start on. */
const triedIn = (span: Range, pitch = 2): number[] => Array.from({ length: Math.max(0, Math.floor((span.to - span.from) / pitch) + 1) }, (_, index) => span.from + index * pitch);

/** What a node of a row is: its form, its kind, the axis of its column and the height its room opens at. */
interface Anchor {
  readonly node: BpmnNode;
  readonly form: Rect;
  readonly axis: number;
  readonly at: number;
}

/** The place of the notes of a step: the widest beside the flows, its line down to the form, straight where it can; clear of the flows where there is such a place. */
function stepPlace(ground: Ground, { node, form, axis, at }: Anchor, used: readonly number[]): Place {
  const inset = Math.min(CLEAR, form.width / 2 - CLEAR - 1);
  const attached = (x: number) => Math.min(form.x + form.width - inset, Math.max(form.x + inset, x));
  const tailOf = (x: number): Point[] => {
    const end = attached(x);
    const top = { x: end, y: topAt(node.kind, form, end) };
    return end === x ? [{ x, y: at }, top] : [{ x, y: at }, { x, y: form.y - BEND }, { x: end, y: form.y - BEND }, top];
  };
  let best: { readonly place: Place; readonly score: number } | null = null;
  for (const span of ground.free(axis, at, used)) {
    for (const x of triedIn(span)) {
      const width = Math.min(NOTE_WIDTH, span.to - x - LINE_GAP);
      if (width < LEAST_WIDTH) break;
      // On either side of the axis of a form narrower than its column, its line may be brought to the other side of a flow.
      const tails = attached(x) === x ? [tailOf(x)] : [tailOf(x), ...[form.x + inset, form.x + form.width - inset].map((end): Point[] => [{ x, y: at }, { x, y: form.y - BEND }, { x: end, y: form.y - BEND }, { x: end, y: topAt(node.kind, form, end) }])];
      const tail = tails.find((points) => ground.clear(points));
      const score = width - (tail === undefined ? UNCLEAR : tail.length > 2 ? 20 : 0);
      if (best === null || score > best.score) best = { place: { x: x + LINE_GAP, width, lineX: x, across: false, tail: tail ?? tailOf(x) }, score };
    }
  }
  const from = axis - HALF;
  return best?.place ?? { x: from + LINE_GAP, width: LEAST_WIDTH, lineX: from, across: false, tail: tailOf(from) };
}

/** What a line is kept from standing over the form of its step rather than beside it, and more from going round over that form. */
const INNER = 200;
const ROUND = 400;
/** What a line that runs close beside a flow or over a label is kept from, before any of these. */
const UNCLEAR = 1000;

/** The abscissas a line may go down at to its flow, beside the step first, on the right then on the left; the lines already there kept apart. */
const sidesOf = (axis: number, used: readonly number[]): readonly { readonly right: boolean; readonly x: number }[] =>
  ([1, -1] as const).flatMap((sign) => triedIn({ from: CLEAR, to: HALF }, 1).reverse().map((off) => ({ right: sign === 1, x: axis + sign * off })))
    .filter(({ x }) => used.every((other) => Math.abs(other - x) >= LINE_PITCH));

/** The tails that bring a line at an abscissa onto a flow, none over the form: onto a horizontal segment it meets under the room, else across to a vertical one below the form. */
function flowTails(edge: BpmnEdge, { form, axis, at }: Anchor, x: number): Point[][] {
  const beside = Math.abs(x - axis) > STEP_WIDTH / 2 + 1;
  // Within the row of the step: a line never goes down into the room of the next row, nor through the rows below, to meet its flow there.
  const under = form.y + form.height / 2 + STEP_HEIGHT / 2 + FREE_BAND;
  return segmentsOf(edge.waypoints).flatMap((segment): Point[][] => {
    if (!beside && (isVertical(segment) || segment.from.y > form.y)) return [];
    if (isVertical(segment)) {
      if (Math.abs(segment.from.x - axis) > REACH) return [];
      const [low, high] = [Math.min(segment.from.y, segment.to.y), Math.max(segment.from.y, segment.to.y)];
      return UNDER_FORM.map((down) => form.y + form.height + down).filter((y) => y > low && y < high && y <= under).map((y) => [{ x, y: at }, { x, y }, { x: segment.from.x, y }]);
    }
    const [left, right] = [Math.min(segment.from.x, segment.to.x), Math.max(segment.from.x, segment.to.x)];
    if (x < left || x > right || segment.from.y <= at || segment.from.y > under) return [];
    const own = edge.label !== undefined && x > edge.label.x && x < edge.label.x + edge.label.width && edge.label.y > at && edge.label.y < segment.from.y ? edge.label : undefined;
    return [[{ x, y: at }, { x, y: own?.y ?? segment.from.y }]];
  });
}

/** The places of the notes of a flow whose line cannot go down beside them: from a free width it goes over the form of the step to either side, then down onto the flow. */
function roundPlaces(edge: BpmnEdge, anchor: Anchor, free: readonly Range[]): Place[] {
  const { form, axis, at } = anchor;
  const downs = ([1, -1] as const).flatMap((sign) => triedIn({ from: STEP_WIDTH / 2 + 2, to: HALF }, 1).map((off) => axis + sign * off));
  return free.filter((span) => span.to - span.from >= LEAST_WIDTH + LINE_GAP).flatMap((span) => {
    const width = Math.min(NOTE_WIDTH, span.to - span.from - LINE_GAP);
    return downs.flatMap((down) => flowTails(edge, anchor, down).flatMap(([, ...end]) => [BEND, BEND + 3, BEND + 6].map((over): Place => ({
      x: span.from + LINE_GAP, width, lineX: span.from, across: false, tail: [{ x: span.from, y: at }, { x: span.from, y: form.y - over }, { x: down, y: form.y - over }, ...end],
    }))));
  });
}

/** The place of the notes of a flow over the step it leaves: beside the flow when it crosses the room, else a line down along the step onto the flow, or over its form. */
function flowPlace(ground: Ground, edge: BpmnEdge, anchor: Anchor, used: readonly number[]): Place {
  const { axis, at } = anchor;
  const free = ground.free(axis, at, used);
  const widest = [...free].sort((a, b) => b.to - b.from - (a.to - a.from))[0] ?? { from: axis - HALF, to: axis + HALF };
  const through = segmentsOf(edge.waypoints).find((segment) => isVertical(segment) && crosses(segment, at) && Math.abs(segment.from.x - axis) <= REACH);
  if (through !== undefined) {
    const beside = free.filter((span) => span.to - span.from >= LEAST_WIDTH && (Math.abs(span.from - through.from.x - CLEAR) < 0.5 || Math.abs(through.from.x - CLEAR - span.to) < 0.5));
    const span = [...beside].sort((a, b) => b.to - b.from - (a.to - a.from))[0] ?? widest;
    const width = Math.min(NOTE_WIDTH, span.to - span.from);
    return { x: span.from >= through.from.x ? span.from : span.to - width, width, lineX: through.from.x, across: true, tail: [] };
  }
  const straight = sidesOf(axis, used).flatMap(({ right, x }): Place[] => {
    const span = free.find((each) => x >= each.from && x <= each.to);
    if (span === undefined) return [];
    const width = Math.min(NOTE_WIDTH, (right ? x - span.from : span.to - x) - LINE_GAP);
    return width < LEAST_WIDTH ? [] : flowTails(edge, anchor, x).map((tail) => ({ x: right ? x - LINE_GAP - width : x + LINE_GAP, width, lineX: x, across: false, tail }));
  });
  const weighed = (places: readonly Place[], cost: (place: Place) => number) => places.map((place) => (
    { place, score: place.width - (ground.clear(place.tail, edge.elementId) ? 0 : UNCLEAR) - place.tail.length * 10 - cost(place) }));
  const best = (places: readonly { readonly place: Place; readonly score: number }[]) => places.reduce<typeof places[number] | null>((kept, each) => (kept === null || each.score > kept.score ? each : kept), null);
  const down = best(weighed(straight, ({ lineX }) => (Math.abs(lineX - axis) > STEP_WIDTH / 2 ? 0 : INNER)));
  const kept = down !== null && down.score > -ROUND ? down : best([...(down === null ? [] : [down]), ...weighed(roundPlaces(edge, anchor, free), () => ROUND)]);
  if (kept !== null) return kept.place;
  // Nowhere to go down along the step: beside the notes in the widest place, then straight to the start of the flow.
  const width = Math.max(LEAST_WIDTH, Math.min(NOTE_WIDTH, widest.to - widest.from - LINE_GAP));
  return { x: widest.from + LINE_GAP, width, lineX: widest.from, across: false, tail: [{ x: widest.from, y: at }, edge.waypoints[0] ?? { x: axis, y: at }] };
}

/** A note placed in the room of its row: its place across, its top from the bottom of the room up, its height. */
interface Hung {
  readonly note: BpmnNote;
  readonly place: Place;
  readonly rise: number;
  readonly height: number;
}

/**
 * The notes over a step, piled from its form up so that no line runs over a note: its own, then those of the flows whose
 * line goes down, the last placed first, since each is placed clear of the lines placed before it, then those beside a flow
 * that crosses the room.
 */
function pileOf(ground: Ground, anchor: Anchor, notes: readonly BpmnNote[]): Hung[] {
  const flows = new Map<string, Place>();
  const used: number[] = [];
  for (const note of notes) {
    const id = note.link?.elementId ?? '';
    const edge = ground.edges.get(id);
    if (edge === undefined || flows.has(id)) continue;
    const place = flowPlace(ground, edge, anchor, used);
    flows.set(id, place);
    if (!place.across) used.push(place.lineX);
  }
  const own = notes.filter((note) => !flows.has(note.link?.elementId ?? ''));
  const place = own.length === 0 ? null : stepPlace(ground, anchor, used);
  const ofFlows = [...flows].flatMap(([id, found]) => notes.filter((note) => note.link?.elementId === id).map((note) => ({ note, place: found }))).reverse();
  const piled = [
    ...own.flatMap((note) => (place === null ? [] : [{ note, place }])).reverse(), ...ofFlows.filter((item) => !item.place.across), ...ofFlows.filter((item) => item.place.across),
  ];
  let rise = NOTE_GAP;
  return piled.map((item) => {
    const width = widthOf(item.note.text, item.place.width);
    const place = { ...item.place, width, x: item.place.lineX > item.place.x ? item.place.x + item.place.width - width : item.place.x };
    const height = heightOf(item.note.text, width);
    rise += height + NOTE_GAP;
    return { note: item.note, place, rise: rise - NOTE_GAP, height };
  });
}

/** A room opened in the drawing: the height it opens at, and by how much. */
interface Room {
  readonly at: number;
  readonly by: number;
}

/** The notes of the map in lines from the left of the first lane, and the height they take. */
function bannerOf(notes: readonly BpmnNote[], body: Range): { readonly placed: readonly { readonly note: BpmnNote; readonly rect: Rect }[]; readonly height: number } {
  const width = Math.min(NOTE_WIDTH, body.to - body.from - 2 * NOTE_GAP);
  const most = Math.max(1, Math.floor((body.to - body.from - NOTE_GAP) / (width + NOTE_GAP)));
  let top = NOTE_GAP;
  let tallest = 0;
  const placed = notes.map((note, index) => {
    if (index > 0 && index % most === 0) {
      top += tallest + NOTE_GAP;
      tallest = 0;
    }
    const height = heightOf(note.text, width);
    tallest = Math.max(tallest, height);
    return { note, rect: { x: body.from + NOTE_GAP + (index % most) * (width + NOTE_GAP), y: top, width, height } };
  });
  return { placed, height: notes.length === 0 ? 0 : top + tallest };
}

/** The drawing with its rooms open: what is at a room or under it goes down, the frames of the lanes and of the pool stretched. */
function opened(diagram: BpmnDiagram, rooms: readonly Room[], frames: ReadonlySet<string>): { readonly diagram: BpmnDiagram; readonly drop: (y: number) => number; readonly above: (y: number) => number } {
  const by = (y: number, slack: number): number => rooms.reduce((sum, room) => (y >= room.at + slack ? sum + room.by : sum), y);
  // A frame opens its rooms inside: its top stays above the room of its first row, its bottom above that of the next lane.
  const [drop, above] = [(y: number) => by(y, -0.5), (y: number) => by(y, 0.5)];
  const rect = (box: Rect): Rect => ({ ...box, y: box.y + drop(box.y + box.height / 2) - box.y - box.height / 2 });
  const frame = (box: Rect): Rect => ({ ...box, y: above(box.y), height: above(box.y + box.height) - above(box.y) });
  const labelled = <T extends { readonly label?: Rect }>(item: T): T => (item.label === undefined ? item : { ...item, label: rect(item.label) });
  return {
    drop, above,
    diagram: {
      ...diagram,
      shapes: diagram.shapes.map((shape): BpmnShape => labelled({ ...shape, bounds: frames.has(shape.elementId) ? frame(shape.bounds) : rect(shape.bounds) })),
      edges: diagram.edges.map((edge): BpmnEdge => labelled({ ...edge, waypoints: edge.waypoints.map((point) => ({ x: point.x, y: drop(point.y) })) })),
    },
  };
}

/** The line of a note hung in a room whose bottom is given, from what it is on up to the note. */
function lineOf({ place, rise, height }: Hung, bottom: number, drop: (y: number) => number): Point[] {
  const middle = bottom - rise + height / 2;
  const edge = place.lineX < place.x ? place.x : place.lineX > place.x + place.width ? place.x + place.width : place.lineX;
  if (place.across) return [{ x: place.lineX, y: middle }, { x: edge, y: middle }];
  // The tail starts at the bottom of the room: a point of the line only where the line turns there.
  const tail = place.tail.slice(place.tail[1]?.x === place.lineX ? 1 : 0).map((point) => ({ x: point.x, y: drop(point.y) })).reverse();
  return edge === place.lineX ? [...tail, { x: edge, y: bottom - rise + height }] : [...tail, { x: place.lineX, y: middle }, { x: edge, y: middle }];
}

/** The drawing of a process with its notes: rooms opened for them, a shape for each and the line to what it is on. */
export function withNotes(diagram: BpmnDiagram, process: BpmnProcess, participantId: string | null, ids: (key: string) => string): BpmnDiagram {
  const lanes = new Map(diagram.shapes.filter((shape) => process.lanes.some((lane) => lane.id === shape.elementId)).map((shape) => [shape.elementId, shape.bounds]));
  const first = lanes.get(process.lanes[0]?.id ?? '');
  if (process.notes.length === 0 || first === undefined) return diagram;
  const body = { from: first.x + LANE_BAND, to: first.x + first.width };
  const ground = Ground.of(diagram, body);
  const banner = bannerOf(process.notes.filter((note) => note.stepId === null), body);
  const hung = process.nodes.flatMap((node): { readonly at: number; readonly pile: readonly Hung[] }[] => {
    const form = diagram.shapes.find((shape) => shape.elementId === node.id)?.bounds;
    const notes = process.notes.filter((note) => note.stepId === node.stepId);
    if (form === undefined || notes.length === 0) return [];
    const top = form.y + form.height / 2 - STEP_HEIGHT / 2 - FREE_BAND;
    const lane = lanes.get(node.laneId)?.y ?? top;
    const at = Math.abs(top - lane) < 1 ? lane : top;
    return [{ at, pile: pileOf(ground.near(form.x + form.width / 2), { node, form, axis: form.x + form.width / 2, at }, notes) }];
  });
  const rows = new Map<number, number>();
  for (const { at, pile } of hung) {
    const known = [...rows.keys()].find((each) => Math.abs(each - at) < 1) ?? at;
    rows.set(known, Math.max(rows.get(known) ?? 0, (pile.at(-1)?.rise ?? 0) + NOTE_GAP));
  }
  const rooms = [...(banner.height === 0 ? [] : [{ at: first.y, by: banner.height }]), ...[...rows].map(([at, by]) => ({ at, by }))];
  const frames = new Set([...lanes.keys(), ...(participantId === null ? [] : [participantId])]);
  const { diagram: wide, drop, above } = opened(diagram, rooms, frames);
  const shape = (note: BpmnNote, bounds: Rect): BpmnShape => ({ id: ids(note.id), elementId: note.id, bounds });
  const piled = hung.flatMap(({ at, pile }) => pile.map((item) => ({ item, bottom: drop(at) })));
  return {
    ...wide,
    shapes: [
      ...wide.shapes, ...banner.placed.map(({ note, rect }) => shape(note, { ...rect, y: above(first.y) + rect.y })),
      ...piled.map(({ item, bottom }) => shape(item.note, { x: item.place.x, y: bottom - item.rise, width: item.place.width, height: item.height })),
    ],
    edges: [...wide.edges, ...piled.flatMap(({ item, bottom }): BpmnEdge[] => {
      const link = item.note.link;
      return link === null ? [] : [{ id: ids(link.associationId), elementId: link.associationId, waypoints: lineOf(item, bottom, drop) }];
    })],
  };
}
