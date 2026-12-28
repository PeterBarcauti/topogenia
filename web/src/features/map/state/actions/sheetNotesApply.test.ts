// sheetNotesApply.test.ts
// The application of a sheet proposed from the notes of its step (3.6, lot 6 bis, ADR 143 and 144): the gate of the sheet first (the writes of the sheets waited for, then the mark of the step), then the sheet saved by its own route with the version of the reply, the map read again; a sheet changed since its reading refused, nothing written; another refusal told.

import type { Schema } from '../../../../api/client.ts';
import { trackWrites } from '../../../../shared/state/pendingWrites.ts';
import { callsTo, fakeApi } from '../../../../test/fakeApi.ts';
import { editorOf } from '../../../../test/editorStore.ts';
import { sampleMap } from '../../../../test/maps.ts';
import { sheetViewOf } from '../../../../test/sheets.ts';
import { applySheetNotes } from './sheetNotesApply.ts';

const SHEET = '/api/steps/s2/sheet';

const BODY: Schema<'SaveSheetBody'> = { fields: { purpose: { value: 'Vérifier la demande', number: null } }, procedure: [], free_text: '﻿Notes﻿', rules: ['RG-01'] };

const write = { stepId: 's2', version: 3, body: BODY };

/** A queue of writes followed by the page, whose sending ends when the test says, saved or not. */
function queueOf() {
  let unsaved = true;
  let end: () => void = () => undefined;
  const flushed = new Promise<void>((resolve) => { end = resolve; });
  const stop = trackWrites({ unsaved: () => unsaved, flush: () => flushed });
  return {
    answer(saved: boolean) {
      unsaved = !saved;
      end();
    },
    stop,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the application of a sheet proposed from its notes (ADR 143, ADR 144)', () => {
  it('applies by the route of the sheet with the version of the reply, the rules cited and the notes as the host read them', async () => {
    const sent = fakeApi({ [`PUT ${SHEET}`]: { json: sheetViewOf({ status: 'draft', version: 4 }) } });
    const { editor } = await editorOf(sampleMap(), sampleMap({ name: 'Visites relues' }));
    expect(await applySheetNotes(editor, write)).toBe('applied');
    const [put] = callsTo(sent, 'PUT', SHEET);
    expect([put?.body, put?.headers.get('If-Match')]).toEqual([BODY, '"3"']);
    // The map read again: the gauges and the documents of the sheet are on it.
    expect(editor.store.getState().map?.name).toBe('Visites relues');
  });

  it('waits for the writes of the sheets before applying, sends nothing when they fail, and the card says a sheet entry is not saved', async () => {
    const sent = fakeApi({ [`PUT ${SHEET}`]: { json: sheetViewOf() } });
    const { editor } = await editorOf(sampleMap());
    const failing = queueOf();
    const refused = applySheetNotes(editor, write);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(callsTo(sent, 'PUT', SHEET)).toHaveLength(0);
    failing.answer(false);
    expect(await refused).toBe('unsaved');
    expect(callsTo(sent, 'PUT', SHEET)).toHaveLength(0);
    failing.answer(true);
    failing.stop();
    const saving = queueOf();
    const applied = applySheetNotes(editor, write);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(callsTo(sent, 'PUT', SHEET)).toHaveLength(0);
    saving.answer(true);
    expect(await applied).toBe('applied');
    expect(callsTo(sent, 'PUT', SHEET)).toHaveLength(1);
    saving.stop();
  });

  it('a marked step: Apply inactive, the card says to reopen the sheet', async () => {
    const sent = fakeApi({ [`PUT ${SHEET}`]: { json: sheetViewOf() }, 'PUT /api/steps/s3/sheet': { json: sheetViewOf({ step_id: 's3' }) } });
    const { editor } = await editorOf(sampleMap());
    editor.sheetMarks.getState().mark('s2');
    expect(await applySheetNotes(editor, write)).toBe('lost');
    // The mark of another step does not hold this one back.
    expect(await applySheetNotes(editor, { ...write, stepId: 's3' })).toBe('applied');
    expect(callsTo(sent, 'PUT', SHEET)).toHaveLength(0);
    expect(callsTo(sent, 'PUT', '/api/steps/s3/sheet')).toHaveLength(1);
  });

  it('a sheet changed since the reading: nothing written, the card says it', async () => {
    const sent = fakeApi({ [`PUT ${SHEET}`]: { refused: 409, code: 'CONFLIT_VERSION', message: 'Modifié entre-temps.' } });
    const { editor, notes } = await editorOf(sampleMap(), sampleMap({ name: 'Visites relues' }));
    expect(await applySheetNotes(editor, write)).toBe('changed');
    expect(callsTo(sent, 'PUT', SHEET).map((call) => call.headers.get('If-Match'))).toEqual(['"3"']);
    // The card says it: no notification besides, the map not read again.
    expect([notes, editor.store.getState().map?.name]).toEqual([[], 'Visites']);
  });

  it('another refusal of the host is told, nothing written', async () => {
    fakeApi({ [`PUT ${SHEET}`]: { refused: 403, code: 'ACCES_REFUSE', message: 'Accès refusé.' } });
    const { editor, notes } = await editorOf(sampleMap(), sampleMap({ name: 'Visites relues' }));
    expect(await applySheetNotes(editor, write)).toBe('failed');
    expect([notes, editor.store.getState().map?.name]).toEqual([[['Accès refusé.', 'error']], 'Visites']);
  });
});
