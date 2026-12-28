// translate.test.tsx
// A translation of the whole process by the assistant in one exchange (ADR 083), the panel asked on the root map into a language of the list (the dialog of the translations runs the translation by batches from the lot 13, never this exchange); its preview shows its texts in place on the map, in its language, sums them up and lists them beside their originals, nothing written; « Écarter » gives the map back; its application takes only the translations into that language; once applied the process is shown in it.

import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Schema } from '../../../api/client.ts';
import frTexts from '../../../shared/i18n/fragments/36-lot13-t15.fr.json';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { processLanguage } from '../../../shared/state/processLanguage.ts';
import { memoryStorage, renderMapScreen, sourceOf } from '../../../test/editor.tsx';
import { callsTo, fakeApi } from '../../../test/fakeApi.ts';
import { MAP_ID, PROJECT_ID, sampleMap } from '../../../test/maps.ts';
import { createMapEditor } from '../../map/state/editor.ts';

const PMAP = '{"version":"1.1","translations":"pt"}';

const proposal: Schema<'AssistantReplyView'> = {
  form: 'proposal', message: 'Tudo traduzido.', questions: [], findings: [], objects: [], raw: '{"form":"proposal"}', cost: null, duration_milliseconds: 0,
  proposal: { pmap: PMAP, project_code: 'VIS', project_name: 'Visites', maps: 1, lanes: 2, steps: 4, flows: 3, sheets: 0, uncertainties: [], faults: [] },
};

const preview: Schema<'ProposalPreviewView'> = {
  structure_version: 41, empty: false, warnings: ['translation_kept:VIS-E001'], mode: 'in_place', reasons: [], missing: [],
  changes: [{ kind: 'step', code: 'VIS-E002', id: 's2', text: 'Vérifier la demande', action: 'changed', fields: ['translations'] }],
  translations: [
    { kind: 'lane', field: 'name', id: 'l1', code: 'VIS-C01', original: 'Commercial', text: 'Comercial', kept: false },
    { kind: 'step', field: 'label', id: 's1', code: 'VIS-E001', original: 'Demande reçue', text: 'Pedido recebido à mão', kept: true },
    { kind: 'step', field: 'label', id: 's2', code: 'VIS-E002', original: 'Vérifier la demande', text: 'Verificar o pedido', kept: false },
    { kind: 'flow', field: 'label', id: 'f3', code: 'VIS-E003 > VIS-E004', original: 'oui', text: 'sim', kept: false },
  ],
};

/** The project of the sample map, for a facilitator, and an assistant that answers the translation with a proposal. */
function translationApi(more: Parameters<typeof fakeApi>[0] = {}) {
  return fakeApi({
    [`GET /api/projects/${PROJECT_ID}`]: { json: { id: PROJECT_ID, code: 'VIS', name: 'Visites', source_language: 'fr', name_translations: {}, description: null, shared_folder: null,
      classification: 'internal', sharing_group_label: null, translation_glossary: null, root_map_id: MAP_ID, role: 'facilitator', members: [], version: 4 } },
    [`GET /api/maps/${MAP_ID}/assistant`]: { json: {
      mode: 'model', allowed: true, can_propose: true, empty_map: false, shows_cost: false, project_name: 'Visites', project_code: 'VIS',
      destination: { connector: 'anthropic', model: 'claude-opus-5-5', region: null, classification: 'internal', scope: 'project', map_name: 'Visites' },
    } },
    [`POST /api/maps/${MAP_ID}/assistant/exchanges`]: { text: [{ type: 'started', destination: null }, { type: 'reply', reply: proposal }].map((line) => JSON.stringify(line)).join('\n') },
    [`POST /api/maps/${MAP_ID}/assistant/preview`]: { json: preview },
    ...more,
  });
}

const REQUEST = 'Traduire tout le processus en Português.';

/**
 * The panel opened by its button on the ribbon, then the whole process asked in Portuguese, on the root map, as the
 * exchange of a translation. No control of the screen asks this exchange any more since the dialog translates by batches
 * (lot 13): it is given to the panel itself, everything after it (the proposal, its preview, its application, « Réessayer »)
 * being done by the gestures of the person.
 */
