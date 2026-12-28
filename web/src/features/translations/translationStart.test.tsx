// translationStart.test.tsx
// How the translation of the whole project starts (lot 13, cadrage 6.1): from the dialog of the translations, by a model or by copy and paste as the host says it now, never guessed when its state cannot be read or refuses the project; the batch a run left still ends waited for, not refused; refused for the run of another person, asked again as it was; offered, followed and shown to a facilitator only.

import { act, cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NAVIGATION_EVENT } from '../../app/router.ts';
import { i18next } from '../../shared/i18n/i18n.ts';
import { processLanguage } from '../../shared/state/processLanguage.ts';
import { callsTo, fakeApi, heldReply, type FakeReply, type FakeRoutes } from '../../test/fakeApi.ts';
import { MAP_ID } from '../../test/maps.ts';
import {
  ask, chosen, fault, lines, newProject, OTHER_MAP, OTHER_PROJECT, planOfTwo, progress, project, result, resumable, routes, RUN_ROUTE as ROUTE, shown, statusOf, SUB_ID, translationHost, UNDER_WAY,
} from '../../test/translationRuns.tsx';

const STATUS = `/api/maps/${MAP_ID}/assistant`;
const DOWN: FakeReply = { refused: 503, code: 'INDISPONIBLE', message: 'Service indisponible.' };
const READY: FakeReply = { json: statusOf('model') };
const REFUSED: FakeReply = { json: statusOf('model', { allowed: false }) };

/** Both ways ready to answer, so that a test sees which one the page takes. */
const bothWays = (status: FakeReply | FakeReply[], more: FakeRoutes = {}) => fakeApi(routes('model', {
  [`GET ${STATUS}`]: status, [`POST ${ROUTE}`]: { text: lines({ type: 'result', result: { ...result, failed: [] } }) }, [`POST ${ROUTE}/plan`]: { json: planOfTwo }, ...more,
}));

const asked = (sent: ReturnType<typeof fakeApi>) => ({ model: callsTo(sent, 'POST', ROUTE).length, copied: callsTo(sent, 'POST', `${ROUTE}/plan`).length });

const settled = () => act(async () => { await new Promise((resolve) => { setTimeout(resolve, 20); }); });

beforeEach(async () => {
  newProject();
  await i18next.changeLanguage('fr');
  processLanguage.setState({ chosen: {} });
});

afterEach(() => {
  newProject();
  vi.unstubAllGlobals();
  processLanguage.setState({ chosen: {} });
  window.history.replaceState(null, '', '/');
});

describe('the way a translation takes (M-PAGE-3)', () => {
  it('when the state of the AI cannot be read, starts nothing and says why; asked again once the host answers, it is the model that translates', async () => {
    const status: FakeReply[] = [DOWN];
    const sent = bothWays(status);
    const { editor } = await chosen();
    expect(await screen.findByRole('alert')).toHaveTextContent('Service indisponible.');
    await settled();
    expect(asked(sent)).toEqual({ model: 0, copied: 0 });
    expect(screen.queryByTestId('translation-run')).toBeNull();

    status.splice(0, 1, READY);
    await ask(editor);
    expect(await screen.findByTestId('translation-run-summary')).toHaveTextContent('Traduction terminée.');
    expect(asked(sent)).toEqual({ model: 1, copied: 0 });
  }, 15_000);

  it('a project the administrator does not send to the AI: nothing is started, not even by copy and paste, and the panel says why', async () => {
    // Allowed as the dialog opens, refused as the translation is asked: the settings changed in between.
    const status: FakeReply[] = [READY];
    const sent = bothWays(status);
    const { editor } = await shown();
    editor.floating.getState().open({ kind: 'translations' });
    await userEvent.click(await screen.findByTestId('translations-assistant-ja'));
    status.splice(0, 1, REFUSED);
    await userEvent.click(screen.getByTestId('translations-assistant-run'));

    expect(await screen.findByTestId('assistant-destination')).toHaveTextContent('l’administrateur ne permet pas de l’envoyer à l’IA.');
    await settled();
    expect(asked(sent)).toEqual({ model: 0, copied: 0 });
    expect(screen.queryByTestId('translation-run')).toBeNull();
  }, 15_000);

  it('follows the state read now, not the one read before: a model configured since takes the place of the copy and paste', async () => {
    const status: FakeReply[] = [{ json: statusOf('copy_paste') }];
    const sent = bothWays(status);
    const { editor } = await shown();
    act(() => { editor.assistant.getState().setOpen(true); });
    await waitFor(() => { expect(editor.assistant.getState().status?.mode).toBe('copy_paste'); });
    status.splice(0, 1, READY);
    await ask(editor);
    expect(await screen.findByTestId('translation-run-summary')).toBeInTheDocument();
    expect(asked(sent)).toEqual({ model: 1, copied: 0 });
  }, 15_000);

  it('the readings of the state cross as the panel opens for the translation: the last one is waited for, a model configured since the dialog opened translates', async () => {
    // The dialog reads the state (no model yet), then the start of the translation and the panel it opens each read it again: held, then answered in the order asked.
    const held = Array.from({ length: 5 }, () => heldReply());
    const sent = bothWays([{ json: statusOf('copy_paste') }, ...held.map((one) => one.reply)]);
    const { editor } = await chosen();
    const reads = () => callsTo(sent, 'GET', STATUS).length - 1;
    await waitFor(() => { expect(reads()).toBeGreaterThanOrEqual(2); });
    await settled();
    for (const one of held.slice(0, reads() - 1)) one.give(READY);
    await settled();
    expect(asked(sent)).toEqual({ model: 0, copied: 0 });
    for (const one of held) one.give(READY);

    expect(await screen.findByTestId('translation-run-summary')).toHaveTextContent('Traduction terminée.');
    expect(asked(sent)).toEqual({ model: 1, copied: 0 });
    expect(editor.assistant.getState().status?.mode).toBe('model');
  }, 15_000);
});

