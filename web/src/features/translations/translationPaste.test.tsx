// translationPaste.test.tsx
// The translation of the whole project by batches without a model (lot 13, cadrage 6.1), by the gestures of the person: each batch copied, truly, into the clipboard under the keys of the plan, its reply pasted; the reply typed kept while the panel is closed, the map changed or the project left, and never carried from a batch to the next; a clipboard the browser refuses said, the prompt shown to select; the texts at fault copied again or left, a reply refused pasted again; no request answered late writes over the batch, the translation or the closing that came after it.

import { act, cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Schema } from '../../api/client.ts';
import { NAVIGATION_EVENT } from '../../app/router.ts';
import { i18next } from '../../shared/i18n/i18n.ts';
import { processLanguage } from '../../shared/state/processLanguage.ts';
import { openSheetOf } from '../../test/editor.tsx';
import { callsTo, fakeApi, heldReply, type FakeReply, type FakeRoutes } from '../../test/fakeApi.ts';
import { ask, chosen, fault, items, newProject, outcome, planOfTwo, routes, RUN_ROUTE as ROUTE, shown, SUB_ID } from '../../test/translationRuns.tsx';

type User = ReturnType<typeof userEvent.setup>;

const REPLY = '{"form":"translations"}';
const BATCH_1: FakeReply = { json: { prompt: 'BATCH 1', items: items(['T0001', 'T0002']), left: 0 } };
const BATCH_2: FakeReply = { json: { prompt: 'BATCH 2', items: items(['T0003']), left: 0 } };
const REFUSED: FakeReply = { json: { ...outcome(0), failure: 'invalid_reply', detail: 'no JSON object' } };

/** The project translated by copy and paste, its plan of two batches, the replies given by the test. */
const pasteRoutes = (more: FakeRoutes = {}) => routes('copy_paste', { [`POST ${ROUTE}/plan`]: { json: planOfTwo }, [`POST ${ROUTE}/prompt`]: [BATCH_1, BATCH_2], ...more });

const clipboard = () => navigator.clipboard.readText();

/** The batch copied by its button, once the panel shows it. */
const copyBatch = async (user: User) => {
  await user.click(await screen.findByTestId('translation-run-copy'));
};

/** The reply of the AI of the person pasted into its field, in place of what it held. */
const typeReply = async (user: User, reply: string) => {
  await user.clear(await screen.findByTestId('translation-run-reply'));
  await user.click(screen.getByTestId('translation-run-reply'));
  await user.paste(reply);
};

const read = async (user: User, reply: string) => {
  await typeReply(user, reply);
  await user.click(screen.getByTestId('translation-run-read'));
};

const settled = () => act(async () => { await new Promise((resolve) => { setTimeout(resolve, 0); }); });

beforeEach(async () => {
  newProject();
  await i18next.changeLanguage('fr');
  processLanguage.setState({ chosen: {} });
});

afterEach(() => {
  newProject();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  processLanguage.setState({ chosen: {} });
  window.history.replaceState(null, '', '/');
});

