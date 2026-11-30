// differences.ts
// What a comparison of two states marks on the map of each side and lists in its panel (contract 4.1, 4.2, ADR 121 annex A, ADR 130): an element known by the number of its code, never by an identifier of a view; a class on the elements that exist, nothing added.

import type { Schema } from '../../../api/client.ts';
import type { FlowEdge, MapNode } from '../../map/canvas/flowElements.ts';
import type { ChangeCount, ChangeNature, MapRef, StateChange, StateDifference, StateObject } from '../api/milestonesApi.ts';

/** The class of an element touched, by the nature of the change: read without the colour (thick, double, dotted line). */
export const DIFF_CLASS: Readonly<Record<ChangeNature, string>> = {
  added: 'is-diff-added', changed: 'is-diff-changed', removed: 'is-diff-removed',
};

/** The kinds of object, in the order of the host (contract 1.4). */
const OBJECTS: readonly StateObject[] = ['project', 'map', 'lane', 'step', 'flow', 'sheet', 'document', 'use', 'pain_point'];

const CODE_NUMBER = /-[ECIS]([0-9]+)$/;

/** The number of a code: the integer after the letter of its kind at its end (`ACH-E004` gives 4), null for another text. */
export function codeNumber(code: string | null | undefined): number | null {
  const found = code === null || code === undefined ? null : CODE_NUMBER.exec(code);
  return found === null ? null : Number(found[1]);
}

/** The key of a flow by the numbers of its two steps. */
const flowKey = (source: number, target: number): string => `${String(source)}>${String(target)}`;

/** What one side marks on the map it shows: its steps, lanes and flows touched, by number. */
export interface SideMarks {
  readonly steps: ReadonlyMap<number, ChangeNature>;
  readonly lanes: ReadonlyMap<number, ChangeNature>;
  /** By `source>target`, the numbers of the two steps of the flow. */
  readonly flows: ReadonlyMap<string, ChangeNature>;
}

/** An element touched by several changes takes « added » or « removed » before « changed ». */
function mark<K>(marks: Map<K, ChangeNature>, at: K, nature: ChangeNature): void {
  const known = marks.get(at);
  if (known === undefined || known === 'changed') marks.set(at, nature);
}

/**
 * The marks of a side on the map it shows (contract 4.1): on « before » the changes whose `before.map` is that map
 * (removed, changed), on « after » those whose `after.map` is (added, changed). A step is touched by its own change, and
 * as changed by what hangs on it (sheet, document, use, pain point, its detailed map, marked on the map above); a lane
 * by its number; a flow by its two steps, which it does not touch. The project and a pain point without step mark nothing.
 */
export function marksOf(difference: StateDifference, side: 'before' | 'after', map: MapRef): SideMarks {
  const steps = new Map<number, ChangeNature>();
  const lanes = new Map<number, ChangeNature>();
  const flows = new Map<string, ChangeNature>();
  for (const change of difference.changes) {
    const written = change[side];
    if (written === null || written.map === null || written.map.parent_step !== map.parent_step) continue;
    if (change.object === 'lane') {
      if (change.key.number !== null) mark(lanes, change.key.number, change.nature);
    } else if (change.object === 'flow') {
      if (change.key.number !== null && change.key.target !== null)
        mark(flows, flowKey(change.key.number, change.key.target), change.nature);
    } else if (written.step !== null) {
      mark(steps, written.step, change.object === 'step' ? change.nature : 'changed');
    }
  }
  return { steps, lanes, flows };
}

/** The side a change is shown on: « after » unless it was removed. */
export const shownSideOf = (change: StateChange): 'before' | 'after' => (change.after === null ? 'before' : 'after');

/**
 * Whether a map does not exist on a side: a change of that map added (absent before) or removed (absent after); and,
 * the list being cut at 2 000, the map above as this side shows it, when it is given: its step of that number missing
 * or not detailed. The root map is always there.
 */
export function absentMapOf(difference: StateDifference, side: 'before' | 'after', map: MapRef, above?: Schema<'MapView'> | null): boolean {
  if (map.parent_step === null) return false;
  const gone: ChangeNature = side === 'before' ? 'added' : 'removed';
  if (difference.changes.some((change) => change.object === 'map' && change.nature === gone && change.key.number === map.parent_step)) return true;
  if (above === undefined || above === null) return false;
  const parent = above.steps.find((step) => codeNumber(step.code) === map.parent_step);
  return parent?.sub_map_id === null || parent === undefined;
}

/** The nodes and edges of a map with the class of their marks; none is added nor removed. */
export function markedElements(
  nodes: readonly MapNode[], edges: readonly FlowEdge[], view: Schema<'MapView'>, marks: SideMarks,
): { nodes: MapNode[]; edges: FlowEdge[] } {
  const stepNumbers = new Map(view.steps.map((step) => [step.id, codeNumber(step.code)]));
  const laneNumbers = new Map(view.lanes.map((lane) => [`lane:${lane.id}`, codeNumber(lane.code)]));
  const classed = <T extends { className?: string }>(element: T, nature: ChangeNature | undefined): T =>
    nature === undefined ? element : { ...element, className: [element.className, DIFF_CLASS[nature]].filter(Boolean).join(' ') };
  const natureOf = (numbers: ReadonlyMap<number, ChangeNature>, number: number | null | undefined) =>
    number === null || number === undefined ? undefined : numbers.get(number);
  return {
    nodes: nodes.map((node) => {
      if (node.type === 'step') return classed(node, natureOf(marks.steps, stepNumbers.get(node.id)));
      if (node.type === 'lane') return classed(node, natureOf(marks.lanes, laneNumbers.get(node.id)));
      return node;
    }),
    edges: edges.map((edge) => {
      const source = stepNumbers.get(edge.source);
      const target = stepNumbers.get(edge.target);
      return source === null || source === undefined || target === null || target === undefined ? edge : classed(edge, marks.flows.get(flowKey(source, target)));
    }),
  };
}

/** A line of the list: its change, the side it is shown on, the code and the text of that side, the map that shows it. */
export interface ChangeLine {
  /** Its rank in the list received: unique, stable for a reply. */
  readonly index: number;
  readonly change: StateChange;
  readonly nature: ChangeNature;
  readonly side: 'before' | 'after';
  readonly code: string | null;
  readonly targetCode: string | null;
  readonly text: string;
  readonly map: MapRef | null;
}

/** The changes of a kind, in the order received, with their whole counts. */
export interface ChangeGroup {
  readonly object: StateObject;
  readonly counts: readonly ChangeCount[];
  readonly lines: readonly ChangeLine[];
}

/** The list of the panel: one group by kind that has a count or a line, in the order of the host. */
export function changeLinesOf(difference: StateDifference): ChangeGroup[] {
  const lines = difference.changes.map((change, index): ChangeLine => {
    const side = shownSideOf(change);
    const written = change[side];
    return {
      index, change, nature: change.nature, side, code: written?.code ?? null, targetCode: written?.target_code ?? null, text: written?.text ?? '',
      map: written?.map ?? null,
    };
  });
  return OBJECTS.map((object) => ({
    object, counts: difference.counts.filter((count) => count.object === object), lines: lines.filter((line) => line.change.object === object),
  })).filter((group) => group.counts.length > 0 || group.lines.length > 0);
}
