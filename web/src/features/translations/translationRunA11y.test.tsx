// translationRunA11y.test.tsx
// The translation of the whole project by batches at the keyboard and with a screen reader (lot 13): the languages chosen by the arrows, one stop of the Tab key; the focus never lost as a button leaves the panel or stops being usable; what is copied, read, left empty or still being saved announced; the link of each text that failed named by its text.

import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Schema } from '../../api/client.ts';
import { i18next } from '../../shared/i18n/i18n.ts';
import { processLanguage } from '../../shared/state/processLanguage.ts';
import { fakeApi, heldReply, type FakeRoutes } from '../../test/fakeApi.ts';
import { MAP_ID } from '../../test/maps.ts';
import { chosen, fault, items, lines, newProject, outcome, planOfTwo, progress, result, resumable, routes, RUN_ROUTE as ROUTE, shown, translationHost } from '../../test/translationRuns.tsx';
import { AssistantTranslation } from './AssistantTranslation.tsx';
import { TranslationRun } from './TranslationRun.tsx';
import { createTranslationRunStore } from './translationRun.ts';

const REPLY = '{"form":"translations"}';
const missing: Schema<'BatchFaultView'> = { ...fault, key: 'T0002', type: 'step', id: 's2', field: 'label' };

const pasteRoutes = (more: FakeRoutes = {}) => routes('copy_paste', {
  [`POST ${ROUTE}/plan`]: { json: planOfTwo },
  [`POST ${ROUTE}/prompt`]: [{ json: { prompt: 'BATCH 1', items: items(['T0001', 'T0002']), left: 0 } }, { json: { prompt: 'BATCH 2', items: items(['T0003']), left: 0 } }],
  [`POST ${ROUTE}/replies`]: { json: outcome(2) },
  ...more,
});

/** The parts of the page a screen reader reads aloud as their text changes. */
const announced = () => screen.getAllByRole('status').map((region) => region.textContent).join(' | ');

beforeEach(async () => {
  newProject();
  await i18next.changeLanguage('fr');
  processLanguage.setState({ chosen: {} });
});

afterEach(() => {
  newProject();
  vi.unstubAllGlobals();
  processLanguage.setState({ chosen: {} });
});

describe('the languages of the dialog at the keyboard (WAI-ARIA, radio group)', () => {
  const languages = ['fr', 'en', 'de', 'ja'];
  const open = (preselected?: string) => render(<AssistantTranslation languages={languages} coverage={{ origin: 'fr', total: 4, written: { fr: 4 } }} preselected={preselected} onTranslate={vi.fn()} />);
  const checked = () => screen.getAllByRole('radio').filter((radio) => radio.getAttribute('aria-checked') === 'true').map((radio) => radio.dataset.testid);

  it('are one stop of the Tab key, then chosen by the arrows, around both ends', async () => {
    const user = userEvent.setup();
    open();
    await user.tab();
    expect(screen.getByTestId('translations-assistant-en')).toHaveFocus();
    expect(checked()).toEqual([]);
    await user.keyboard('{ArrowRight}');
    expect(screen.getByTestId('translations-assistant-de')).toHaveFocus();
    expect(checked()).toEqual(['translations-assistant-de']);
    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(checked()).toEqual(['translations-assistant-en']);
    await user.keyboard('{ArrowUp}');
    expect(checked()).toEqual(['translations-assistant-ja']);
    await user.keyboard('{ArrowLeft}');
    expect(checked()).toEqual(['translations-assistant-de']);
    expect(screen.getByTestId('translations-assistant-de')).toHaveFocus();
    await user.tab();
    expect(screen.getByTestId('translations-assistant-again')).toHaveFocus();
    await user.tab({ shift: true });
    expect(screen.getByTestId('translations-assistant-de')).toHaveFocus();
  });

  it('are entered at the language already chosen, and Space chooses the one that has the focus', async () => {
    const user = userEvent.setup();
    open('ja');
    await user.tab();
    expect(screen.getByTestId('translations-assistant-ja')).toHaveFocus();
    await user.click(screen.getByTestId('translations-assistant-en'));
    await user.keyboard(' ');
    expect(checked()).toEqual(['translations-assistant-en']);
  });

  it('the box that writes the automatic translations again is described by what it does, once ticked', async () => {
    const user = userEvent.setup();
    open();
    await user.click(screen.getByTestId('translations-assistant-again'));
    expect(screen.getByTestId('translations-assistant-again')).toHaveAccessibleDescription(screen.getByTestId('translations-assistant-again-hint').textContent);
  });
});

