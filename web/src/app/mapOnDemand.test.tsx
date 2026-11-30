// mapOnDemand.test.tsx
// The screen of the map read when a map is opened (F-26): from the first frame the line of its loading, the same as while it reads the map, then the map.

import { act, render, screen } from '@testing-library/react';
import { i18next } from '../shared/i18n/i18n.ts';
import { openProject } from '../shared/state/openProject.ts';
import { fakeApi } from '../test/fakeApi.ts';
import { sampleMap } from '../test/maps.ts';
import { fakeSource, profileOf } from '../test/profiles.ts';
import { App } from './App.tsx';

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  act(() => {
    openProject.setState({ project: null });
  });
  window.history.replaceState(null, '', '/');
});

describe('the screen of the map, read when a map is opened (F-26)', () => {
  it('shows the line of the loading of the map while its screen is read, then the map, with nothing else in between', async () => {
    const map = sampleMap();
    window.history.replaceState(null, '', `/maps/${map.id}`);
    fakeApi({ [`GET /api/maps/${map.id}`]: { json: { map, history: { undo: [], redo: [] } } } });
    render(<App source={fakeSource([profileOf()]).source} />);
    await screen.findByTestId('app-header');
    // Each frame until the map is drawn shows the line the screen of the map shows while it reads the map.
    const seen = new Set<string>();
    const look = () => {
      const shown = screen.getByTestId('screen-map');
      seen.add(screen.queryByTestId('map-screen') !== null ? 'map' : shown.querySelector('[data-testid="map-loading"]')?.textContent ?? 'blank');
    };
    look();
    const observer = new MutationObserver(look);
    observer.observe(screen.getByTestId('screen-map'), { childList: true, subtree: true });
    // The file of the screen is transformed by vitest when it is first read: seconds on a busy computer, milliseconds in a browser.
    expect(await screen.findByTestId('map-screen', undefined, { timeout: 60_000 })).toBeInTheDocument();
    observer.disconnect();
    expect([...seen]).toEqual(['Chargement de la carte…', 'map']);
  }, 90_000);
});