async function askTranslation(editor: ReturnType<typeof createMapEditor>) {
  await userEvent.click(screen.getByTestId('ribbon-assistant'));
  await screen.findByTestId('assistant-people');
  await act(() => editor.assistant.getState().send(REQUEST, 'translate', [], { language: 'pt', mapId: MAP_ID }));
}

/** The editor of the sample map in French, a translation into Portuguese asked of the panel and its proposal received. */
async function askedIntoPortuguese() {
  const editor = createMapEditor({ source: sourceOf(sampleMap()), storage: memoryStorage(), languages: ['fr', 'en', 'pt'], admin: true });
  renderMapScreen({ mapId: MAP_ID, editor });
  await screen.findByTestId('map-canvas');
  await askTranslation(editor);
  await screen.findByTestId('assistant-proposal');
  return editor;
}

const labels = () => screen.getAllByTestId('step-label').map((label) => label.textContent);

beforeEach(async () => {
  // The texts of this task are still in its fragment: read as their merge will write them.
  i18next.addResourceBundle('fr', 'translation', frTexts, true, false);
  await i18next.changeLanguage('fr');
  processLanguage.setState({ chosen: {} });
});

afterEach(() => {
  vi.unstubAllGlobals();
  processLanguage.setState({ chosen: {} });
});

describe('a translation by the assistant (ADR 083)', () => {
  it('asked from the dialog of the translations, runs by batches (lot 13): the exchange of a whole process is never sent', async () => {
    const batches = `/api/maps/${MAP_ID}/assistant/translations`;
    const nothing: Schema<'TranslationRunResult'> = { failure: null, detail: null, batches: 0, texts: 0, written: 0, unchanged: 0, kept: 0, changed: 0, failed: [], cost: null, duration_milliseconds: 0 };
    const sent = translationApi({ [`POST ${batches}`]: { text: JSON.stringify({ type: 'result', result: nothing }) } });
    const editor = createMapEditor({ source: sourceOf(sampleMap()), storage: memoryStorage(), languages: ['fr', 'en', 'pt'], admin: true });
    renderMapScreen({ mapId: MAP_ID, editor });
    await screen.findByTestId('map-canvas');
    act(() => { editor.floating.getState().open({ kind: 'translations' }); });
    await userEvent.click(await screen.findByTestId('translations-assistant-pt'));
    await userEvent.click(screen.getByRole('button', { name: 'Traduire en Português' }));
    await screen.findByTestId('translation-run-summary');
    expect(callsTo(sent, 'POST', batches).map((call) => call.body)).toEqual([{ language: 'pt', scope: 'missing' }]);
    expect(callsTo(sent, 'POST', `/api/maps/${MAP_ID}/assistant/exchanges`)).toEqual([]);
    await userEvent.click(screen.getByTestId('translation-run-close'));
  }, 15_000);

  it('asked into Portuguese of the panel, previewed and applied with its language on the root map, then the process is shown in Portuguese', async () => {
    const translated = sampleMap({ languages: { origin: 'fr', total: 9, written: { fr: 9, en: 3, pt: 9 } } });
    const sent = translationApi({
      [`POST /api/maps/${MAP_ID}/assistant/apply`]: {
        json: { id: null, code: null, ids: [], operation_id: null, warnings: [], structure_version: 42, map: translated, history: { undo: [], redo: [] } },
      },
    });
    const editor = await askedIntoPortuguese();
    expect(editor.assistant.getState().open).toBe(true);
    expect(callsTo(sent, 'POST', `/api/maps/${MAP_ID}/assistant/exchanges`)[0]?.body)
      .toMatchObject({ intent: 'translate', request: REQUEST, selection: [], language: 'pt' });
    await userEvent.click(screen.getByTestId('assistant-preview'));
    await screen.findByTestId('assistant-translation');
    expect(callsTo(sent, 'POST', `/api/maps/${MAP_ID}/assistant/preview`)[0]?.body).toEqual({ pmap: PMAP, language: 'pt' });
    // From the preview to the translation written, the map stays in Portuguese: it never comes back to French between.
    const languages: string[] = [];
    const stop = editor.store.subscribe((state) => { languages.push(state.shown?.language ?? ''); });
    await userEvent.click(screen.getByTestId('assistant-apply'));
    await screen.findByTestId('assistant-applied');
    expect(callsTo(sent, 'POST', `/api/maps/${MAP_ID}/assistant/apply`)[0]?.body).toEqual({ pmap: PMAP, language: 'pt' });
    expect(processLanguage.getState().chosen[PROJECT_ID]).toBe('pt');
    await waitFor(() => {
      expect(editor.store.getState().shown).toEqual({ language: 'pt', origin: 'fr', locked: true });
    });
    expect([editor.store.getState().previewed, screen.queryByTestId('map-translation-preview')]).toEqual([null, null]);
    stop();
    expect(new Set(languages)).toEqual(new Set(['pt']));
  }, 15_000);
});