describe('the focus in the translation followed in the panel', () => {
  it('goes from « Stop » to « Resume » once it can be used, then back to « Stop »', async () => {
    const { started, end } = translationHost({ held: true });
    await chosen();
    const user = userEvent.setup();
    act(() => { screen.getByTestId('translation-run-stop').focus(); });
    await user.keyboard('{Enter}');
    await screen.findByTestId('translation-run-summary');
    // « Resume » waits for the host: the focus is on the account meanwhile, never lost at the top of the page.
    expect(screen.getByTestId('translation-run-summary').contains(document.activeElement)).toBe(true);
    act(() => { end(); });
    (await resumable()).focus();
    await user.keyboard('{Enter}');
    await waitFor(() => { expect(started).toHaveLength(2); });
    await waitFor(() => { expect(screen.getByTestId('translation-run-stop')).toHaveFocus(); });
  }, 15_000);

  it('follows the copy and paste from the batch copied to its reply, to the next batch, then to the account', async () => {
    fakeApi(pasteRoutes());
    await chosen();
    const user = userEvent.setup();
    (await screen.findByTestId('translation-run-copy')).focus();
    await user.keyboard('{Enter}');
    await screen.findByTestId('translation-run-reply');
    // Copied, the button can be used again: the focus did not leave it.
    await waitFor(() => { expect(screen.getByTestId('translation-run-copy')).toHaveFocus(); });
    await user.click(screen.getByTestId('translation-run-reply'));
    await user.paste(REPLY);
    await user.tab();
    expect(screen.getByTestId('translation-run-read')).toHaveFocus();
    await user.keyboard('{Enter}');
    await waitFor(() => { expect(screen.getByTestId('translation-run-next')).toHaveFocus(); });
    await user.keyboard('{Enter}');
    expect(screen.getByTestId('translation-run-paste')).toHaveTextContent('Lot 2 sur 2');
    await waitFor(() => { expect(screen.getByTestId('translation-run-copy')).toHaveFocus(); });
    await user.keyboard('{Enter}');
    await user.click(await screen.findByTestId('translation-run-reply'));
    await user.paste(REPLY);
    await user.click(screen.getByTestId('translation-run-read'));
    await waitFor(() => { expect(screen.getByTestId('translation-run-next')).toHaveFocus(); });
    await user.keyboard('{Enter}');
    await screen.findByTestId('translation-run-summary');
    expect(screen.getByTestId('translation-run-summary').contains(document.activeElement)).toBe(true);
  }, 20_000);

  it('goes to the composer of the panel as the account is closed', async () => {
    fakeApi(routes('model', { [`POST ${ROUTE}`]: { text: lines({ type: 'result', result }) } }));
    await chosen();
    await screen.findByTestId('translation-run-summary');
    const user = userEvent.setup();
    await user.click(screen.getByTestId('translation-run-close'));
    expect(screen.queryByTestId('translation-run')).toBeNull();
    expect(screen.getByTestId('assistant-field')).toHaveFocus();
  }, 15_000);

  it('is never taken from where the person is: the run that ends leaves it in the composer', async () => {
    const { send } = translationHost();
    await chosen();
    await screen.findByTestId('translation-run-progress');
    const user = userEvent.setup();
    await user.click(screen.getByTestId('translation-run-stop').parentElement as HTMLElement);
    await user.click(screen.getByTestId('assistant-field'));
    act(() => { send({ type: 'result', result }); });
    await screen.findByTestId('translation-run-summary');
    expect(screen.getByTestId('assistant-field')).toHaveFocus();
  }, 15_000);
});

