// ProposalPreview.test.tsx
// A proposal of the assistant on a map with content: its preview listed and marked on the steps, its translations and a manual one kept, « Appliquer » sent with the version of the preview and the map taken, « Écarter », nothing for a reader; a proposal for a new project opened with its map of origin (spec 3.0 sections 3.1-5 to 7, ADR 079, ADR 081, ADR 082).

import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Schema } from '../../../api/client.ts';
import enTexts from '../../../shared/i18n/fragments/36-lot13-t15.en.json';
import frTexts from '../../../shared/i18n/fragments/36-lot13-t15.fr.json';
import { BUNDLED_LANGUAGES, i18next, loadLanguage } from '../../../shared/i18n/i18n.ts';
import { createMapEditor } from '../../map/state/editor.ts';
import { memoryStorage, renderMapScreen, showEditor, sourceOf } from '../../../test/editor.tsx';
import { callsTo, fakeApi, type FakeReply } from '../../../test/fakeApi.ts';
import { MAP_ID, sampleMap } from '../../../test/maps.ts';

const STATUS = `GET /api/maps/${MAP_ID}/assistant`;
const PMAP = '{"version":"1.1"}';

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

const status = (canPropose: boolean): FakeReply => ({
  json: {
    mode: 'model', allowed: true, can_propose: canPropose, empty_map: false, shows_cost: false, project_name: 'Visites', project_code: 'VIS',
    destination: { connector: 'anthropic', model: 'claude-opus-5-5', region: null, classification: 'internal', scope: 'project', map_name: 'Visites' },
  },
});

const proposal: Schema<'AssistantReplyView'> = {
  form: 'proposal', message: 'Deux changements.', questions: [], findings: [], objects: [], raw: '{"form":"proposal"}', cost: null, duration_milliseconds: 0,
  proposal: { pmap: PMAP, project_code: 'VIS', project_name: 'Visites', maps: 1, lanes: 2, steps: 4, flows: 3, sheets: 0, uncertainties: [], faults: [] },
};

const stream: FakeReply = { text: [{ type: 'started', destination: null }, { type: 'reply', reply: proposal }].map((line) => JSON.stringify(line)).join('\n') };

const preview: Schema<'ProposalPreviewView'> = {
  structure_version: 41, empty: false, warnings: ['step_kept:VIS-E009'], mode: 'in_place', reasons: [], missing: [],
  changes: [
    { kind: 'step', code: 'VIS-E002', id: 's2', text: 'Vérifier la demande complète', action: 'changed', fields: ['label'] },
    { kind: 'step', code: 'VIS-E003', id: 's3', text: 'Conforme ?', action: 'removed', fields: [] },
    { kind: 'step', code: null, id: null, text: 'Valider la demande', action: 'added', fields: [] },
  ],
};

async function proposed(canPropose = true, previewed: Schema<'ProposalPreviewView'> = preview) {
  const applied = { ...sampleMap(), steps: sampleMap().steps.filter((step) => step.id !== 's3') };
  const sent = fakeApi({
    [STATUS]: status(canPropose), [`POST /api/maps/${MAP_ID}/assistant/exchanges`]: stream,
    [`POST /api/maps/${MAP_ID}/assistant/preview`]: { json: previewed },
    [`POST /api/maps/${MAP_ID}/assistant/apply`]: {
      json: { id: null, code: null, ids: [], operation_id: 'o1', warnings: [], structure_version: 42, map: applied, history: { undo: [], redo: [] } },
    },
  });
  const shown = await showEditor(sampleMap());
  await userEvent.click(screen.getByTestId('ribbon-assistant'));
  await userEvent.type(await screen.findByTestId('assistant-field'), 'Restructure la carte.{Enter}');
  await screen.findByTestId('assistant-proposal');
  return { sent, ...shown };
}

