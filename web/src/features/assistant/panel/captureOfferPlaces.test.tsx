// captureOfferPlaces.test.tsx
// The offer of the capture of a whiteboard where a request can only create, without a tile chosen: « Décrire un processus » of the home page and the panel of a map without a step, at the first request as at the next ones; never on a map that has steps unless « create » is chosen (3.7, lot D, review M2).

import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Schema } from '../../../api/client.ts';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { KeyboardProvider } from '../../../shared/keyboard/KeyboardContext.tsx';
import { callsTo, fakeApi, type FakeReply } from '../../../test/fakeApi.ts';
import { memoryStorage, renderMapScreen, sourceOf } from '../../../test/editor.tsx';
import { MAP_ID, sampleMap } from '../../../test/maps.ts';
import { createMapEditor } from '../../map/state/editor.ts';
import { DescribeDialog } from './DescribeDialog.tsx';

const FILES: Schema<'AssistantFileBoundsView'> = {
  files: 5, file_bytes: 10 * 1024 * 1024, image_bytes: 7 * 1024 * 1024, total_bytes: 20 * 1024 * 1024,
  extensions: ['.pdf', '.png', '.jpg', '.docx'], outdated: {},
};

const SETTINGS: Schema<'AssistantSettingsView'> = {
  connector: 'anthropic', model: 'claude-opus-5-5', region: null, aws_profile: null, max_output_tokens: 16_000, allowed_classifications: ['public', 'internal'],
  has_secret: true, secret_hint: null, resource: null, port: null, files: FILES, version: 1, updated_at: null, connectors: ['none', 'anthropic'],
};

const STATUS = `GET /api/maps/${MAP_ID}/assistant`;

const status = (empty: boolean): FakeReply => ({
  json: {
    mode: 'model', allowed: true, can_propose: true, empty_map: empty, shows_cost: true, project_name: 'Visites', project_code: 'VIS',
    destination: { connector: 'anthropic', model: 'claude-opus-5-5', region: null, classification: 'internal', scope: 'project', map_name: 'Visites' }, files: FILES,
  },
});

const answer: Schema<'AssistantReplyView'> = {
  form: 'answer', message: 'Le tableau montre deux étapes.', questions: [], findings: [], proposal: null, raw: '{"form":"answer"}', cost: null, duration_milliseconds: 900, objects: [],
};

const stream: FakeReply = { text: [{ type: 'started', destination: null }, { type: 'reply', reply: answer }].map((line) => JSON.stringify(line)).join('\n') };

const photo = () => new File(['PHOTO'], 'tableau.png', { type: 'image/png' });

const offer = () => screen.queryByTestId('assistant-capture-offer');

/** The pills of the files joined to the next request: those of the field, not those of the requests sent. */
const joined = () => within(screen.getByTestId('assistant-composer')).queryAllByTestId('assistant-file-pill');

async function join() {
  await userEvent.upload(screen.getByTestId('assistant-attach-input'), photo());
  await screen.findByTestId('assistant-file-pill');
}

async function openPanel(empty: boolean) {
  const sent = fakeApi({ [STATUS]: status(empty), [`POST /api/maps/${MAP_ID}/assistant/exchanges`]: stream });
  renderMapScreen({ mapId: MAP_ID, editor: createMapEditor({ source: sourceOf(sampleMap()), storage: memoryStorage(), admin: true }) });
  await userEvent.click(await screen.findByTestId('ribbon-assistant'));
  await screen.findByTestId('assistant-tiles');
  return sent;
}

beforeAll(async () => {
  // The texts of the task wait in their fragment for the merge into the language files: read here as the merge will write them.
  const french = await import('../../../shared/i18n/fragments/37-lotD-d1.fr.json');
  i18next.addResourceBundle('fr', 'translation', french.default, true, true);
});

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

describe('an image joined without a tile chosen', () => {
  it('offers the capture in « Décrire un processus » of the home page, at the first request and at the next one', async () => {
    const sent = fakeApi({ 'GET /api/admin/assistant': { json: SETTINGS }, 'POST /api/assistant/exchanges': stream });
    render(<KeyboardProvider><DescribeDialog onClose={vi.fn()} /></KeyboardProvider>);
    await screen.findByTestId('assistant-destination');
    expect(offer()).toBeNull();
    await join();
    expect(screen.queryByTestId('assistant-intent')).toBeNull();
    expect(offer()).toHaveTextContent('Photo d’un tableau ?');
    expect(screen.getByRole('button', { name: 'Ouvrir la capture d’un tableau' })).toBeEnabled();
    // The request goes without a practice; the home page creates, whatever is sent.
    await userEvent.type(screen.getByTestId('assistant-field'), 'Crée la carte de ce tableau.{Enter}');
    await screen.findByTestId('assistant-reply');
    expect(callsTo(sent, 'POST', '/api/assistant/exchanges')[0]?.body).toMatchObject({ intent: 'free', files: [{ name: 'tableau.png' }] });
    // The next request: the tiles are gone, the image stays the one of the conversation.
    expect(screen.queryByTestId('assistant-tiles')).toBeNull();
    expect(joined()).toHaveLength(0);
    expect(offer()).not.toBeNull();
  });

  it('offers the capture on a map without a step, at the first request and at the next one', async () => {
    await openPanel(true);
    expect(offer()).toBeNull();
    await join();
    expect(offer()).not.toBeNull();
    await userEvent.type(screen.getByTestId('assistant-field'), 'Crée la carte de ce tableau.{Enter}');
    await screen.findByTestId('assistant-reply');
    await waitFor(() => { expect(joined()).toHaveLength(0); });
    expect(offer()).not.toBeNull();
  });

  it('offers nothing on a map that has steps until « create » is chosen', async () => {
    await openPanel(false);
    await join();
    expect(offer()).toBeNull();
    await userEvent.click(screen.getByTestId('assistant-tile-create'));
    expect(offer()).not.toBeNull();
  });
});
