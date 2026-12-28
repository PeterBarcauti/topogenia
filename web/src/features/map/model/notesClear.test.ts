// notesClear.test.ts
// The notes no person placed hide neither a step nor each other on the canvas (3.6): a board captured by photo, whose notes hang mostly on short flows; a note placed by hand stays where it is; a map full round a step keeps every note in sight.

import type { TextMeasure } from './textSize.ts';
import { flowNoteOf, noteOf } from '../../../test/workshopNotes.ts';
import { flowOf, laneOf, mapOf, stepOf } from '../../../test/maps.ts';
import type { Rect } from './geometry/grid.ts';
import { layoutMap } from './mapLayout.ts';
import { flowMark, flowMiddle, NOTE_SIZE, NOTES_TOP, placedNotes, type MapNote } from './notes.ts';

const measure: TextMeasure = (text) => text.length * 6;
const meet = (a: Rect, b: Rect): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** One lane, eight steps in a row and one under the sixth, a loop back from the end: the shape of a board captured. */
function boardOf(notes: readonly MapNote[]) {
  const row = ['s1', 's2', 's3', 's4', 's5', 's6'].map((id, column) => stepOf(id, 'l1', column, { type: id === 's1' ? 'start' : 'task' }));
  const steps = [...row, stepOf('s7', 'l1', 5, { row: 1 }), stepOf('s8', 'l1', 6), stepOf('s9', 'l1', 7, { type: 'end' })];
  const flows = [['f1', 's1', 's2'], ['f2', 's2', 's3'], ['f7', 's3', 's4'], ['f8', 's4', 's5'], ['f4', 's5', 's6'], ['f5', 's6', 's8'], ['f3', 's8', 's9'], ['f6', 's9', 's6'], ['f9', 's7', 's8']] as const;
  const map = mapOf({ lanes: [laneOf('l1', 0)], steps, flows: flows.map(([id, source, target]) => flowOf(id, source, target)), notes: [...notes] });
  return { map, layout: layoutMap(map, 'fr', measure) };
}

const BOARD = [
  noteOf('a', { step_id: 's3' }), noteOf('b', { step_id: 's7' }), noteOf('c', { step_id: 's7', sort_order: 1 }), flowNoteOf('d', 'f2'), flowNoteOf('e', 'f5'), flowNoteOf('f', 'f8'),
  flowNoteOf('g', 'f4'), flowNoteOf('h', 'f4', { sort_order: 1 }), flowNoteOf('i', 'f7'), flowNoteOf('j', 'f7', { sort_order: 1 }),
];

/** What each note covers: the steps, and the notes drawn before it. */
function covered(notes: readonly MapNote[]): string[] {
  const { map, layout } = boardOf(notes);
  const placed = placedNotes(map, layout);
  return placed.flatMap(({ note, box }, index) => [
    ...layout.steps.filter((figure) => meet(figure.box, box)).map((figure) => `${note.id} on ${figure.step.id}`),
    ...placed.slice(0, index).filter((other) => meet(other.box, box)).map((other) => `${note.id} on ${other.note.id}`),
  ]);
}

describe('the mark « to check » of a flow (3.6)', () => {
  it('stands at the middle of its line, right over its label when it has one, which it never hides', () => {
    const { map } = boardOf([]);
    const layout = layoutMap({ ...map, flows: map.flows.map((flow) => (flow.id === 'f2' ? { ...flow, label: 'M' } : flow)) }, 'fr', measure);
    const routeOf = (id: string) => layout.flows.find((figure) => figure.route.id === id)?.route;
    const [bare, named] = [routeOf('f1'), routeOf('f2')];
    if (bare === undefined || named === undefined || named.label === null) throw new Error('the flows are not drawn');
    expect(flowMark(bare)).toEqual(flowMiddle(bare));
    const mark = flowMark(named);
    expect([mark.y + 9 <= named.label.y, mark.x > named.label.x, mark.x < named.label.x + named.label.width]).toEqual([true, true, true]);
  });
});

describe('the notes no person placed (3.6)', () => {
  it('hide neither a step nor each other on a board captured by photo', () => {
    expect(covered(BOARD)).toEqual([]);
  });

  it('stay near what they are about, in the sight of the view, none lost and in their order', () => {
    const { map, layout } = boardOf(BOARD);
    const placed = placedNotes(map, layout);
    expect(placed.map(({ note }) => note.id).toSorted()).toEqual(BOARD.map((note) => note.id).toSorted());
    for (const { box, origin } of placed) {
      expect(Math.hypot(box.x + box.width / 2 - origin.x, box.y + box.height / 2 - origin.y)).toBeLessThan(300);
      expect([box.x >= 0, box.y >= NOTES_TOP, box.x + box.width <= layout.width, box.y + box.height <= layout.height]).toEqual([true, true, true, true]);
    }
  });

  it('keep off a note placed by hand, which stays where it was put even over a step', () => {
    const { map, layout } = boardOf([flowNoteOf('d', 'f2'), noteOf('hand', { step_id: 's3', offset_x: 0, offset_y: 0, sort_order: 9 })]);
    const [free, hand] = placedNotes(map, layout);
    const step = layout.steps.find((figure) => figure.step.id === 's3')?.box;
    if (free === undefined || hand === undefined || step === undefined) throw new Error('the notes are not drawn');
    expect(hand.box).toEqual({ x: step.x + step.width / 2, y: step.y + step.height / 2, ...NOTE_SIZE });
    expect(meet(free.box, hand.box)).toBe(false);
  });

  it('are all drawn when the map is full round their step: those with no free place left stand in their usual one', () => {
    const many = Array.from({ length: 60 }, (_, index) => noteOf(`n${String(index)}`, { step_id: 's3', sort_order: index }));
    const { map, layout } = boardOf(many);
    const placed = placedNotes(map, layout);
    expect(placed).toHaveLength(60);
    for (const { box } of placed) expect([box.x >= 0, box.y >= NOTES_TOP, box.x + box.width <= layout.width, box.y + box.height <= layout.height]).toEqual([true, true, true, true]);
  });
});
