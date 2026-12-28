// translationRaces.test.tsx
// The requests of a translation that cross, and the state of the AI that fails at its start (M-PAGE-2, M-PAGE-3): the buttons shut while a request is under way, two replies given back in the wrong order, the late one of a translation left never written over the one that followed, in the same project or in another; no way guessed when the host cannot say it or refuses the project. Every race is a reply held then given, never a delay.

import { act, cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NAVIGATION_EVENT } from '../../app/router.ts';
import { i18next } from '../../shared/i18n/i18n.ts';
import { processLanguage } from '../../shared/state/processLanguage.ts';
import { toasts } from '../../shared/ui/toasts.ts';
import { settleTexts } from '../../test/editor.tsx';
import { callsTo, fakeApi, heldReply, type FakeReply, type FakeRoutes, type SentCall } from '../../test/fakeApi.ts';
import { MAP_ID } from '../../test/maps.ts';
import { ask, chosen, fault, items, newProject, OTHER_MAP, OTHER_PROJECT, outcome, planOfTwo, routes, RUN_ROUTE as ROUTE, shown, statusOf } from '../../test/translationRuns.tsx';

type User = ReturnType<typeof userEvent.setup>;

const REPLY = '{"form":"translations"}';
const OTHER_ROUTE = `/api/maps/${OTHER_MAP}/assistant/translations`;
const PLAN: FakeReply = { json: planOfTwo };
const BATCH: FakeReply = { json: { prompt: 'BATCH', items: items(['T0001', 'T0002']), left: 0 } };
const FAULTY: FakeReply = { json: outcome(1, [{ ...fault, key: 'T0002', type: 'step', id: 's2', field: 'label' }]) };

/** The project translated by copy and paste, another project beside it whose routes are the same, the replies given by the test. */
const pasteRoutes = (more: FakeRoutes) => routes('copy_paste', {
  [`POST ${ROUTE}/plan`]: PLAN, [`POST ${ROUTE}/prompt`]: BATCH,
  [`GET /api/projects/${OTHER_PROJECT}`]: { json: { id: OTHER_PROJECT, code: 'ACH', name: 'Achats', source_language: 'fr', name_translations: {}, description: null, shared_folder: null,
    classification: 'internal', sharing_group_label: null, translation_glossary: null, root_map_id: OTHER_MAP, role: 'facilitator', members: [], version: 1 } },
  [`GET /api/maps/${OTHER_MAP}/assistant`]: { json: statusOf('copy_paste') }, [`GET ${OTHER_ROUTE}/run`]: { json: { under_way: false } },
  [`POST ${OTHER_ROUTE}/plan`]: PLAN, [`POST ${OTHER_ROUTE}/prompt`]: BATCH, ...more,
});

const copyBatch = async (user: User) => {
  await user.click(await screen.findByTestId('translation-run-copy'));
};

const read = async (user: User) => {
  const field = await screen.findByTestId('translation-run-reply');
  await user.clear(field);
  await user.click(field);
  await user.paste(REPLY);
  await user.click(screen.getByTestId('translation-run-read'));
};

/** The buttons of the batch on the screen, each with whether it can be pressed. */
const buttons = () => Object.fromEntries(['copy', 'read', 'again', 'next'].flatMap((name) => {
  const button = screen.queryByTestId<HTMLButtonElement>(`translation-run-${name}`);
  return button === null ? [] : [[name, !button.disabled]];
}));

/** Every button of the batch pressed, whatever it says; gives how many requests left for it. */
async function pressed(user: User, sent: readonly SentCall[]): Promise<number> {
  const before = sent.length;
  for (const name of Object.keys(buttons())) await user.click(screen.getByTestId(`translation-run-${name}`));
  await settleTexts();
  return sent.length - before;
}

beforeEach(async () => {
  newProject();
  await i18next.changeLanguage('fr');
  processLanguage.setState({ chosen: {} });
});

afterEach(() => {
  newProject();
  act(() => { for (const { id } of toasts.getState().toasts) toasts.getState().dismiss(id); });
  vi.unstubAllGlobals();
  processLanguage.setState({ chosen: {} });
  window.history.replaceState(null, '', '/');
});

describe('the buttons of a batch while a request is under way (M-PAGE-2)', () => {
  it('a reply being read, then a batch being copied again, shut every one of them: pressed all the same, nothing leaves', async () => {
    const [reading, copying] = [heldReply(), heldReply()];
    const sent = fakeApi(pasteRoutes({ [`POST ${ROUTE}/replies`]: reading.reply, [`POST ${ROUTE}/prompt`]: [BATCH, copying.reply] }));
    const user = userEvent.setup();
    await chosen();
    await copyBatch(user);
    await read(user);
    expect(buttons()).toEqual({ copy: false, read: false });
    expect(await pressed(user, sent)).toBe(0);

    reading.give(FAULTY);
    await screen.findByTestId('translation-run-outcome');
    expect(buttons()).toEqual({ copy: true, again: true, next: true });
    await copyBatch(user);
    expect(buttons()).toEqual({ copy: false, again: false, next: false });
    expect(await pressed(user, sent)).toBe(0);
    expect(screen.getByTestId('translation-run-paste')).toHaveTextContent('Lot 1 sur 2');
  }, 20_000);
});

