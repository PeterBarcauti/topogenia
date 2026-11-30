// differences.test.ts
// What a comparison marks on each side (contract 4.1, ADR 121 annex A, ADR 130): the changes of the map shown, a detailed map on its parent step, a flow by its two steps, the number of a code, the side shown, a map absent from a side, classes on the elements without any added.

import { flowElements, VIEW_ONLY } from '../../map/canvas/flowElements.ts';
import { layoutMap } from '../../map/model/mapLayout.ts';
import { estimateMeasure } from '../../map/model/textSize.ts';
import { differenceOf, sideMapOf } from '../../../test/milestones.ts';
import type { MapRef, StateChange, StateDifference } from '../api/milestonesApi.ts';
import { absentMapOf, changeLinesOf, codeNumber, DIFF_CLASS, markedElements, marksOf, shownSideOf } from './differences.ts';

const root: MapRef = { parent_step: null };
const detail: MapRef = { parent_step: 5 };
const side = (code: string | null, step: number | null, map: MapRef | null, text = '', target: string | null = null) =>
  ({ code, target_code: target, step, map, rank: null, text });
const key = (number: number | null, target: number | null = null) => ({ number, target, direction: null, name: null });

describe('the marks of a side', () => {
  it('marks on Before the removed and changed of the map shown, on After the added and changed', () => {
    const difference = differenceOf();
    const before = marksOf(difference, 'before', root);
    const after = marksOf(difference, 'after', root);
    expect(before.steps.get(7)).toBe('removed');
    expect(before.steps.get(4)).toBe('changed');
    expect(before.steps.has(12)).toBe(false);
    expect(before.lanes.get(2)).toBe('changed');
    expect(after.steps.get(12)).toBe('added');
    expect(after.steps.get(4)).toBe('changed');
    expect(after.steps.has(7)).toBe(false);
    expect(after.flows.get('4>12')).toBe('added');
    expect(before.flows.size).toBe(0);
    // Nothing of the root map is marked on the detail of step 5.
    expect(marksOf(difference, 'after', detail).steps.size).toBe(0);
  });

  it('marks a detailed map on its parent step of the map above', () => {
    const changes: StateChange[] = [
      { object: 'map', nature: 'added', key: key(9), before: null, after: side('ACH-E009', 9, root, 'Préparer'), fields: [] },
      { object: 'step', nature: 'added', key: key(30), before: null, after: side('ACH-E030', 30, { parent_step: 9 }, 'Emballer'), fields: [] },
    ];
    const difference = differenceOf({ changes });
    expect(marksOf(difference, 'after', root).steps.get(9)).toBe('changed');
    expect(marksOf(difference, 'after', root).steps.has(30)).toBe(false);
    expect(marksOf(difference, 'after', { parent_step: 9 }).steps.get(30)).toBe('added');
  });

  it('marks a flow by the numbers of its two steps', () => {
    const changes: StateChange[] = [
      { object: 'flow', nature: 'removed', key: key(4, 7), before: side('ACH-E004', null, root, '', 'ACH-E007'), after: null, fields: [] },
    ];
    const marks = marksOf(differenceOf({ changes }), 'before', root);
    expect(marks.flows.get('4>7')).toBe('removed');
    // A flow touches neither its start nor its end.
    expect(marks.steps.size).toBe(0);
  });

  it('prefers added or removed over changed on one element', () => {
    const changes: StateChange[] = [
      { object: 'pain_point', nature: 'changed', key: key(8), before: side('ACH-I008', 12, root), after: side('ACH-I008', 12, root), fields: ['status'] },
      { object: 'step', nature: 'added', key: key(12), before: null, after: side('ACH-E012', 12, root), fields: [] },
      { object: 'sheet', nature: 'added', key: key(12), before: null, after: side('ACH-E012', 12, root), fields: [] },
    ];
    expect(marksOf(differenceOf({ changes }), 'after', root).steps.get(12)).toBe('added');
    // What hangs on a step that stays (its document removed) marks it changed, never removed.
    expect(marksOf(differenceOf(), 'before', root).steps.get(4)).toBe('changed');
  });

  it('marks nothing for the project nor a pain point without step', () => {
    const changes: StateChange[] = [
      { object: 'project', nature: 'changed', key: key(null), before: side(null, null, null, 'Achats'), after: side(null, null, null, 'Achats'), fields: ['work_time'] },
      { object: 'pain_point', nature: 'added', key: key(6), before: null, after: side('ACH-I006', null, null, 'Délais'), fields: [] },
    ];
    const marks = marksOf(differenceOf({ changes }), 'after', root);
    expect([marks.steps.size, marks.lanes.size, marks.flows.size]).toEqual([0, 0, 0]);
  });
});

