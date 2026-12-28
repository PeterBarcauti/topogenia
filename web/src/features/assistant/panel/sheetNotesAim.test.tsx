// sheetNotesAim.test.tsx
// A request of the panel aimed at the sheet of a step (ADR 144 points 2 and 4): the writes of the sheets waited for first, nothing sent and no turn added when they fail, a notification instead, the buttons of the turns kept; a marked step stops it with a turn that says to reopen the sheet; busy from its entry and free again whatever fails, one request for a double click; its aim, its map and the version of its prompt kept through copy and paste; no tile offers it.

import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { trackWrites } from '../../../shared/state/pendingWrites.ts';
import { showEditor } from '../../../test/editor.tsx';
import { callsTo, fakeApi, type FakeReply, type FakeRoutes } from '../../../test/fakeApi.ts';
import { MAP_ID, PROJECT_ID, sampleMap } from '../../../test/maps.ts';
import type { SheetGate } from '../../map/state/sheetMarks.ts';
import { createAssistantStore } from './assistantStore.ts';

const STATUS = `/api/maps/${MAP_ID}/assistant`;
const PROMPT = `${STATUS}/prompt`;
const REPLIES = `${STATUS}/replies`;
const REQUEST = 'Propose les rubriques de la fiche de cette étape à partir de ses notes.';
const UNSAVED = 'Une saisie de fiche n’est pas enregistrée : rien n’est envoyé.';
const LOST = 'Des notes de cette fiche n’ont pas été enregistrées. Rouvrez la fiche pour les vérifier.';
const REFUSED: FakeReply = { refused: 500, code: 'ERREUR_INTERNE', message: 'Erreur interne.' };
const PASTED = '{"form":"sheet","message":"","sheet":{}}';
const AIM = { mapId: MAP_ID, stepId: 's2' };

/** The state of the panel as the host reads it: a model called, or the copy and paste without a connector. */
const status = (mode: 'model' | 'copy_paste'): FakeReply => ({
  json: {
    mode, allowed: true, can_propose: true, empty_map: false, shows_cost: false, project_name: 'Visites', project_code: 'VIS',
    destination: { connector: mode === 'model' ? 'anthropic' : 'none', model: null, region: null, classification: 'internal', scope: 'project', map_name: 'Visites' },
    files: { files: 5, file_bytes: 1024, image_bytes: 1024, total_bytes: 4096, extensions: ['.pdf'], outdated: {} },
  },
});

/** The reply pasted read as a failure of its form: the host answered, nothing more. */
const unread: FakeReply = { json: { reply: null, failure: 'invalid_reply', detail: null } };

/** The panel of the assistant open on the sample map, its state read, the routes given. */
async function showPanel(mode: 'model' | 'copy_paste', routes: FakeRoutes = {}) {
  const sent = fakeApi({ [`GET /api/projects/${PROJECT_ID}`]: { json: { members: [], sharing_group_label: null } }, [`GET ${STATUS}`]: status(mode), ...routes });
  const shown = await showEditor(sampleMap());
  act(() => { shown.editor.assistant.getState().setOpen(true); });
  await vi.waitFor(() => { expect(shown.editor.assistant.getState().status?.mode).toBe(mode); });
  /** A request for the notes of s2, as the button of its sheet sends it. */
  const ask = () => act(() => shown.editor.assistant.getState().send(REQUEST, 'notes', [], AIM));
  return { ...shown, sent, ask };
}

/** The clipboard of the browser, which takes what the page writes in it. */
function clipboard() {
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.resolve(), readText: () => Promise.reject(new Error('no')) } });
}

/** The writes followed released at the end of each test, whatever it became. */
const releases: (() => void)[] = [];

/**
 * A typing of a sheet on its way to the host, followed by the writes: each sending answered when the test says, saved or
 * still unsaved, as a host that takes it or refuses it.
 */
function writesOnTheirWay() {
  let unsaved = true;
  let answer: () => void = () => undefined;
  let answered = new Promise<void>((resolve) => { answer = resolve; });
  const stop = trackWrites({ unsaved: () => unsaved, flush: () => answered });
  const release = () => {
    unsaved = false;
    answer();
    stop();
  };
  releases.push(release);
  return {
    /** Answers the sendings asked so far: saved, or left unsaved, the next sendings answered at once. */
    answer: (saved: boolean) => {
      unsaved = !saved;
      answer();
      answered = Promise.resolve();
    },
    release,
  };
}