describe('a translation that failed (audit 5.2)', () => {
  it('« Réessayer » asks the same translation again: its language and the root map, never a change of the structure', async () => {
    const failed = [{ type: 'started', destination: null }, { type: 'failure', failure: 'timeout' }].map((line) => JSON.stringify(line)).join('\n');
    const sent = translationApi({ [`POST /api/maps/${MAP_ID}/assistant/exchanges`]: { text: failed } });
    const editor = createMapEditor({ source: sourceOf(sampleMap()), storage: memoryStorage(), languages: ['fr', 'en', 'pt'], admin: true });
    renderMapScreen({ mapId: MAP_ID, editor });
    await screen.findByTestId('map-canvas');
    await askTranslation(editor);
    await userEvent.click(await screen.findByTestId('assistant-retry'));
    await waitFor(() => {
      expect(callsTo(sent, 'POST', `/api/maps/${MAP_ID}/assistant/exchanges`)).toHaveLength(2);
    });
    expect(callsTo(sent, 'POST', `/api/maps/${MAP_ID}/assistant/exchanges`)[1]?.body)
      .toMatchObject({ intent: 'translate', request: REQUEST, selection: [], language: 'pt' });
  }, 15_000);
});

describe('the preview of a translation by the assistant (ADR 083)', () => {
  it('shows its texts in place in its language without frames, the map locked, sums them up and lists them beside their originals', async () => {
    translationApi();
    const editor = await askedIntoPortuguese();
    expect(screen.getByTestId('assistant-proposal').querySelector('.proposal-counts')).toBeNull();
    await userEvent.click(screen.getByTestId('assistant-preview'));
    const card = await screen.findByTestId('assistant-translation');

    expect(labels()).toEqual(['Pedido recebido à mão', 'Verificar o pedido', 'Conforme ?', 'Facture émise']);
    expect(editor.store.getState().marks).toEqual({});
    expect(document.querySelector('.is-ai-changed')).toBeNull();
    expect(editor.store.getState().shown).toEqual({ language: 'pt', origin: 'fr', locked: true });
    expect([editor.store.getState().map?.rights.structure, editor.store.getState().translating]).toEqual([false, false]);
    expect(screen.getByTestId('map-translation-preview').textContent).toContain('Aperçu de la traduction en Português : rien n’est encore écrit.');
    expect(screen.queryByTestId('map-translation')).toBeNull();

    expect(within(card).getByText('4 textes traduits en Português, affichés sur la carte.')).toBeTruthy();
    expect(screen.getByTestId('assistant-translation-kept').textContent).toBe('1 traduction saisie à la main est gardée : la proposition ne la remplace pas.');
    expect(screen.queryByTestId('assistant-changes')).toBeNull();
    expect(screen.queryByTestId('assistant-refine')).toBeNull();
    expect(screen.queryByTestId('assistant-create-project')).toBeNull();
    expect([screen.getByTestId('assistant-apply'), screen.getByTestId('assistant-dismiss'), screen.getByTestId('assistant-download')].every(Boolean)).toBe(true);
    await userEvent.click(screen.getByTestId('assistant-translation-review'));
    const rows = within(card).getAllByRole('row').slice(1).map((row) => [...row.querySelectorAll('td')].map((cell) => cell.textContent));
    expect(rows).toEqual([
      ['VIS-C01 Commercial', 'Comercial'],
      ['VIS-E001 Demande reçue', 'Pedido recebido à mãosaisie à la main, gardée'],
      ['VIS-E002 Vérifier la demande', 'Verificar o pedido'],
      ['VIS-E003 > VIS-E004 oui', 'sim'],
    ]);
    expect(within(card).getAllByRole('columnheader').map((header) => header.textContent)).toEqual(['Original', 'Português']);
  });

  it('put aside, gives the map back as it is, in the language it was shown in', async () => {
    translationApi();
    const editor = await askedIntoPortuguese();
    await userEvent.click(screen.getByTestId('assistant-preview'));
    await screen.findByTestId('assistant-translation');
    await userEvent.click(screen.getByTestId('assistant-dismiss'));
    expect(editor.store.getState().previewed).toBeNull();
    expect(editor.store.getState().shown).toEqual({ language: 'fr', origin: 'fr', locked: false });
    expect(labels()).toEqual(['Demande reçue', 'Vérifier la demande', 'Conforme ?', 'Facture émise']);
    expect(screen.queryByTestId('map-translation-preview')).toBeNull();
    expect(editor.store.getState().map?.rights.structure).toBe(true);
  });

  it('with the panel closed, gives the map back as it is', async () => {
    translationApi();
    const editor = await askedIntoPortuguese();
    await userEvent.click(screen.getByTestId('assistant-preview'));
    await screen.findByTestId('assistant-translation');
    expect(editor.store.getState().previewed?.language).toBe('pt');
    act(() => {
      editor.assistant.getState().setOpen(false);
    });
    await waitFor(() => {
      expect(editor.store.getState().previewed).toBeNull();
    });
    expect(labels()).toEqual(['Demande reçue', 'Vérifier la demande', 'Conforme ?', 'Facture émise']);
  });

  it('without a text in its language, says so and offers no application', async () => {
    translationApi({ [`POST /api/maps/${MAP_ID}/assistant/preview`]: { json: { ...preview, translations: [] } } });
    await askedIntoPortuguese();
    await userEvent.click(screen.getByTestId('assistant-preview'));
    expect((await screen.findByTestId('assistant-translation-empty')).textContent).toBe('La réponse ne donne aucune traduction en Português : rien à appliquer.');
    expect(screen.queryByTestId('assistant-apply')).toBeNull();
  });
});