describe('the notes and the marks of a proposal (3.6)', () => {
  it('names the notes a proposal adds and the marks « to check » it sets, in each language of the interface (3.6)', async () => {
    // The texts of this task are still in its fragment: read as their merge will write them.
    i18next.addResourceBundle('fr', 'translation', frTexts, true, false);
    await loadLanguage('en');
    i18next.addResourceBundle('en', 'translation', enTexts, true, false);
    await proposed(true, {
      structure_version: 41, empty: false, warnings: [], mode: 'in_place', reasons: [], missing: [],
      changes: [
        { kind: 'step', code: 'VIS-E002', id: 's2', text: 'Vérifier', action: 'changed', fields: ['needs_review'] },
        { kind: 'note', code: 'VIS-E002', id: null, text: 'Mot illisible', action: 'added', fields: [] },
      ],
    });
    await userEvent.click(screen.getByTestId('assistant-preview'));
    const list = await screen.findByTestId('assistant-changes');
    expect(list).toHaveTextContent('AjoutnoteVIS-E002Mot illisible');
    expect(list).toHaveTextContent('ModificationétapeVIS-E002Vérifierà vérifier');
    await i18next.changeLanguage('en');
    await waitFor(() => { expect(screen.getByTestId('assistant-changes')).toHaveTextContent('AddednoteVIS-E002Mot illisible'); });
    expect(screen.getByTestId('assistant-changes')).toHaveTextContent('ChangedstepVIS-E002Vérifierto check');
  });
});

describe('the roles of a proposal (3.6)', () => {
  it('names the RACI of a step whose roles a proposal changes, in each language of the interface', async () => {
    const roles: Schema<'ProposalPreviewView'> = {
      ...preview, warnings: [], changes: [{ kind: 'step', code: 'VIS-E002', id: 's2', text: 'Vérifier', action: 'changed', fields: ['label', 'raci'] }],
    };
    await proposed(true, roles);
    await userEvent.click(screen.getByTestId('assistant-preview'));
    expect(within(await screen.findByTestId('assistant-changes')).getByRole('listitem')).toHaveTextContent('libellé, RACI');
    await Promise.all(BUNDLED_LANGUAGES.map(loadLanguage));
    expect(BUNDLED_LANGUAGES.map((language) => i18next.getResource(language, 'translation', 'comparison.field.raci') as unknown)).toEqual(BUNDLED_LANGUAGES.map(() => 'RACI'));
  });
});

describe('what a proposal takes away and what it leaves', () => {
  it('names what goes with a step and a flow removed, in each language of the interface', async () => {
    const gone: Schema<'ProposalPreviewView'> = {
      ...preview, warnings: [], changes: [
        { kind: 'step', code: 'VIS-E003', id: 's3', text: 'Conforme ?', action: 'removed', fields: ['raci', 'sheet', 'note', 'presentation_comment'] },
        { kind: 'flow', code: null, id: 'f2', text: 'VIS-E002 -> VIS-E003', action: 'removed', fields: ['flow_presentation_comment'] },
      ],
    };
    await proposed(true, gone);
    await userEvent.click(screen.getByTestId('assistant-preview'));
    const list = await screen.findByTestId('assistant-changes');
    expect(list).toHaveTextContent('SuppressionétapeVIS-E003Conforme ?RACI, fiche, note, commentaire');
    expect(list).toHaveTextContent('SuppressionflècheVIS-E002 -> VIS-E003commentaire de relais');
    await Promise.all(BUNDLED_LANGUAGES.map(loadLanguage));
    for (const key of ['comparison.gap.unchanged', 'assistant.panel.change_kinds.note', 'assistant.panel.translation.comment_mark', 'assistant.panel.translation.flow_comment_mark'])
      expect(BUNDLED_LANGUAGES.filter((language) => typeof i18next.getResource(language, 'translation', key) !== 'string')).toEqual([]);
  });

  it('says which step keeps its sheet when nothing else changes, and offers nothing to apply', async () => {
    await proposed(true, {
      ...preview, empty: true, warnings: [], changes: [{ kind: 'step', code: 'VIS-E002', id: 's2', text: 'Vérifier', action: 'kept', fields: ['sheet'] }],
    });
    await userEvent.click(screen.getByTestId('assistant-preview'));
    expect(await screen.findByTestId('assistant-preview-empty')).toHaveTextContent('Cette proposition ne change rien à la carte.');
    expect(within(screen.getByTestId('assistant-changes')).getByRole('listitem')).toHaveTextContent('inchangéétapeVIS-E002Vérifierfiche');
    expect(screen.queryByTestId('assistant-apply')).toBeNull();
  });
});