describe('what a screen reader hears of the translation', () => {
  it('the batch copied, what its reply wrote, a batch left empty', async () => {
    const reply = heldReply();
    fakeApi(pasteRoutes({
      [`POST ${ROUTE}/prompt`]: [{ json: { prompt: 'BATCH 1', items: items(['T0001', 'T0002']), left: 0 } }, { json: { prompt: '', items: [], left: 1 } }],
      [`POST ${ROUTE}/replies`]: reply.reply,
    }));
    await chosen();
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('translation-run-copy'));
    await waitFor(() => { expect(announced()).toContain('Consigne copiée : collez-la dans votre IA, puis sa réponse ici.'); });
    // The region was there before its text: only then is the change read aloud.
    const region = screen.getAllByRole('status').find((one) => one.textContent.includes('Consigne copiée'));
    await user.click(screen.getByTestId('translation-run-reply'));
    await user.paste(REPLY);
    await user.click(screen.getByTestId('translation-run-read'));
    reply.give({ json: outcome(1, [missing]) });
    await waitFor(() => { expect(announced()).toContain('Écrits : 1. En échec : 1.'); });
    expect(region).toBeInTheDocument();
    expect(region).toHaveTextContent('Écrits : 1. En échec : 1.');
    await user.click(screen.getByTestId('translation-run-next'));
    await user.click(screen.getByTestId('translation-run-copy'));
    await waitFor(() => { expect(announced()).toContain('Plus rien à traduire dans ce lot.'); });
  }, 15_000);

  it('the batch under way at the stop still being saved, then « Resume » that can be used', async () => {
    const { end } = translationHost({ held: true });
    await chosen();
    await screen.findByTestId('translation-run-progress');
    await userEvent.click(screen.getByTestId('translation-run-stop'));
    await screen.findByTestId('translation-run-finishing');
    expect(announced()).toContain('Le dernier lot s’enregistre encore, ou une autre traduction du projet est en cours.');
    act(() => { end(); });
    await resumable();
    expect(announced()).not.toContain('Le dernier lot s’enregistre encore, ou une autre traduction du projet est en cours.');
  }, 15_000);

  it('each « Open » named by the text it opens', async () => {
    fakeApi(routes('model', { [`POST ${ROUTE}`]: { text: lines({ type: 'progress', progress: progress(1, 20) },
      { type: 'result', result: { ...result, failed: [fault, { ...fault, id: 'sheet-3', context: 'Visites / VIS-E003' }] } }) } }));
    await chosen();
    await screen.findByTestId('translation-run-summary');
    expect(screen.getAllByTestId('translation-run-open').map((button) => button.getAttribute('aria-labelledby')?.split(' ').map((id) => document.getElementById(id)?.textContent).join(' ')))
      .toEqual(['Ouvrir Visites / VIS-E002', 'Ouvrir Visites / VIS-E003']);
    expect(screen.getByRole('button', { name: 'Ouvrir Visites / VIS-E003' })).toBeInTheDocument();
  }, 15_000);

  it('the translation named by its title, by an identifier no other part of the page has', async () => {
    fakeApi(pasteRoutes());
    const run = createTranslationRunStore({ written: vi.fn() });
    const props = { run, sheets: undefined, onOpen: vi.fn(), onShow: vi.fn(), onResume: vi.fn(), onRetry: vi.fn(), failedSince: false, onClosed: vi.fn() };
    render(<><TranslationRun {...props} /><TranslationRun {...props} /></>);
    await act(() => run.getState().start({ mapId: MAP_ID, language: 'ja', scope: 'missing', mode: 'copy_paste' }));
    expect(screen.getAllByRole('region', { name: 'Traduction en 日本語' })).toHaveLength(2);
    const ids = [...document.querySelectorAll('[id]')].map((element) => element.id);
    expect(new Set(ids).size).toBe(ids.length);
    act(() => { run.getState().dismiss(); });
  });
});

describe('the dialog of the translations of a map (lot 13)', () => {
  it('keeps the Tab key inside with the languages one stop', async () => {
    fakeApi(routes('model'));
    const { editor } = await shown();
    const user = userEvent.setup();
    act(() => { editor.floating.getState().open({ kind: 'translations' }); });
    const dialog = await screen.findByTestId('translations');
    await screen.findByTestId('translations-assistant');
    for (let presses = 0; presses < 40; presses += 1) {
      await user.tab();
      expect(dialog.closest('[role="dialog"]')?.contains(document.activeElement) ?? dialog.contains(document.activeElement)).toBe(true);
    }
  }, 20_000);
});
