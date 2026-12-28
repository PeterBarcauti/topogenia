// notes.test.ts
// The workshop notes read by the page: their object, their order, their place from the centre of their object, the bounds of their offset, what a deletion carries away, what remains to check (3.6, lot 13, task 13.26).

import type { TextMeasure } from './textSize.ts';
import { flowNoteOf, headerNoteOf, MAP_RIGHTS, noteOf, notedMap } from '../../../test/workshopNotes.ts';
import { laneOf, sampleMap, stepOf } from '../../../test/maps.ts';
import { layoutMap, type MapLayout } from './mapLayout.ts';
import { anchorOf, headerNotes, linkOf, neighboursOf, NOTE_OFFSET_MAX, NOTE_SIZE, NOTES_TOP, noteOffset, notesCarried, placedNotes, stepAt } from './notes.ts';
import { leftToReview, toReview } from './reviewMarks.ts';

const measure: TextMeasure = (text) => text.length * 6;
const layoutOf = (map: ReturnType<typeof sampleMap>): MapLayout => layoutMap(map, 'fr', measure);

describe('the object of a note and its order (cadrage 2.7)', () => {
  it('names the one object a note hangs on', () => {
    expect([noteOf('n1'), flowNoteOf('n2', 'f1'), headerNoteOf('n3')].map(anchorOf).map((anchor) => anchor.kind)).toEqual(['step', 'flow', 'map']);
  });

  it('gives the notes of the map in their order, and the rank of a note among those of its object', () => {
    const map = notedMap([headerNoteOf('b', { sort_order: 1 }), headerNoteOf('a', { sort_order: 0 }), noteOf('x', { sort_order: 1 }), noteOf('y', { sort_order: 0 }), flowNoteOf('z', 'f1')]);
    expect(headerNotes(map).map((note) => note.id)).toEqual(['a', 'b']);
    expect(neighboursOf(map, noteOf('x')).map((note) => note.id)).toEqual(['y', 'x']);
  });

  it('a map read from a host that gives no notes has none', () => {
    expect([headerNotes(sampleMap()), toReview(sampleMap())]).toEqual([[], 0]);
  });
});

describe('the place of a note (cadrage 2.8)', () => {
  it('counts the offset from the centre of its step to the top left corner of the note, the convention of the exports', () => {
    const map = notedMap([noteOf('n1', { offset_x: 100, offset_y: 40 })]);
    const layout = layoutOf(map);
    const box = layout.steps.find((figure) => figure.step.id === 's2')?.box;
    const [placed] = placedNotes(map, layout);
    if (box === undefined || placed === undefined) throw new Error('the note is not drawn');
    expect({ x: placed.box.x - (box.x + box.width / 2), y: placed.box.y - (box.y + box.height / 2) }).toEqual({ x: 100, y: 40 });
  });

  it('counts it from the middle of its flow, and leaves out a note whose object is not drawn', () => {
    const map = notedMap([flowNoteOf('n1', 'f1', { offset_x: 0, offset_y: 0 }), noteOf('gone', { step_id: 'nowhere' })]);
    const layout = layoutOf(map);
    const route = layout.flows.find((flow) => flow.route.id === 'f1')?.route.points ?? [];
    const placed = placedNotes(map, layout);
    expect(placed.map((item) => item.note.id)).toEqual(['n1']);
    const xs = route.map((point) => point.x);
    expect(placed[0]?.box.x).toBeGreaterThan(Math.min(...xs));
    expect(placed[0]?.box.x).toBeLessThan(Math.max(...xs));
  });

  it('counts it from the middle of the line as it is drawn, on a loop drawn as a curve too, as the exports do', () => {
    const map = notedMap([flowNoteOf('n1', 'f1', { offset_x: 0, offset_y: 0 })]);
    const layout = layoutOf(map);
    const [start, end] = [{ x: 400, y: 100 }, { x: 200, y: 100 }];
    const flows = layout.flows.map((flow) => (flow.route.id === 'f1' ? { ...flow, route: { ...flow.route, points: [start, end], curve: { start, end, low: 180 } } } : flow));
    const [placed] = placedNotes(map, { ...layout, flows });
    // The lowest point of the curve: three quarters of its depth.
    expect([Math.round(placed?.origin.x ?? 0), Math.round(placed?.origin.y ?? 0)]).toEqual([300, 160]);
  });

  it('without an offset it stands above its step, on the right, and each other one of the same step stays in sight', () => {
    const map = notedMap([noteOf('n1', { step_id: 's4', sort_order: 0 }), noteOf('n2', { step_id: 's4', sort_order: 1 })]);
    const layout = layoutOf(map);
    const box = layout.steps.find((figure) => figure.step.id === 's4')?.box;
    const [first, second] = placedNotes(map, layout);
    if (box === undefined || first === undefined || second === undefined) throw new Error('the notes are not drawn');
    expect(first.box.y + first.box.height).toBeLessThanOrEqual(box.y);
    expect(first.box.x + first.box.width).toBeGreaterThan(box.x + box.width);
    // Side by side or one under the other: neither hides the other, nor their step (the rest in notesClear.test.ts).
    const apart = (a: typeof box, b: typeof box) => a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
    expect([apart(first.box, second.box), apart(second.box, box)]).toEqual([true, true]);
  });

  it('stays where the view can go: an offset above the first lane is drawn under the ribbon, not out of reach', () => {
    const map = notedMap([noteOf('n1', { offset_x: -600, offset_y: -600 })]);
    const [placed] = placedNotes(map, layoutOf(map));
    expect(placed?.box).toEqual({ x: 0, y: NOTES_TOP, ...NOTE_SIZE });
  });

  it('gives the offset of a place in whole units, 600 at most on each side', () => {
    expect(noteOffset({ x: 100, y: 100 }, { x: 110.4, y: 89.6 })).toEqual({ x: 10, y: -10 });
    expect(noteOffset({ x: 1000, y: 0 }, { x: 0, y: 1000 })).toEqual({ x: -NOTE_OFFSET_MAX, y: NOTE_OFFSET_MAX });
  });

  it('draws the line from the border of the note to the border of its object, none when they touch', () => {
    const at = (x: number, y: number) => ({ x, y, width: 100, height: 40 });
    expect(linkOf(at(0, 0), at(200, 0))).toEqual({ from: { x: 100, y: 20 }, to: { x: 200, y: 20 } });
    expect(linkOf(at(0, 0), at(50, 20))).toBeNull();
  });

  it('knows the step under a point, where a note dropped takes its new object', () => {
    const map = sampleMap();
    const layout = layoutOf(map);
    const box = layout.steps.find((figure) => figure.step.id === 's3')?.box;
    if (box === undefined) throw new Error('no step');
    expect([stepAt(layout, { x: box.x + 5, y: box.y + 5 }), stepAt(layout, { x: box.x - 5, y: box.y - 5 })]).toEqual(['s3', null]);
  });
});