const button = (testId: string) => screen.getByTestId<HTMLButtonElement>(testId);
const settled = () => act(() => new Promise<void>((resolve) => { setTimeout(resolve, 30); }));

beforeEach(async () => {
  await i18next.changeLanguage('fr');
  clipboard();
});

afterEach(() => {
  for (const release of releases.splice(0)) release();
  vi.unstubAllGlobals();
});

describe('the writes of the sheets waited for (ADR 144 point 4)', () => {
  it('a request aimed at a sheet waits for the writes of the sheets; when they fail, nothing is sent, a notification says it, no turn is added, and Try again and Read the reply stay active', async () => {
    const { editor, notes, sent, ask } = await showPanel('copy_paste', { [`POST ${PROMPT}`]: [REFUSED, { json: { prompt: 'Consigne', sheet_version: 3 } }], [`POST ${REPLIES}`]: unread });
    await ask();
    await ask();
    fireEvent.change(screen.getByTestId('assistant-pasted'), { target: { value: PASTED } });
    const turns = editor.assistant.getState().turns.map((turn) => turn.kind);
    expect(turns).toEqual(['request', 'failure', 'request', 'copied']);
    writesOnTheirWay().answer(false);
    await userEvent.click(button('assistant-retry'));
    await vi.waitFor(() => { expect(notes).toEqual([[UNSAVED, 'error']]); });
    await userEvent.click(button('assistant-read-pasted'));
    await vi.waitFor(() => { expect(notes).toEqual([[UNSAVED, 'error'], [UNSAVED, 'error']]); });
    await settled();
    expect([editor.assistant.getState().turns.map((turn) => turn.kind), callsTo(sent, 'POST', PROMPT).length, callsTo(sent, 'POST', REPLIES).length]).toEqual([turns, 2, 0]);
    expect([button('assistant-retry').disabled, button('assistant-read-pasted').disabled, editor.assistant.getState().running]).toEqual([false, false, false]);
    expect(screen.getByTestId('assistant-pasted')).toHaveValue(PASTED);
  });

  it('a marked step: nothing sent nor read, no request left in the thread, the panel says to reopen the sheet', async () => {
    const { editor, sent, ask } = await showPanel('copy_paste', { [`POST ${PROMPT}`]: { json: { prompt: 'Consigne', sheet_version: 3 } }, [`POST ${REPLIES}`]: unread });
    await ask();
    fireEvent.change(screen.getByTestId('assistant-pasted'), { target: { value: PASTED } });
    // The mark of another step stops nothing.
    act(() => { editor.sheetMarks.getState().mark('s3'); });
    act(() => { editor.sheetMarks.getState().mark('s2'); });
    await ask();
    await userEvent.click(button('assistant-read-pasted'));
    await settled();
    const thread = editor.assistant.getState().turns;
    expect(thread.map((turn) => turn.kind)).toEqual(['request', 'copied', 'failure', 'failure']);
    expect(thread.slice(2).map((turn) => (turn.kind === 'failure' ? [turn.failure, turn.retry] : null))).toEqual([['sheet_lost', null], ['sheet_lost', null]]);
    expect([callsTo(sent, 'POST', PROMPT).length, callsTo(sent, 'POST', REPLIES).length]).toEqual([1, 0]);
    const failures = screen.getAllByTestId('assistant-failure');
    expect(failures.map((failure) => [failure.textContent, within(failure).queryByTestId('assistant-retry')])).toEqual([[LOST, null], [LOST, null]]);
  });
});

