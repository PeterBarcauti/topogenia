// homeDialogsUnavailable.test.tsx
// The file of a dialog of the home page that cannot be read (F-26: an update while the page was open, the host stopped): the dialog says the application does not answer, closes as any dialog, and « Réessayer » reads the page again.

import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../../app/App.tsx';
import { i18next } from '../../shared/i18n/i18n.ts';
import { openProject } from '../../shared/state/openProject.ts';
import { fakeApi } from '../../test/fakeApi.ts';
import { fakeSource, profileOf } from '../../test/profiles.ts';

vi.mock('../project/files/OpenPmapDialog.tsx', () => {
  throw new Error('Failed to fetch dynamically imported module');
});
vi.mock('../assistant/panel/DescribeDialog.tsx', () => {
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

describe('the dialogs of the home page that cannot be read (F-26)', () => {
  for (const [button, title, testId] of [['home-open-pmap', 'Ouvrir un fichier', 'open-pmap'], ['home-describe-ai', 'Décrire un processus', 'describe-dialog']] as const) {
    it(`« ${title} »: the application does not answer, Escape closes, « Réessayer » reads the page again`, async () => {
      fakeApi({ 'GET /api/projects': { json: [] }, 'GET /api/trash': { json: { retention_days: 30, projects: [] } } });
      render(<App source={fakeSource([profileOf({ is_admin: true })]).source} />);
      await userEvent.click(await screen.findByTestId(button));
      const dialog = await screen.findByTestId(`${testId}-error`);
      expect(dialog).toHaveAccessibleName(title);
      expect(screen.getByRole('alert')).toHaveTextContent(i18next.t('errors.RESEAU'));
      // The page read again: a stand-in of the location of the page (jsdom cannot reload).
      const reload = vi.fn();
      vi.stubGlobal('location', { reload });
      await userEvent.click(screen.getByTestId(`${testId}-error-action`));
      expect(reload).toHaveBeenCalledTimes(1);
      await userEvent.keyboard('{Escape}');
      expect(screen.queryByTestId(`${testId}-error`)).not.toBeInTheDocument();
    }, 60_000);
  }
});
