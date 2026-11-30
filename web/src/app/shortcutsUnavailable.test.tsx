// shortcutsUnavailable.test.tsx
// The file of the sheet of the shortcuts that cannot be read (F-26): its dialog says the application does not answer, closes as any dialog, and « Réessayer » reads the page again.

import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { i18next } from '../shared/i18n/i18n.ts';
import { openProject } from '../shared/state/openProject.ts';
import { shortcutsPanel } from '../shared/state/shortcutsPanel.ts';
import { fakeApi } from '../test/fakeApi.ts';
import { fakeSource, profileOf } from '../test/profiles.ts';
import { App } from './App.tsx';

vi.mock('./ShortcutsDialog.tsx', () => {
  throw new Error('Failed to fetch dynamically imported module');
});

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  act(() => {
    shortcutsPanel.setState({ open: false });
    openProject.setState({ project: null });
  });
  window.history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
});

describe('the sheet of the shortcuts that cannot be read (F-26)', () => {
  it('says the application does not answer, closes on Escape, and reads the page again on « Réessayer »', async () => {
    fakeApi({ 'GET /api/projects': { json: [] }, 'GET /api/trash': { json: { retention_days: 30, projects: [] } } });
    render(<App source={fakeSource([profileOf()]).source} />);
    await screen.findByTestId('app-header');
    act(() => {
      shortcutsPanel.getState().setOpen(true);
    });
    const dialog = await screen.findByTestId('shortcuts-error');
    expect(dialog).toHaveAccessibleName('Raccourcis clavier');
    expect(screen.getByRole('alert')).toHaveTextContent(i18next.t('errors.RESEAU'));
    // The page read again: a stand-in of the location of the page (jsdom cannot reload).
    const reload = vi.fn();
    vi.stubGlobal('location', { reload });
    await userEvent.click(screen.getByTestId('shortcuts-error-action'));
    expect(reload).toHaveBeenCalledTimes(1);
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByTestId('shortcuts-error')).not.toBeInTheDocument();
    expect(shortcutsPanel.getState().open).toBe(false);
  });
});
