// noteLayout.test.ts
// The workshop notes laid out on a map: the text wrapped and cut, the place kept or chosen, the header band, the links, the bounds, the hostile texts and five hundred notes, every number finite.

import { ARABIC_NOTE, crowdedMap, JAPANESE_NOTE, NOTES_MAX, notedMap, noteOf } from '../../../test/mapNotes.ts';
import { sampleMap } from '../../../test/maps.ts';
import type { Rect } from './geometry/grid.ts';
import { layoutMap } from './mapLayout.ts';
import { layoutNotes, NOTE, noteText, type NotesLayout } from './noteLayout.ts';
import { estimateMeasure } from './textSize.ts';

type Map = ReturnType<typeof sampleMap>;

const laid = (map: Map, language = 'fr'): NotesLayout => {
  const notes = layoutNotes(map.notes, layoutMap(map, language, estimateMeasure), language, estimateMeasure);
  if (notes === null) throw new Error('No notes are laid out.');
  return notes;
};

const figureOf = (notes: NotesLayout, id: string) => {
  const figure = notes.figures.find((candidate) => candidate.note.id === id);
  if (figure === undefined) throw new Error(`The note ${id} is not laid out.`);
  return figure;
};

const meet = (a: Rect, b: Rect): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** The centre of the step s2 of the sample map. */
const S2 = layoutMap(sampleMap(), 'fr', estimateMeasure).steps.find((figure) => figure.step.id === 's2')?.box ?? { x: 0, y: 0, width: 0, height: 0 };

describe('the text of a note', () => {
  it('is in the language shown, wrapped in its width, each line of the person kept, the empty ones dropped', () => {
    const note = noteOf('n', { text: 'Premier point\n\nDeuxième point assez long pour passer à la ligne', translations: { en: 'First point' } });
    const french = noteText(note, 'fr', estimateMeasure);
    expect(french.lines[0]).toBe('Premier point');
    expect(french.lines.length).toBeGreaterThan(2);
    expect(french.lines).not.toContain('');
    expect(french.width).toBeLessThanOrEqual(NOTE.width);
    expect([french.untranslated, french.cut]).toEqual([false, false]);
    const english = noteText(note, 'en', estimateMeasure);
    expect([english.lines, english.untranslated]).toEqual([['First point'], false]);
    expect(noteText(note, 'ja', estimateMeasure)).toMatchObject({ lines: french.lines, untranslated: true });
  });

  it('a note of 2,000 Japanese characters without a space is cut at its last line by an ellipsis, inside its box', () => {
    expect(JAPANESE_NOTE).toHaveLength(2_000);
    const text = noteText(noteOf('n', { text: JAPANESE_NOTE, source_language: 'ja' }), 'ja', estimateMeasure);
    expect(text.lines).toHaveLength(NOTE.lines);
    expect(text.lines.at(-1)).toMatch(/\u{2026}$/u);
    expect(text.cut).toBe(true);
    expect(text.width).toBeLessThanOrEqual(NOTE.width);
    expect(text.height).toBe(NOTE.lines * NOTE.lineHeight + 2 * NOTE.paddingY);
  });

  it('a note written from right to left says so, whatever Latin letters it holds; a note in Latin letters does not', () => {
    expect(noteText(noteOf('n', { text: ARABIC_NOTE, source_language: 'ar' }), 'ar', estimateMeasure).rtl).toBe(true);
    expect(noteText(noteOf('n', { text: `12 ${ARABIC_NOTE}`, source_language: 'ar' }), 'fr', estimateMeasure).rtl).toBe(true);
    expect(noteText(noteOf('n', { text: `ERP : ${ARABIC_NOTE}` }), 'fr', estimateMeasure).rtl).toBe(false);
  });
});

