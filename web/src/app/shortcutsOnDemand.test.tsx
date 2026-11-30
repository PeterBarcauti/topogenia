// shortcutsOnDemand.test.tsx
// The sheet of the shortcuts read after the page (F-26): asked for before its file is read, its dialog at once, with its title and « Chargement… », then the sheet; never nothing on the screen.

import { act, render, screen } from '@testing-library/react';
import { i18next } from '../shared/i18n/i18n.ts';
import { openProject } from '../shared/state/openProject.ts';
import { shortcutsPanel } from '../shared/state/shortcutsPanel.ts';
import { fakeApi } from '../test/fakeApi.ts';
import { fakeSource, profileOf } from '../test/profiles.ts';
import { App } from './App.tsx';

/** The file of the sheet held back until the test lets it through, as a slow network would. */
const gate = vi.hoisted(() => {
  let open: () => void = () => undefined;
  const opened = new Promise<void>((resolve) => { open = resolve; });
  return { opened, open: () => { open(); } };
});
vi.mock('./ShortcutsDialog.tsx', async (original) => {
  await gate.opened;
  return original();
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
});

describe('the sheet of the shortcuts, read after the page (F-26)', () => {
  it('asked for before its file is read: its dialog from the first frame, « Chargement… », then the sheet', async () => {
    fakeApi({ 'GET /api/projects': { json: [] }, 'GET /api/trash': { json: { retention_days: 30, projects: [] } } });
    render(<App source={fakeSource([profileOf()]).source} />);
    await screen.findByTestId('app-header');
    const seen: string[] = [];
    const look = () => {
      const dialog = screen.queryByRole('dialog', { name: 'Raccourcis clavier' });
      const state = dialog === null ? 'nothing' : dialog.querySelector('[data-testid^="shortcut-"]') !== null ? 'sheet'
        : dialog.textContent.includes('Chargement…') ? 'loading' : 'empty';
      if (seen.at(-1) !== state) seen.push(state);
    };
    act(() => {
      shortcutsPanel.getState().setOpen(true);
    });
    look();
    const observer = new MutationObserver(look);
    observer.observe(document.body, { childList: true, subtree: true });
    gate.open();
    expect(await screen.findByTestId('shortcut-help.keys', undefined, { timeout: 30_000 })).toBeInTheDocument();
    observer.disconnect();
    expect(seen).toEqual(['loading', 'sheet']);
  }, 60_000);
});
