// translationRun.test.tsx
// The translation of the whole project by batches with a model as a person lives it (lot 13, cadrage 6.1): started from the dialog of the translations, followed in the panel of the assistant, stopped by the button or by the panel closed, going on from a map to another of the project, stopped as the project is left and resumed on coming back once the host ended the batch under way at the stop (review L), without asking again what it saved, summed up with a link to each text that failed, the map read again whenever a batch may have been written, the process then shown in the language. The host of these tests keeps the rule of the real one: a run of the same project, in whatever language, is refused while the batch of the one before is under way. The texts are those of the language files, never of a fragment.

import { act, cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Schema } from '../../api/client.ts';
import { NAVIGATION_EVENT } from '../../app/router.ts';
import { i18next } from '../../shared/i18n/i18n.ts';
import { processLanguage } from '../../shared/state/processLanguage.ts';
import { memoryStorage, renderMapScreen } from '../../test/editor.tsx';
import { callsTo, fakeApi } from '../../test/fakeApi.ts';
import { MAP_ID } from '../../test/maps.ts';
import {
  ask, chosen, fault, lines, newProject, OTHER_MAP, OTHER_PROJECT, progress, project, result, resumable, routes, RUN_ROUTE as ROUTE, shown, SUB_ID, translationHost, UNDER_WAY,
} from '../../test/translationRuns.tsx';
import { createMapEditor } from '../map/state/editor.ts';
import { translationRunOf } from './translationRuns.ts';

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

describe('a translation by batches with a model (lot 13)', () => {
  it('started from the dialog, is followed in the panel, sums up what it wrote and kept, opens a text that failed, then shows the process in the language', async () => {
    const sent = fakeApi(routes('model', { [`POST ${ROUTE}`]: { text: lines({ type: 'started' }, { type: 'progress', progress: progress(1, 20) },
      { type: 'progress', progress: progress(2, 40) }, { type: 'result', result }) } }));
    const { editor, reading } = await chosen();

    expect(await screen.findByTestId('translation-run-summary')).toHaveTextContent('Traduction terminée.');
    expect(editor.assistant.getState().open).toBe(true);
    expect(callsTo(sent, 'POST', ROUTE)[0]?.body).toEqual({ language: 'ja', scope: 'missing' });
    // The dialog runs the translation by batches, never the exchange of one whole process (its proposal is tested beside the panel).
    expect(callsTo(sent, 'POST', `/api/maps/${MAP_ID}/assistant/exchanges`)).toEqual([]);
    expect(screen.getByTestId('translation-run-written')).toHaveTextContent('38 textes traduits');
    expect(screen.getByTestId('translation-run-kept')).toHaveTextContent('1 traduction saisie à la main gardée');
    expect(screen.getByTestId('translation-run-faults')).toHaveTextContent('Visites / VIS-E002 absent de la réponse');
    expect(screen.getByTestId('translation-run-tools')).toHaveTextContent('Les noms d’outils restent à traduire à la main.');
    // The map is read again with what the run wrote, then once more as the process is shown in the language.
    await waitFor(() => { expect(reading.count).toBe(2); });
    await userEvent.click(screen.getByTestId('translation-run-show'));
    expect(editor.store.getState().shown).toEqual({ language: 'ja', origin: 'fr', locked: true });
    expect(processLanguage.getState().chosen[project.id]).toBe('ja');
    await waitFor(() => { expect(reading.count).toBe(3); });
    // A text of a sheet that failed opens its step with its sheet (the sheet takes the place of the panel, the account waits in it).
    await userEvent.click(screen.getByTestId('translation-run-open'));
    expect(editor.store.getState().selection.steps).toEqual(['s2']);
    expect(editor.store.getState().openSheet).toBe('s2');
    expect(translationRunOf(project.id).getState().result?.failed).toEqual([fault]);
  }, 15_000);

  it('asked to redo the automatic translations and those to review, sends the scope auto', async () => {
    const sent = fakeApi(routes('model', { [`POST ${ROUTE}`]: { text: lines({ type: 'result', result: { ...result, failed: [] } }) } }));
    await chosen(true);
    await screen.findByTestId('translation-run-summary');
    expect(callsTo(sent, 'POST', ROUTE)[0]?.body).toEqual({ language: 'ja', scope: 'auto' });
  }, 15_000);

  it('shows the batch under way and the texts done, and stopped keeps what was written and resumes without asking again the texts it saved', async () => {
    const { started, bodies, sent, refused } = translationHost();
    const { reading } = await chosen();

    expect(await screen.findByTestId('translation-run-progress')).toHaveTextContent('Lot 1 sur 2 : l’IA traduit…');
    expect(screen.getByTestId('translation-run-progress')).toHaveTextContent('12 textes sur 40');
    expect(screen.getByTestId('translation-run-close-hint')).toHaveTextContent('Fermer le panneau ou quitter le projet arrête la traduction après le lot en cours.');
    // Nothing is read again while the batches follow one another.
    expect(reading.count).toBe(1);
    await userEvent.click(screen.getByTestId('translation-run-stop'));

    expect(await screen.findByTestId('translation-run-summary')).toHaveTextContent('Traduction arrêtée. Les lots déjà traduits sont enregistrés ; le lot en cours s’enregistre à sa fin.');
    // Stopped before its account: what its last progress counted (review m2).
    expect(screen.getByTestId('translation-run-written')).toHaveTextContent('12 textes traduits');
    const resume = await resumable();
    // Read again at the stop, then with the batch the host ended after it.
    await waitFor(() => { expect(reading.count).toBe(3); });
    await userEvent.click(resume);
    await waitFor(() => { expect(started).toHaveLength(2); });
    expect(started[0]?.aborted).toBe(true);
    expect(bodies).toEqual([{ language: 'ja', scope: 'missing' }, { language: 'ja', scope: 'missing', done: ['step|a|label|1', 'step|b|label|2'] }]);
    expect(refused).toEqual([]);
    expect(callsTo(sent, 'GET', `${ROUTE}/run`)[0]?.query.get('language')).toBe('ja');
  }, 15_000);

  it('stops as the panel closes, says so as it opens again and offers to resume', async () => {
    const { started } = translationHost();
    const { editor } = await chosen();
    await screen.findByTestId('translation-run-progress');

    act(() => { editor.assistant.getState().setOpen(false); });
    await waitFor(() => { expect(translationRunOf(project.id).getState().phase).toBe('done'); });
    expect(started[0]?.aborted).toBe(true);
    act(() => { editor.assistant.getState().setOpen(true); });

    expect(await screen.findByTestId('translation-run-summary')).toHaveTextContent('Traduction arrêtée à la fermeture du panneau.');
    expect(screen.getByTestId('translation-run-resume')).toBeInTheDocument();
  }, 15_000);
});

