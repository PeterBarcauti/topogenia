// rulesScreen.test.tsx
// The rule set on the screen of the map (lot 4, 2.1 to 2.3): the button Rules of the header for every member, the load in File then Project for the facilitator only, a file loaded from the menu and the panel showing the rules read again, a reader without load, the panel folded as the others.

import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Schema } from '../../api/client.ts';
import { App } from '../../app/App.tsx';
import { i18next } from '../../shared/i18n/i18n.ts';
import { openProject } from '../../shared/state/openProject.ts';
import { callsTo, fakeApi, type FakeRoutes } from '../../test/fakeApi.ts';
import { chooseFileEntry, fileEntry } from '../../test/fileMenu.ts';
import { MAP_ID, PROJECT_ID, sampleMap } from '../../test/maps.ts';
import { fakeSource, profileOf } from '../../test/profiles.ts';
import { DOCK } from '../map/state/dock.ts';
import type { Rule, RulesView } from './model/rulesTypes.ts';
import { EMPTY_RULES, rulesStore } from './rulesStore.ts';

// The screen of the map is read on demand (F-26): read before the tests, as a browser has it once a map was opened, so that vitest transforming it is not in the second a test waits for the map.
beforeAll(() => import('../map/MapScreen.tsx'), 120_000);

type Role = 'reader' | 'contributor' | 'facilitator';

const RULES = `/api/projects/${PROJECT_ID}/rules`;
const RULE: Rule = {
  id: 'PRET-001', status: 'approved', title: { language: 'fr', text: 'Prêt d’une œuvre' }, text: { language: 'fr', text: 'Un constat d’état.' }, example: null,
  source_version: 2, approved_by: null, approved_on: null, updated_on: null, url: null, steps: [{ step_id: 's2', map_id: MAP_ID, code: 'VIS-E002', label: 'Vérifier la demande' }],
};
const EMPTY: RulesView = { project_version: 3, language: 'fr', rule_set: null, rules: [], unknown: [], retired_still_cited: [] };
const LOADED: RulesView = { ...EMPTY, project_version: 4, rule_set: { loaded_at: '2026-11-28T09:15:00Z', source_name: 'règles.json', generated_at: null, default_language: 'fr', count: 1 }, rules: [RULE] };
const PREVIEW = {
  count: 1, current_count: 0, added: ['PRET-001'], modified: [], removed: [], removed_still_cited: [], retired_still_cited: [],
  default_language_before: null, default_language_after: 'fr', generated_at: null,
};

const mapAs = (role: Role): Schema<'MapView'> => sampleMap({ rights: { structure: role === 'facilitator', role } });

/** The application on the map, for a member of the role given; the routes of the rules added. */
async function showAs(role: Role, routes: FakeRoutes = {}) {
  const sent = fakeApi({ [`GET /api/maps/${MAP_ID}`]: { json: { map: mapAs(role), history: { undo: [], redo: [] } } }, [`GET ${RULES}`]: { json: EMPTY }, ...routes });
  window.history.replaceState(null, '', `/maps/${MAP_ID}`);
  render(<App source={fakeSource([profileOf()]).source} />);
  await screen.findByTestId('map-canvas');
  return sent;
}

beforeEach(async () => {
  await i18next.changeLanguage('fr');
  rulesStore.setState({ ...EMPTY_RULES });
});