describe('the contents a translation brings (3.6)', () => {
  it('reads the texts of the sheets, the notes and the project beside those of the map, counts them apart and renames nothing on the map with them (3.6)', async () => {
    const contents: Schema<'ProposalTranslatedView'>[] = [
      { kind: 'project', field: 'name', id: PROJECT_ID, code: 'VIS', original: 'Visites', text: 'Visitas', kept: false },
      { kind: 'project', field: 'description', id: PROJECT_ID, code: 'VIS', original: 'Du premier appel au relevé.', text: 'Da primeira chamada ao registo.', kept: false },
      { kind: 'sheet', field: 'actor', id: 'h1', code: 'VIS-E001', original: 'Technicien', text: 'Técnico', kept: false },
      { kind: 'sheet', field: 'purpose', id: 'h1', code: 'VIS-E001', original: 'Relever la cote.', text: 'Medir a cota.', kept: true },
      { kind: 'note', field: 'text', id: 'n1', code: 'VIS-E002', original: 'Voir le classeur', text: 'Ver o dossier', kept: false },
      { kind: 'tool', field: 'name', id: 't1', code: 'VIS', original: 'Tableur', text: 'Folha de cálculo', kept: false },
    ];
    translationApi({ [`POST /api/maps/${MAP_ID}/assistant/preview`]: { json: { ...preview, translations: [...(preview.translations ?? []), ...contents] } } });
    const editor = await askedIntoPortuguese();
    await userEvent.click(screen.getByTestId('assistant-preview'));
    const card = await screen.findByTestId('assistant-translation');
    expect(editor.store.getState().previewed?.texts).toEqual({ l1: 'Comercial', s1: 'Pedido recebido à mão', s2: 'Verificar o pedido', f3: 'sim', [PROJECT_ID]: 'Visitas' });
    expect(within(card).getByText('5 textes traduits en Português, affichés sur la carte.')).toBeTruthy();
    expect(screen.getByTestId('assistant-translation-contents').textContent).toBe('Fiches, notes et autres textes : 5');
    expect(screen.queryByTestId('assistant-translation-comments')).toBeNull();
    await userEvent.click(screen.getByTestId('assistant-translation-review'));
    const rows = within(card).getAllByRole('row').slice(1).map((row) => [...row.querySelectorAll('td')].map((cell) => cell.textContent));
    expect(rows.slice(4)).toEqual([
      ['VIS Visites', 'Visitas'], ['VIS Du premier appel au relevé.', 'Da primeira chamada ao registo.'], ['VIS-E001 Technicien', 'Técnico'],
      ['VIS-E001 Relever la cote.', 'Medir a cota.saisie à la main, gardée'], ['VIS-E002 Voir le classeur', 'Ver o dossier'], ['VIS Tableur', 'Folha de cálculo'],
    ]);
  }, 15_000);
});

