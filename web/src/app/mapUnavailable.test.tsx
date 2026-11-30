// mapUnavailable.test.tsx
// The file of the screen of the map that cannot be read (F-26: an update while a page was open, the host stopped): the page of an error that says the application does not answer, and « Réessayer » that reads the page again; never an empty page.

import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { i18next } from '../shared/i18n/i18n.ts';
import { openProject } from '../shared/state/openProject.ts';
import { fakeSource, profileOf } from '../test/profiles.ts';
import { App } from './App.tsx';

vi.mock('../features/map/MapScreen.tsx', () => {
  throw new Error('Failed to fetch dynamically imported module');
});

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  act(() => {
    openProject.setState({ project: null });
  });
  window.history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
});

describe('the screen of the map that cannot be read (F-26)', () => {
  it('says the application does not answer and reads the page again on « Réessayer »', async () => {
    window.history.replaceState(null, '', '/maps/0190a1b2-0000-7000-8000-00000000a001');
    render(<App source={fakeSource([profileOf()]).source} />);
    const page = await screen.findByTestId('map-error');
    expect(page).toHaveAttribute('role', 'alert');
    expect(page).toHaveTextContent(i18next.t('errors.RESEAU'));
    // The page read again: a stand-in of the location of the page, put once the route is read (jsdom cannot reload).
    const reload = vi.fn();
    vi.stubGlobal('location', { reload });
    await userEvent.click(screen.getByTestId('map-error-action'));
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
