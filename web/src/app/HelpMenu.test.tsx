// HelpMenu.test.tsx
// The Help menu with the Guided tour entry: shown after Keyboard shortcuts and before Check for updates, replays the tour without changing profile.first_visit_done, works in French and English.

import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { GuidedTour } from '../features/tour/GuidedTour.tsx';
import { resetTourStore, tourPanel } from '../features/tour/tourStore.ts';
import { i18next, loadLanguage } from '../shared/i18n/i18n.ts';
import { KeyboardProvider } from '../shared/keyboard/KeyboardContext.tsx';
import { shortcutsPanel } from '../shared/state/shortcutsPanel.ts';
import { fakeSource, profileOf } from '../test/profiles.ts';
import { HelpMenu } from './HelpMenu.tsx';
import { ProfileProvider } from './profile/ProfileProvider.tsx';

// Fallback texts until i18n-E.fr.json and i18n-E.en.json are merged into locales/; overwrite=false preserves merged bundles.
const TOUR_FR = {
  tour: {
    menu: 'Visite guidée', close: 'Fermer la visite guidée', skip: 'Passer', previous: 'Précédent', next: 'Suivant', done: 'Terminer',
    progress: '{{current}} sur {{total}}',
    steps: {
      home_welcome: { title: 'Bienvenue dans $t(app.name)', body: 'Découvrons ensemble.' },
      home_help: { title: 'Aide', body: 'Menu Aide.' },
    },
  },
};
const TOUR_EN = { tour: { menu: 'Guided tour' } };

beforeAll(async () => {
  await loadLanguage('en');
  i18next.addResourceBundle('fr', 'translation', TOUR_FR, true, false);
  i18next.addResourceBundle('en', 'translation', TOUR_EN, true, false);
});

beforeEach(async () => {
  await i18next.changeLanguage('fr');
  window.history.replaceState(null, '', '/');
  act(() => {
    shortcutsPanel.setState({ open: false });
    resetTourStore();
  });
});

afterEach(() => {
  act(() => {
    shortcutsPanel.setState({ open: false });
    resetTourStore();
  });
  vi.restoreAllMocks();
});

async function renderHelp(overrides: Parameters<typeof profileOf>[0] = {}, withTourHost = false) {
  const { source, sent } = fakeSource([profileOf(overrides)]);
  render(
    <KeyboardProvider>
      <ProfileProvider source={source}>
        <HelpMenu />
        {withTourHost && <p data-testid="home-empty">{'Aucun projet'}</p>}
        {withTourHost && <GuidedTour />}
      </ProfileProvider>
    </KeyboardProvider>,
  );
  await waitFor(() => {
    expect(source.read).toHaveBeenCalledTimes(1);
  });
  return { source, sent };
}

describe('HelpMenu guided tour entry', () => {
  it('offers Guided tour after Keyboard shortcuts and before Check for updates for an administrator', async () => {
    await renderHelp({ desktop: true, is_admin: true });
    await userEvent.click(screen.getByTestId('header-help'));
    const menu = screen.getByRole('menu', { name: 'Menu Aide' });
    const labels = within(menu).getAllByRole('menuitem').map((item) => item.querySelector('.menu-label')?.textContent);
    expect(labels).toEqual(['Aide en ligne', 'Raccourcis clavier', 'Visite guidée', 'Rechercher une mise à jour']);
  });

  it('offers Guided tour as the last item for a non-administrator user', async () => {
    await renderHelp({ desktop: false, is_admin: false });
    await userEvent.click(screen.getByTestId('header-help'));
    const menu = screen.getByRole('menu', { name: 'Menu Aide' });
    const labels = within(menu).getAllByRole('menuitem').map((item) => item.querySelector('.menu-label')?.textContent);
    expect(labels).toEqual(['Aide en ligne', 'Raccourcis clavier', 'Visite guidée']);
  });

  it('replays the guided tour when clicked, closes the menu and does not patch the profile on dismiss', async () => {
    const { sent } = await renderHelp({ first_visit_done: true, is_admin: false }, true);
    await userEvent.click(screen.getByTestId('header-help'));
    const menu = screen.getByRole('menu', { name: 'Menu Aide' });
    await userEvent.click(within(menu).getByRole('menuitem', { name: 'Visite guidée' }));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(await screen.findByTestId('tour-dialog')).toBeInTheDocument();
    expect(tourPanel.getState()).toMatchObject({ open: true, mode: 'replay', index: 0 });
    await userEvent.click(screen.getByTestId('tour-skip'));
    expect(screen.queryByTestId('tour-dialog')).not.toBeInTheDocument();
    expect(sent).toEqual([]);
  });

  it('shows the English label when the interface language is English', async () => {
    await i18next.changeLanguage('en');
    await renderHelp({ language: 'en', effective_language: 'en', is_admin: false });
    await userEvent.click(screen.getByTestId('header-help'));
    const menu = screen.getByRole('menu', { name: 'Help menu' });
    expect(within(menu).getByRole('menuitem', { name: 'Guided tour' })).toBeInTheDocument();
  });
});
