// sheet.test.ts
// What the sheet asks of the editor of the map: the gauge shown without reading the map, the person responsible by a write of the map, the map read again after the writes, one panel docked; what is typed in the sheet sent before an undo, a redo or a deletion (annex B 4, B-2.6-11, audit 3.5 FIAB-05).

import { act, fireEvent, screen } from '@testing-library/react';
import type { Schema } from '../../../../api/client.ts';
import { i18next } from '../../../../shared/i18n/i18n.ts';
import { trackWrites } from '../../../../shared/state/pendingWrites.ts';
import { openSheetOf, showEditor } from '../../../../test/editor.tsx';
import { callsTo, fakeApi } from '../../../../test/fakeApi.ts';
import { editorOf } from '../../../../test/editorStore.ts';
import { MAP_ID, PROJECT_ID, replyOf, sampleMap, sheetOf } from '../../../../test/maps.ts';
import { sheetViewOf } from '../../../../test/sheets.ts';
import { SAVE_DELAY } from '../../../sheet/state/autoSave.ts';
import { deleteLaneWith } from './lanes.ts';
import { assignStep, showSheetSummary, watchSidePanel } from './sheet.ts';
import { deleteMacro } from './steps.ts';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the gauge of the step (B-4-50, B-2.6-11)', () => {
  it('takes the summary of the sheet on its step without reading the map, and changes nothing for the same summary or a step gone', async () => {
    const { editor } = await editorOf(sampleMap(), sampleMap({ name: 'Visites relues' }));
    const summary = sheetOf({ status: 'draft', completeness: 40, frequency: 'weekly', duration_minutes: 20 });
    showSheetSummary(editor, 's2', summary);
    await new Promise((resolve) => setTimeout(resolve, 20));
    const map = editor.store.getState().map;
    expect([map?.steps.find((step) => step.id === 's2')?.sheet, map?.steps.find((step) => step.id === 's3')?.sheet, map?.name]).toEqual([summary, sheetOf(), 'Visites']);
    showSheetSummary(editor, 's2', { ...summary });
    showSheetSummary(editor, 'gone', summary);
    expect(editor.store.getState().map).toBe(map);
  });

  it('keeps the summary when the map is shown in another language, then when a translation previewed ends (audit 5.3)', async () => {
    const { editor } = await editorOf(sampleMap());
    const summary = sheetOf({ status: 'validated', completeness: 100, frequency: 'daily', duration_minutes: 15 });
    showSheetSummary(editor, 's2', summary);
    const sheetOfS2 = () => editor.store.getState().map?.steps.find((step) => step.id === 's2')?.sheet;
    editor.store.getState().show({ language: 'en', origin: 'fr', locked: true });
    expect([sheetOfS2(), editor.store.getState().map?.rights.structure]).toEqual([summary, false]);
    editor.store.getState().preview({ language: 'pt', texts: {} });
    editor.store.getState().preview(null);
    expect(sheetOfS2()).toEqual(summary);
  });
});

describe('the person responsible (B-4-15)', () => {
  it('is sent by PATCH with the version of the step, the map of the reply is taken; null gives the sheet to nobody in particular', async () => {
    const answered = sampleMap({ steps: sampleMap().steps.map((step) => (step.id === 's2' ? { ...step, assignee_user_id: 'u1', version: 2 } : step)) });
    const sent = fakeApi({ 'PATCH /api/steps/s2': { json: replyOf(answered) } });
    const { editor } = await editorOf(sampleMap());
    expect(await assignStep(editor, 's2', 'u1')).toBe(true);
    expect(await assignStep(editor, 's2', null)).toBe(true);
    const calls = callsTo(sent, 'PATCH', '/api/steps/s2');
    expect(calls.map((call) => [call.body, call.headers.get('If-Match')])).toEqual([[{ assignee_user_id: 'u1' }, '"1"'], [{ assignee_user_id: null }, '"2"']]);
    expect(editor.store.getState().map?.steps.find((step) => step.id === 's2')?.assignee_user_id).toBe('u1');
  });

  it('a refusal, or a step gone, gives false', async () => {
    fakeApi({ 'PATCH /api/steps/s2': { refused: 403, code: 'DROITS_INSUFFISANTS' } });
    const { editor, notes } = await editorOf(sampleMap());
    expect([await assignStep(editor, 's2', 'u1'), await assignStep(editor, 'gone', 'u1')]).toEqual([false, false]);
    expect(notes).toHaveLength(1);
  });
});

