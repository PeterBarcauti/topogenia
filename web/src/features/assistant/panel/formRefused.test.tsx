// formRefused.test.tsx
// The words of a reply refused for its form in the panel of the assistant: « for the facilitator » only to a person who may not change the map and to whom the model proposed a change; the form not expected in every other case, sent to a model or pasted.

import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Schema } from '../../../api/client.ts';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { fakeApi, type FakeReply } from '../../../test/fakeApi.ts';
import { MAP_ID, sampleMap } from '../../../test/maps.ts';
import { showEditor } from '../../../test/editor.tsx';
import type { Intent } from './assistantStore.ts';

const FORM = 'La réponse n’a pas la forme attendue : réessayer.';
const ROLE = 'Le modèle a proposé une modification, réservée à l’animateur : reformuler en question ou en analyse.';

const status = (mode: string, canPropose: boolean): FakeReply => ({
  json: {
    mode, allowed: true, can_propose: canPropose, empty_map: false, shows_cost: false, project_name: 'Visites', project_code: 'VIS',
    destination: { connector: mode === 'model' ? 'anthropic' : 'copy_paste', model: null, region: null, classification: 'internal', scope: 'project', map_name: 'Visites' },
  } satisfies Partial<Schema<'AssistantStatusView'>>,
});

/** The panel open for a facilitator or not, whose model, or whose own AI, replies in the form given, refused by the host. */
async function open(mode: 'model' | 'copy_paste', facilitator: boolean, form: string) {
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.resolve() } });
  fakeApi({
    [`GET /api/maps/${MAP_ID}/assistant`]: status(mode, facilitator),
    [`POST /api/maps/${MAP_ID}/assistant/exchanges`]: {
      text: [{ type: 'started', destination: null }, { type: 'failure', failure: 'form_refused', detail: form }].map((line) => JSON.stringify(line)).join('\n'),
    },
    [`POST /api/maps/${MAP_ID}/assistant/prompt`]: { json: { prompt: 'LA CONSIGNE' } },
    [`POST /api/maps/${MAP_ID}/assistant/replies`]: { json: { reply: null, failure: 'form_refused', detail: form } },
  });
  const { editor } = await showEditor(sampleMap());
  await userEvent.click(screen.getByTestId('ribbon-assistant'));
  await screen.findByTestId('assistant-tiles');
  return editor;
}

/** What the card of the failure says, its detail aside. */
const said = async () => (await screen.findByTestId('assistant-failure')).querySelector('p')?.textContent;

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

describe('a reply refused for its form', () => {
  it.each<[person: string, intent: Intent, form: string, words: string]>([
    ['facilitator', 'report', 'answer', FORM],
    ['facilitator', 'summaries', 'answer', FORM],
    ['facilitator', 'comments', 'proposal', FORM],
    ['facilitator', 'notes', 'answer', FORM],
    ['facilitator', 'free', 'report', FORM],
    // The report has one form for everyone: whatever came instead, the role has no part in the refusal.
    ['reader', 'report', 'answer', FORM],
    ['reader', 'report', 'proposal', FORM],
    ['reader', 'free', 'summaries', FORM],
    ['reader', 'free', 'proposal', ROLE],
    ['reader', 'analyze', 'proposal', ROLE],
  ])('a %s who asks « %s » and gets « %s » reads why', async (person, intent, form, words) => {
    const editor = await open('model', person === 'facilitator', form);
    await act(() => editor.assistant.getState().send('Demande.', intent));
    expect(await said()).toBe(words);
  });

  it.each<[person: string, intent: Intent, form: string, words: string]>([
    ['facilitator', 'report', 'answer', FORM],
    ['reader', 'free', 'proposal', ROLE],
  ])('a %s who pastes for « %s » a reply « %s » reads the same', async (person, intent, form, words) => {
    const editor = await open('copy_paste', person === 'facilitator', form);
    await act(() => editor.assistant.getState().send('Demande.', intent));
    await userEvent.type(await screen.findByTestId('assistant-pasted'), 'Une réponse.');
    await userEvent.click(screen.getByTestId('assistant-read-pasted'));
    expect(await said()).toBe(words);
  });
});
