// sheetNotes.test.ts
// The notes of a step sorted from the button of its sheet (ADR 144 point 1), on the map shown with a fake host: the state of the panel read first when it was never read, every typing saved before the panel opens, a keystroke during the wait included, nothing sent when the saving failed, the sheet staying open; notes typed and the button clicked within the second reach the host before the request; a marked step reopened and sorted from its sheet.

import { act, fireEvent, screen } from '@testing-library/react';
import { i18next } from '../../../../shared/i18n/i18n.ts';
import { openSheetOf, showEditor } from '../../../../test/editor.tsx';
import { callsTo, fakeApi, heldReply, type FakeReply, type FakeRoutes, type SentCall } from '../../../../test/fakeApi.ts';
import { MAP_ID, PROJECT_ID, sampleMap } from '../../../../test/maps.ts';
import { contentOf, sheetViewOf } from '../../../../test/sheets.ts';

const STATUS = `/api/maps/${MAP_ID}/assistant`;
const EXCHANGES = `${STATUS}/exchanges`;
const PROMPT = `${STATUS}/prompt`;
const REQUEST = 'Propose les rubriques de la fiche de cette étape à partir de ses notes.';
const DOWN: FakeReply = { refused: 503, code: 'SERVICE_INDISPONIBLE', message: 'Service indisponible.' };
const CONFLICT: FakeReply = { refused: 409, code: 'CONFLIT_VERSION', message: 'Fiche modifiée entre-temps.' };

/** The state of the panel as the host reads it: a model called, or the copy and paste without a connector. */
const status = (mode: 'model' | 'copy_paste'): FakeReply => ({
  json: {
    mode, allowed: true, can_propose: true, empty_map: false, shows_cost: false, project_name: 'Visites', project_code: 'VIS',
    destination: { connector: mode === 'model' ? 'anthropic' : 'none', model: null, region: null, classification: 'internal', scope: 'project', map_name: 'Visites' },
    files: { files: 5, file_bytes: 1024, image_bytes: 1024, total_bytes: 4096, extensions: ['.pdf'], outdated: {} },
  },
});

/** The stream of an exchange answered at once. */
const answered: FakeReply = {
  text: [{ type: 'started', destination: null }, {
    type: 'reply', reply: { form: 'answer', message: 'Lu.', questions: [], findings: [], proposal: null, objects: [], raw: '{}', cost: null, duration_milliseconds: 0 },
  }].map((line) => JSON.stringify(line)).join('\n'),
};

const savedWith = (notes: string, version: number): FakeReply => ({ json: sheetViewOf({ status: 'draft', version, content: contentOf({ free_text: notes }) }) });

/** The sample map shown in an editor the test holds, the sheet of s2 empty unless told, and the routes given. */
async function showMap(routes: FakeRoutes) {
  const sent = fakeApi({ [`GET /api/projects/${PROJECT_ID}`]: { json: { members: [], sharing_group_label: null } }, 'GET /api/steps/s2/sheet': { json: sheetViewOf() }, ...routes });
  return { ...await showEditor(sampleMap()), sent };
}

/** Opens the sheet of s2 from the map, on its free text. */
async function openNotes(canvas: HTMLElement) {
  openSheetOf(canvas, 's2');
  await screen.findByTestId('sheet-body');
  if (screen.getByTestId('sheet-mode-free').getAttribute('aria-checked') === 'false') fireEvent.click(screen.getByTestId('sheet-mode-free'));
}

const typeNotes = (text: string) => {
  fireEvent.change(screen.getByTestId('sheet-free-text'), { target: { value: text } });
};
const sortNotes = () => {
  fireEvent.click(screen.getByTestId('sheet-notes-sort'));
};
/** The notes of each send of the sheet of s2, in order. */
const puts = (sent: readonly SentCall[]) => callsTo(sent, 'PUT', '/api/steps/s2/sheet').map((call) => (call.body as { free_text: string | null }).free_text);
/** Lets what the replies set in motion happen: a request sent late would be seen. */
const settled = () => act(() => new Promise<void>((resolve) => { setTimeout(resolve, 30); }));