describe('the map read again after a write of the sheet', () => {
  it('waits for the writes sent before it, then reads the map of the editor', async () => {
    let answer: (response: Response) => void = () => undefined;
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((resolve) => { answer = resolve; })));
    const changed = sampleMap({ name: 'Visites relues' });
    const { editor } = await editorOf(sampleMap(), changed);
    const writing = assignStep(editor, 's2', 'u1');
    const reading = editor.reload();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(editor.store.getState().map?.name).toBe('Visites');
    answer(new Response(JSON.stringify(replyOf(sampleMap())), { status: 200 }));
    await writing;
    await reading;
    expect(editor.store.getState().map?.name).toBe('Visites relues');
  });
});

describe('one panel docked on the right (spec 9.5)', () => {
  it('a sheet opened closes the remainder, the remainder opened closes the sheet; the other floating elements leave the sheet open', async () => {
    const { editor } = await editorOf(sampleMap());
    const stop = watchSidePanel(editor);
    editor.floating.getState().open({ kind: 'remainder' });
    editor.store.setState({ openSheet: 's2' });
    expect([editor.store.getState().openSheet, editor.floating.getState().floating]).toEqual(['s2', null]);
    editor.floating.getState().open({ kind: 'matrix' });
    editor.store.setState({ openSheet: 's3' });
    expect([editor.store.getState().openSheet, editor.floating.getState().floating]).toEqual(['s3', { kind: 'matrix' }]);
    editor.floating.getState().open({ kind: 'remainder' });
    expect([editor.store.getState().openSheet, editor.floating.getState().floating]).toEqual([null, { kind: 'remainder' }]);
    stop();
    editor.store.setState({ openSheet: 's3' });
    expect(editor.floating.getState().floating).toEqual({ kind: 'remainder' });
  });

  it('the value stream layer turned on closes the sheet, the remainder and the assistant; its panel lies under those opened later (spec 3.0 section 15.2)', async () => {
    const { editor } = await editorOf(sampleMap());
    const stop = watchSidePanel(editor);
    editor.store.setState({ openSheet: 's2' });
    editor.assistant.getState().setOpen(true);
    editor.floating.getState().open({ kind: 'remainder' });
    editor.preferences.getState().set('showValueStream', true);
    expect([editor.store.getState().openSheet, editor.floating.getState().floating, editor.assistant.getState().open]).toEqual([null, null, false]);
    editor.store.setState({ openSheet: 's3' });
    editor.assistant.getState().setOpen(true);
    expect([editor.store.getState().openSheet, editor.assistant.getState().open, editor.preferences.getState().showValueStream]).toEqual([null, true, true]);
    stop();
  });

  it('the layer « Analyse » turned on closes them as well, so that its panel shows (audit 3.1 V2, 5.1)', async () => {
    const { editor } = await editorOf(sampleMap());
    const stop = watchSidePanel(editor);
    for (const opened of ['sheet', 'assistant', 'remainder'] as const) {
      editor.preferences.getState().set('showAnalysis', false);
      if (opened === 'sheet') editor.store.setState({ openSheet: 's2' });
      if (opened === 'assistant') editor.assistant.getState().setOpen(true);
      if (opened === 'remainder') editor.floating.getState().open({ kind: 'remainder' });
      editor.preferences.getState().set('showAnalysis', true);
      expect([opened, editor.store.getState().openSheet, editor.floating.getState().floating, editor.assistant.getState().open]).toEqual([opened, null, null, false]);
    }
    // Turned off, the layer leaves alone what is open.
    editor.store.setState({ openSheet: 's3' });
    editor.preferences.getState().set('showAnalysis', false);
    expect(editor.store.getState().openSheet).toBe('s3');
    stop();
  });
});