describe('the codes and the sides', () => {
  it('reads the number of a code by -[ECIS]n at its end', () => {
    expect(codeNumber('ACH-E004')).toBe(4);
    expect(codeNumber('ACH-C002')).toBe(2);
    expect(codeNumber('ACH-I003')).toBe(3);
    expect(codeNumber('AB-CD-S120')).toBe(120);
    expect(codeNumber('ACH-X004')).toBeNull();
    expect(codeNumber('ACH-E004a')).toBeNull();
    expect(codeNumber(null)).toBeNull();
  });

  it('shows a change on After unless After is null', () => {
    const [, lane, , removed, added] = differenceOf().changes;
    expect(lane === undefined ? null : shownSideOf(lane)).toBe('after');
    expect(removed === undefined ? null : shownSideOf(removed)).toBe('before');
    expect(added === undefined ? null : shownSideOf(added)).toBe('after');
  });

  it('says a map absent from a side by a map change added or removed', () => {
    const changes: StateChange[] = [
      { object: 'map', nature: 'added', key: key(9), before: null, after: side('ACH-E009', 9, root), fields: [] },
      { object: 'map', nature: 'removed', key: key(5), before: side('ACH-E005', 5, root), after: null, fields: [] },
    ];
    const difference = differenceOf({ changes });
    expect(absentMapOf(difference, 'before', { parent_step: 9 })).toBe(true);
    expect(absentMapOf(difference, 'after', { parent_step: 9 })).toBe(false);
    expect(absentMapOf(difference, 'after', { parent_step: 5 })).toBe(true);
    expect(absentMapOf(difference, 'before', root)).toBe(false);
  });

  it('says a map absent from a side by the map above when the list is cut', () => {
    // The list is cut at 2 000: the change of the map may be missing; the parent map of the side says it.
    const cut: StateDifference = differenceOf({ truncated: true });
    const above = sideMapOf('before').view;
    expect(absentMapOf(cut, 'before', { parent_step: 5 }, above)).toBe(false);
    expect(absentMapOf(cut, 'before', { parent_step: 4 }, above)).toBe(true);
    expect(absentMapOf(cut, 'before', { parent_step: 12 }, above)).toBe(true);
    expect(absentMapOf(cut, 'before', { parent_step: 4 })).toBe(false);
  });
});

describe('the elements of a map', () => {
  it('puts classes on the nodes and edges of the map without adding any', () => {
    const { view } = sideMapOf('after');
    const drawn = flowElements(layoutMap(view, 'fr', estimateMeasure), { ...VIEW_ONLY, showCodes: true });
    const marked = markedElements(drawn.nodes, drawn.edges, view, marksOf(differenceOf(), 'after', root));
    expect(marked.nodes.map((node) => node.id)).toEqual(drawn.nodes.map((node) => node.id));
    expect(marked.edges.map((edge) => edge.id)).toEqual(drawn.edges.map((edge) => edge.id));
    const classOf = (code: string) => marked.nodes.find((node) => node.id === view.steps.find((step) => step.code === code)?.id)?.className;
    expect(classOf('ACH-E012')).toContain(DIFF_CLASS.added);
    expect(classOf('ACH-E004')).toContain(DIFF_CLASS.changed);
    expect(classOf('ACH-E005')).toContain(DIFF_CLASS.changed);
    const lane = marked.nodes.find((node) => node.id === `lane:${view.lanes[1]?.id ?? ''}`);
    expect(lane?.className).toContain(DIFF_CLASS.changed);
    const flow = view.flows.find((candidate) => candidate.target_step_id === view.steps.find((step) => step.code === 'ACH-E012')?.id);
    expect(marked.edges.find((edge) => edge.id === flow?.id)?.className).toContain(DIFF_CLASS.added);
    expect(marked.edges.filter((edge) => edge.className?.includes('is-diff') === true)).toHaveLength(1);
  });
});

describe('the lines of the list', () => {
  it('groups the changes by kind in the order received with their counts', () => {
    const groups = changeLinesOf(differenceOf());
    expect(groups.map((group) => group.object)).toEqual(['project', 'lane', 'step', 'flow', 'sheet', 'document', 'use', 'pain_point']);
    const steps = groups.find((group) => group.object === 'step');
    expect(steps?.lines.map((line) => [line.nature, line.code, line.side])).toEqual([
      ['changed', 'ACH-E004', 'after'], ['removed', 'ACH-E007', 'before'], ['added', 'ACH-E012', 'after'],
    ]);
    expect(steps?.counts.map((count) => count.count)).toEqual([1, 1, 1]);
  });
});