/** The clipboard of the browser, which takes what the page writes in it. */
function clipboard() {
  const writeText = vi.fn(() => Promise.resolve());
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText, readText: () => Promise.reject(new Error('no')) } });
  return writeText;
}

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the click of the button (ADR 144 point 1)', () => {
  it('reads the state of the panel first when it was never read: without a connector the prompt is copied', async () => {
    const copied = clipboard();
    const state = heldReply();
    const { canvas, editor, sent } = await showMap({
      'GET /api/steps/s2/sheet': { json: sheetViewOf({ status: 'draft', version: 4, content: contentOf({ free_text: 'Le client appelle le lendemain.' }) }) },
      [`GET ${STATUS}`]: [state.reply, status('copy_paste')], [`POST ${PROMPT}`]: { json: { prompt: 'Consigne', sheet_version: 4 } },
    });
    await openNotes(canvas);
    sortNotes();
    // The state is read before anything else: the sheet open meanwhile, the button inactive, the panel closed.
    await vi.waitFor(() => { expect(callsTo(sent, 'GET', STATUS)).toHaveLength(1); });
    expect([editor.assistant.getState().open, screen.getByTestId('sheet-notes-sort').getAttribute('aria-disabled')]).toEqual([false, 'true']);
    state.give(status('copy_paste'));
    await screen.findByTestId('assistant-copied');
    expect([screen.queryByTestId('sheet-panel'), callsTo(sent, 'POST', EXCHANGES)]).toEqual([null, []]);
    // Aimed at the step: the step selected on the map is not sent.
    expect(callsTo(sent, 'POST', PROMPT).map((call) => call.body)).toEqual([{ intent: 'notes', request: REQUEST, selection: [], history: [], files: [], step: 's2' }]);
    expect(copied).toHaveBeenCalledWith('Consigne');
  });

  it('waits until every typing is saved, a keystroke during the wait included, before opening the panel', async () => {
    const first = heldReply();
    const second = heldReply();
    const { canvas, editor, sent } = await showMap({ [`GET ${STATUS}`]: status('model'), 'PUT /api/steps/s2/sheet': [first.reply, second.reply], [`POST ${EXCHANGES}`]: answered });
    await openNotes(canvas);
    typeNotes('N1');
    sortNotes();
    await vi.waitFor(() => { expect(puts(sent)).toEqual(['N1']); });
    typeNotes('N1 N2');
    first.give(savedWith('N1', 1));
    await vi.waitFor(() => { expect(puts(sent)).toEqual(['N1', 'N1 N2']); });
    await settled();
    expect([editor.assistant.getState().open, screen.queryByTestId('sheet-panel') !== null, callsTo(sent, 'POST', EXCHANGES)]).toEqual([false, true, []]);
    second.give(savedWith('N1 N2', 2));
    await vi.waitFor(() => { expect(callsTo(sent, 'POST', EXCHANGES)).toHaveLength(1); });
    expect([editor.assistant.getState().open, screen.queryByTestId('sheet-panel')]).toEqual([true, null]);
    expect(callsTo(sent, 'POST', EXCHANGES)[0]?.body).toMatchObject({ intent: 'notes', request: REQUEST, selection: [], step: 's2' });
  });
});