afterEach(() => {
  act(() => {
    openProject.setState({ project: null });
  });
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('the rule set in the header and the File menu', () => {
  it('the Rules button shows for a reader a contributor and a facilitator', { timeout: 15_000 }, async () => {
    for (const role of ['reader', 'contributor', 'facilitator'] as const) {
      const view = await showAs(role);
      expect([role, screen.getByTestId('header-rules').textContent]).toEqual([role, 'Règles']);
      expect(callsTo(view, 'GET', RULES)).toHaveLength(0);
      cleanup();
      act(() => { openProject.setState({ project: null }); });
      vi.unstubAllGlobals();
    }
  });

  it('File then Project offers the load to the facilitator only', { timeout: 15_000 }, async () => {
    await showAs('facilitator');
    await userEvent.click(screen.getByTestId('header-file'));
    expect(await fileEntry('file.rules')).toHaveTextContent('Charger des règles…');
    expect(screen.getByTestId('menu-file-file.rules')).toHaveAccessibleName(new RegExp('Charger un fichier de règles…'));
    cleanup();
    act(() => { openProject.setState({ project: null }); });
    vi.unstubAllGlobals();
    await showAs('contributor');
    await userEvent.click(screen.getByTestId('header-file'));
    await userEvent.click(screen.getByTestId('menu-file-cascade-project'));
    expect(screen.queryByTestId('menu-file-file.rules')).toBeNull();
  });

  it('a reader opens the panel and sees no load', async () => {
    const sent = await showAs('reader', { [`GET ${RULES}`]: { json: LOADED } });
    await userEvent.click(screen.getByTestId('header-rules'));
    const panel = await screen.findByTestId('rules-panel');
    expect(await within(panel).findByTestId('rules-row-PRET-001')).toHaveTextContent('Utilisée par 1 étape');
    expect([within(panel).queryByTestId('rules-load'), within(panel).queryByTestId('rules-remove')]).toEqual([null, null]);
    expect(callsTo(sent, 'GET', RULES)[0]?.query.get('language')).toBe('fr');
    await userEvent.click(screen.getByTestId('header-file'));
    await userEvent.click(screen.getByTestId('menu-file-cascade-project'));
    expect([screen.getByTestId('menu-file-file.milestones'), screen.queryByTestId('menu-file-file.rules')]).toEqual([expect.anything(), null]);
  });
});

describe('the load from the menu and the panel', () => {
  it('a facilitator loads a file from the menu and the panel shows the rules read again', async () => {
    const sent = await showAs('facilitator', { [`POST ${RULES}/preview`]: { json: PREVIEW }, [`PUT ${RULES}`]: { json: { change: { added: 1, modified: 0, removed: 0 }, rules: LOADED } } });
    await userEvent.click(screen.getByTestId('header-file'));
    await chooseFileEntry('file.rules');
    const dialog = await screen.findByRole('dialog', { name: 'Charger un fichier de règles' });
    const file = new File(['{"formatVersion":"1","rules":[]}'], 'règles.json');
    await userEvent.upload(within(dialog).getByTestId('rules-load-file'), file);
    await waitFor(() => { expect(within(dialog).getByRole('button', { name: 'Charger' })).toBeEnabled(); });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Charger' }));
    const panel = await screen.findByTestId('rules-panel');
    expect(await within(panel).findByTestId('rules-row-PRET-001')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    // The dialog read the rules itself as it opened: the version sent is the one of that reading.
    expect([callsTo(sent, 'GET', RULES).length, callsTo(sent, 'PUT', RULES)[0]?.headers.get('If-Match')]).toEqual([1, '"3"']);
    expect(await screen.findByText(/Référentiel chargé\. Ajoutées : 1, Modifiées : 0, Supprimées : 0/)).toBeInTheDocument();
  });

  it('the dialog of the load waits for the rules read again, and a refused reading is said without a dialog', async () => {
    await showAs('facilitator', { [`GET ${RULES}`]: { refused: 403, code: 'ACCES_REFUSE', message: 'Accès refusé.' } });
    await userEvent.click(screen.getByTestId('header-file'));
    await chooseFileEntry('file.rules');
    expect(await screen.findByText('Accès refusé.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('a step of the map shown opens its sheet from the panel', async () => {
    await showAs('facilitator', { [`GET ${RULES}`]: { json: LOADED }, 'GET /api/steps/s2/sheet': { pending: true } });
    await userEvent.click(screen.getByTestId('header-rules'));
    await userEvent.click(await screen.findByTestId('rules-row-PRET-001'));
    await userEvent.click(screen.getByTestId('rules-step-s2'));
    await waitFor(() => { expect(screen.getByTestId('side-dock')).toHaveAttribute('data-panel', 'sheet'); });
  });

  it('the panel folds and keeps its width as the other panels', async () => {
    await showAs('reader');
    await userEvent.click(screen.getByTestId('header-rules'));
    const dock = await screen.findByTestId('side-dock');
    expect([dock.getAttribute('data-panel'), dock.style.width]).toEqual(['rules', `${DOCK.width}px`]);
    await userEvent.click(within(dock).getByTestId('panel-fold'));
    expect(screen.getByTestId('side-dock-strip')).toHaveAccessibleName(/Règles de gestion/);
    await userEvent.click(screen.getByTestId('side-dock-strip'));
    expect(screen.getByTestId('rules-panel')).toBeVisible();
  });
});
