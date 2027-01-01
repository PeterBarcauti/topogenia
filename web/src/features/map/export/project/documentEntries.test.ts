// documentEntries.test.ts
// The images of the pages « Documents » of a map (3.7, lot A, D10): those of its steps in the order of its steps, then those of the map alone; an image several steps show written once with its steps named, whether one image of a document produced and received or the same content shown under one step more; the rows said of each.

import type { Schema } from '../../../../api/client.ts';
import { i18next } from '../../../../shared/i18n/i18n.ts';
import { laneOf, mapOf, stepOf } from '../../../../test/maps.ts';
import { imageOf } from '../../../../test/workshopNotes.ts';
import type { LinkedImage } from '../../documents/imageApi.ts';
import { DOCUMENT_ROWS_MAX, documentEntries, entryRows, STEP_ROWS_MAX } from './documentEntries.ts';

type StepView = Schema<'StepView'>;

const t = i18next.getFixedT('fr');
beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

const lanes = [laneOf('l1', 0)];
const marker = (id: string, name: string, direction: 'input' | 'output', more: Partial<Schema<'DocumentMarkerView'>> = {}): Schema<'DocumentMarkerView'> =>
  ({ document_id: id, name, direction, language: 'fr', translations: {}, ...more });
const step = (id: string, column: number, label: string, documents: Schema<'DocumentMarkerView'>[] = []): StepView =>
  stepOf(id, 'l1', column, { label, markers: { documents, pain_points: [] } });
const image = (id: string, link: Partial<LinkedImage> = {}): LinkedImage => ({ ...imageOf(id), ...link });
const mapWith = (steps: StepView[], attachments: LinkedImage[]) => mapOf({ id: 'm0', name: 'Visites', lanes, steps, attachments });
const told = (entries: ReturnType<typeof documentEntries>) => entries.map((entry) => [entry.image.id, entry.steps.map((shown) => shown.code), entry.documents.map((document) => document.name)]);

describe('the images of a map for the pages « Documents »', () => {
  it('come in the order of the steps of the map, whatever the order the images were joined in, then the images of the map alone', () => {
    const map = mapWith([step('a', 0, 'Accueillir'), step('b', 1, 'Facturer')], [image('free'), image('late', { step_id: 'b' }), image('early', { step_id: 'a' })]);
    expect(told(documentEntries(map))).toEqual([['early', ['VIS-E001'], []], ['late', ['VIS-E002'], []], ['free', [], []]]);
  });

  it('write once the image of a document a step produces and another receives, with both steps and the document named', () => {
    const order = marker('d1', 'Bon de commande', 'output');
    const map = mapWith([step('a', 0, 'Accueillir', [order]), step('b', 1, 'Facturer', [marker('d1', 'Bon de commande', 'input')])], [image('i1', { step_id: 'a', document_id: 'd1' })]);
    expect(told(documentEntries(map))).toEqual([['i1', ['VIS-E001', 'VIS-E002'], ['Bon de commande']]]);
  });

  it('write once the same content shown under one step more (two images of one name, type, weight and size), with its steps named; another name is another image', () => {
    const map = mapWith([step('a', 0, 'Accueillir'), step('b', 1, 'Facturer'), step('c', 2, 'Classer')], [
      image('i1', { step_id: 'a', name: 'Ecran.png' }), image('i2', { step_id: 'c', name: 'Ecran.png' }), image('i3', { step_id: 'b', name: 'Autre.png' }),
    ]);
    expect(told(documentEntries(map))).toEqual([['i1', ['VIS-E001', 'VIS-E003'], []], ['i3', ['VIS-E002'], []]]);
    const heavier = mapWith([step('a', 0, 'Accueillir'), step('c', 2, 'Classer')], [image('i1', { step_id: 'a', name: 'Ecran.png' }), image('i2', { step_id: 'c', name: 'Ecran.png', content_bytes: 4096 })]);
    expect(told(documentEntries(heavier)).map(([id]) => id)).toEqual(['i1', 'i2']);
  });

  it('keep among the images of the map the image no step shows: free, of a step no longer drawn, or of a document waiting in a remainder; never merged with the image of a step', () => {
    const map = mapWith([step('a', 0, 'Accueillir')], [image('i1', { step_id: 'a' }), image('i2'), image('gone', { step_id: 'zz' }), image('held', { step_id: null, document_id: 'd9' })]);
    expect(told(documentEntries(map))).toEqual([['i1', ['VIS-E001'], []], ['i2', [], []], ['gone', [], []], ['held', [], []]]);
  });

  it('a map without image gives none', () => {
    expect(documentEntries(mapWith([step('a', 0, 'Accueillir')], []))).toEqual([]);
  });
});

