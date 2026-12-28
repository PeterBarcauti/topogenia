// translationRunLimits.test.tsx
// A translation by batches the host ends at its own bound, the most calls or the longest time of a run (lot 13, independent review of the rights and of the data, M-DD-3): the account says which one in a whole sentence, that what is translated is saved and that a new run goes on, never that the provider refused or that a credit is spent, and « Resume » continues it. A limit of the provider keeps its own words; a reply of the model in another form than translations is said to have the wrong form, never to be a change kept for the facilitator, who is the one reading.

import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import enTexts from '../../shared/i18n/fragments/36-lot13-t17.en.json';
import frTexts from '../../shared/i18n/fragments/36-lot13-t17.fr.json';
import jaTexts from '../../shared/i18n/fragments/36-lot13-t17.ja.json';
import { i18next, loadLanguage } from '../../shared/i18n/i18n.ts';
import { chosen, newProject, progress, result, resumable, translationHost } from '../../test/translationRuns.tsx';

beforeEach(async () => {
  newProject();
  // The texts of this task are still in its fragment: read as their merge will write them.
  for (const [language, texts] of [['fr', frTexts], ['en', enTexts], ['ja', jaTexts]] as const) {
    await loadLanguage(language);
    i18next.addResourceBundle(language, 'translation', texts, true, false);
  }
  await i18next.changeLanguage('fr');
});

afterEach(async () => {
  newProject();
  vi.unstubAllGlobals();
  await i18next.changeLanguage('fr');
});

/** A run that saved two texts, then ended by the account given. */
async function ended(failure: string, detail: string | null) {
  const host = translationHost({ opening: progress(1, 12, ['step|a|label|1', 'step|b|label|2']) });
  await chosen();
  await screen.findByTestId('translation-run-progress');
  act(() => { host.send({ type: 'result', result: { ...result, failure, detail, written: 12, failed: [] } }); });
  await screen.findByTestId('translation-run-summary');
  return host;
}

/** What the account says first, whole, whatever the apostrophe its language file writes. */
const said = () => screen.getByTestId('translation-run-summary').querySelector('[role="status"]')?.textContent.replaceAll('’', '\'');

describe('a translation by batches the host ends at its bound (lot 13, M-DD-3)', () => {
  it.each([
    ['run_calls', 'Nombre maximal d\'appels atteint pour cette passe : ce qui est déjà traduit est enregistré ; relancez pour continuer.'],
    ['run_time', 'Durée maximale atteinte pour cette passe : ce qui est déjà traduit est enregistré ; relancez pour continuer.'],
  ])('the bound %s is said in its own sentence, and « Resume » goes on without asking again what was saved', async (detail, sentence) => {
    const { started, bodies, refused } = await ended('limited', detail);

    expect(said()).toBe(sentence);
    expect(screen.getByTestId('translation-run-written')).toHaveTextContent('12 textes traduits');
    await userEvent.click(await resumable());
    await waitFor(() => { expect(started).toHaveLength(2); });
    expect(bodies[1]).toEqual({ language: 'ja', scope: 'missing', done: ['step|a|label|1', 'step|b|label|2'] });
    expect(refused).toEqual([]);
  }, 15_000);

  it('each sentence is said in the language of the interface', async () => {
    await ended('limited', 'run_time');
    await act(async () => { await i18next.changeLanguage('en'); });
    expect(said()).toBe('Maximum duration reached for this run: what is already translated is saved; run again to continue.');
    await act(async () => { await i18next.changeLanguage('ja'); });
    expect(said()).toBe('1回の実行あたりの最大時間に達しました。翻訳済みの内容は保存されています。再開すると続きから翻訳できます。');
  }, 15_000);

  it.each([['Too many requests', 'Too many requests'], ['no detail', null]])('a limit of the provider (%s) keeps its own words', async (_, detail) => {
    await ended('limited', detail);
    expect(said()).toBe(i18next.t('translations.run.interrupted', { reason: i18next.t('assistant.panel.failures.limited') }));
    expect(said()).toContain('Traduction interrompue. Trop de demandes');
  }, 15_000);
});

describe('a translation by batches whose model replied in another form than translations', () => {
  it('is said not to have the form expected, in each language, and can be resumed; never the words for a person who may not change the map', async () => {
    const { started } = await ended('form_refused', 'proposal');
    expect(said()).toBe('Traduction interrompue. La réponse n\'a pas la forme attendue : réessayer. Les lots déjà traduits sont gardés.');
    for (const language of ['en', 'ja']) {
      await act(async () => { await i18next.changeLanguage(language); });
      expect(said()).toBe(i18next.t('translations.run.interrupted', { reason: i18next.t('assistant.panel.failures.invalid_reply') }));
    }
    await userEvent.click(await resumable());
    await waitFor(() => { expect(started).toHaveLength(2); });
  }, 15_000);
});
