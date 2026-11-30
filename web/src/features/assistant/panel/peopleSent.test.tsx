// peopleSent.test.tsx
// What the AI receives of the people, said on the screen (neutral audit of the 3.5, CONF-02): in the panel of the map, by a call to a model and by copy and paste, tied to the field of the request; in the settings of the AI, tied to the projects that may be sent; never when nothing can be sent.

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Schema } from '../../../api/client.ts';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { fakeApi, type FakeReply } from '../../../test/fakeApi.ts';
import { MAP_ID, sampleMap } from '../../../test/maps.ts';
import { showEditor } from '../../../test/editor.tsx';
import { ClassificationsField } from '../AssistantFields.tsx';

const SENT = 'L’IA ne reçoit ni les comptes des membres ni les auteurs ; les noms écrits dans le projet partent : responsable d’une action, acteur, '
  + 'brouillons et versions des fiches, chemins des documents (parfois un nom de compte Windows).';

const status = (overrides: Partial<Schema<'AssistantStatusView'>>): FakeReply => ({
  json: {
    mode: 'model', allowed: true, can_propose: true, empty_map: false, shows_cost: true, project_name: 'Congés', project_code: 'CONGES',
    destination: { connector: 'anthropic', model: 'claude-opus-5-5', region: null, classification: 'internal', scope: 'project', map_name: 'Congés' },
    files: { files: 5, file_bytes: 1024, image_bytes: 1024, total_bytes: 2048, extensions: ['.pdf'], outdated: {} }, ...overrides,
  },
});

async function openPanel(overrides: Partial<Schema<'AssistantStatusView'>>) {
  fakeApi({ [`GET /api/maps/${MAP_ID}/assistant`]: status(overrides) });
  await showEditor(sampleMap());
  await userEvent.click(screen.getByTestId('ribbon-assistant'));
  await screen.findByTestId('assistant-destination');
}

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

describe('what the AI receives of the people (CONF-02)', () => {
  it.each([['model'], ['copy_paste']] as const)('is said in the panel of the map and describes the field of the request (%s)', async (mode) => {
    await openPanel({ mode });

    expect(screen.getByTestId('assistant-people')).toHaveTextContent(SENT);
    expect(screen.getByTestId('assistant-people')).toBeVisible();
    expect(screen.getByTestId('assistant-field')).toHaveAccessibleDescription(SENT);
  });

  it('is not said when the project may not be sent', async () => {
    await openPanel({ allowed: false, destination: { connector: 'anthropic', model: 'claude-opus-5-5', region: null, classification: 'confidential', scope: 'project', map_name: 'Congés' } });

    expect(screen.queryByTestId('assistant-people')).toBeNull();
    expect(screen.getByTestId('assistant-field')).not.toHaveAccessibleDescription();
  });

  it('is said in the settings of the AI and describes the projects that may be sent', () => {
    render(<ClassificationsField allowed={['internal']} onChange={vi.fn()} />);

    expect(screen.getByTestId('assistant-classifications')).toHaveAccessibleDescription(SENT);
    expect(screen.getByText(SENT)).toBeVisible();
  });
});
