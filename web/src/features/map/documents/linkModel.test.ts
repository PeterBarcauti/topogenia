// linkModel.test.ts
// The gestures that link an image to a step, computed (3.7, lot A, decision D4, cadrage R10): the step a code or a number names, the image a paste brings alone and the text that takes its place, the steps of a cell that take an image, the menu of a thumbnail by the right to write and by the link of its image.

import { sampleMap, stepOf } from '../../../test/maps.ts';
import { imageOf } from '../../../test/workshopNotes.ts';
import { filesOf, imageAlone, stepNamed, stepsTaking, thumbChoices, type Carried } from './linkModel.ts';
import type { StripItem } from './stripModel.ts';

const map = sampleMap();
const png = new File(['png'], 'image.png', { type: 'image/png' });
const carried = (files: File[], texts: Record<string, string> = {}): Carried => ({ types: [...Object.keys(texts), ...(files.length > 0 ? ['Files'] : [])], files: files as unknown as FileList, getData: (type) => texts[type] ?? '' });

describe('the step a text typed names', () => {
  it.each([['VIS-E002'], ['vis-e002'], ['2'], ['E002'], ['e2'], ['  002 '], ['VIS-E002 Vérifier la demande']])('« %s » names the step VIS-E002', (typed) => {
    expect(stepNamed(map, typed)).toEqual({ step: map.steps[1] });
  });

  it('nothing typed names nothing; a number no step bears, a code of another map and a word are unknown; a start or an end takes no image, a decision does', () => {
    expect([stepNamed(map, ''), stepNamed(map, '   ')]).toEqual([null, null]);
    expect([stepNamed(map, '9'), stepNamed(map, 'ABC-E002'), stepNamed(map, 'demande'), stepNamed(map, '2.5')]).toEqual(Array(4).fill({ refusal: 'unknown' }));
    expect([stepNamed(map, '1'), stepNamed(map, 'vis-e004')]).toEqual(Array(2).fill({ refusal: 'without_content' }));
    expect(stepNamed(map, '3')).toEqual({ step: map.steps[2] });
  });

  it('a number two steps bear names none: the whole code does', () => {
    const twice = sampleMap({ steps: [...map.steps, stepOf('s9', 'l1', 5, { code: 'ACH-E002', label: 'Commander' })] });
    expect(stepNamed(twice, '2')).toEqual({ refusal: 'unknown' });
    expect(stepNamed(twice, 'ACH-E002')).toEqual({ step: twice.steps[4] });
  });
});

describe('the image a paste brings alone (cadrage R10)', () => {
  it('an image without text is taken; the first image among the files', () => {
    const jpeg = new File(['jpeg'], 'photo.jpg', { type: 'image/jpeg' });
    expect(imageAlone(carried([png]))).toBe(png);
    expect(imageAlone(carried([new File(['x'], 'notes.txt', { type: 'text/plain' }), jpeg, png]))).toBe(jpeg);
  });

  it('an image beside a text is the paste of a text (a spreadsheet gives both); a text alone, files without image and nothing bring no image', () => {
    expect(imageAlone(carried([png], { 'text/plain': 'A1\tB1' }))).toBeNull();
    expect(imageAlone(carried([], { 'text/plain': 'Vérifier la demande' }))).toBeNull();
    expect(imageAlone(carried([new File(['x'], 'notes.txt', { type: 'text/plain' })]))).toBeNull();
    expect([imageAlone(null), imageAlone(carried([]))]).toEqual([null, null]);
  });

  it('an image copied from a page comes with its markup and no text: it is taken; an empty text beside it does not hide it', () => {
    expect(imageAlone(carried([png], { 'text/html': '<img src="x">' }))).toBe(png);
    expect(imageAlone(carried([png], { 'text/plain': '  ' }))).toBe(png);
    expect(filesOf(carried([png]))).toEqual([png]);
  });
});

describe('the steps of a cell that take an image', () => {
  it('those with a sheet, in the order of the cell', () => {
    expect(stepsTaking(map, ['VIS-E001', 'VIS-E002']).map((step) => step.id)).toEqual(['s2']);
    expect(stepsTaking(map, ['VIS-E004'])).toEqual([]);
  });
});

describe('the menu of a thumbnail', () => {
  const documents = [{ document_id: 'd1', name: 'Bon de commande', direction: 'output' as const }, { document_id: 'd2', name: 'Devis', direction: 'input' as const }, { document_id: 'd3', name: 'Facture', direction: 'output' as const }];
  const step = stepOf('s2', 'l1', 1, { markers: { documents, pain_points: [] } });
  const item = (link: { step_id?: string | null; document_id?: string | null }, under: typeof step | null, held = false): StripItem =>
    ({ key: 'k', image: { ...imageOf('a1'), ...link }, step: under, tint: 1, held });
  const ids = (choices: ReturnType<typeof thumbChoices>) => choices.map((choice) => (choice.id === 'document' ? `document:${choice.documentId}` : choice.id));

  it('who may not change the map is offered nothing, whatever the image', () => {
    expect([thumbChoices(item({ step_id: 's2' }, step), false), thumbChoices(item({}, null), false), thumbChoices(item({ document_id: 'd1' }, null, true), false)]).toEqual([[], [], []]);
  });

  it('under its step: open, another step, one step more, the documents the step produces, the link taken away, the image removed', () => {
    expect(ids(thumbChoices(item({ step_id: 's2' }, step), true))).toEqual(['open', 'move', 'also', 'document:d1', 'document:d3', 'detach', 'remove']);
  });

  it('linked to a document: the other documents produced, and the document unlinked', () => {
    expect(ids(thumbChoices(item({ step_id: 's2', document_id: 'd1' }, step), true))).toEqual(['open', 'move', 'also', 'document:d3', 'no_document', 'detach', 'remove']);
  });

  it('under a step that only receives its document: opened, or shown under one step more', () => {
    expect(ids(thumbChoices(item({ step_id: 's7', document_id: 'd2' }, step), true))).toEqual(['open', 'also']);
  });

  it('a free image of the map goes to a step; the image of a document of a remainder is opened or removed, never linked', () => {
    expect(ids(thumbChoices(item({}, null), true))).toEqual(['open', 'to_step', 'remove']);
    expect(ids(thumbChoices(item({ step_id: null, document_id: 'd1' }, null, true), true))).toEqual(['open', 'remove']);
  });
});