describe('the comments of presentation a translation brings (ADR 099 revised)', () => {
  const comment = { step_id: 's2', code: 'VIS-E002', original: 'Le commercial vérifie la demande.', text: 'O comercial verifica o pedido.' };
  const kept = { step_id: 's1', code: 'VIS-E001', original: 'La demande arrive.', text: 'O pedido chega.' };
  const sentBack = [comment, kept].map(({ step_id, original, text }) => ({ step_id, original, text }));
  const withComments: Schema<'ProposalPreviewView'> = {
    ...preview,
    translations: [
      ...(preview.translations ?? []),
      { kind: 'presentation_comment', field: 'text', id: 's2', code: 'VIS-E002', original: comment.original, text: comment.text, kept: false },
      { kind: 'presentation_comment', field: 'text', id: 's1', code: 'VIS-E001', original: kept.original, text: 'Escrito à mão.', kept: true },
    ],
  };

  function commentedApi() {
    const reply = { ...proposal, comments: [comment, kept] };
    return translationApi({
      [`POST /api/maps/${MAP_ID}/assistant/exchanges`]: { text: [{ type: 'started', destination: null }, { type: 'reply', reply }].map((line) => JSON.stringify(line)).join('\n') },
      [`POST /api/maps/${MAP_ID}/assistant/preview`]: { json: withComments },
      [`POST /api/maps/${MAP_ID}/assistant/apply`]: {
        json: { id: null, code: null, ids: [], operation_id: null, warnings: [], structure_version: 42, map: sampleMap(), history: { undo: [], redo: [] } },
      },
    });
  }

  it('go with the preview and the application, are counted apart and marked in the review, and are never shown as the label of their step', async () => {
    const sent = commentedApi();
    await askedIntoPortuguese();
    await userEvent.click(screen.getByTestId('assistant-preview'));
    const card = await screen.findByTestId('assistant-translation');
    expect(callsTo(sent, 'POST', `/api/maps/${MAP_ID}/assistant/preview`)[0]?.body).toEqual({ pmap: PMAP, language: 'pt', comments: sentBack });
    // The steps keep the translation of their own label: a comment is said in a presentation, not written on the map.
    expect(labels()).toEqual(['Pedido recebido à mão', 'Verificar o pedido', 'Conforme ?', 'Facture émise']);
    expect(within(card).getByText('4 textes traduits en Português, affichés sur la carte.')).toBeTruthy();
    expect(screen.getByTestId('assistant-translation-comments').textContent).toBe('Commentaires de présentation : 2');
    expect(screen.getByTestId('assistant-translation-kept').textContent).toBe('2 traductions saisies à la main sont gardées : la proposition ne les remplace pas.');
    await userEvent.click(screen.getByTestId('assistant-translation-review'));
    const rows = within(card).getAllByRole('row').slice(1).map((row) => [...row.querySelectorAll('td')].map((cell) => cell.textContent));
    expect(rows.slice(-2)).toEqual([
      ['VIS-E002commentaire Le commercial vérifie la demande.', 'O comercial verifica o pedido.'],
      ['VIS-E001commentaire La demande arrive.', 'Escrito à mão.saisie à la main, gardée'],
    ]);
    await userEvent.click(screen.getByTestId('assistant-apply'));
    await screen.findByTestId('assistant-applied');
    expect(callsTo(sent, 'POST', `/api/maps/${MAP_ID}/assistant/apply`)[0]?.body).toEqual({ pmap: PMAP, language: 'pt', comments: sentBack });
  }, 15_000);

  it('alone, without a text of the map to translate, are still offered to apply', async () => {
    translationApi({
      [`POST /api/maps/${MAP_ID}/assistant/exchanges`]: {
        text: [{ type: 'started', destination: null }, { type: 'reply', reply: { ...proposal, comments: [comment] } }].map((line) => JSON.stringify(line)).join('\n'),
      },
      [`POST /api/maps/${MAP_ID}/assistant/preview`]: {
        json: { ...preview, changes: [], translations: [{ kind: 'presentation_comment', field: 'text', id: 's2', code: 'VIS-E002', original: comment.original, text: comment.text, kept: false }] },
      },
      [`POST /api/maps/${MAP_ID}/assistant/apply`]: {
        json: { id: null, code: null, ids: [], operation_id: null, warnings: [], structure_version: 42, map: sampleMap(), history: { undo: [], redo: [] } },
      },
    });
    await askedIntoPortuguese();
    await userEvent.click(screen.getByTestId('assistant-preview'));
    const card = await screen.findByTestId('assistant-translation');
    // Nothing is said to be shown on the map, in the singular or in the plural.
    expect(within(card).queryByText('sur la carte', { exact: false })).toBeNull();
    expect(screen.getByTestId('assistant-translation-comments').textContent).toBe('Commentaires de présentation : 1');
    expect(labels()).toEqual(['Demande reçue', 'Vérifier la demande', 'Conforme ?', 'Facture émise']);
    // The comments are outside the history of the map: Ctrl+Z would undo the operation before, and is not promised.
    await userEvent.click(screen.getByTestId('assistant-apply'));
    expect((await screen.findByTestId('assistant-applied')).textContent).toBe('Commentaires de présentation enregistrés : 1');
    // The panel closed then opened again: the card says the same.
    await userEvent.click(screen.getByTestId('ribbon-assistant'));
    await waitFor(() => { expect(screen.queryByTestId('assistant-applied')).toBeNull(); });
    await userEvent.click(screen.getByTestId('ribbon-assistant'));
    expect((await screen.findByTestId('assistant-applied')).textContent).toBe('Commentaires de présentation enregistrés : 1');
  }, 15_000);
});