describe('the place of a note', () => {
  it('nothing is laid out for a map without notes', () => {
    const layout = layoutMap(sampleMap(), 'fr', estimateMeasure);
    expect([layoutNotes(undefined, layout, 'fr', estimateMeasure), layoutNotes([], layout, 'fr', estimateMeasure)]).toEqual([null, null]);
  });

  it('a place chosen by a person is kept: the corner of the note at its distance from the centre of the step, to the bound of 600', () => {
    const notes = laid(sampleMap({ notes: [noteOf('far', { step_id: 's2', offset_x: 600, offset_y: -600 }), noteOf('near', { step_id: 's2', offset_x: -200, offset_y: 40 })] }));
    const centre = { x: S2.x + S2.width / 2, y: S2.y + S2.height / 2 };
    expect(figureOf(notes, 'far').box).toMatchObject({ x: centre.x + 600, y: centre.y - 600 });
    expect(figureOf(notes, 'near').box).toMatchObject({ x: centre.x - 200, y: centre.y + 40 });
    const { bounds } = notes;
    expect(bounds.y).toBe(centre.y - 600);
    expect(bounds.x + bounds.width).toBe(centre.x + 600 + figureOf(notes, 'far').box.width);
  });

  it('the note of a flow keeps its distance from the middle of its path', () => {
    const layout = layoutMap(sampleMap(), 'fr', estimateMeasure);
    const route = layout.flows.find((figure) => figure.route.id === 'f1')?.route;
    const [start, end] = [route?.points[0], route?.points.at(-1)];
    const box = figureOf(laid(sampleMap({ notes: [noteOf('n', { flow_id: 'f1', offset_x: 10, offset_y: 100 })] })), 'n').box;
    // The flow f1 is a straight line between two steps side by side.
    expect(box).toMatchObject({ x: Math.round(((start?.x ?? 0) + (end?.x ?? 0)) / 2 + 10), y: Math.round((start?.y ?? 0) + 100) });
  });

  it('without a place, the note stands above its step on its right; several on one step never cover each other, a step nor a label', () => {
    const one = figureOf(laid(sampleMap({ notes: [noteOf('n', { step_id: 's2' })] })), 'n').box;
    expect(one.x).toBeGreaterThanOrEqual(S2.x + S2.width);
    expect(one.y + one.height).toBeLessThan(S2.y);
    const map = sampleMap({ notes: Array.from({ length: 12 }, (_, index) => noteOf(`n${String(index)}`, { step_id: 's2', sort_order: index, text: 'Une note de deux lignes environ, sans plus' })) });
    const boxes = laid(map).figures.map((figure) => figure.box);
    const layout = layoutMap(map, 'fr', estimateMeasure);
    const kept = [...layout.steps.map((figure) => figure.box), ...layout.flows.flatMap((figure) => (figure.route.label === null ? [] : [figure.route.label]))];
    boxes.forEach((box, index) => {
      expect(boxes.filter((other, rank) => rank !== index && meet(box, other)), `note ${String(index)}`).toEqual([]);
      expect(kept.filter((other) => meet(box, other)), `note ${String(index)}`).toEqual([]);
    });
  });

  it('a place that is no number is as no place, and an anchor the map does not draw sends the note to the header: none is lost', () => {
    const notes = laid(sampleMap({ notes: [noteOf('odd', { step_id: 's2', offset_x: Number.NaN, offset_y: Number.POSITIVE_INFINITY }), noteOf('gone', { step_id: 'elsewhere' }), noteOf('lost', { flow_id: 'elsewhere' })] }));
    expect(notes.figures).toHaveLength(3);
    expect(Number.isFinite(figureOf(notes, 'odd').box.x)).toBe(true);
    expect(figureOf(notes, 'gone').box.y + figureOf(notes, 'gone').box.height).toBeLessThanOrEqual(0);
    expect(figureOf(notes, 'lost').link).toBeNull();
  });
});