const MAP_PATH = `/api/maps/${MAP_ID}`;
const SHEET_OF_S2 = '/api/steps/s2/sheet';
const answer = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));
const historyOf = (undo: string[], redo: string[] = []) => ({
  undo: undo.map((kind) => ({ operation_id: `op-${kind}`, kind, at: '2026-10-28T08:00:00Z' })),
  redo: redo.map((kind) => ({ operation_id: `op-${kind}`, kind, at: '2026-10-28T08:00:00Z' })),
});
/** The sample map without the step s2 and its flows: the map an undo of its creation, or its deletion, gives back. */
const withoutS2 = () => {
  const map = sampleMap();
  return { ...map, steps: map.steps.filter((step) => step.id !== 's2'), flows: map.flows.filter((flow) => flow.source_step_id !== 's2' && flow.target_step_id !== 's2') };
};

/** What the host reads: the sheet of s2, the project, its rule set (read again after a change of the steps). */
const READS: Record<string, unknown> = {
  [`GET ${SHEET_OF_S2}`]: sheetViewOf(),
  [`GET /api/projects/${PROJECT_ID}`]: { members: [], sharing_group_label: null },
  [`GET /api/projects/${PROJECT_ID}/rules`]: { project_version: 3, language: 'fr', rule_set: null, rules: [], unknown: [], retired_still_cited: [] },
};

/**
 * A host where the step s2 lives until the write given is received, unless it stays: its sheet is saved while it lives,
 * then refused as the host refuses a step gone (404 INTROUVABLE, `ProjectWorkspace.LiveStep`); the writes received, in
 * their order.
 */
function hostOfS2(write: string, reply: Schema<'StructureReply'>, stays = false): string[] {
  const writes: string[] = [];
  let alive = true;
  vi.stubGlobal('fetch', vi.fn((input: string, init?: RequestInit) => {
    const call = `${(init?.method ?? 'GET').toUpperCase()} ${new URL(input, 'http://localhost').pathname}`;
    if (call in READS) return answer(READS[call]);
    writes.push(call);
    if (call === write) {
      alive = stays;
      return answer(reply);
    }
    if (call === `PUT ${SHEET_OF_S2}`) return alive ? answer(sheetViewOf({ status: 'draft', version: 1 })) : answer({ code: 'INTROUVABLE', message: 'Élément introuvable.', details: {} }, 404);
    return Promise.reject(new Error(`No fake reply for ${call}.`));
  }));
  return writes;
}

/** The map shown with the history given, the sheet of s2 open and unfolded, a word typed in it: its saving waits for its delay. */
async function typedInSheetOfS2(history: ReturnType<typeof historyOf>) {
  const shown = await showEditor(sampleMap());
  shown.editor.store.setState({ sheetsUnfolded: true, history });
  openSheetOf(shown.canvas, 's2');
  fireEvent.change(await screen.findByTestId('sheet-purpose'), { target: { value: 'Vérifier' } });
  return shown;
}

/** Lets the delay of the saving of the sheet go by, and a little more. */
const pastTheDelay = () => act(() => new Promise<void>((resolve) => { setTimeout(resolve, SAVE_DELAY + 200); }));