describe('a proposal on a map with content', () => {
  it('previews its changes, marks the steps it changes or removes, and applies with the version of its preview', async () => {
    const { sent, editor, canvas } = await proposed();
    await userEvent.click(screen.getByTestId('assistant-preview'));
    const list = await screen.findByTestId('assistant-changes');
    expect(list).toHaveTextContent('ModificationétapeVIS-E002Vérifier la demande complètelibellé');
    expect(list).toHaveTextContent('Suppression');
    expect(list).toHaveTextContent('VIS-E009 est détaillée : elle reste, avec sa carte.');
    expect(editor.store.getState().marks).toEqual({ s2: 'changed', s3: 'removed' });
    await waitFor(() => { expect(within(canvas).getByTestId('step-VIS-E002')).toHaveClass('is-ai-changed'); });
    await userEvent.click(screen.getByTestId('assistant-apply'));
    expect(await screen.findByTestId('assistant-applied')).toHaveTextContent('Ctrl+Z la défait d’un coup');
    const apply = callsTo(sent, 'POST', `/api/maps/${MAP_ID}/assistant/apply`)[0];
    expect(apply?.body).toEqual({ pmap: PMAP });
    expect(apply?.headers.get('If-Match')).toBe('"41"');
    expect(editor.store.getState().marks).toEqual({});
    expect(editor.store.getState().map?.steps.map((step) => step.id)).not.toContain('s3');
  }, 15_000);

  it('names the translations a proposal writes and the manual one it keeps, in each language of the interface', async () => {
    const translations: Schema<'ProposalPreviewView'> = {
      structure_version: 41, empty: false, warnings: ['translation_kept:VIS-E003'], mode: 'in_place', reasons: [], missing: [],
      changes: [{ kind: 'step', code: 'VIS-E002', id: 's2', text: 'Vérifier', action: 'changed', fields: ['translations'] }],
    };
    await proposed(true, translations);
    await userEvent.click(screen.getByTestId('assistant-preview'));
    const list = await screen.findByTestId('assistant-changes');
    expect(list).toHaveTextContent('ModificationétapeVIS-E002Vérifiertraductions');
    expect(list).toHaveTextContent('VIS-E003 garde sa traduction saisie à la main : la proposition ne la remplace pas.');
    await i18next.changeLanguage('en');
    await waitFor(() => { expect(screen.getByTestId('assistant-changes')).toHaveTextContent('VIS-E003 keeps the translation a person entered: the proposal does not replace it.'); });
    expect(screen.getByTestId('assistant-changes')).toHaveTextContent('VIS-E002Vérifiertranslations');
  });

  it('puts a proposal aside with its marks', async () => {
    const { editor } = await proposed();
    await userEvent.click(screen.getByTestId('assistant-preview'));
    await screen.findByTestId('assistant-changes');
    await userEvent.click(screen.getByTestId('assistant-dismiss'));
    expect(screen.getByText('Proposition écartée.')).toBeInTheDocument();
    expect(editor.store.getState().marks).toEqual({});
  });

  it('stays applied when the panel is closed then opened again, and a proposal put aside stays aside (audit 5.5)', async () => {
    await proposed();
    await userEvent.type(screen.getByTestId('assistant-field'), 'Une autre version.{Enter}');
    await waitFor(() => { expect(screen.getAllByTestId('assistant-proposal')).toHaveLength(2); });
    await userEvent.click(screen.getAllByTestId('assistant-preview')[0] as HTMLElement);
    await screen.findByTestId('assistant-changes');
    await userEvent.click(screen.getByTestId('assistant-apply'));
    await screen.findByTestId('assistant-applied');
    await userEvent.click(screen.getByTestId('assistant-dismiss'));
    await userEvent.click(screen.getByTestId('ribbon-assistant'));
    await userEvent.click(screen.getByTestId('ribbon-assistant'));
    await waitFor(() => { expect(screen.getAllByTestId('assistant-proposal')).toHaveLength(2); });
    expect([screen.queryAllByTestId('assistant-applied').length, screen.queryAllByText('Proposition écartée.').length, screen.queryAllByTestId('assistant-preview').length])
      .toEqual([1, 1, 0]);
  }, 20_000);

  it('« Écarter » on another card leaves the marks of the card previewed; a preview takes a translation previewed off the map first (audit 5.5)', async () => {
    const { editor } = await proposed();
    await userEvent.type(screen.getByTestId('assistant-field'), 'Une autre version.{Enter}');
    await waitFor(() => { expect(screen.getAllByTestId('assistant-proposal')).toHaveLength(2); });
    editor.store.getState().preview({ language: 'pt', texts: {} });
    await userEvent.click(screen.getAllByTestId('assistant-preview')[0] as HTMLElement);
    await screen.findByTestId('assistant-changes');
    expect([editor.store.getState().previewed, editor.store.getState().marks]).toEqual([null, { s2: 'changed', s3: 'removed' }]);
    await userEvent.click(screen.getAllByTestId('assistant-dismiss')[1] as HTMLElement);
    expect(screen.getByText('Proposition écartée.')).toBeInTheDocument();
    expect(editor.store.getState().marks).toEqual({ s2: 'changed', s3: 'removed' });
  }, 20_000);

  it('offers to refine the proposal in the field', async () => {
    await proposed();
    await userEvent.click(screen.getByTestId('assistant-refine'));
    expect(screen.getByTestId('assistant-field')).toHaveValue('Garde la proposition, mais ');
    expect(screen.getByTestId('assistant-intent')).toHaveTextContent('Modifier la carte');
  });
});