describe('the comments of presentation of the flows a translation brings (ADR 099, lot J10)', () => {
  const comment = { step_id: 's2', code: 'VIS-E002', original: 'Le commercial vérifie la demande.', text: 'O comercial verifica o pedido.' };
  // The flow whose label the preview translates too (`oui`, `sim`): its comment has the same identifier, another kind.
  const onFlow = { flow_id: 'f3', source_code: 'VIS-E003', target_code: 'VIS-E004', original: 'Le dossier conforme part à la facturation.', text: 'O processo conforme segue para a faturação.' };
  const flowsBack = [{ flow_id: onFlow.flow_id, original: onFlow.original, text: onFlow.text }];
  const flowText = { kind: 'flow_presentation_comment', field: 'text', id: 'f3', code: 'VIS-E003 > VIS-E004', original: onFlow.original, text: onFlow.text, kept: false };
  const applied = { json: { id: null, code: null, ids: [], operation_id: null, warnings: [], structure_version: 42, map: sampleMap(), history: { undo: [], redo: [] } } };
  const exchange = (reply: Schema<'AssistantReplyView'>) =>
    ({ text: [{ type: 'started', destination: null }, { type: 'reply', reply }].map((line) => JSON.stringify(line)).join('\n') });

  it('go with those of the steps to the preview and the application, are counted with them, marked as their own in the review, and never shown as the label of their flow', async () => {
    const sent = translationApi({
      [`POST /api/maps/${MAP_ID}/assistant/exchanges`]: exchange({ ...proposal, comments: [comment], flow_comments: [onFlow] }),
      [`POST /api/maps/${MAP_ID}/assistant/preview`]: { json: { ...preview, translations: [
        ...(preview.translations ?? []),
        { kind: 'presentation_comment', field: 'text', id: 's2', code: 'VIS-E002', original: comment.original, text: comment.text, kept: false },
        flowText,
      ] } },
      [`POST /api/maps/${MAP_ID}/assistant/apply`]: applied,
    });
    const editor = await askedIntoPortuguese();
    await userEvent.click(screen.getByTestId('assistant-preview'));
    const card = await screen.findByTestId('assistant-translation');
    const body = { pmap: PMAP, language: 'pt', comments: [{ step_id: comment.step_id, original: comment.original, text: comment.text }], flow_comments: flowsBack };
    expect(callsTo(sent, 'POST', `/api/maps/${MAP_ID}/assistant/preview`)[0]?.body).toEqual(body);
    // The flow keeps the translation of its own label: its comment is said in a presentation, not written on the map.
    expect(editor.store.getState().previewed?.texts.f3).toBe('sim');
    expect(labels()).toEqual(['Pedido recebido à mão', 'Verificar o pedido', 'Conforme ?', 'Facture émise']);
    expect(within(card).getByText('4 textes traduits en Português, affichés sur la carte.')).toBeTruthy();
    expect(screen.getByTestId('assistant-translation-comments').textContent).toBe('Commentaires de présentation : 2');
    await userEvent.click(screen.getByTestId('assistant-translation-review'));
    const rows = within(card).getAllByRole('row').slice(1).map((row) => [...row.querySelectorAll('td')].map((cell) => cell.textContent));
    expect(rows.slice(-3)).toEqual([
      ['VIS-E003 > VIS-E004 oui', 'sim'],
      ['VIS-E002commentaire Le commercial vérifie la demande.', 'O comercial verifica o pedido.'],
      ['VIS-E003 > VIS-E004commentaire de relais Le dossier conforme part à la facturation.', 'O processo conforme segue para a faturação.'],
    ]);
    await userEvent.click(screen.getByTestId('assistant-apply'));
    await screen.findByTestId('assistant-applied');
    expect(callsTo(sent, 'POST', `/api/maps/${MAP_ID}/assistant/apply`)[0]?.body).toEqual(body);
  }, 15_000);

  it('alone, without a comment of a step nor a text of the map to translate, are sent alone and still offered to apply', async () => {
    const sent = translationApi({
      [`POST /api/maps/${MAP_ID}/assistant/exchanges`]: exchange({ ...proposal, flow_comments: [onFlow] }),
      [`POST /api/maps/${MAP_ID}/assistant/preview`]: { json: { ...preview, changes: [], translations: [flowText] } },
      [`POST /api/maps/${MAP_ID}/assistant/apply`]: applied,
    });
    const editor = await askedIntoPortuguese();
    await userEvent.click(screen.getByTestId('assistant-preview'));
    const card = await screen.findByTestId('assistant-translation');
    expect(callsTo(sent, 'POST', `/api/maps/${MAP_ID}/assistant/preview`)[0]?.body).toEqual({ pmap: PMAP, language: 'pt', flow_comments: flowsBack });
    // Every comment of the reply recognised: nothing is said to be left aside (F-177).
    expect(screen.queryByTestId('assistant-translation-unrecognized')).toBeNull();
    // Nothing is said to be shown on the map, and no text of the map is previewed: the label of the flow stays as it is.
    expect(within(card).queryByText('sur la carte', { exact: false })).toBeNull();
    expect(editor.store.getState().previewed?.texts).toEqual({});
    expect(screen.getByTestId('assistant-translation-comments').textContent).toBe('Commentaires de présentation : 1');
    await userEvent.click(screen.getByTestId('assistant-apply'));
    expect((await screen.findByTestId('assistant-applied')).textContent).toBe('Commentaires de présentation enregistrés : 1');
    expect(callsTo(sent, 'POST', `/api/maps/${MAP_ID}/assistant/apply`)[0]?.body).toEqual({ pmap: PMAP, language: 'pt', flow_comments: flowsBack });
  }, 15_000);

  it('the comments of the reply that name no comment asked are said left aside with the proposal, never sent (F-177)', async () => {
    // Typed here until the contract is generated again with the count of the host.
    const reply = { ...proposal, flow_comments: [onFlow], unrecognized_comments: 2 } as Schema<'AssistantReplyView'>;
    const sent = translationApi({
      [`POST /api/maps/${MAP_ID}/assistant/exchanges`]: exchange(reply),
      [`POST /api/maps/${MAP_ID}/assistant/preview`]: { json: { ...preview, changes: [], translations: [flowText] } },
    });
    await askedIntoPortuguese();
    expect(screen.getByTestId('assistant-translation-unrecognized').textContent).toBe('2 commentaires non reconnus, laissés de côté.');
    await userEvent.click(screen.getByTestId('assistant-preview'));
    await screen.findByTestId('assistant-translation');
    expect(screen.getByTestId('assistant-translation-unrecognized')).toBeInTheDocument();
    expect(callsTo(sent, 'POST', `/api/maps/${MAP_ID}/assistant/preview`)[0]?.body).toEqual({ pmap: PMAP, language: 'pt', flow_comments: flowsBack });
  }, 15_000);
});