describe('a translation by batches without a model (lot 13)', () => {
  it('copies each batch into the clipboard, reads its reply pasted, copies again the text at fault alone, then sums up the whole translation', async () => {
    const missing: Schema<'BatchFaultView'> = { ...fault, key: 'T0002', type: 'step', id: 's2', field: 'label' };
    const sent = fakeApi(pasteRoutes({
      [`POST ${ROUTE}/prompt`]: [BATCH_1, { json: { prompt: 'BATCH 1 AGAIN', items: items(['T0002']), left: 0 } }, BATCH_2],
      [`POST ${ROUTE}/replies`]: [
        REFUSED, { json: outcome(1, [missing]) }, { json: { ...outcome(1), changed: 1 } },
        { json: { ...outcome(0), failure: 'other_batch' } }, { json: { ...outcome(1), unrecognized: 1 } },
      ],
    }));
    const user = userEvent.setup();
    const { reading } = await chosen();

    expect(await screen.findByTestId('translation-run-paste')).toHaveTextContent('Lot 1 sur 2');
    // Nothing is said copied, nor a reply asked, before the batch is copied.
    expect(screen.queryByText('Consigne copiée', { exact: false })).toBeNull();
    expect(screen.queryByTestId('translation-run-reply')).toBeNull();
    await copyBatch(user);
    expect(await screen.findByText('Consigne copiée : collez-la dans votre IA, puis sa réponse ici.')).toBeInTheDocument();
    expect(await clipboard()).toBe('BATCH 1');
    await read(user, 'Voici les traductions.');
    expect(await screen.findByRole('alert')).toHaveTextContent('Réponse illisible : collez la réponse entière de l’IA.');
    expect(reading.count).toBe(1);
    // A reply refused is pasted again without copying the batch again (review m3).
    await read(user, REPLY);
    expect(await screen.findByTestId('translation-run-outcome')).toHaveTextContent('Écrits : 1. En échec : 1.');
    // What the reply wrote is on the map at once.
    await waitFor(() => { expect(reading.count).toBe(2); });
    await user.click(screen.getByTestId('translation-run-again'));
    expect(screen.getByTestId('translation-run-paste')).toHaveTextContent('1 texte à recopier');
    await copyBatch(user);
    await read(user, REPLY);
    expect(await clipboard()).toBe('BATCH 1 AGAIN');
    // The text at fault copied again under its key of the plan (review M2).
    expect(callsTo(sent, 'POST', `${ROUTE}/prompt`)[1]?.body).toMatchObject({ number: 1, items: [{ key: 'T0002', type: 'step', id: 's2', field: 'label', retry: 'missing' }] });
    await user.click(await screen.findByTestId('translation-run-next'));
    expect(screen.getByTestId('translation-run-paste')).toHaveTextContent('Lot 2 sur 2');
    expect(callsTo(sent, 'POST', `${ROUTE}/prompt`)).toHaveLength(2);
    await copyBatch(user);
    await read(user, '{"form":"translations","translations":[{"key":"T0001","text":"x"}]}');
    expect(await clipboard()).toBe('BATCH 2');
    expect(await screen.findByRole('alert')).toHaveTextContent('Réponse d’un autre lot : rien n’est écrit. Collez celle de ce lot.');
    await read(user, REPLY);
    expect(await screen.findByTestId('translation-run-outcome')).toHaveTextContent('Écrits : 1. En échec : 0. 1 traduction hors de ce lot écartée.');
    expect(callsTo(sent, 'POST', `${ROUTE}/prompt`)[2]?.body).toMatchObject({ number: 2, items: [{ key: 'T0003', type: 'step', id: 's3', field: 'label' }] });
    await user.click(await screen.findByTestId('translation-run-next'));

    expect(await screen.findByTestId('translation-run-summary')).toHaveTextContent('Traduction terminée.');
    expect(screen.getByTestId('translation-run-written')).toHaveTextContent('3 textes traduits');
    expect(screen.getByTestId('translation-run-changed')).toHaveTextContent('1 texte modifié pendant la traduction');
    expect(screen.queryByTestId('translation-run-failed')).toBeNull();
    expect(callsTo(sent, 'POST', `${ROUTE}/replies`)[1]?.body).toEqual({ language: 'ja', scope: 'missing', items: items(['T0001', 'T0002']), reply: REPLY });
    await waitFor(() => { expect(reading.count).toBe(4); });
  }, 20_000);

  it('passes a batch left empty, and after a reply refused goes on to the next batch, its texts failed in the account', async () => {
    fakeApi(pasteRoutes({ [`POST ${ROUTE}/prompt`]: [{ json: { prompt: '', items: [], left: 2 } }, BATCH_2], [`POST ${ROUTE}/replies`]: REFUSED }));
    const user = userEvent.setup();
    await chosen();

    await navigator.clipboard.writeText('of the person');
    await copyBatch(user);
    expect(await screen.findByTestId('translation-run-gone')).toHaveTextContent('Plus rien à traduire dans ce lot.');
    expect(screen.queryByTestId('translation-run-reply')).toBeNull();
    // Nothing to copy: the clipboard of the person stays as it was.
    expect(await clipboard()).toBe('of the person');
    await user.click(screen.getByTestId('translation-run-next'));
    await copyBatch(user);
    await read(user, 'Voici.');
    await screen.findByRole('alert');
    await user.click(screen.getByTestId('translation-run-next'));

    expect(await screen.findByTestId('translation-run-failed')).toHaveTextContent('1 texte en échec');
    expect(screen.getByTestId('translation-run-faults')).toHaveTextContent('Visites / VIS-E001 absent de la réponse');
  }, 20_000);
});

