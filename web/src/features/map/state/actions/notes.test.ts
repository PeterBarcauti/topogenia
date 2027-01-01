// notes.test.ts
// The writes of the workshop notes, of the marks « to check » and of the images joined to a map (3.6, lot 13, task 13.26): each route with its version and its body, nothing sent when nothing changes, a refusal given back to the form that asked.

import { createMapEditor } from '../editor.ts';
import { fakeApi, type FakeReply } from '../../../../test/fakeApi.ts';
import { sourceOf } from '../../../../test/editor.tsx';
import { MAP_ID, PROJECT_ID, replyOf } from '../../../../test/maps.ts';
import { headerNoteOf, imageOf, MAP_RIGHTS, noteOf, notedMap } from '../../../../test/workshopNotes.ts';
import { attachImage, attachmentContent, removeImage, replaceImage } from './attachments.ts';
import { canReplay, replay } from './history.ts';
import { createNote, editNote, fileNote, moveNote, rankNote, reanchorNote, removeNote, translateNote } from './notes.ts';
import { liftAllMarks, liftMark } from './reviewMarks.ts';

const START = notedMap([noteOf('n1', { version: 4, offset_x: 10, offset_y: 20 }), noteOf('n2', { sort_order: 1 }), headerNoteOf('h1', { version: 2 })],
  { attachments: [imageOf('i1', { version: 3 })] });
const done = (map = START, overrides = {}): FakeReply => ({ json: replyOf(map, overrides) });

/** An editor whose map is read, and what it notified. */
async function editorOf(map = START, ...next: (typeof START)[]) {
  const said: [string, string | undefined][] = [];
  const editor = createMapEditor({ source: sourceOf(map, ...next), storage: null, notify: (text, kind) => said.push([text, kind]) });
  await editor.store.getState().load(MAP_ID);
  return { editor, said };
}

describe('the notes written (cadrage 2.7, routes of 13.22)', () => {
  it('creates one on its step, on its flow or on the map, without a place nor a colour', async () => {
    const sent = fakeApi({ [`POST /api/maps/${MAP_ID}/notes`]: done() });
    const { editor } = await editorOf();
    expect(await createNote(editor, { kind: 'step', id: 's2' }, 'À revoir')).toBeNull();
    await createNote(editor, { kind: 'flow', id: 'f1' }, 'Délai ?');
    await createNote(editor, { kind: 'map', id: MAP_ID }, 'Légende');
    expect(sent.map((call) => call.body)).toEqual([
      { text: 'À revoir', step_id: 's2', flow_id: null, offset_x: null, offset_y: null, ink_color: null },
      { text: 'Délai ?', step_id: null, flow_id: 'f1', offset_x: null, offset_y: null, ink_color: null },
      { text: 'Légende', step_id: null, flow_id: null, offset_x: null, offset_y: null, ink_color: null },
    ]);
  });

  it('gives a refusal back in the words of the host, the map read again for a conflict, nothing notified twice', async () => {
    const later = notedMap([noteOf('n1', { version: 9, text: 'Changée ailleurs' })]);
    const sent = fakeApi({ 'PATCH /api/notes/n1': [{ refused: 409, code: 'CONFLIT_VERSION', message: 'Cette note a été modifiée entre-temps.' }, done()] });
    const { editor, said } = await editorOf(START, later);
    expect(await editNote(editor, 'n1', 'Mon texte')).toBe('Cette note a été modifiée entre-temps.');
    expect(said).toEqual([]);
    expect(await editNote(editor, 'n1', 'Mon texte')).toBeNull();
    expect(sent.map((call) => [call.headers.get('If-Match'), call.body])).toEqual([['"4"', { text: 'Mon texte' }], ['"9"', { text: 'Mon texte' }]]);
  });

  it('never sends an empty change: the same text, the same place, the same object, the last rank', async () => {
    const sent = fakeApi({});
    const { editor } = await editorOf();
    expect(await editNote(editor, 'n1', 'Remarque n1')).toBeNull();
    await moveNote(editor, 'n1', { x: 10, y: 20 });
    await reanchorNote(editor, 'n1', { kind: 'step', id: 's2' });
    await rankNote(editor, 'n1', -1);
    await rankNote(editor, 'n2', 1);
    expect(sent).toEqual([]);
  });

  it('moves, hangs on another object, ranks, files into the sheet and deletes, each with the version of the note', async () => {
    const sent = fakeApi({
      'PATCH /api/notes/n1': done(), 'PUT /api/notes/n1/rank': done(), 'POST /api/notes/n1/file-into-sheet': done(), 'DELETE /api/notes/n1': done(),
    });
    const { editor } = await editorOf();
    await moveNote(editor, 'n1', { x: -30, y: 45 });
    await reanchorNote(editor, 'n1', { kind: 'flow', id: 'f2' });
    await reanchorNote(editor, 'n1', { kind: 'map', id: MAP_ID });
    await rankNote(editor, 'n1', 1);
    await fileNote(editor, 'n1');
    expect(await removeNote(editor, 'n1')).toBeNull();
    expect(sent.map((call) => [call.method, call.path, call.headers.get('If-Match'), call.body])).toEqual([
      ['PATCH', '/api/notes/n1', '"4"', { offset_x: -30, offset_y: 45 }],
      ['PATCH', '/api/notes/n1', '"4"', { flow_id: 'f2' }],
      ['PATCH', '/api/notes/n1', '"4"', { map_id: MAP_ID }],
      ['PUT', '/api/notes/n1/rank', '"4"', { position: 1 }],
      ['POST', '/api/notes/n1/file-into-sheet', '"4"', undefined],
      ['DELETE', '/api/notes/n1', '"4"', undefined],
    ]);
  });
});