describe('the fields a change touches, as the language of the interface lists them (task 2.22)', () => {
  const touching: Schema<'ProposalPreviewView'> = {
    ...preview, warnings: [], changes: [{ kind: 'step', code: 'VIS-E002', id: 's2', text: 'Vérifier', action: 'changed', fields: ['label', 'lane', 'sheet'] }],
  };
  const fieldsShown = async () => {
    await proposed(true, touching);
    await userEvent.click(screen.getByTestId('assistant-preview'));
    return (await screen.findByTestId('assistant-changes')).querySelector('.change-fields')?.textContent;
  };

  it('in French by commas, as the 3.5 wrote them', async () => {
    expect(await fieldsShown()).toBe('libellé, couloir, fiche');
  });

  it('the images of a step, a field of the 3.7 (lot A), are named as the others', async () => {
    await proposed(true, { ...touching, changes: touching.changes.map((change) => ({ ...change, fields: ['label', 'attachment'] })) });
    await userEvent.click(screen.getByTestId('assistant-preview'));
    expect((await screen.findByTestId('assistant-changes')).querySelector('.change-fields')?.textContent).toBe('libellé, images');
  });

  it('in Japanese by the ideographic comma alone', async () => {
    await loadLanguage('ja');
    await i18next.changeLanguage('ja');
    expect(await fieldsShown()).toBe('ラベル、レーン、シート');
  });
});

