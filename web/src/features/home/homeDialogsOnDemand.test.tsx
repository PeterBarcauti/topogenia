// homeDialogsOnDemand.test.tsx
// « Ouvrir un fichier » and « Décrire un processus » of the home page read after the page (F-26): asked for before their file is read, the dialog at once, with its title and « Chargement… », then the dialog itself; never nothing on the screen.

import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../../app/App.tsx';
import { i18next } from '../../shared/i18n/i18n.ts';
import { openProject } from '../../shared/state/openProject.ts';
import { fakeApi } from '../../test/fakeApi.ts';
import { fakeSource, profileOf } from '../../test/profiles.ts';

/** The files of both dialogs held back until the test lets them through, as a slow network would. */
const gate = vi.hoisted(() => {
  let open: () => void = () => undefined;
  const opened = new Promise<void>((resolve) => { open = resolve; });
  return { opened, open: () => { open(); } };
});
vi.mock('../project/files/OpenPmapDialog.tsx', async (original) => {
  await gate.opened;
  return original();
});
vi.mock('../assistant/panel/DescribeDialog.tsx', async (original) => {
  await gate.opened;
  return original();
});

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  act(() => {
    openProject.setState({ project: null });
  });
  window.history.replaceState(null, '', '/');
});

/** What the dialog of a name shows, frame after frame, from the click until the dialog itself. */
async function framesOf(button: string, title: string, shown: string): Promise<string[]> {
  const seen: string[] = [];
  const look = () => {
    const dialog = screen.queryByRole('dialog', { name: title });
    const state = dialog === null ? 'nothing' : dialog.getAttribute('data-testid') === shown ? 'dialog'
      : dialog.textContent.includes('Chargement…') ? 'loading' : 'empty';
    if (seen.at(-1) !== state) seen.push(state);
  };
  // Watched from before the click: a dialog drawn and replaced while the click is played is seen too.
  const observer = new MutationObserver(look);
  observer.observe(document.body, { childList: true, subtree: true });
  await userEvent.click(screen.getByTestId(button));
  look();
  gate.open();
  expect(await screen.findByTestId(shown, undefined, { timeout: 30_000 })).toBeInTheDocument();
  observer.disconnect();
  // Nothing before the click.
  return seen[0] === 'nothing' ? seen.slice(1) : seen;
}

describe('the dialogs of the home page, read after the page (F-26)', () => {
  it('« Ouvrir un fichier » asked for before its file is read: its dialog at once, « Chargement… », then the dialog', async () => {
    fakeApi({ 'GET /api/projects': { json: [] }, 'GET /api/trash': { json: { retention_days: 30, projects: [] } } });
    render(<App source={fakeSource([profileOf({ is_admin: true })]).source} />);
    await screen.findByTestId('home-open-pmap');
    expect(await framesOf('home-open-pmap', 'Ouvrir un fichier', 'open-pmap')).toEqual(['loading', 'dialog']);
  }, 60_000);

  it('« Décrire un processus », its file read since: the dialog itself at the first click, nothing before it', async () => {
    fakeApi({ 'GET /api/projects': { json: [] }, 'GET /api/trash': { json: { retention_days: 30, projects: [] } } });
    render(<App source={fakeSource([profileOf({ is_admin: true })]).source} />);
    await screen.findByTestId('home-describe-ai');
    // The page reads the files of its dialogs as it is shown, nothing else asks for them here: let them through, give the read its time, click.
    gate.open();
    await act(async () => {
      await import('../assistant/panel/DescribeDialog.tsx');
      await new Promise((resolve) => { setTimeout(resolve, 200); });
    });
    expect(await framesOf('home-describe-ai', 'Décrire un processus', 'describe-dialog')).toEqual(['dialog']);
  }, 60_000);
});