describe('what a write of a note leaves around it', () => {
  it('filed into the sheet, then taken back, the sheet open is read again; a refusal is notified and the note stays', async () => {
    fakeApi({
      'POST /api/notes/n1/file-into-sheet': [{ refused: 400, code: 'TEXTE_TROP_LONG', message: 'La fiche est pleine.' }, done(START, { history: { undo: [{ operation_id: 'o1' }], redo: [] } })],
      [`POST /api/maps/${MAP_ID}/undo`]: done(START, { code: 'ranger_note' }),
    });
    const { editor, said } = await editorOf();
    const reads = () => editor.store.getState().sheetReading;
    await fileNote(editor, 'n1');
    expect([reads(), said, editor.store.getState().map?.notes?.length]).toEqual([0, [['La fiche est pleine.', 'error']], 3]);
    await fileNote(editor, 'n1');
    expect(reads()).toBe(1);
    await replay(editor, 'undo');
    expect(reads()).toBe(2);
  });

  it('a contributor’s write leaves the stack of Ctrl+Z as it was: the reply carries no operation', async () => {
    const mine = notedMap([noteOf('n1')], { rights: MAP_RIGHTS.contributor });
    fakeApi({ [`POST /api/maps/${MAP_ID}/notes`]: done(mine, { operation_id: null, history: null }) });
    const { editor } = await editorOf(mine);
    const before = editor.store.getState().history;
    await createNote(editor, { kind: 'step', id: 's2' }, 'Ma note');
    expect(editor.store.getState().history).toBe(before);
    expect(canReplay(editor.store.getState(), 'undo')).toBe(false);
  });

  it('a note created shows, even when the notes were hidden', async () => {
    fakeApi({ [`POST /api/maps/${MAP_ID}/notes`]: done() });
    const { editor } = await editorOf();
    editor.preferences.getState().set('hideNotes', true);
    await createNote(editor, { kind: 'step', id: 's2' }, 'Nouvelle');
    expect(editor.preferences.getState().hideNotes).toBe(false);
  });

  it('writes its translation by the route of the texts of the project, then reads the map again', async () => {
    const translated = notedMap([noteOf('n1', { version: 5, translations: { en: 'To check' } })]);
    const sent = fakeApi({ [`PUT /api/projects/${PROJECT_ID}/translations/note/n1`]: { json: {} } });
    const { editor } = await editorOf(START, translated);
    expect(await translateNote(editor, 'n1', { en: 'To check' })).toBeNull();
    expect(sent.map((call) => [call.headers.get('If-Match'), call.body])).toEqual([['"4"', { field: 'text', translations: { en: 'To check' } }]]);
    expect(editor.store.getState().map?.notes?.[0]?.translations).toEqual({ en: 'To check' });
  });
});