describe('a translation asked, then left before the state of the AI is read (M-PAGE-3)', () => {
  it('the panel closed again before the state is read: nothing starts behind it', async () => {
    const held = heldReply();
    const sent = bothWays([READY, held.reply]);
    await chosen();
    await userEvent.click(await screen.findByTestId('assistant-close'));
    held.give(READY);
    await settled();
    expect(asked(sent)).toEqual({ model: 0, copied: 0 });
  }, 15_000);

  it('the project left before the state is read: nothing starts behind it', async () => {
    const held = heldReply();
    const sent = bothWays([READY, held.reply]);
    await chosen();
    await screen.findByTestId('assistant-panel');
    cleanup();
    window.history.pushState(null, '', '/');
    act(() => { window.dispatchEvent(new Event(NAVIGATION_EVENT)); });
    held.give(READY);
    await settled();
    expect(asked(sent)).toEqual({ model: 0, copied: 0 });
  }, 15_000);

  it('a translation that cannot start keeps the account of the one before', async () => {
    const status: FakeReply[] = [READY];
    bothWays(status);
    const { editor } = await chosen();
    expect(await screen.findByTestId('translation-run-written')).toHaveTextContent('38 textes traduits');
    status.splice(0, 1, DOWN);
    await ask(editor);
    expect(await screen.findByText('Service indisponible.')).toBeInTheDocument();
    expect(screen.getByTestId('translation-run-written')).toHaveTextContent('38 textes traduits');
  }, 15_000);
});