describe('a reply pasted and not read yet (M-PAGE-1)', () => {
  it('waits in its field while the sheet of a step takes the place of the panel, which says still that the batch is copied', async () => {
    fakeApi(pasteRoutes());
    const user = userEvent.setup();
    const { editor } = await chosen();
    await copyBatch(user);
    await typeReply(user, 'my long reply');

    // The person opens a step to check a word: its sheet takes the place of the panel.
    act(() => { openSheetOf(screen.getByTestId('map-canvas'), 's2'); });
    await waitFor(() => { expect(screen.queryByTestId('assistant-panel')).toBeNull(); });
    expect(editor.store.getState().openSheet).toBe('s2');
    await user.click(screen.getByTestId('ribbon-assistant'));

    expect(await screen.findByTestId('translation-run-reply')).toHaveValue('my long reply');
    expect(screen.getByText('Consigne copiée : collez-la dans votre IA, puis sa réponse ici.')).toBeInTheDocument();
    expect(screen.getByTestId('translation-run-read')).toBeEnabled();
  }, 20_000);

  it('waits as the panel is closed by its button, as a detailed map is shown, and as the project is left and shown again', async () => {
    fakeApi(pasteRoutes());
    const user = userEvent.setup();
    await chosen();
    await copyBatch(user);
    await typeReply(user, 'my long reply');

    await user.click(screen.getByTestId('assistant-close'));
    expect(screen.queryByTestId('translation-run-reply')).toBeNull();
    await user.click(screen.getByTestId('ribbon-assistant'));
    expect(await screen.findByTestId('translation-run-reply')).toHaveValue('my long reply');

    cleanup();
    await shown(SUB_ID);
    await user.click(screen.getByTestId('ribbon-assistant'));
    expect(await screen.findByTestId('translation-run-reply')).toHaveValue('my long reply');

    cleanup();
    window.history.pushState(null, '', '/');
    act(() => { window.dispatchEvent(new Event(NAVIGATION_EVENT)); });
    await shown();
    await user.click(screen.getByTestId('ribbon-assistant'));
    expect(await screen.findByTestId('translation-run-reply')).toHaveValue('my long reply');
  }, 20_000);

  it('stays in its field as the batch is copied once more, and a reply refused leaves it empty for the new one', async () => {
    fakeApi(pasteRoutes({ [`POST ${ROUTE}/prompt`]: BATCH_1, [`POST ${ROUTE}/replies`]: REFUSED }));
    const user = userEvent.setup();
    await chosen();
    await copyBatch(user);
    await typeReply(user, 'my long reply');
    await copyBatch(user);
    await settled();
    expect(screen.getByTestId('translation-run-reply')).toHaveValue('my long reply');

    await user.click(screen.getByTestId('translation-run-read'));
    await screen.findByRole('alert');
    expect(screen.getByTestId('translation-run-reply')).toHaveValue('my long reply');
    await copyBatch(user);
    await waitFor(() => { expect(screen.getByTestId('translation-run-reply')).toHaveValue(''); });
  }, 20_000);
});