describe('the panel busy (ADR 144 point 4)', () => {
  it('busy from the entry of the request, free again whatever fails', async () => {
    fakeApi({ [`POST ${PROMPT}`]: REFUSED });
    const gates: { resolve: (gate: SheetGate) => void; reject: (failure: unknown) => void }[] = [];
    const told: string[] = [];
    const store = createAssistantStore({
      mapId: () => MAP_ID, selection: () => ['VIS-E003'], notify: (text) => told.push(text),
      sheetReady: () => new Promise<SheetGate>((resolve, reject) => { gates.push({ resolve, reject }); }),
    });
    store.getState().setMode('copy_paste');
    const outcomes: ((gate: (typeof gates)[number]) => void)[] = [
      (gate) => { gate.resolve('unsaved'); }, (gate) => { gate.resolve('lost'); }, (gate) => { gate.reject(new Error('lost on the way')); },
      // Ready, the prompt refused by the host.
      (gate) => { gate.resolve('ready'); },
    ];
    for (const [index, outcome] of outcomes.entries()) {
      const asked = store.getState().send(REQUEST, 'notes', [], AIM);
      // Busy at once, before the gate answers: « Réessayer » and « Lire la réponse » wait.
      expect([store.getState().running, gates.length]).toEqual([true, index + 1]);
      const gate = gates[index];
      if (gate !== undefined) outcome(gate);
      await asked;
      expect(store.getState().running).toBe(false);
    }
    expect(told).toEqual([UNSAVED, UNSAVED]);
    expect(store.getState().turns.map((turn) => (turn.kind === 'failure' ? turn.failure : turn.kind))).toEqual(['sheet_lost', 'request', 'ERREUR_INTERNE']);
  });

  it('a double click on Try again sends one request', async () => {
    const { sent, ask } = await showPanel('copy_paste', { [`POST ${PROMPT}`]: [REFUSED, { json: { prompt: 'Consigne', sheet_version: 3 } }] });
    await ask();
    const writes = writesOnTheirWay();
    await userEvent.dblClick(button('assistant-retry'));
    writes.answer(true);
    await screen.findByTestId('assistant-copied');
    await settled();
    expect(callsTo(sent, 'POST', PROMPT)).toHaveLength(2);
  });
});

describe('the aim of a request kept (ADR 144 point 2)', () => {
  it('the aim stays on its step through copy and paste, another step clicked between', async () => {
    const { editor, canvas, sent, ask } = await showPanel('copy_paste', { [`POST ${PROMPT}`]: { json: { prompt: 'Consigne', sheet_version: 4 } }, [`POST ${REPLIES}`]: unread });
    await ask();
    // The chip of the request names the practice.
    expect(within(screen.getByTestId('assistant-request')).getByText('Ranger les notes')).toBeInTheDocument();
    const other = canvas.querySelector<HTMLElement>('.react-flow__node[data-id="s3"]');
    if (other !== null) fireEvent.click(other);
    expect(editor.store.getState().selection.steps).toEqual(['s3']);
    fireEvent.change(screen.getByTestId('assistant-pasted'), { target: { value: PASTED } });
    await userEvent.click(button('assistant-read-pasted'));
    await vi.waitFor(() => { expect(callsTo(sent, 'POST', REPLIES)).toHaveLength(1); });
    expect(callsTo(sent, 'POST', REPLIES)[0]?.body).toEqual({ intent: 'notes', request: REQUEST, selection: [], history: [], reply: PASTED, step: 's2', sheet_version: 4 });
    expect(callsTo(sent, 'POST', PROMPT)[0]?.body).toEqual({ intent: 'notes', request: REQUEST, selection: [], history: [], files: [], step: 's2' });
  });

  it('the copied turn keeps the version read with its prompt and sends it back with the paste', async () => {
    const sent = fakeApi({
      [`POST ${PROMPT}`]: [{ json: { prompt: 'Consigne 7', sheet_version: 7 } }, { json: { prompt: 'Consigne 8', sheet_version: 8 } }], [`POST ${REPLIES}`]: unread,
    });
    let shown = MAP_ID;
    const store = createAssistantStore({ mapId: () => shown, selection: () => [], sheetReady: () => Promise.resolve('ready') });
    store.getState().setMode('copy_paste');
    await store.getState().send(REQUEST, 'notes', [], AIM);
    // Asked again (a request again, a retry): its own prompt, its own version.
    await store.getState().send(REQUEST, 'notes', [], AIM);
    const copied = store.getState().turns.filter((turn) => turn.kind === 'copied').map((turn) => turn.id);
    // Another map shown meanwhile: the paste goes by the map of the step, taken at the request.
    shown = 'another-map';
    await store.getState().paste(copied[1] ?? 0, PASTED);
    await store.getState().paste(copied[0] ?? 0, PASTED);
    expect(callsTo(sent, 'POST', REPLIES).map((call) => (call.body as { sheet_version: number }).sheet_version)).toEqual([8, 7]);
    expect(sent.map((call) => call.path)).toEqual([PROMPT, PROMPT, REPLIES, REPLIES]);
  });
});

describe('the tiles of the panel (ADR 144 point 1)', () => {
  it('no tile of the panel offers the notes', async () => {
    await showPanel('model');
    const tiles = within(await screen.findByTestId('assistant-tiles')).getAllByRole('button').map((tile) => tile.getAttribute('data-testid'));
    expect(tiles).toEqual(['assistant-tile-create', 'assistant-tile-modify', 'assistant-tile-analyze', 'assistant-tile-ask', 'assistant-tile-comments']);
  });
});