describe('a translation asked again while the host ends the one before (M-PAGE-3)', () => {
  it('closed as it ends its last batch, then asked again from the dialog, waits for that end: the host refuses nothing', async () => {
    const { started, refused, end } = translationHost({ held: true });
    const { editor } = await chosen();
    await screen.findByTestId('translation-run-progress');
    await userEvent.click(screen.getByTestId('translation-run-stop'));
    await userEvent.click(await screen.findByTestId('translation-run-close'));
    await ask(editor);

    expect(await screen.findByTestId('translation-run-progress')).toHaveTextContent('Préparation des lots…');
    await settled();
    expect([started.length, refused.length]).toEqual([1, 0]);
    act(() => { end(); });
    await waitFor(() => { expect(started).toHaveLength(2); });
    expect(refused).toEqual([]);
  }, 15_000);

  it('stopped while it waits, sends nothing and is offered as it was asked: a new translation, not a resume', async () => {
    const { started, bodies, end } = translationHost({ held: true });
    const { editor } = await chosen();
    await screen.findByTestId('translation-run-progress');
    await userEvent.click(screen.getByTestId('translation-run-stop'));
    await screen.findByTestId('translation-run-finishing');
    await ask(editor, { again: true });
    await userEvent.click(await screen.findByTestId('translation-run-stop'));

    expect(await screen.findByTestId('translation-run-summary')).toHaveTextContent('Traduction arrêtée.');
    expect(screen.getByTestId('translation-run-resume')).toBeDisabled();
    act(() => { end(); });
    await userEvent.click(await resumable());
    await waitFor(() => { expect(started).toHaveLength(2); });
    // The first run saved texts under another scope: a new translation of the whole project names none of them.
    expect(bodies[1]).toEqual({ language: 'ja', scope: 'auto' });
  }, 15_000);

  it.each(['stopped', 'under way'] as const)('another language waits for the run %s too: the host runs one translation of a project at a time', async (left) => {
    const { started, bodies, refused, sent, end } = translationHost({ held: true });
    const { editor } = await chosen();
    await screen.findByTestId('translation-run-progress');
    if (left === 'stopped') {
      await userEvent.click(screen.getByTestId('translation-run-stop'));
      await screen.findByTestId('translation-run-finishing');
    }
    await ask(editor, { language: 'en' });

    await waitFor(() => { expect(screen.getByTestId('translation-run')).toHaveTextContent('Traduction en English'); });
    expect(await screen.findByTestId('translation-run-progress')).toHaveTextContent('Préparation des lots…');
    await settled();
    expect([started.length, refused.length]).toEqual([1, 0]);
    // The question names the run left, not the one that waits: right too for a host that would answer by language.
    expect(new Set(callsTo(sent, 'GET', `${ROUTE}/run`).map((call) => call.query.get('language')))).toEqual(new Set(['ja']));
    act(() => { end(); });
    await waitFor(() => { expect(started).toHaveLength(2); });
    expect(bodies[1]).toEqual({ language: 'en', scope: 'missing' });
    expect(refused).toEqual([]);
  }, 15_000);

  it('refused for the run of another person, is asked again by « Réessayer », a resume with the texts it had', async () => {
    const { started, bodies, send, sent } = translationHost();
    await chosen();
    await screen.findByTestId('translation-run-progress');
    await userEvent.click(screen.getByTestId('translation-run-stop'));
    const resume = await resumable();
    // Another person started the same translation meanwhile: the host refuses, for one minute.
    const mine = globalThis.fetch;
    vi.stubGlobal('fetch', vi.fn((input: string, init?: RequestInit) => (input.endsWith('/assistant/translations')
      ? Promise.resolve(new Response(JSON.stringify({ code: 'IA_TRADUCTION_EN_COURS', message: UNDER_WAY, details: {} }), { status: 409, headers: { 'Content-Type': 'application/json' } }))
      : mine(input, init))));
    await userEvent.click(resume);
    expect(await screen.findByRole('alert')).toHaveTextContent(UNDER_WAY);
    vi.stubGlobal('fetch', mine);
    await userEvent.click(screen.getByTestId('translation-run-retry'));

    await waitFor(() => { expect(started).toHaveLength(2); });
    expect(bodies[1]).toEqual({ language: 'ja', scope: 'missing', done: ['step|a|label|1', 'step|b|label|2'] });
    act(() => { send({ type: 'result', result }); });
    expect(await screen.findByTestId('translation-run-summary')).toHaveTextContent('Traduction terminée.');
    expect(callsTo(sent, 'POST', `${ROUTE}/plan`)).toEqual([]);
  }, 15_000);
});

describe('« Réessayer » after a translation refused before its start (lot 13)', () => {
  const REFUSED_RUN: FakeReply = { refused: 409, code: 'IA_TRADUCTION_EN_COURS', message: UNDER_WAY };
  /** A translation refused for the run of another person, then the state of the AI held as « Réessayer » reads it. */
  async function retried() {
    const status: FakeReply[] = [READY];
    const sent = bothWays(status, { [`POST ${ROUTE}`]: [REFUSED_RUN, { text: lines({ type: 'result', result: { ...result, failed: [] } }) }] });
    const map = await chosen();
    expect(await screen.findByRole('alert')).toHaveTextContent(UNDER_WAY);
    const held = heldReply();
    status.splice(0, 1, held.reply);
    const read = callsTo(sent, 'GET', STATUS).length;
    await userEvent.click(screen.getByTestId('translation-run-retry'));
    return { ...map, sent, status, held, reads: () => callsTo(sent, 'GET', STATUS).length - read };
  }

  it('cannot be pressed again while the state of the AI is read, then starts the translation once', async () => {
    const { sent, held, reads } = await retried();
    expect(screen.getByTestId('translation-run-retry')).toBeDisabled();
    await userEvent.click(screen.getByTestId('translation-run-retry'));
    expect(reads()).toBe(1);
    held.give(READY);
    expect(await screen.findByTestId('translation-run-summary')).toHaveTextContent('Traduction terminée.');
    expect(asked(sent)).toEqual({ model: 2, copied: 0 });
  }, 15_000);

  it('when that state cannot be read, can be pressed again, one error alone shown: the last one', async () => {
    const { sent, status, held } = await retried();
    held.give(DOWN);
    expect(await screen.findByText('Service indisponible.')).toBeInTheDocument();
    expect(screen.getAllByRole('alert').map((alert) => alert.textContent)).toEqual(['Service indisponible.']);
    await waitFor(() => { expect(screen.getByTestId('translation-run-retry')).toBeEnabled(); });
    expect(screen.getByTestId('translation-run-retry')).toHaveFocus();
    status.splice(0, 1, READY);
    await userEvent.click(screen.getByTestId('translation-run-retry'));
    expect(await screen.findByTestId('translation-run-summary')).toHaveTextContent('Traduction terminée.');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(asked(sent)).toEqual({ model: 2, copied: 0 });
  }, 15_000);

  it('closed while that state is read, does not come back', async () => {
    const { sent, held } = await retried();
    await userEvent.click(screen.getByTestId('translation-run-close'));
    held.give(READY);
    await settled();
    expect(screen.queryByTestId('translation-run')).toBeNull();
    expect(asked(sent)).toEqual({ model: 1, copied: 0 });
  }, 15_000);
});