describe('a reply pasted for a batch passed (M-PAGE-1)', () => {
  it('never goes from a batch to the next, nor to the texts copied again: each starts not copied, its field empty', async () => {
    const missing: Schema<'BatchFaultView'> = { ...fault, key: 'T0002', type: 'step', id: 's2', field: 'label' };
    const next = heldReply();
    fakeApi(pasteRoutes({
      [`POST ${ROUTE}/prompt`]: [BATCH_1, { json: { prompt: 'BATCH 1 AGAIN', items: items(['T0002']), left: 0 } }, next.reply],
      [`POST ${ROUTE}/replies`]: [{ json: outcome(1, [missing]) }, REFUSED],
    }));
    const user = userEvent.setup();
    await chosen();
    await copyBatch(user);
    await read(user, 'reply of the batch 1');
    await user.click(await screen.findByTestId('translation-run-again'));
    expect(screen.queryByText('Consigne copiée', { exact: false })).toBeNull();
    await copyBatch(user);
    expect(await screen.findByTestId('translation-run-reply')).toHaveValue('');
    await read(user, 'reply of the text again');
    await screen.findByRole('alert');
    await user.click(screen.getByTestId('translation-run-next'));

    expect(screen.getByTestId('translation-run-paste')).toHaveTextContent('Lot 2 sur 2');
    await copyBatch(user);
    // The prompt of the batch 2 is still asked of the host: nothing of the batch 1 is said nor kept meanwhile.
    expect(screen.queryByText('Consigne copiée', { exact: false })).toBeNull();
    next.give(BATCH_2);
    expect(await screen.findByTestId('translation-run-reply')).toHaveValue('');
  }, 20_000);

  it('a draft outlives the panel closed and opened again, then leaves with its batch: one gesture from the batch 1 to the batch 2', async () => {
    const sent = fakeApi(pasteRoutes({ [`POST ${ROUTE}/replies`]: { json: outcome(2) } }));
    const user = userEvent.setup();
    await chosen();
    expect(await screen.findByTestId('translation-run-paste')).toHaveTextContent('Lot 1 sur 2');
    await copyBatch(user);
    await typeReply(user, 'draft of the batch 1');

    await user.click(screen.getByTestId('assistant-close'));
    expect(screen.queryByTestId('translation-run-reply')).toBeNull();
    await user.click(screen.getByTestId('ribbon-assistant'));
    expect(await screen.findByTestId('translation-run-reply')).toHaveValue('draft of the batch 1');

    await read(user, REPLY);
    await user.click(await screen.findByTestId('translation-run-next'));
    expect(callsTo(sent, 'POST', `${ROUTE}/replies`).map((call) => (call.body as { reply: string }).reply)).toEqual([REPLY]);
    expect(screen.getByTestId('translation-run-paste')).toHaveTextContent('Lot 2 sur 2');
    // Not copied yet: nothing says so, and nothing can be pasted.
    expect(screen.queryByText('Consigne copiée', { exact: false })).toBeNull();
    expect(screen.queryByTestId('translation-run-reply')).toBeNull();
    await copyBatch(user);
    expect(await screen.findByTestId('translation-run-reply')).toHaveValue('');
  }, 20_000);
});

describe('a clipboard the browser refuses (M-PAGE-1)', () => {
  it('is said with the prompt to select, nothing said copied; copied again, the same prompt goes in the click itself, not asked again', async () => {
    const sent = fakeApi(pasteRoutes());
    const user = userEvent.setup();
    await chosen();
    await navigator.clipboard.writeText('of the person');
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValueOnce(new DOMException('no gesture', 'NotAllowedError'));
    await copyBatch(user);

    const prompt = await screen.findByLabelText('Le navigateur refuse l’accès au presse-papiers. Sélectionnez la consigne ci-dessous et copiez-la :');
    expect(prompt).toHaveValue('BATCH 1');
    expect(prompt).toHaveAttribute('readonly');
    expect(screen.queryByText('Consigne copiée : collez-la dans votre IA, puis sa réponse ici.')).toBeNull();
    expect(await clipboard()).toBe('of the person');
    // The reply can be pasted all the same: the person may have copied the prompt shown.
    expect(screen.getByTestId('translation-run-reply')).toHaveValue('');

    // The browser asks for the writing in the gesture itself: the prompt already there is written before anything is awaited.
    act(() => { screen.getByTestId('translation-run-copy').click(); });
    expect(write).toHaveBeenCalledTimes(2);
    expect(write).toHaveBeenLastCalledWith('BATCH 1');
    expect(await screen.findByText('Consigne copiée : collez-la dans votre IA, puis sa réponse ici.')).toBeInTheDocument();
    expect(callsTo(sent, 'POST', `${ROUTE}/prompt`)).toHaveLength(1);
    expect(screen.queryByTestId('translation-run-prompt')).toBeNull();
  }, 20_000);

  it('is said too where the browser gives no clipboard at all (a page served without https)', async () => {
    fakeApi(pasteRoutes());
    const user = userEvent.setup();
    await chosen();
    const own = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
    try {
      await copyBatch(user);
      expect(await screen.findByTestId('translation-run-prompt')).toHaveValue('BATCH 1');
      await typeReply(user, 'my reply').catch(() => undefined);
    } finally {
      if (own !== undefined) Object.defineProperty(navigator, 'clipboard', own);
    }
  }, 20_000);
});