describe('the rows said of an image', () => {
  it('name each step by its code and its label in the language shown, the image by its name in the language of the map, the document of the sheet in its own', () => {
    const order = marker('d1', 'Bon de commande', 'output', { translations: { en: 'Purchase order' } });
    const first = stepOf('a', 'l1', 0, { label: 'Accueillir', translations: { en: 'Welcome' }, markers: { documents: [order], pain_points: [] } });
    const map = mapWith([first, step('b', 1, 'Facturer', [marker('d1', 'Bon de commande', 'input', { translations: { en: 'Purchase order' } })])], [image('i1', { step_id: 'a', document_id: 'd1', name: 'Bon.png' })]);
    const [entry] = documentEntries(map);
    if (entry === undefined) throw new Error('no entry');
    expect(entryRows(entry, map, t, 'en').map((row) => [row.label, row.text, row.face, row.language])).toEqual([
      ['Étape', 'VIS-E001 Welcome', 'bold', 'en'], ['', 'VIS-E002 Facturer', 'bold', 'fr'], ['Image', 'Bon.png', 'regular', 'fr'], ['Document', 'Purchase order', 'regular', 'en'],
    ]);
  });

  it('say of the image of a document waiting in a remainder that its document is to be filed, never that it is an image of the map', () => {
    const map = mapWith([], [image('i2', { name: 'Bon.png', document_id: 'gone' })]);
    const [entry] = documentEntries(map);
    if (entry === undefined) throw new Error('no entry');
    expect(entryRows(entry, map, t, 'fr').map((row) => [row.label, row.text, row.grey])).toEqual([['', 'Image d’un document à ranger', true], ['Image', 'Bon.png', false]]);
  });

  it('say « Image de la carte » in grey for an image no step shows', () => {
    const map = mapWith([], [image('i2', { name: 'Plan.png' })]);
    const [entry] = documentEntries(map);
    if (entry === undefined) throw new Error('no entry');
    expect(entryRows(entry, map, t, 'fr').map((row) => [row.label, row.text, row.grey])).toEqual([['', 'Image de la carte', true], ['Image', 'Plan.png', false]]);
  });

  it('name twelve steps at most, then an ellipsis: the image keeps its room on the page', () => {
    const receivers = Array.from({ length: 15 }, (_, index) => step(`s${String(index)}`, index, `Étape ${String(index)}`, [marker('d1', 'Bon', 'input')]));
    const map = mapWith(receivers, [image('i1', { step_id: 's0', document_id: 'd1' })]);
    const [entry] = documentEntries(map);
    if (entry === undefined) throw new Error('no entry');
    const rows = entryRows(entry, map, t, 'fr');
    expect([entry.steps.length, STEP_ROWS_MAX, rows.filter((row) => row.face === 'bold').length, rows[STEP_ROWS_MAX]?.text]).toEqual([15, 12, 13, '\u2026']);
  });

  it('name four documents at most, then an ellipsis: with twelve steps the image still has its room on a sheet in landscape (relecture A.10, m2)', () => {
    const [entry] = documentEntries(mapWith([step('a', 0, 'Accueillir', [])], [image('i1', { step_id: 'a' })]));
    if (entry === undefined) throw new Error('no entry');
    const many = { ...entry, documents: Array.from({ length: 7 }, (_, index) => marker(`d${String(index)}`, `Document ${String(index)}`, 'output')) };
    const rows = entryRows(many, mapWith([], []), t, 'fr').slice(2);
    expect([DOCUMENT_ROWS_MAX, rows.map((row) => [row.label, row.text])]).toEqual([4, [['Document', 'Document 0'], ['', 'Document 1'], ['', 'Document 2'], ['', 'Document 3'], ['', '\u2026']]]);
  });
});