describe('who a translation is offered and shown to (lot 13)', () => {
  it.each(['contributor', 'reader'] as const)('a %s sees neither the translation of the project nor its account, though the page kept it', async (role) => {
    translationHost();
    await chosen();
    await screen.findByTestId('translation-run-progress');
    await userEvent.click(screen.getByTestId('translation-run-stop'));
    await screen.findByTestId('translation-run-summary');

    // The role was changed on the host: the map read again gives the new one.
    cleanup();
    const { editor } = await shown(MAP_ID, { role });
    act(() => { editor.assistant.getState().setOpen(true); });
    await screen.findByTestId('assistant-panel');
    expect(screen.queryByTestId('translation-run')).toBeNull();
    act(() => { editor.floating.getState().open({ kind: 'translations' }); });
    await screen.findByTestId('translations');
    await settled();
    expect(screen.queryByTestId('translations-assistant')).toBeNull();
    expect(screen.queryByTestId('translations-origin')).toBeNull();
  }, 15_000);

  it('a facilitator who reads the map in another language, locked, keeps the account of the translation', async () => {
    translationHost();
    const { editor } = await chosen();
    await screen.findByTestId('translation-run-progress');
    act(() => { editor.store.getState().show({ language: 'en', origin: 'fr', locked: true }); });
    expect(editor.store.getState().map?.rights.structure).toBe(false);
    expect(screen.getByTestId('translation-run-progress')).toBeInTheDocument();
  }, 15_000);

  it('a facilitator who becomes a contributor while a batch is under way: the run stops as its panel leaves the screen, and is resumed when the role comes back', async () => {
    const { started, bodies } = translationHost();
    const { editor, reading } = await chosen();
    await screen.findByTestId('translation-run-progress');
    reading.role = 'contributor';
    await act(() => editor.reload());

    expect(screen.queryByTestId('translation-run')).toBeNull();
    expect(screen.getByTestId('assistant-panel')).toBeInTheDocument();
    expect(started[0]?.aborted).toBe(true);
    reading.role = 'facilitator';
    await act(() => editor.reload());
    expect(await screen.findByTestId('translation-run-summary')).toHaveTextContent('Traduction arrêtée.');
    await userEvent.click(await resumable());
    await waitFor(() => { expect(started).toHaveLength(2); });
    expect(bodies[1]).toEqual({ language: 'ja', scope: 'missing', done: ['step|a|label|1', 'step|b|label|2'] });
  }, 15_000);

  it('a role lost, known as another map of the project is shown, its panel closed: the run stops all the same', async () => {
    const { started } = translationHost();
    await chosen();
    await screen.findByTestId('translation-run-progress');
    cleanup();
    await shown(SUB_ID, { role: 'reader' });
    await waitFor(() => { expect(started[0]?.aborted).toBe(true); });
  }, 15_000);
});