describe('two requests of the copy and paste that cross (M-PAGE-2)', () => {
  it('« Next batch » and « Copy again » wait for the reply being read, which never brings a batch passed back', async () => {
    const late = heldReply();
    const sent = fakeApi(pasteRoutes({ [`POST ${ROUTE}/replies`]: [REFUSED, late.reply, { json: outcome(1) }] }));
    const user = userEvent.setup();
    await chosen();
    await copyBatch(user);
    await read(user, 'refused');
    await screen.findByRole('alert');
    await read(user, REPLY);

    // The second reply is being read: the batch cannot be passed meanwhile.
    const next = screen.queryByTestId('translation-run-next');
    if (next !== null) {
      expect(next).toBeDisabled();
      await user.click(next);
    }
    expect(screen.getByTestId('translation-run-copy')).toBeDisabled();
    expect(screen.getByTestId('translation-run-paste')).toHaveTextContent('Lot 1 sur 2');
    late.give({ json: outcome(2) });
    expect(await screen.findByTestId('translation-run-outcome')).toHaveTextContent('Écrits : 2. En échec : 0.');
    await user.click(screen.getByTestId('translation-run-next'));
    expect(screen.getByTestId('translation-run-paste')).toHaveTextContent('Lot 2 sur 2');
    await copyBatch(user);
    await read(user, REPLY);
    await user.click(await screen.findByTestId('translation-run-next'));
    // Both batches counted, none failed.
    expect(await screen.findByTestId('translation-run-written')).toHaveTextContent('3 textes traduits');
    expect(screen.queryByTestId('translation-run-failed')).toBeNull();
    expect(callsTo(sent, 'POST', `${ROUTE}/replies`)).toHaveLength(3);
  }, 20_000);

  it('« Copy again » waits for the batch being copied once more', async () => {
    const late = heldReply();
    const missing: Schema<'BatchFaultView'> = { ...fault, key: 'T0002', type: 'step', id: 's2', field: 'label' };
    fakeApi(pasteRoutes({ [`POST ${ROUTE}/prompt`]: [BATCH_1, late.reply], [`POST ${ROUTE}/replies`]: { json: outcome(1, [missing]) } }));
    const user = userEvent.setup();
    await chosen();
    await copyBatch(user);
    await read(user, REPLY);
    await screen.findByTestId('translation-run-again');
    await copyBatch(user);
    expect(screen.getByTestId('translation-run-again')).toBeDisabled();
    expect(screen.getByTestId('translation-run-next')).toBeDisabled();
    await user.click(screen.getByTestId('translation-run-again'));
    late.give(BATCH_1);
    // The batch copied once more waits for its reply: the late prompt did not fall on the texts at fault.
    expect(await screen.findByTestId('translation-run-reply')).toHaveValue('');
    expect(screen.getByTestId('translation-run-paste')).toHaveTextContent('Lot 1 sur 2');
  }, 20_000);
});