describe('two replies given back in the wrong order (M-PAGE-2)', () => {
  /** The translation that follows, asked while the reply of the first one is still being read. */
  const follow = {
    'another language of the project': async (editor: Awaited<ReturnType<typeof chosen>>['editor']) => { await ask(editor, { language: 'en' }); },
    'another project': async () => {
      cleanup();
      window.history.pushState(null, '', '/');
      act(() => { window.dispatchEvent(new Event(NAVIGATION_EVENT)); });
      const { editor } = await shown(OTHER_MAP, { projectId: OTHER_PROJECT });
      await ask(editor, { language: 'en' });
    },
  } as const;

  it.each([
    ['another language of the project', 'written', { json: outcome(2) }], ['another language of the project', 'refused', { refused: 500, code: 'ERREUR_INTERNE', message: 'Trop tard.' }],
    ['another project', 'written', { json: outcome(2) }], ['another project', 'refused', { refused: 500, code: 'ERREUR_INTERNE', message: 'Trop tard.' }],
  ] as const)('%s followed: the reply of the first one, %s after that of the second, changes nothing of what is shown and says nothing', async (way, _, late) => {
    const [first, second] = [heldReply(), heldReply()];
    const sent = fakeApi(pasteRoutes({ [`POST ${ROUTE}/replies`]: [first.reply, second.reply], [`POST ${OTHER_ROUTE}/replies`]: second.reply }));
    const user = userEvent.setup();
    const { editor } = await chosen();
    await copyBatch(user);
    await read(user);
    await follow[way](editor);
    await vi.waitFor(() => { expect(screen.getByTestId('translation-run')).toHaveTextContent('Traduction en English'); });
    await copyBatch(user);
    await read(user);
    expect(sent.filter((call) => call.path.endsWith('/replies')).map((call) => (call.body as { language: string }).language)).toEqual(['ja', 'en']);

    second.give({ json: outcome(5) });
    expect(await screen.findByTestId('translation-run-outcome')).toHaveTextContent('Écrits : 5. En échec : 0.');
    const shownNow = screen.getByTestId('translation-run').textContent;
    first.give(late);
    await settleTexts();
    expect(screen.getByTestId('translation-run').textContent).toBe(shownNow);
    expect([screen.queryAllByRole('alert').length, toasts.getState().toasts.map((toast) => toast.text)]).toEqual([0, []]);
    expect(buttons()).toEqual({ copy: true, next: true });
  }, 20_000);
});

describe('the state of the AI at the start of a translation (M-PAGE-3)', () => {
  const STATUS = `GET /api/maps/${MAP_ID}/assistant`;

  it.each([
    ['cannot be read', { refused: 503, code: 'INDISPONIBLE', message: 'Le serveur est occupé.' }, 'Le serveur est occupé.'],
    ['refuses the project', { json: statusOf('model', { allowed: false }) }, 'l’administrateur ne permet pas de l’envoyer à l’IA.'],
  ] as const)('%s: nothing is translated, by a model nor by copy and paste, and the panel says why', async (_, status, reason) => {
    // Both ways would be answered: what leaves is the choice of the page. The dialog offers the assistant as it opens, and the state changes before the translation is asked.
    const replies: FakeReply[] = [{ json: statusOf('model') }];
    const sent = fakeApi(pasteRoutes({ [STATUS]: replies, [`POST ${ROUTE}`]: { text: '' } }));
    const { editor } = await shown();
    act(() => { editor.floating.getState().open({ kind: 'translations' }); });
    await userEvent.click(await screen.findByTestId('translations-assistant-ja'));
    replies.splice(0, 1, status);
    await userEvent.click(screen.getByTestId('translations-assistant-run'));

    expect(await screen.findByText(reason, { exact: false })).toBeInTheDocument();
    await settleTexts();
    expect(sent.filter((call) => call.method === 'POST').map((call) => call.path)).toEqual([]);
    expect(callsTo(sent, 'POST', ROUTE)).toEqual([]);
    expect([screen.queryByTestId('translation-run'), screen.queryByTestId('translation-run-paste'), screen.queryByTestId('translation-run-reply')]).toEqual([null, null, null]);
  }, 15_000);
});