describe('a translation by batches resumed once the host ended the batch under way at the stop (lot 13, review L)', () => {
  it('offers « Resume » only once the host ended the batch under way at the stop, and says why meanwhile (review L)', async () => {
    const { started, bodies, sent, refused, end, still } = translationHost({ held: true });
    const { reading } = await chosen();
    await screen.findByTestId('translation-run-progress');
    await userEvent.click(screen.getByTestId('translation-run-stop'));

    expect(await screen.findByTestId('translation-run-summary')).toHaveTextContent('Traduction arrêtée.');
    expect(screen.getByTestId('translation-run-finishing')).toHaveTextContent('Le dernier lot s’enregistre encore, ou une autre traduction du projet est en cours. « Reprendre » sera possible dès la fin.');
    const resume = screen.getByTestId('translation-run-resume');
    expect(resume).toBeDisabled();
    await userEvent.click(resume);
    expect(started).toHaveLength(1);
    expect(reading.count).toBe(2);
    // The host held the question its while, the batch still under way: the page asks again.
    act(() => { still(); });
    await waitFor(() => { expect(callsTo(sent, 'GET', `${ROUTE}/run`)).toHaveLength(2); });
    act(() => { end(); });

    await userEvent.click(await resumable());
    await waitFor(() => { expect(started).toHaveLength(2); });
    // The batch ended after the stop is on the map: read again once the host confirmed its end.
    expect(reading.count).toBe(3);
    expect(bodies[1]).toEqual({ language: 'ja', scope: 'missing', done: ['step|a|label|1', 'step|b|label|2'] });
    expect(refused).toEqual([]);
  }, 15_000);

  it('cut by a network lost, waits for the host to end the batch under way, then resumes without asking again what was saved (review L)', async () => {
    const { started, bodies, cut, end, refused } = translationHost({ held: true });
    const { reading } = await chosen();
    await screen.findByTestId('translation-run-progress');
    act(() => { cut(); });

    expect(await screen.findByTestId('translation-run-summary')).toHaveTextContent(new RegExp('^Traduction interrompue\\. \\S+ ne répond pas\\.'));
    expect(screen.getByTestId('translation-run-finishing')).toBeInTheDocument();
    expect(screen.getByTestId('translation-run-resume')).toBeDisabled();
    await waitFor(() => { expect(reading.count).toBe(2); });
    act(() => { end(); });

    await userEvent.click(await resumable());
    await waitFor(() => { expect(started).toHaveLength(2); });
    expect(reading.count).toBe(3);
    expect(started[0]?.aborted).toBe(false);
    expect(bodies[1]).toEqual({ language: 'ja', scope: 'missing', done: ['step|a|label|1', 'step|b|label|2'] });
    expect(refused).toEqual([]);
  }, 15_000);

  it('offers « Resume » when the host cannot say whether the run left is over: the host refuses a run too early all the same (review L)', async () => {
    const { started, end, refused } = translationHost({ more: { [`GET ${ROUTE}/run`]: { refused: 503, code: 'INDISPONIBLE', message: 'Service indisponible.' } } });
    await chosen();
    await screen.findByTestId('translation-run-progress');
    await userEvent.click(screen.getByTestId('translation-run-stop'));
    await screen.findByTestId('translation-run-summary');

    // Too early: refused by the host, nothing sent to the provider, and said.
    await userEvent.click(await resumable());
    expect(await screen.findByRole('alert')).toHaveTextContent(UNDER_WAY);
    expect(refused).toHaveLength(1);
    end();
    await userEvent.click(screen.getByTestId('translation-run-retry'));
    await waitFor(() => { expect(started).toHaveLength(2); });
  }, 15_000);

  it('a run the host refuses while it still ends the run left before says so, nothing sent to the provider (review L)', async () => {
    const sent = fakeApi(routes('model', { [`POST ${ROUTE}`]: { refused: 409, code: 'IA_TRADUCTION_EN_COURS', message: UNDER_WAY } }));
    await chosen();

    expect(await screen.findByRole('alert')).toHaveTextContent(UNDER_WAY);
    expect(callsTo(sent, 'POST', ROUTE)).toHaveLength(1);
    expect(callsTo(sent, 'GET', `${ROUTE}/run`)).toHaveLength(0);
  }, 15_000);
});