describe('the canvas and the header together', () => {
  it('loses no note: each one is placed on the canvas or stands in the header, never both, its lane, its step or its flow missing or its line without length', () => {
    const base = notedMap([
      noteOf('a'), flowNoteOf('b', 'f1'), headerNoteOf('c'), noteOf('step', { step_id: 'nowhere' }), flowNoteOf('flow', 'nowhere'), noteOf('lane', { step_id: 's4' }), flowNoteOf('end', 'f3'), flowNoteOf('short', 'f2'),
    ]);
    // The lane of the step s4 is not given: neither the step nor the flow f3 that reaches it is drawn.
    const map = { ...base, lanes: base.lanes.filter((lane) => lane.id !== 'l2') };
    const layout = layoutOf(map);
    const flows = layout.flows.map((flow) => (flow.route.id === 'f2' ? { ...flow, route: { ...flow.route, points: [{ x: 300, y: 60 }, { x: 300, y: 60 }] } } : flow));
    const placed = placedNotes(map, { ...layout, flows });
    expect(placed.map((item) => item.note.id)).toEqual(['a', 'b', 'short']);
    expect(placed.at(-1)?.origin).toEqual({ x: 300, y: 60 });
    expect(headerNotes(map).map((note) => note.id)).toEqual(['c', 'step', 'flow', 'lane', 'end']);
  });
});

describe('what a deletion carries away (cadrage Q10)', () => {
  const map = notedMap([noteOf('n1'), noteOf('n2', { step_id: 's1' }), flowNoteOf('n3', 'f2'), flowNoteOf('n4', 'f4'), headerNoteOf('n5')]);

  it('counts the notes of the steps deleted, of the flows deleted and of the flows a step deleted takes with it, each once', () => {
    expect(notesCarried(map, ['s2'], [])).toBe(3);
    expect(notesCarried(map, ['s2'], ['f2'])).toBe(3);
    expect(notesCarried(map, [], ['f2'])).toBe(1);
    expect(notesCarried(map, ['s4'], ['f1'])).toBe(0);
  });
});

describe('what remains to check', () => {
  it('counts the lanes, the steps, the flows and the notes marked', () => {
    const map = notedMap([noteOf('n1', { needs_review: true }), noteOf('n2')]);
    const marked = { ...map, lanes: [laneOf('l1', 0, { needs_review: true }), laneOf('l2', 1)], steps: [stepOf('s1', 'l1', 0, { needs_review: true }), stepOf('s2', 'l1', 1)] };
    expect([toReview(marked), toReview(marked, false)]).toEqual([3, 2]);
    // The box of an export says the same count, to the facilitator alone.
    const read = { ...marked, rights: MAP_RIGHTS.reader };
    expect([leftToReview(marked, true), leftToReview(marked, false), toReview(read), leftToReview(read, true)]).toEqual([3, 2, 3, 0]);
  });
});
