// assistantStatus.test.tsx
// The state of the AI read again by the panel of the assistant (ADR 142, F-304): when its settings are saved in the page, when the page comes back to the front, at the start of an exchange toward another place of the data; a request refused as IA_INDISPONIBLE goes by copy and paste, on the map and in the dialog without a map, without a loop.

import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Schema } from '../../../api/client.ts';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { KeyboardProvider } from '../../../shared/keyboard/KeyboardContext.tsx';
import { showEditor } from '../../../test/editor.tsx';
import { callsTo, fakeApi, type FakeReply, type SentCall } from '../../../test/fakeApi.ts';
import { MAP_ID, sampleMap } from '../../../test/maps.ts';
import { formOf, saveSettings, type AssistantSettingsView } from '../assistantSettings.ts';
import { DescribeDialog } from './DescribeDialog.tsx';

type Destination = Schema<'AssistantDestinationView'>;

const STATUS_PATH = `/api/maps/${MAP_ID}/assistant`;
const EXCHANGE_PATH = `/api/maps/${MAP_ID}/assistant/exchanges`;
const PROMPT_PATH = `/api/maps/${MAP_ID}/assistant/prompt`;
const SETTINGS = '/api/admin/assistant';

const FILE_BOUNDS: Schema<'AssistantFileBoundsView'> = {
  files: 5, file_bytes: 10 * 1024 * 1024, image_bytes: 7 * 1024 * 1024, total_bytes: 20 * 1024 * 1024,
  extensions: ['.pdf', '.png', '.docx', '.xlsx', '.vsdx'], outdated: { '.doc': 'docx', '.xls': 'xlsx', '.vsd': 'vsdx' },
};

/** Where the data of an exchange on the map go, for the connector and the model given. */
const place = (connector: string, model: string | null): Destination => ({ connector, model, region: null, classification: 'internal', scope: 'project', map_name: 'Visites' });
const CLAUDE = place('anthropic', 'claude-opus-5-5');
const GPT = place('open_ai', 'gpt-5.1');
const NONE = place('none', null);

/** The state of the panel as the host reads it: a model called, or the copy and paste without one. */
const status = (destination: Destination): FakeReply => ({
  json: {
    mode: destination.connector === 'none' ? 'copy_paste' : 'model', allowed: true, can_propose: true, empty_map: false, shows_cost: true,
    project_name: 'Visites', project_code: 'VIS', destination, files: FILE_BOUNDS,
  },
});

/** The settings of the AI as the host keeps them. */
const settings = (connector: string, model: string | null, version: number): AssistantSettingsView => ({
  connector, model, region: null, aws_profile: null, max_output_tokens: 16_000, allowed_classifications: ['internal'], has_secret: connector !== 'none', secret_hint: null,
  resource: null, port: null, files: FILE_BOUNDS, version, updated_at: null, connectors: ['none', 'anthropic', 'open_ai'],
});

const REPLY = { form: 'answer', message: 'Lu.', questions: [], findings: [], proposal: null, objects: [], raw: '{"form":"answer"}', cost: null, duration_milliseconds: 0 };

/** The stream of an exchange that starts toward the place given, then replies. */
const stream = (destination: Destination | null): FakeReply => ({
  text: [{ type: 'started', destination }, { type: 'reply', reply: REPLY }].map((line) => JSON.stringify(line)).join('\n'),
});

/** The refusal of the host before the stream when no model is called any more (ADR 078 point 1). */
const NO_MODEL: FakeReply = {
  refused: 400, code: 'IA_INDISPONIBLE', message: 'Aucune IA n’est configurée pour l’appeler depuis l’application : le volet fonctionne par copier-coller.',
};

const SWITCHED = 'Plus aucune IA n’est appelée : cette demande passe en copier-coller.';

/** The clipboard of the browser, which takes what the page writes in it. */
function clipboard() {
  const writeText = vi.fn(() => Promise.resolve());
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText, readText: () => Promise.reject(new Error('no')) } });
  return writeText;
}

const line = () => screen.getByTestId('assistant-destination');
const reads = (sent: readonly SentCall[]) => callsTo(sent, 'GET', STATUS_PATH).length;

/** The window of the page takes the focus back, as when the person comes back from another tab. */
function comeBack() {
  act(() => {
    window.dispatchEvent(new Event('focus'));
  });
}

