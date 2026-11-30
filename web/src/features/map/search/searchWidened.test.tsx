// searchWidened.test.tsx
// The results the search found since ADR 132 (F-222): a flow chosen on this map and on arrival on another one, a map or its summary opening its map with nothing chosen, a text of a sheet leading to its step, the pictogram and the name of each kind.

import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import type { Schema } from '../../../api/client.ts';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { showEditor } from '../../../test/editor.tsx';
import { callsTo, fakeApi } from '../../../test/fakeApi.ts';
import { MAP_ID, PROJECT_ID, sampleMap } from '../../../test/maps.ts';
import { focusOnArrival, takeArrival } from '../state/arrival.ts';
import type { Hit, SearchReply } from './searchResults.ts';
import { EMPTY_SEARCH, searchStore } from './searchStore.ts';
import { closeSearch } from './useSearch.ts';

const OTHER_MAP = '0190a1b2-0000-7000-8000-00000000a002';
const SEARCH = `POST /api/projects/${PROJECT_ID}/search`;

const named = (text: string): Schema<'NamedText'> => ({ text, source_language: 'fr', translations: {} });
const hit = (kind: Hit['kind'], text: string, extra: Partial<Hit> = {}): Hit => ({
  kind, step_id: null, lane_id: null, text, language: 'fr', start: 0, length: 3, marks: [{ start: 0, length: 3 }], ...extra,
});
const replyOf = (...maps: { mapId: string; depth: number; name: string; hits: Hit[] }[]): SearchReply => ({
  total: maps.reduce((count, map) => count + map.hits.length, 0),
  maps: maps.map((map) => ({ map_id: map.mapId, depth: map.depth, name: named(map.name), hits: map.hits })),
});

/** « oui » on this map (the flow f3, s3 to s4), the name of this map, a purpose of s2; below, the name and a flow of a detailed map. */
const found = replyOf(
  { mapId: MAP_ID, depth: 1, name: 'Visites', hits: [
    hit('map', 'Oui ou non'), hit('summary', 'Oui, les visites'), hit('purpose', 'Ouvrir la visite', { step_id: 's2', step_code: 'VIS-E002', step: named('Vérifier') }),
    hit('procedure', 'Ouvrir le dossier', { step_id: 's2', step_code: 'VIS-E002', step: named('Vérifier') }),
    hit('free_text', 'Oui, toujours', { step_id: 's3', step_code: 'VIS-E003', step: named('Conforme ?') }),
    hit('flow', 'oui', { flow_id: 'f3' }),
  ] },
  { mapId: OTHER_MAP, depth: 2, name: 'Détail', hits: [hit('map', 'Oui détaillé'), hit('flow', 'oui', { flow_id: 'f3' })] },
);

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  act(() => {
    closeSearch();
    searchStore.setState({ ...EMPTY_SEARCH });
  });
  takeArrival(MAP_ID);
  takeArrival(OTHER_MAP);
  vi.restoreAllMocks();
});

const panel = () => screen.getByTestId('search-panel');
const field = () => screen.getByTestId<HTMLInputElement>('search-field');
const rows = () => within(panel()).queryAllByTestId(/^search-hit-/);

async function searched() {
  const sent = fakeApi({ [SEARCH]: { json: found } });
  const shown = await showEditor(sampleMap());
  fireEvent.keyDown(shown.canvas, { key: 'f', ctrlKey: true });
  fireEvent.change(field(), { target: { value: 'oui' } });
  await vi.waitFor(() => {
    expect(rows()).toHaveLength(8);
  });
  return { ...shown, searches: () => callsTo(sent, 'POST', `/api/projects/${PROJECT_ID}/search`) };
}

describe('the results of ADR 132 in the panel', () => {
  it('each kind says its name by its pictogram', async () => {
    await searched();
    expect(rows().map((row) => within(row).getByRole('img').getAttribute('aria-label'))).toEqual(
      ['Carte', 'Résumé de carte', 'Finalité', 'Déroulé', 'Description libre', 'Flèche', 'Carte', 'Flèche'],
    );
    expect(rows()[2]).toHaveTextContent('VIS-E002 Vérifier');
  });

  it('a flow found on this map is chosen, the step it leaves put in view', async () => {
    const { editor, opened } = await searched();
    const reveal = vi.spyOn(editor.canvas, 'reveal');
    fireEvent.click(rows()[5] as HTMLElement);
    expect(editor.store.getState().selection).toEqual({ steps: [], flows: ['f3'] });
    expect(reveal).toHaveBeenLastCalledWith(['s3']);
    expect(opened).toEqual([]);
  });

  it('a text of a sheet leads to its step; the name or the summary of this map chooses nothing', async () => {
    const { editor, opened } = await searched();
    fireEvent.click(rows()[4] as HTMLElement);
    expect(editor.store.getState().selection).toEqual({ steps: ['s3'], flows: [] });
    fireEvent.click(rows()[0] as HTMLElement);
    fireEvent.click(rows()[1] as HTMLElement);
    expect(editor.store.getState().selection).toEqual({ steps: ['s3'], flows: [] });
    expect(rows()[1]).toHaveAttribute('aria-current', 'true');
    expect(opened).toEqual([]);
  });

  it('a flow found on another map opens it, which chooses the flow on arrival', async () => {
    const { opened, searches } = await searched();
    fireEvent.click(rows()[7] as HTMLElement);
    expect(opened).toEqual([`/maps/${OTHER_MAP}`]);
    cleanup();
    const detail = await showEditor(sampleMap({ id: OTHER_MAP }));
    expect(detail.editor.store.getState().selection).toEqual({ steps: [], flows: ['f3'] });
    expect(searches()).toHaveLength(1);
  });

  it('the name of another map opens it, where nothing is chosen', async () => {
    focusOnArrival({ mapId: OTHER_MAP, stepId: 's1', laneId: null });
    const { opened } = await searched();
    fireEvent.click(rows()[6] as HTMLElement);
    expect(opened).toEqual([`/maps/${OTHER_MAP}`]);
    cleanup();
    const detail = await showEditor(sampleMap({ id: OTHER_MAP }));
    expect(detail.editor.store.getState().selection).toEqual({ steps: [], flows: [] });
  });
});