describe('a translation by batches resumed before its first batch was written (lot 13, review L, M1)', () => {
  it('stopped under auto during its first batch, resumes as a resume though it saved nothing: the host gives what that batch saved', async () => {
    const { started, bodies } = translationHost({ opening: progress(1, 0) });
    await chosen(true);
    await screen.findByTestId('translation-run-progress');
    await userEvent.click(screen.getByTestId('translation-run-stop'));
    await screen.findByTestId('translation-run-summary');

    await userEvent.click(await resumable());
    await waitFor(() => { expect(started).toHaveLength(2); });
    // A new translation names no text; a resume names those it read, none here, so that the host adds what the batch ended after the stop saved.
    expect(bodies).toEqual([{ language: 'ja', scope: 'auto' }, { language: 'ja', scope: 'auto', done: [] }]);
  }, 15_000);

  it('cut by a network lost after its start, before its first progress, resumes as a resume too', async () => {
    const { started, bodies, cut } = translationHost({ opening: null });
    await chosen(true);
    await screen.findByTestId('translation-run-progress');
    await waitFor(() => { expect(started).toHaveLength(1); });
    // The first line of the stream is read before the network is lost.
    await act(async () => { await new Promise((resolve) => { setTimeout(resolve, 20); }); });
    act(() => { cut(); });

    expect(await screen.findByTestId('translation-run-summary')).toHaveTextContent('Traduction interrompue.');
    await userEvent.click(await resumable());
    await waitFor(() => { expect(started).toHaveLength(2); });
    expect(bodies[1]).toEqual({ language: 'ja', scope: 'auto', done: [] });
  }, 15_000);

  it('started again from the dialog while it runs, waits for the host to end the batch left, and its account is not overwritten by the end of the one left', async () => {
    const { started, send, refused, end } = translationHost({ held: true });
    const { editor } = await chosen();
    await screen.findByTestId('translation-run-progress');
    await ask(editor);

    // The host still ends the batch of the run left: a second run sent now would be refused (409).
    await waitFor(() => { expect(started[0]?.aborted).toBe(true); });
    expect(screen.getByTestId('translation-run-progress')).toHaveTextContent('Préparation des lots…');
    expect([started.length, refused.length]).toEqual([1, 0]);
    act(() => { end(); });
    await waitFor(() => { expect(started).toHaveLength(2); });
    act(() => { send({ type: 'result', result }); });
    expect(await screen.findByTestId('translation-run-summary')).toHaveTextContent('Traduction terminée.');
    expect(refused).toEqual([]);
    expect(translationRunOf(project.id).getState()).toMatchObject({ stopped: false, finishing: false });
  }, 15_000);
});