describe('an undo, a redo or a deletion within the delay of a typing in the sheet open (audit 3.5, FIAB-05, gesture a)', () => {
  beforeEach(async () => {
    await i18next.changeLanguage('fr');
  });

  // The first render of React Flow in the file, under the load of the whole suite, then the delay of the saving: a delay of
  // its own (P6-T06, F-34).
  it('Ctrl+Z: the typing leaves first and is answered, then the undo takes the step away; nothing leaves later for the step gone, no error', { timeout: 30_000 }, async () => {
    const writes = hostOfS2(`POST ${MAP_PATH}/undo`, replyOf(withoutS2(), { code: 'creer_etape', history: historyOf([], ['creer_etape']) }));
    const { notes } = await typedInSheetOfS2(historyOf(['creer_etape']));
    fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true });
    await vi.waitFor(() => {
      expect(screen.queryByTestId('sheet-panel')).toBeNull();
    });
    await pastTheDelay();
    expect([writes, notes]).toEqual([[`PUT ${SHEET_OF_S2}`, `POST ${MAP_PATH}/undo`], [['Annulé : ajout d’étape', undefined]]]);
  });

  it('Ctrl+Y: the same for a redo that takes the step away', async () => {
    const writes = hostOfS2(`POST ${MAP_PATH}/redo`, replyOf(withoutS2(), { code: 'supprimer', history: historyOf(['supprimer']) }));
    const { notes } = await typedInSheetOfS2(historyOf([], ['supprimer']));
    fireEvent.keyDown(document.body, { key: 'y', ctrlKey: true });
    await vi.waitFor(() => {
      expect(screen.queryByTestId('sheet-panel')).toBeNull();
    });
    await pastTheDelay();
    expect([writes, notes]).toEqual([[`PUT ${SHEET_OF_S2}`, `POST ${MAP_PATH}/redo`], [['Rétabli : suppression', undefined]]]);
  });

  it('Delete on the step whose sheet is open: the typing leaves first and is answered, then the deletion; nothing leaves later, no error', async () => {
    const writes = hostOfS2(`POST ${MAP_PATH}/deletion`, replyOf(withoutS2()));
    const { notes } = await typedInSheetOfS2(historyOf([]));
    fireEvent.keyDown(document.body, { key: 'Delete' });
    await vi.waitFor(() => {
      expect(screen.queryByTestId('sheet-panel')).toBeNull();
    });
    await pastTheDelay();
    expect([writes, notes]).toEqual([[`PUT ${SHEET_OF_S2}`, `POST ${MAP_PATH}/deletion`], []]);
  });

  it('an undo that leaves the step: the typing is on the host before the undo, sent once, still in its field', async () => {
    const writes = hostOfS2(`POST ${MAP_PATH}/undo`, replyOf(sampleMap(), { code: 'deplacer', history: historyOf([], ['deplacer']) }), true);
    const { notes } = await typedInSheetOfS2(historyOf(['deplacer']));
    fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true });
    await vi.waitFor(() => {
      expect(notes).toEqual([['Annulé : déplacement', undefined]]);
    });
    await pastTheDelay();
    expect(writes).toEqual([`PUT ${SHEET_OF_S2}`, `POST ${MAP_PATH}/undo`]);
    expect(screen.getByTestId('sheet-purpose')).toHaveValue('Vérifier');
  });

  it('a detailed step or a lane deleted with its steps waits as well for what is typed to be sent and answered', async () => {
    const sent = fakeApi({ 'DELETE /api/steps/s2': { json: replyOf(withoutS2()) }, 'DELETE /api/lanes/l2': { json: replyOf(sampleMap()) } });
    const { editor } = await editorOf(sampleMap());
    let waiting = true;
    const flushedAfter: number[] = [];
    const stop = trackWrites({
      unsaved: () => waiting,
      flush: () => {
        flushedAfter.push(sent.length);
        waiting = false;
        return Promise.resolve();
      },
    });
    await deleteMacro(editor, 's2', 'delete');
    waiting = true;
    await deleteLaneWith(editor, 'l2', 'delete');
    stop();
    expect([flushedAfter, sent.map((call) => `${call.method} ${call.path}`)]).toEqual([[0, 1], ['DELETE /api/steps/s2', 'DELETE /api/lanes/l2']]);
  });
});