describe('the header band, the links and what a note covers', () => {
  it('the notes of the map stand over it in their order, side by side, then on the next row, above the highest note of a step', () => {
    const header = Array.from({ length: 9 }, (_, index) => noteOf(`h${String(index)}`, { sort_order: 8 - index, text: `Constat ${String(index)} : ${'la demande arrive incomplète '.repeat(3)}` }));
    const notes = laid(sampleMap({ notes: [...header, noteOf('up', { step_id: 's2', offset_x: 0, offset_y: -300 })] }));
    const rows = header.map((note) => figureOf(notes, note.id).box);
    const read = [...rows].sort((a, b) => a.y - b.y || a.x - b.x);
    expect(read).toEqual([...rows].reverse());
    expect(new Set(rows.map((box) => box.y)).size).toBeGreaterThan(1);
    const up = figureOf(notes, 'up').box;
    expect(Math.max(...rows.map((box) => box.y + box.height))).toBeLessThan(up.y);
    expect(header.map((note) => figureOf(notes, note.id).link)).toEqual(header.map(() => null));
  });

  it('a link goes from the edge of the note to the edge of its step, to the diamond of a decision, to the middle of its flow', () => {
    const notes = laid(sampleMap({ notes: [
      noteOf('task', { step_id: 's2', offset_x: -40, offset_y: -200 }), noteOf('choice', { step_id: 's3', offset_x: 150, offset_y: -200 }), noteOf('flow', { flow_id: 'f1', offset_x: -20, offset_y: -160 }),
    ] }));
    const [from, to] = figureOf(notes, 'task').link ?? [];
    const { box } = figureOf(notes, 'task');
    expect(from?.y).toBe(box.y + box.height);
    expect(to?.y).toBeCloseTo(S2.y, 6);
    const s3 = layoutMap(sampleMap(), 'fr', estimateMeasure).steps.find((figure) => figure.step.id === 's3')?.box ?? S2;
    const tip = figureOf(notes, 'choice').link?.[1] ?? { x: 0, y: 0 };
    expect(Math.abs(tip.x - s3.x - s3.width / 2) / (s3.width / 2) + Math.abs(tip.y - s3.y - s3.height / 2) / (s3.height / 2)).toBeCloseTo(1, 6);
    expect(figureOf(notes, 'flow').link?.[1].y).toBe(S2.y + S2.height / 2);
  });

  it('a note a person put over a step says so, without a link, and names the flows it meets, so that none is hidden', () => {
    const notes = laid(sampleMap({ notes: [noteOf('over', { step_id: 's2', offset_x: 40, offset_y: -10, text: 'Posée sur la case et sur la flèche qui en sort' }), noteOf('beside', { step_id: 's2', offset_x: -60, offset_y: 60 })] }));
    expect([figureOf(notes, 'over').over, figureOf(notes, 'over').link, figureOf(notes, 'beside').over]).toEqual([true, null, false]);
    expect([...notes.crossing]).toContain('f2');
    expect([...notes.crossing]).not.toContain('f3');
    expect([...laid(notedMap()).crossing]).toEqual([]);
  });
});

describe('five hundred notes on a map', () => {
  it('every note is laid out once, in finite numbers, the same twice; none the drawing places covers another nor a step', () => {
    const map = crowdedMap();
    const notes = laid(map);
    expect(notes.figures).toHaveLength(NOTES_MAX);
    expect(new Set(notes.figures.map((figure) => figure.note.id)).size).toBe(NOTES_MAX);
    const numbers = notes.figures.flatMap(({ box, link, lines }) => [box.x, box.y, box.width, box.height, lines.length, ...(link ?? []).flatMap((point) => [point.x, point.y])]);
    expect(numbers.every(Number.isFinite)).toBe(true);
    expect([notes.bounds.x, notes.bounds.y, notes.bounds.width, notes.bounds.height].every(Number.isFinite)).toBe(true);
    expect(laid(map)).toEqual(notes);
    const placed = notes.figures.filter((figure) => figure.note.offset_x === null);
    const steps = layoutMap(map, 'fr', estimateMeasure).steps.map((figure) => figure.box);
    expect(placed.filter((figure) => steps.some((step) => meet(step, figure.box)))).toEqual([]);
    expect(placed.filter((figure, index) => placed.some((other, rank) => rank > index && meet(other.box, figure.box)))).toEqual([]);
  });
});