describe('a translation by batches from a map to another (lot 13)', () => {
  it('goes on as a detailed map of the project is shown, and its account is whole there', async () => {
    const { started, send } = translationHost();
    await chosen();
    await screen.findByTestId('translation-run-progress');
    const elsewhere: Schema<'BatchFaultView'> = { ...fault, key: 'T0009', map_id: SUB_ID };

    cleanup();
    const { editor, reading } = await shown(SUB_ID);
    expect(started[0]?.aborted).toBe(false);
    act(() => { send({ type: 'result', result: { ...result, failed: [fault, elsewhere] } }); });
    // The map read again is the one shown now.
    await waitFor(() => { expect(reading.count).toBe(2); });
    act(() => { editor.assistant.getState().setOpen(true); });

    expect(await screen.findByTestId('translation-run-summary')).toHaveTextContent('Traduction terminée.');
    expect(screen.getAllByTestId('translation-run-open')).toHaveLength(2);
    expect(started).toHaveLength(1);
  }, 15_000);

  it('opening a text that failed on a detailed map keeps the account, its other links and « Resume »', async () => {
    fakeApi(routes('model', { [`POST ${ROUTE}`]: { text: lines({ type: 'result', result: { ...result, failure: 'limited', failed: [fault, { ...fault, key: 'T0009', map_id: SUB_ID }] } }) } }));
    await chosen();
    await screen.findByTestId('translation-run-summary');

    // The step of the second text is on the detailed map: the application leaves this map for it.
    await userEvent.click(screen.getAllByTestId('translation-run-open')[1] as HTMLElement);
    cleanup();
    const { editor } = await shown(SUB_ID);
    act(() => { editor.assistant.getState().setOpen(true); });

    expect(await screen.findByTestId('translation-run-summary')).toHaveTextContent('Traduction interrompue. Trop de demandes, ou crédit épuisé');
    expect(screen.getAllByTestId('translation-run-open')).toHaveLength(2);
    expect(screen.getByTestId('translation-run-resume')).toBeInTheDocument();
  }, 15_000);

  it('stops as the project is left, and coming back offers « Resume », which asks nothing again of what was saved', async () => {
    const { started, bodies } = translationHost();
    await chosen();
    await screen.findByTestId('translation-run-progress');

    cleanup();
    window.history.pushState(null, '', '/');
    act(() => { window.dispatchEvent(new Event(NAVIGATION_EVENT)); });
    await waitFor(() => { expect(started[0]?.aborted).toBe(true); });
    const { editor } = await shown();
    act(() => { editor.assistant.getState().setOpen(true); });

    expect(await screen.findByTestId('translation-run-summary')).toHaveTextContent('Traduction arrêtée.');
    await userEvent.click(await resumable());
    await waitFor(() => { expect(started).toHaveLength(2); });
    expect(bodies[1]).toEqual({ language: 'ja', scope: 'missing', done: ['step|a|label|1', 'step|b|label|2'] });
  }, 15_000);
});