/** The panel opened on the map, its state read from a host whose AI is Claude. */
async function open() {
  fakeApi({ [`GET ${STATUS_PATH}`]: status(CLAUDE) });
  const shown = await showEditor(sampleMap());
  await userEvent.click(screen.getByTestId('ribbon-assistant'));
  await screen.findByTestId('assistant-tiles');
  expect(line()).toHaveTextContent('Envoyé à Claude par l’API Anthropic · claude-opus-5-5 · projet Interne');
  return shown;
}

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the state of the AI read again by the panel (ADR 142 point 2, F-304)', () => {
  it('reads the state of the AI again when its settings are saved in the page: a model to none, then none to a model', async () => {
    await open();
    // « Aucun » saved by the call the dialog of the settings makes: the panel, left open, says the copy and paste at once.
    let sent = fakeApi({ [`GET ${STATUS_PATH}`]: status(NONE), [`PUT ${SETTINGS}`]: { json: settings('none', null, 2) } });
    await act(async () => {
      await saveSettings(formOf(settings('none', null, 1)), 1);
    });
    await waitFor(() => { expect(line()).toHaveTextContent('Copier-coller : rien ne part'); });
    expect(reads(sent)).toBe(1);
    expect(screen.getByTestId('assistant-field')).toHaveAttribute('placeholder', 'Décrivez ce que vous voulez : la consigne complète sera copiée pour votre IA.');
    // Claude saved again: the panel follows back.
    sent = fakeApi({ [`GET ${STATUS_PATH}`]: status(CLAUDE), [`PUT ${SETTINGS}`]: { json: settings('anthropic', 'claude-opus-5-5', 3) } });
    await act(async () => {
      await saveSettings(formOf(settings('anthropic', 'claude-opus-5-5', 2)), 2);
    });
    await waitFor(() => { expect(line()).toHaveTextContent('Envoyé à Claude par l’API Anthropic · claude-opus-5-5 · projet Interne'); });
    expect(reads(sent)).toBe(1);
  });

  it('reads the state again when the page comes back to the front', async () => {
    await open();
    // Another provider chosen in another tab: the panel follows when the window takes the focus back.
    let sent = fakeApi({ [`GET ${STATUS_PATH}`]: status(GPT) });
    comeBack();
    await waitFor(() => { expect(line()).toHaveTextContent('Envoyé à OpenAI (GPT) · gpt-5.1 · projet Interne'); });
    expect(reads(sent)).toBe(1);
    // Closed, the panel follows nothing: it reads the state again when it opens.
    await userEvent.click(screen.getByTestId('assistant-close'));
    sent = fakeApi({ [`GET ${STATUS_PATH}`]: status(CLAUDE) });
    comeBack();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(reads(sent)).toBe(0);
  });

  it('a start toward another destination than the one read reads the state again', async () => {
    await open();
    // A start toward the place read, the scope aside (a translation goes to the root map): nothing read again.
    let sent = fakeApi({ [`GET ${STATUS_PATH}`]: status(CLAUDE), [`POST ${EXCHANGE_PATH}`]: stream({ ...CLAUDE, scope: 'map', map_name: 'Accueil' }) });
    await userEvent.type(screen.getByTestId('assistant-field'), 'Bonjour{Enter}');
    await screen.findByTestId('assistant-reply');
    expect(reads(sent)).toBe(0);
    // Another provider chosen elsewhere: the request left toward it, and the panel reads the state again and says it.
    sent = fakeApi({ [`GET ${STATUS_PATH}`]: status(GPT), [`POST ${EXCHANGE_PATH}`]: stream(GPT) });
    await userEvent.type(screen.getByTestId('assistant-field'), 'Et ensuite ?{Enter}');
    await waitFor(() => { expect(screen.getAllByTestId('assistant-reply')).toHaveLength(2); });
    await waitFor(() => { expect(line()).toHaveTextContent('Envoyé à OpenAI (GPT) · gpt-5.1 · projet Interne'); });
    expect(reads(sent)).toBe(1);
  });
});