describe('the assistant offered in the dialog of the translations (lot 13)', () => {
  const open = (editor: Awaited<ReturnType<typeof shown>>['editor']) => { act(() => { editor.floating.getState().open({ kind: 'translations' }); }); };

  it.each([['not sent to the AI', REFUSED, false], ['sent to the AI', READY, true]] as const)('is shown only once the host said the project is %s', async (_, status, offered) => {
    const held = heldReply();
    bothWays(held.reply);
    const { editor } = await shown();
    open(editor);
    await screen.findByTestId('translations');
    await settled();
    // Nothing shown that the answer would take away.
    expect(screen.queryByTestId('translations-assistant')).toBeNull();
    held.give(status);
    await settled();
    expect(screen.queryByTestId('translations-assistant') !== null).toBe(offered);
    expect(screen.getByTestId('translations-download')).toBeInTheDocument();
  }, 15_000);

  it.each([['allowed', REFUSED, READY, true], ['refused', READY, REFUSED, false]] as const)('follows the settings changed since: the project %s meanwhile, seen as the dialog opens again', async (_, before, after, offered) => {
    const status: FakeReply[] = [before];
    bothWays(status);
    const { editor } = await shown();
    open(editor);
    await waitFor(() => { expect(screen.queryByTestId('translations-assistant') !== null).toBe(!offered); });
    await settled();
    await userEvent.click(screen.getByTestId('translations-done'));
    status.splice(0, 1, after);
    open(editor);
    await screen.findByTestId('translations');
    await waitFor(() => { expect(screen.queryByTestId('translations-assistant') !== null).toBe(offered); });
  }, 15_000);

  it('stays offered when that state cannot be read: the panel then says why nothing starts', async () => {
    bothWays(DOWN);
    const { editor } = await shown();
    open(editor);
    expect(await screen.findByTestId('translations-assistant')).toBeInTheDocument();
  }, 15_000);

  it('the translation of another project is never shown here', async () => {
    translationHost();
    await chosen();
    await screen.findByTestId('translation-run-progress');
    cleanup();
    const { editor } = await shown(OTHER_MAP, { projectId: OTHER_PROJECT });
    act(() => { editor.assistant.getState().setOpen(true); });
    await screen.findByTestId('assistant-panel');
    expect(screen.queryByTestId('translation-run')).toBeNull();
    expect(project.id).not.toBe(OTHER_PROJECT);
  }, 15_000);
});

describe('what the account of a translation says and opens (lot 13)', () => {
  const ended = (more: Partial<typeof result>) => bothWays(READY, { [`POST ${ROUTE}`]: { text: lines({ type: 'progress', progress: progress(1, 20) }, { type: 'result', result: { ...result, ...more } }) } });

  it('a note of the map that failed opens its step alone: it is drawn on the map, not written in the sheet', async () => {
    ended({ failed: [{ ...fault, type: 'note', field: 'text' }] });
    const { editor } = await chosen();
    await userEvent.click(await screen.findByTestId('translation-run-open'));
    expect(editor.store.getState().selection.steps).toEqual(['s2']);
    expect(editor.store.getState().openSheet).toBeNull();
    expect(screen.getByTestId('translation-run-summary')).toBeInTheDocument();
  }, 15_000);

  it('nothing to translate: no word of the tool names left to translate by hand', async () => {
    ended({ batches: 0, texts: 0, written: 0, kept: 0, failed: [] });
    await chosen();
    expect(await screen.findByTestId('translation-run-summary')).toHaveTextContent('Rien à traduire : tout le projet est déjà traduit dans cette langue.');
    expect(screen.queryByTestId('translation-run-tools')).toBeNull();
  }, 15_000);

  it('nothing left for the AI but tool names: never the whole project translated, and they are to be translated by hand', async () => {
    ended({ batches: 0, texts: 0, written: 0, kept: 0, failed: [] });
    const { editor } = await chosen();
    await screen.findByTestId('translation-run-summary');
    const { map } = editor.store.getState();
    if (map === null) throw new Error('no map');
    const written = { fr: 9, ja: 9 };
    act(() => { editor.store.setState({ map: { ...map, languages: { origin: 'fr', total: 9, written, sheets: { total: 4, written: { fr: 4, ja: 3 } } } } }); });
    expect(screen.getByTestId('translation-run-summary')).toHaveTextContent('Rien à traduire pour ce choix.');
    expect(screen.getByTestId('translation-run-summary')).not.toHaveTextContent('tout le projet est déjà traduit');
    expect(screen.getByTestId('translation-run-tools')).toHaveTextContent('Les noms d’outils restent à traduire à la main.');

    act(() => { editor.store.setState({ map: { ...map, languages: { origin: 'fr', total: 9, written, sheets: { total: 4, written } } } }); });
    expect(screen.getByTestId('translation-run-summary')).toHaveTextContent('Rien à traduire : tout le projet est déjà traduit dans cette langue.');
    expect(screen.queryByTestId('translation-run-tools')).toBeNull();
  }, 15_000);

  it('a reason or a failure this page does not know is never shown as its code', async () => {
    ended({ failure: 'brand_new_failure', failed: [{ ...fault, reason: 'brand_new_reason' }] });
    await chosen();
    const summary = await screen.findByTestId('translation-run-summary');
    expect(summary).toHaveTextContent('Traduction interrompue. L’échange a échoué : réessayer.');
    expect(summary).toHaveTextContent('Visites / VIS-E002');
    expect(summary).not.toHaveTextContent('brand_new');
  }, 15_000);
});