describe('the saving of the sheet before the request (ADR 144 point 1)', () => {
  it('sends nothing when the save failed, the sheet staying open', async () => {
    const { canvas, editor, sent } = await showMap({
      [`GET ${STATUS}`]: status('model'), 'PUT /api/steps/s2/sheet': [DOWN, CONFLICT, savedWith('Le client appelle le lendemain matin.', 6)],
      'GET /api/steps/s2/sheet': [{ json: sheetViewOf() }, { json: sheetViewOf({ status: 'draft', version: 5, content: contentOf({ purpose: 'Autre' }) }) }],
    });
    await openNotes(canvas);
    typeNotes('Le client appelle.');
    sortNotes();
    await vi.waitFor(() => { expect(screen.getByTestId('sheet-saving')).toHaveTextContent('Non enregistré'); });
    await settled();
    // Nothing asked of the AI, the panel closed, the sheet open with its typing, the button active again.
    const nothing = () => [editor.assistant.getState().open, screen.queryByTestId('sheet-panel') !== null, callsTo(sent, 'POST', EXCHANGES)];
    expect(nothing()).toEqual([false, true, []]);
    expect(screen.getByTestId('sheet-free-text')).toHaveValue('Le client appelle.');
    expect(screen.getByTestId('sheet-notes-sort')).toHaveAttribute('aria-disabled', 'false');
    // Changed by someone else meanwhile: the conflict read again, nothing sent either, the typing kept.
    typeNotes('Le client appelle le lendemain.');
    sortNotes();
    await vi.waitFor(() => { expect(callsTo(sent, 'GET', '/api/steps/s2/sheet')).toHaveLength(2); });
    await settled();
    expect([nothing(), puts(sent)]).toEqual([[false, true, []], ['Le client appelle.', 'Le client appelle le lendemain.']]);
    expect(screen.getByTestId('sheet-free-text')).toHaveValue('Le client appelle le lendemain.');
    // Typed again and saved at last: the sheet leaves nothing on its way for the next test.
    typeNotes('Le client appelle le lendemain matin.');
    await vi.waitFor(() => { expect(screen.getByTestId('sheet-saving')).toHaveTextContent('Enregistré'); }, { timeout: 3000 });
  });

  it('notes typed and button clicked within the second: the prompt carries the notes', async () => {
    clipboard();
    const put = heldReply();
    const { canvas, editor, sent } = await showMap({
      [`GET ${STATUS}`]: status('copy_paste'), 'PUT /api/steps/s2/sheet': put.reply, [`POST ${PROMPT}`]: { json: { prompt: 'Consigne', sheet_version: 1 } },
    });
    await act(() => editor.assistant.getState().loadStatus());
    await openNotes(canvas);
    const notes = '受付で書類を確認する。翌日に返送。';
    typeNotes(notes);
    sortNotes();
    // Sent at once, not after the delay of the saving; the sheet open, nothing asked, until the host has the notes.
    await vi.waitFor(() => { expect(puts(sent)).toEqual([notes]); }, { timeout: 600 });
    await settled();
    expect([editor.assistant.getState().open, screen.queryByTestId('sheet-panel') !== null, callsTo(sent, 'POST', PROMPT)]).toEqual([false, true, []]);
    put.give(savedWith(notes, 1));
    await screen.findByTestId('assistant-copied');
    const order = sent.filter((call) => call.method !== 'GET').map((call) => `${call.method} ${call.path}`);
    expect(order).toEqual(['PUT /api/steps/s2/sheet', `POST ${PROMPT}`]);
  });
});

describe('a marked step sorted from its sheet (ADR 144 point 5)', () => {
  it('reopened on its free text, its notes sorted: the request leaves, the mark dropped as the sheet closes', async () => {
    const { canvas, editor, sent } = await showMap({
      'GET /api/steps/s2/sheet': { json: sheetViewOf({ status: 'draft', version: 2, content: contentOf({ purpose: 'Facturer', free_text: 'Le client appelle.' }) }) },
      [`GET ${STATUS}`]: status('model'), [`POST ${EXCHANGES}`]: answered,
    });
    act(() => { editor.sheetMarks.getState().mark('s2'); });
    openSheetOf(canvas, 's2');
    await screen.findByTestId('sheet-free-text');
    sortNotes();
    await vi.waitFor(() => { expect(callsTo(sent, 'POST', EXCHANGES)).toHaveLength(1); });
    expect([editor.sheetMarks.getState().steps, screen.queryByTestId('assistant-failure')]).toEqual([[], null]);
  });
});