describe('a request of the copy and paste answered after its translation (M-PAGE-2)', () => {
  it.each(['plan', 'prompt', 'replies'] as const)('closed while the host answers /%s, the account does not come back', async (route) => {
    const late = heldReply();
    fakeApi(pasteRoutes({ [`POST ${ROUTE}/replies`]: { json: outcome(2) }, [`POST ${ROUTE}/${route}`]: late.reply }));
    const user = userEvent.setup();
    const { reading } = await chosen();
    if (route !== 'plan') await copyBatch(user);
    if (route === 'replies') await read(user, REPLY);
    await user.click(await screen.findByTestId('translation-run-close'));
    expect(screen.queryByTestId('translation-run')).toBeNull();
    late.give(route === 'plan' ? { json: planOfTwo } : route === 'prompt' ? BATCH_1 : { json: outcome(2) });
    await settled();

    expect(screen.queryByTestId('translation-run')).toBeNull();
    // What a reply wrote is on the map all the same.
    await waitFor(() => { expect(reading.count).toBe(route === 'replies' ? 2 : 1); });
  }, 20_000);

  it.each(['plan', 'prompt', 'replies'] as const)('another language asked while the host answers /%s, the new translation is not written over', async (route) => {
    const late = heldReply();
    const plan: FakeReply = { json: { ...planOfTwo, language: 'en', batches: planOfTwo.batches.slice(1).map((batch) => ({ ...batch, number: 1 })) } };
    fakeApi(pasteRoutes({
      [`POST ${ROUTE}/plan`]: route === 'plan' ? [late.reply, plan] : [{ json: planOfTwo }, plan],
      [`POST ${ROUTE}/prompt`]: route === 'prompt' ? late.reply : BATCH_1, [`POST ${ROUTE}/replies`]: late.reply,
    }));
    const user = userEvent.setup();
    const { editor } = await chosen();
    if (route !== 'plan') await copyBatch(user);
    if (route === 'replies') await read(user, REPLY);
    await ask(editor, { language: 'en' });
    await waitFor(() => { expect(screen.getByTestId('translation-run')).toHaveTextContent('Lot 1 sur 1'); });
    late.give(route === 'plan' ? { json: planOfTwo } : route === 'prompt' ? { refused: 500, code: 'ERREUR', message: 'Erreur.' } : { json: outcome(2) });
    await settled();

    expect(screen.getByTestId('translation-run')).toHaveTextContent('Traduction en English');
    expect(screen.getByTestId('translation-run-paste')).toHaveTextContent('Lot 1 sur 1');
    expect(screen.getByTestId('translation-run-copy')).toBeEnabled();
    expect(screen.queryByTestId('translation-run-reply')).toBeNull();
    expect(screen.queryByTestId('translation-run-outcome')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  }, 20_000);

  it('a text typed while the reply is being read is kept when that reply is refused', async () => {
    const late = heldReply();
    fakeApi(pasteRoutes({ [`POST ${ROUTE}/replies`]: late.reply }));
    const user = userEvent.setup();
    await chosen();
    await copyBatch(user);
    await read(user, 'half a reply');
    await typeReply(user, 'the whole reply');
    late.give(REFUSED);
    await screen.findByRole('alert');
    expect(screen.getByTestId('translation-run-reply')).toHaveValue('the whole reply');
  }, 20_000);
});

describe('a request of the copy and paste the host fails (lot 13)', () => {
  const DOWN: FakeReply = { refused: 503, code: 'INDISPONIBLE', message: 'Service indisponible.' };

  it('a reply not read keeps its text and can be read again; the batch passed, its failure is not told of the next one nor of the end', async () => {
    fakeApi(pasteRoutes({ [`POST ${ROUTE}/replies`]: [REFUSED, DOWN, REFUSED, DOWN] }));
    const user = userEvent.setup();
    await chosen();
    await copyBatch(user);
    await read(user, 'refused');
    await screen.findByText('Réponse illisible : collez la réponse entière de l’IA.');
    await user.click(screen.getByTestId('translation-run-read'));
    expect(await screen.findByText('Service indisponible.')).toBeInTheDocument();
    expect(screen.getByTestId('translation-run-reply')).toHaveValue('refused');
    await user.click(screen.getByTestId('translation-run-next'));
    expect(screen.getByTestId('translation-run-paste')).toHaveTextContent('Lot 2 sur 2');
    expect(screen.queryByText('Service indisponible.')).toBeNull();
    await copyBatch(user);
    await read(user, 'refused');
    await screen.findByText('Réponse illisible : collez la réponse entière de l’IA.');
    await user.click(screen.getByTestId('translation-run-read'));
    await screen.findByText('Service indisponible.');
    await user.click(screen.getByTestId('translation-run-next'));

    // Every batch was passed: the translation is over, not interrupted by the failure of a request the person went past.
    expect(await screen.findByTestId('translation-run-summary')).toHaveTextContent('Traduction terminée.');
    expect(screen.queryByTestId('translation-run-resume')).toBeNull();
  }, 20_000);

  it('the batches that could not be planned are said so, and asked again by « Réessayer »', async () => {
    const sent = fakeApi(pasteRoutes({ [`POST ${ROUTE}/plan`]: [DOWN, { json: planOfTwo }] }));
    const user = userEvent.setup();
    await chosen(true);
    expect(await screen.findByRole('alert')).toHaveTextContent('Service indisponible.');
    await user.click(screen.getByTestId('translation-run-retry'));
    expect(await screen.findByTestId('translation-run-paste')).toHaveTextContent('Lot 1 sur 2');
    expect(callsTo(sent, 'POST', `${ROUTE}/plan`).map((call) => call.body)).toEqual([{ language: 'ja', scope: 'auto' }, { language: 'ja', scope: 'auto' }]);
  }, 20_000);

  it('says the batches are being prepared until the host has planned them', async () => {
    const late = heldReply();
    fakeApi(pasteRoutes({ [`POST ${ROUTE}/plan`]: late.reply }));
    await chosen();
    expect(await screen.findByTestId('translation-run')).toHaveTextContent('Préparation des lots…');
    late.give({ json: planOfTwo });
    expect(await screen.findByTestId('translation-run-paste')).toHaveTextContent('Lot 1 sur 2');
    expect(screen.getByTestId('translation-run')).not.toHaveTextContent('Préparation des lots…');
  }, 20_000);
});