describe('a proposal that changes the level of steps', () => {
  const flat: Schema<'ProposalPreviewView'> = {
    structure_version: 41, empty: false, warnings: [], changes: [], mode: 'new_project', reasons: ['raised:VIS-E005', 'raised:VIS-E006'],
    missing: [{ code: 'VIS-E004', label: 'Vérifier', detailed: true, has_sheet: true }],
  };

  it('is not applied: it says why, what the new project would not hold, and a facilitator downloads it', async () => {
    await proposed(true, flat);
    await userEvent.click(screen.getByTestId('assistant-preview'));
    const card = await screen.findByTestId('assistant-new-project');
    expect(card).toHaveTextContent('elle ne s’applique pas à cette carte. Elle s’ouvre en nouveau projet ; la carte d’origine reste intacte.');
    expect(card).toHaveTextContent('Remontent d’un niveau : VIS-E005, VIS-E006');
    expect(within(card).getByTestId('assistant-new-project-missing')).toHaveTextContent('VIS-E004Vérifierétape détaillée, sa fiche n’est pas reprise');
    expect(card).toHaveTextContent('1 étape de la carte et de ses niveaux ne sera pas dans le nouveau projet');
    expect(screen.queryByTestId('assistant-apply')).not.toBeInTheDocument();
    expect(card).toHaveTextContent('Seul un administrateur crée un projet');
  });

  it('says the images a step left out takes with it (3.7, lot A), and nothing for a step without image', async () => {
    // The count the host gives since the 3.7, beside what the contract of this tree names.
    const withImages = { code: 'VIS-E007', label: 'Contrôler', detailed: false, has_sheet: false, attachments: 2 };
    await proposed(true, { ...flat, missing: [...flat.missing, withImages] });
    await userEvent.click(screen.getByTestId('assistant-preview'));
    const lost = within(await screen.findByTestId('assistant-new-project-missing')).getAllByTestId('assistant-new-project-images');
    expect(lost.map((line) => [line.parentElement?.textContent, line.textContent])).toEqual([['VIS-E007Contrôler2 images', '2 images']]);
  });

  it('opens as a new project for an administrator, with its map of origin', async () => {
    const sent = fakeApi({
      [STATUS]: status(true), [`POST /api/maps/${MAP_ID}/assistant/exchanges`]: stream, [`POST /api/maps/${MAP_ID}/assistant/preview`]: { json: flat },
      'POST /api/projects/import-pmap': { status: 201, json: { id: 'p2', code: 'PLAT', root_map_id: 'm2', maps: 1, lanes: 1, steps: 4, flows: 3, sheets: 1, uncertainties: [] } },
    });
    const editor = createMapEditor({ source: sourceOf(sampleMap()), storage: memoryStorage(), admin: true });
    renderMapScreen({ mapId: MAP_ID, editor });
    await userEvent.click(await screen.findByTestId('ribbon-assistant'));
    await userEvent.type(await screen.findByTestId('assistant-field'), 'Ramène le processus sur un seul niveau.{Enter}');
    await userEvent.click(await screen.findByTestId('assistant-preview'));
    await userEvent.click(await screen.findByTestId('assistant-new-project-open'));
    const dialog = await screen.findByTestId('open-pmap');
    await userEvent.type(within(dialog).getByTestId('open-pmap-code'), 'PLAT');
    await userEvent.type(within(dialog).getByTestId('open-pmap-name'), 'Visites à plat');
    await userEvent.click(screen.getByTestId('open-pmap-confirm'));
    await waitFor(() => { expect(callsTo(sent, 'POST', '/api/projects/import-pmap')).toHaveLength(1); });
    expect(callsTo(sent, 'POST', '/api/projects/import-pmap')[0]?.body).toEqual({ content: PMAP, code: 'PLAT', name: 'Visites à plat', origin_map_id: MAP_ID });
  });
});

describe('a finding of an analysis', () => {
  it('asks the correction of the finding as a change of the map, for the facilitator', async () => {
    const findings: Schema<'AssistantReplyView'> = {
      form: 'findings', message: 'Un constat.', questions: [], proposal: null, raw: '{"form":"findings"}', cost: null, duration_milliseconds: 0, objects: [],
      findings: [{ kind: 'no_sheet', title: 'Étapes sans fiche', detail: 'Deux étapes.', objects: ['VIS-E002', 'VIS-E003'], suggestion: null }],
    };
    const line = (reply: Schema<'AssistantReplyView'>) => ({ text: JSON.stringify({ type: 'reply', reply }) });
    const sent = fakeApi({ [STATUS]: status(true), [`POST /api/maps/${MAP_ID}/assistant/exchanges`]: [line(findings), line(proposal)] });
    await showEditor(sampleMap());
    await userEvent.click(screen.getByTestId('ribbon-assistant'));
    await userEvent.type(await screen.findByTestId('assistant-field'), 'Analyse.{Enter}');
    await userEvent.click(await screen.findByTestId('assistant-correct-finding'));
    await screen.findByTestId('assistant-proposal');
    expect(callsTo(sent, 'POST', `/api/maps/${MAP_ID}/assistant/exchanges`)[1]?.body).toMatchObject({
      intent: 'modify', request: 'Proposer la correction de ce constat : « Étapes sans fiche » (VIS-E002, VIS-E003), dans l’état voulu de la carte.',
    });
  });
});