describe('a request refused as IA_INDISPONIBLE goes by copy and paste (ADR 142 point 3, F-304)', () => {
  it('a request refused as IA_INDISPONIBLE goes by copy and paste: the prompt of the same request copied, a short line says why, no failure shown', async () => {
    const writeText = clipboard();
    const { editor } = await open();
    const sent = fakeApi({ [`GET ${STATUS_PATH}`]: status(NONE), [`POST ${EXCHANGE_PATH}`]: NO_MODEL, [`POST ${PROMPT_PATH}`]: { json: { prompt: 'LA CONSIGNE' } } });
    act(() => {
      editor.store.setState({ selection: { steps: ['s2'], flows: [] } });
    });
    await userEvent.click(screen.getByTestId('assistant-tile-analyze'));
    await userEvent.click(screen.getByTestId('assistant-send'));
    const copied = await screen.findByTestId('assistant-copied');
    expect(copied).toHaveTextContent('Consigne copiée (11 caractères)');
    expect(writeText).toHaveBeenCalledWith('LA CONSIGNE');
    // The line that says why, above the card of the copy and paste.
    const switched = screen.getByTestId('assistant-switched');
    expect(switched).toHaveTextContent(SWITCHED);
    expect(switched.compareDocumentPosition(copied) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The same request: its practice, its text, the code selected, the former turns and the files.
    const asked = callsTo(sent, 'POST', EXCHANGE_PATH)[0]?.body;
    expect(asked).toEqual({ intent: 'analyze', request: 'Où sont les pertes de temps et les ressaisies sur cette carte ?', selection: ['VIS-E002'], history: [], files: [] });
    expect(callsTo(sent, 'POST', PROMPT_PATH).map((call) => call.body)).toEqual([asked]);
    // In place of the waiting turn: no failure, no progress; the state read again says the copy and paste.
    expect(screen.queryByTestId('assistant-failure')).toBeNull();
    expect(screen.queryByTestId('assistant-progress')).toBeNull();
    expect(screen.getAllByTestId('assistant-request')).toHaveLength(1);
    await waitFor(() => { expect(line()).toHaveTextContent('Copier-coller : rien ne part'); });
    expect(reads(sent)).toBe(1);
    expect(editor.assistant.getState().mode).toBe('copy_paste');
    // The next request goes by copy and paste at once, without a line of a switch.
    await userEvent.type(screen.getByTestId('assistant-field'), 'Et ensuite ?{Enter}');
    await waitFor(() => { expect(screen.getAllByTestId('assistant-copied')).toHaveLength(2); });
    expect(callsTo(sent, 'POST', EXCHANGE_PATH)).toHaveLength(1);
    expect(screen.getAllByTestId('assistant-switched')).toHaveLength(1);
  });

  it('a refusal of the copy itself is told as a failure and never tried again', async () => {
    clipboard();
    const { editor } = await open();
    const refused: FakeReply = { refused: 403, code: 'IA_CLASSIFICATION_REFUSEE', message: 'La classification de ce projet ne permet pas de l’envoyer à l’IA.' };
    const sent = fakeApi({ [`GET ${STATUS_PATH}`]: status(NONE), [`POST ${EXCHANGE_PATH}`]: NO_MODEL, [`POST ${PROMPT_PATH}`]: refused });
    await userEvent.type(screen.getByTestId('assistant-field'), 'Résume.{Enter}');
    const failure = await screen.findByTestId('assistant-failure');
    expect(failure).toHaveTextContent('La classification de ce projet ne permet pas de l’envoyer à l’IA.');
    await waitFor(() => { expect(editor.assistant.getState().running).toBe(false); });
    expect([callsTo(sent, 'POST', EXCHANGE_PATH).length, callsTo(sent, 'POST', PROMPT_PATH).length]).toEqual([1, 1]);
    expect(screen.getAllByTestId('assistant-failure')).toHaveLength(1);
    expect(screen.queryByTestId('assistant-copied')).toBeNull();
    expect(screen.queryByTestId('assistant-switched')).toBeNull();
  });

  it('the dialog of a new map, without a map, falls back to copy and paste on IA_INDISPONIBLE as well', async () => {
    const writeText = clipboard();
    const sent = fakeApi({
      [`GET ${SETTINGS}`]: { json: settings('anthropic', 'claude-opus-5-5', 1) },
      'POST /api/assistant/exchanges': NO_MODEL,
      'POST /api/assistant/prompt': { json: { prompt: 'LA CONSIGNE DU PROJET' } },
    });
    render(<KeyboardProvider><DescribeDialog onClose={vi.fn()} /></KeyboardProvider>);
    expect(await screen.findByTestId('assistant-destination')).toHaveTextContent('Envoyé à Claude par l’API Anthropic');
    await userEvent.type(screen.getByTestId('assistant-field'), 'Décrire les achats.{Enter}');
    expect(await screen.findByTestId('assistant-copied')).toHaveTextContent('Consigne copiée (21 caractères)');
    expect(writeText).toHaveBeenCalledWith('LA CONSIGNE DU PROJET');
    expect(screen.getByTestId('assistant-switched')).toHaveTextContent(SWITCHED);
    expect(screen.queryByTestId('assistant-failure')).toBeNull();
    const asked = callsTo(sent, 'POST', '/api/assistant/exchanges')[0]?.body;
    expect(asked).toMatchObject({ intent: 'free', request: 'Décrire les achats.' });
    expect(callsTo(sent, 'POST', '/api/assistant/prompt').map((call) => call.body)).toEqual([asked]);
    // Without a map there is no state to read: the settings were read once, when the dialog opened.
    expect(sent.map((call) => `${call.method} ${call.path}`)).toEqual([`GET ${SETTINGS}`, 'POST /api/assistant/exchanges', 'POST /api/assistant/prompt']);
  });
});