describe('a translation by batches as its project is left or kept (lot 13)', () => {
  it('stops as a map of another project is shown', async () => {
    const { started } = translationHost();
    await chosen();
    await screen.findByTestId('translation-run-progress');

    cleanup();
    await shown(OTHER_MAP, { projectId: OTHER_PROJECT });

    expect(started[0]?.aborted).toBe(true);
    expect(translationRunOf(project.id).getState()).toMatchObject({ phase: 'done', stopped: true, saved: ['step|a|label|1', 'step|b|label|2'] });
  }, 15_000);

  it('stops as a map that cannot be read takes the place of the project, and coming back offers « Resume »', async () => {
    const { started, bodies } = translationHost();
    await chosen();
    await screen.findByTestId('translation-run-progress');

    // The map of another project whose reading fails: its project is never known, and the project of the translation is left all the same.
    cleanup();
    const unread = createMapEditor({ source: () => Promise.reject(new Error('unreadable')), storage: memoryStorage(), languages: ['fr', 'en', 'ja'], admin: false });
    renderMapScreen({ mapId: OTHER_MAP, editor: unread });
    await screen.findByTestId('map-error');
    await waitFor(() => { expect(started[0]?.aborted).toBe(true); });

    cleanup();
    const { editor } = await shown();
    act(() => { editor.assistant.getState().setOpen(true); });
    expect(await screen.findByTestId('translation-run-summary')).toHaveTextContent('Traduction arrêtée.');
    await userEvent.click(await resumable());
    await waitFor(() => { expect(started).toHaveLength(2); });
    expect(bodies[1]).toEqual({ language: 'ja', scope: 'missing', done: ['step|a|label|1', 'step|b|label|2'] });
  }, 15_000);

  it('goes on while the map shown is read again without success', async () => {
    const { started } = translationHost();
    const { editor, reading } = await chosen();
    await screen.findByTestId('translation-run-progress');

    // The map stays on the screen: a failure to read it again is no leaving of its project.
    reading.failure = new Error('unreadable');
    await act(() => editor.reload());

    expect(reading.count).toBe(2);
    expect(editor.store.getState().error).toBe(reading.failure);
    expect(screen.getByTestId('map-canvas')).toBeInTheDocument();
    expect(screen.getByTestId('translation-run-progress')).toBeInTheDocument();
    expect(started[0]?.aborted).toBe(false);
  }, 15_000);

  it('goes on at the members of its project, and stops as the back arrow leaves it', async () => {
    const { started } = translationHost();
    await chosen();
    await screen.findByTestId('translation-run-progress');

    cleanup();
    window.history.pushState(null, '', `/projects/${project.id}/members`);
    act(() => { window.dispatchEvent(new Event(NAVIGATION_EVENT)); });
    expect(started[0]?.aborted).toBe(false);
    window.history.pushState(null, '', `/projects/${OTHER_PROJECT}/members`);
    act(() => { window.dispatchEvent(new PopStateEvent('popstate')); });

    expect(started[0]?.aborted).toBe(true);
    expect(translationRunOf(project.id).getState().phase).toBe('running');
    await waitFor(() => { expect(translationRunOf(project.id).getState()).toMatchObject({ phase: 'done', stopped: true }); });
  }, 15_000);
});

describe('the account closed while the host ends the batch under way at the stop (lot 13)', () => {
  it('does not come back with the end of that batch, which is still shown on the map', async () => {
    const { sent, end } = translationHost({ held: true });
    const { reading } = await chosen();
    await screen.findByTestId('translation-run-progress');
    await userEvent.click(screen.getByTestId('translation-run-stop'));
    await screen.findByTestId('translation-run-finishing');
    await userEvent.click(screen.getByTestId('translation-run-close'));
    expect(screen.queryByTestId('translation-run')).toBeNull();
    await waitFor(() => { expect(reading.count).toBe(2); });
    act(() => { end(); });

    await waitFor(() => { expect(reading.count).toBe(3); });
    expect(screen.queryByTestId('translation-run')).toBeNull();
    expect(callsTo(sent, 'GET', `${ROUTE}/run`)).toHaveLength(1);
  }, 15_000);
});