describe('the marks « to check » lifted (cadrage 2.9)', () => {
  it('lifts the one of a lane, a step, a flow or a note with its version, and those of the whole map without one', async () => {
    const sent = fakeApi({
      'DELETE /api/lanes/l1/review-mark': done(), 'DELETE /api/steps/s1/review-mark': done(), 'DELETE /api/flows/f1/review-mark': done(), 'DELETE /api/notes/n1/review-mark': done(),
      [`DELETE /api/maps/${MAP_ID}/review-marks`]: done(),
    });
    const { editor } = await editorOf();
    for (const object of [{ kind: 'lane', id: 'l1' }, { kind: 'step', id: 's1' }, { kind: 'flow', id: 'f1' }, { kind: 'note', id: 'n1' }] as const) await liftMark(editor, object);
    await liftAllMarks(editor);
    expect(sent.map((call) => [call.path, call.headers.get('If-Match')])).toEqual([
      ['/api/lanes/l1/review-mark', '"1"'], ['/api/steps/s1/review-mark', '"1"'], ['/api/flows/f1/review-mark', '"1"'], ['/api/notes/n1/review-mark', '"4"'],
      [`/api/maps/${MAP_ID}/review-marks`, null],
    ]);
  });
});

describe('the images joined (cadrage 2.10)', () => {
  const picture = { blob: new Blob(['octets'], { type: 'image/png' }), name: 'schéma.png' };

  it('joins, replaces and removes one: its kind, its name in the header, the version of the one it touches', async () => {
    const sent = fakeApi({ [`POST /api/maps/${MAP_ID}/attachments`]: done(START, { id: 'i2' }), 'PUT /api/attachments/i1/content': done(START, { id: 'i9' }), 'DELETE /api/attachments/i1': done() });
    const { editor } = await editorOf();
    expect(await attachImage(editor, picture, 'diagram')).toEqual({ id: 'i2' });
    expect(await replaceImage(editor, 'i1', picture)).toEqual({ id: 'i9' });
    expect(await removeImage(editor, 'i1')).toEqual({ id: null });
    expect(sent.map((call) => [call.method, call.query.get('kind'), call.headers.get('X-File-Name'), call.headers.get('If-Match')])).toEqual([
      ['POST', 'diagram', encodeURIComponent('schéma.png'), null], ['PUT', 'photo', encodeURIComponent('schéma.png'), '"3"'], ['DELETE', null, null, '"3"'],
    ]);
  });

  it('gives the refusal of the host back, and reads the bytes of an image or why they are not read', async () => {
    fakeApi({
      [`POST /api/maps/${MAP_ID}/attachments`]: { refused: 409, code: 'PIECES_LIMITE', message: '20 images au plus.' },
      'GET /api/attachments/i1/content': [{ text: 'octets' }, { refused: 409, code: 'PIECE_JOINTE_ILLISIBLE', message: 'L’image i1.png est illisible.' }],
    });
    const { editor } = await editorOf();
    expect(await attachImage(editor, picture, 'photo')).toEqual({ refusal: '20 images au plus.', code: 'PIECES_LIMITE' });
    expect(await (await attachmentContent('i1', new AbortController().signal)).text()).toBe('octets');
    await expect(attachmentContent('i1', new AbortController().signal)).rejects.toMatchObject({ code: 'PIECE_JOINTE_ILLISIBLE' });
  });
});
