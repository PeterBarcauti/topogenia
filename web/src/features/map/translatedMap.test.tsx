// translatedMap.test.tsx
// The texts of the sheets out of their panel, on a map shown in Japanese while the interface stays in French (3.6, lot 13, task 13.25): the pictograms of a step and of a flow, the action plan, the sheet of a remainder, the rule set and its pills, the outputs of the other steps, the sheet opened from the map; a text without a translation as it was written, with its language.

import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { Schema } from '../../api/client.ts';
import { i18next } from '../../shared/i18n/i18n.ts';
import { chooseProcessLanguage, processLanguage } from '../../shared/state/processLanguage.ts';
import { openSheetOf, showEditor as showFolded } from '../../test/editor.tsx';
import { callsTo, fakeApi } from '../../test/fakeApi.ts';
import { flowOf, frameOf, MAP_ID, PROJECT_ID, sampleMap } from '../../test/maps.ts';
import { contentOf, documentOf, inputOf, painPointOf, producerOf, sheetViewOf } from '../../test/sheets.ts';
import { frenchSheet, inFrench, translationOf } from '../../test/translatedSheet.tsx';
import type { RulesView } from '../rules/model/rulesTypes.ts';
import { EMPTY_RULES, openRulesPanel, rulesStore } from '../rules/rulesStore.ts';
import { RemainderSheet } from './panels/RemainderSheet.tsx';
import { showRules } from './panels/RulesDock.tsx';
import { EMPTY_PLAN, planStore } from './plan/planStore.ts';
import { closePlan } from './plan/usePlan.ts';

const RULES = `/api/projects/${PROJECT_ID}/rules`;
const project = { json: { members: [], sharing_group_label: null } };
const rulesIn = (language: string): RulesView => ({
  project_version: 12, language,
  rule_set: { loaded_at: '2026-11-28T09:15:00Z', source_name: 'prets.json', generated_at: null, default_language: 'fr', count: 1 },
  rules: [{
    id: 'PRET-001', status: 'approved', title: { language: 'ja', text: '作品の貸出' }, text: { language: 'ja', text: '貸出には状態記録が必要です。' },
    example: null, source_version: 2, approved_by: null, approved_on: null, updated_on: null, url: null, steps: [],
  }],
  unknown: [], retired_still_cited: [],
});

/** The map shown with its sheets unfolded, so that a test reaches the texts it is about. */
async function showEditor(map: Schema<'MapView'>) {
  const shown = await showFolded(map);
  shown.editor.store.setState({ sheetsUnfolded: true });
  return shown;
}

/** The map of the sample with, on its step s2, a document translated and one not, a pain point translated and one not; the flow f2 carries the same documents. */
function japaneseMap(): Schema<'MapView'> {
  const map = sampleMap({ languages: { origin: 'fr', total: 9, written: { fr: 9, en: 5, ja: 4 } } });
  const markers: Schema<'StepMarkersView'> = {
    documents: [
      { document_id: 'd1', name: 'Devis', direction: 'output', language: 'fr', translations: { ja: '見積書' } },
      { document_id: 'd2', name: 'Facture', direction: 'input', language: 'fr', translations: {} },
    ],
    pain_points: [{ pain_point_id: 'p1', code: 'VIS-I001', description: 'Saisie double' }, { pain_point_id: 'p2', code: 'VIS-I002', description: 'Attente' }],
    pain_point_languages: { p1: 'fr', p2: 'fr' }, pain_point_translations: { p1: { ja: '二重入力' } },
  };
  return {
    ...map, steps: map.steps.map((step) => (step.id === 's2' ? { ...step, markers } : step)),
    flows: map.flows.map((flow) => (flow.id === 'f2' ? flowOf('f2', 's2', 's3', { documents: ['Devis', 'Facture'], document_translations: [{ ja: '見積書' }, {}] }) : flow)),
  };
}

beforeEach(async () => {
  await inFrench();
  rulesStore.setState({ ...EMPTY_RULES });
  chooseProcessLanguage(PROJECT_ID, 'ja');
});

afterEach(() => {
  act(() => {
    closePlan();
    planStore.setState({ ...EMPTY_PLAN });
    openRulesPanel(null);
    processLanguage.setState({ chosen: {} });
  });
  vi.unstubAllGlobals();
});

describe('the pictograms of the canvas in the language shown', () => {
  it('the documents and the pain points of a step, those without a translation with their language', async () => {
    await showEditor(japaneseMap());
    const step = within(screen.getByTestId('step-VIS-E002'));
    expect(step.getByTestId('picto-documents')).toHaveAttribute('title', 'Documents : 見積書 (produit), Facture (français, reçu)');
    expect(step.getByTestId('picto-pain-points').getAttribute('title')).toContain('VIS-I001 二重入力');
    expect(step.getByTestId('picto-pain-points').getAttribute('title')).toContain('VIS-I002 Attente (français)');
  });

  it('the documents a flow carries', async () => {
    await showEditor(japaneseMap());
    expect(within(screen.getByTestId('edge-label-f2')).getByTestId('edge-documents')).toHaveAttribute('title', '2 documents : 見積書, Facture');
  });

  it('in the language they are written in, as before', async () => {
    chooseProcessLanguage(PROJECT_ID, 'fr');
    await showEditor(japaneseMap());
    expect(within(screen.getByTestId('step-VIS-E002')).getByTestId('picto-documents')).toHaveAttribute('title', 'Documents : Devis (produit), Facture (reçu)');
    expect(within(screen.getByTestId('edge-label-f2')).getByTestId('edge-documents')).toHaveAttribute('title', '2 documents : Devis, Facture');
  });
});

describe('the action plan in the language shown', () => {
  const named = (text: string): Schema<'NamedText'> => ({ text, source_language: 'fr', translations: {} });
  const lineOf = (code: string, overrides: Partial<Schema<'ActionPlanLine'>>): Schema<'ActionPlanLine'> => ({
    pain_point_id: `p-${code}`, code, description: 'Saisie double', status: 'reported', lost_hours_per_month: null, action: 'Relier les fichiers', owner: null, due_date: null,
    map_id: MAP_ID, map: named('Visites'), step_id: 's2', step_code: 'VIS-E002', step: named('Vérifier'), lane: null, open: true, receiving_step_id: null, receiving_map_id: null,
    document_id: null, can_fill: false, status_step_id: 's2', version: 1, status_changed_at: null, language: 'fr', ...overrides,
  });

  it('each description and each action in its translation, or as it was written with the mark of its language', async () => {
    const lines = [
      lineOf('VIS-I001', { translations: { description: { ja: translationOf('二重入力') }, action: { ja: translationOf('ファイルを連携する') } } }),
      lineOf('VIS-I002', { translations: { description: {}, action: { ja: translationOf('ファイルを連携する') } } }),
    ];
    fakeApi({ [`GET /api/maps/${MAP_ID}/action-plan`]: { json: { lines, open_lost_hours_per_month: 0 } } });
    await showEditor(japaneseMap());
    fireEvent.click(screen.getByTestId('ribbon-plan'));
    const first = await screen.findByTestId('plan-line-VIS-I001');
    expect(first).toHaveTextContent('VIS-I001 二重入力');
    expect(first).toHaveTextContent('Action : ファイルを連携する');
    expect(within(first).queryAllByTestId('origin-mark')).toHaveLength(0);
    expect([...first.querySelectorAll('bdi')].map((text) => [text.textContent, text.closest(':not(html)[lang]')?.getAttribute('lang')])).toEqual([['二重入力', 'ja'], ['ファイルを連携する', 'ja']]);
    const second = screen.getByTestId('plan-line-VIS-I002');
    expect(second).toHaveTextContent('VIS-I002 Saisie double');
    expect(within(second).getAllByTestId('origin-mark').map((mark) => mark.textContent)).toEqual(['FR']);
  });
});

describe('the sheet of a remainder in the language shown', () => {
  const sheet: Schema<'RemainderSheetView'> = {
    status: 'draft', is_draft: true, validated: null, clarification_request: null, language: 'fr',
    content: contentOf({ actor: 'Assistante', purpose: 'Vérifier', tools: 'Excel, Portail', free_text: 'Notes', procedure: [{ text: 'Saisir', tool: 'Portail', nature: null }, { text: 'Classer', tool: null, nature: null }] }),
    translations: {
      ja: { actor: null, purpose: translationOf('確認する'), tools: translationOf('Excel, ポータル'), free_text: translationOf('メモ'), procedure: [{ text: translationOf('入力する'), tool: translationOf('ポータル') }, { text: null, tool: null }] },
    },
  };

  it('each text in its translation with its language, or as it was written, marked', () => {
    render(<RemainderSheet sheet={sheet} language="ja" />);
    const area = screen.getByTestId('remainder-sheet');
    const texts = [...area.querySelectorAll('bdi, [dir="auto"]')].map((text) => [text.textContent, text.closest(':not(html)[lang]')?.getAttribute('lang') ?? 'page']);
    expect(texts).toEqual([
      ['Assistante', 'page'], ['確認する', 'ja'], ['Excel', 'page'], ['ポータル', 'ja'], ['入力する', 'ja'], ['ポータル', 'ja'], ['Classer', 'page'], ['メモ', 'ja'],
    ]);
    expect(within(area).getAllByTestId('origin-mark').map((mark) => mark.parentElement?.textContent)).toEqual(['AssistanteFR', expect.stringContaining('ExcelFR'), 'ClasserFR']);
  });

  it('the panel of the remainder gives it the language of the map', async () => {
    const map = japaneseMap();
    const { canvas } = await showEditor({ ...map, dissolution: frameOf(['s2']), dissolution_sheet: sheet });
    fireEvent.click(within(canvas).getByTestId('dissolution-label'));
    expect(await screen.findByTestId('remainder-sheet')).toHaveTextContent('確認する');
  });

  it('a document of the remainder, whose translation the host does not give, shows as it was written with its language', async () => {
    const map = japaneseMap();
    const dissolution = frameOf(['s2'], { documents: [{ id: 'o', name: 'Devis', direction: 'output', used_by: [] }] });
    const { canvas } = await showEditor({ ...map, dissolution, dissolution_languages: { step_label: 'fr', documents: { o: 'fr' }, pain_points: {} } });
    fireEvent.click(within(canvas).getByTestId('dissolution-label'));
    expect(within(await screen.findByTestId('remainder-document-o')).getByTestId('origin-mark')).toHaveTextContent('FR');
  });

  it('its rules are read in the language of the map', async () => {
    const sent = fakeApi({ [`GET ${RULES}`]: { json: rulesIn('ja') } });
    render(<RemainderSheet sheet={{ ...sheet, content: { ...sheet.content, rule_ids: ['PRET-001'] } }} projectId={PROJECT_ID} language="ja" />);
    await waitFor(() => { expect(callsTo(sent, 'GET', RULES).map((call) => call.query.get('language'))).toEqual(['ja']); });
  });
});

describe('the rules in the language shown', () => {
  it('the sheet and the panel of the rule set ask them in Japanese, whatever the language of the interface', async () => {
    const sent = fakeApi({
      [`GET ${RULES}`]: { json: rulesIn('ja') }, [`GET /api/projects/${PROJECT_ID}`]: project,
      'GET /api/steps/s2/sheet': { json: frenchSheet({ content: contentOf({ rule_ids: ['PRET-001'] }) }) },
    });
    const { canvas, editor } = await showEditor(japaneseMap());
    openSheetOf(canvas, 's2');
    fireEvent.click(await screen.findByRole('button', { name: 'Règle PRET-001, approuvée' }));
    expect(screen.getByTestId('rule-definition')).toHaveTextContent('貸出には状態記録が必要です。');
    act(() => { showRules(editor, PROJECT_ID); });
    expect(await screen.findByTestId('rules-panel')).toHaveTextContent('作品の貸出');
    // The language of the interface asks nothing: one reading serves the sheet and the panel.
    await act(async () => { await i18next.changeLanguage('en'); });
    expect(callsTo(sent, 'GET', RULES).map((call) => call.query.get('language'))).toEqual(['ja']);
  });

  it('the dialog of a load reads and writes in the language of the map', async () => {
    const sent = fakeApi({ [`GET ${RULES}`]: { json: rulesIn('ja') } });
    const { editor } = await showEditor(japaneseMap());
    act(() => { editor.floating.getState().open({ kind: 'rules-remove' }); });
    await waitFor(() => { expect(callsTo(sent, 'GET', RULES).map((call) => call.query.get('language'))).toEqual(['ja']); });
  });

  it('a reading refused is said in the panel, the map kept', async () => {
    fakeApi({ [`GET ${RULES}`]: { refused: 503, code: 'BASE_INDISPONIBLE', message: 'La base ne répond pas.' } });
    const { canvas, editor } = await showEditor(japaneseMap());
    act(() => { showRules(editor, PROJECT_ID); });
    expect(await screen.findByText('La base ne répond pas.')).toBeInTheDocument();
    expect(canvas).toBeInTheDocument();
  });
});

describe('the sheet opened from a map shown in Japanese', () => {
  it('is read in Japanese, corrected in the languages of the project, and goes back to its form in one click', async () => {
    fakeApi({ [`GET /api/projects/${PROJECT_ID}`]: project, 'GET /api/steps/s2/sheet': { json: frenchSheet() } });
    const { canvas } = await showEditor(japaneseMap());
    openSheetOf(canvas, 's2');
    expect(await screen.findByTestId('sheet-read-purpose')).toHaveTextContent('依頼を確認する');
    fireEvent.click(screen.getByRole('button', { name: 'Afficher en français' }));
    expect(await screen.findByTestId('sheet-body')).toBeInTheDocument();
    expect(processLanguage.getState().chosen[PROJECT_ID]).toBe('fr');
  });

  it('an actor named as the lane follows it, whatever the name the lane shows', async () => {
    fakeApi({ [`GET /api/projects/${PROJECT_ID}`]: project, 'GET /api/steps/s2/sheet': { json: frenchSheet({ content: contentOf({ actor: 'Commercial' }) }) } });
    const map = japaneseMap();
    const { canvas } = await showEditor({ ...map, lanes: map.lanes.map((lane) => (lane.id === 'l1' ? { ...lane, translations: { ja: '営業' } } : lane)) });
    openSheetOf(canvas, 's2');
    expect(await screen.findByTestId('sheet-read-actor')).toHaveTextContent('Suit le nom du couloir');
    expect(screen.queryByRole('button', { name: 'Corriger la traduction : Acteur' })).toBeNull();
  });

  it('the step that produces an input is named in the language shown', async () => {
    const view = frenchSheet({ inputs: [inputOf(documentOf('d1', { name: 'Devis' }), { used: true })], pain_points: [painPointOf('p1')] });
    const producer = view.inputs[0]?.producer;
    if (producer == null) throw new Error('An input of the sample has a producer.');
    fakeApi({ [`GET /api/projects/${PROJECT_ID}`]: project, 'GET /api/steps/s2/sheet': { json: { ...view, inputs: view.inputs.map((input) => ({ ...input, producer: { ...producer, id: 's1' } })) } } });
    const map = japaneseMap();
    const { canvas } = await showEditor({ ...map, steps: map.steps.map((step) => (step.id === 's1' ? { ...step, translations: { ja: '依頼受付' } } : step)) });
    openSheetOf(canvas, 's2');
    expect(within(await screen.findByTestId('input-d1')).getByTitle('依頼受付')).toBeInTheDocument();
  });
});

describe('the outputs of the other steps, on a sheet written in the language shown', () => {
  const available = [{ producer: producerOf('s1', 'VIS-E001', 'Demande reçue'), documents: [
    { document: documentOf('d1', { name: 'Devis' }), used: false, translations: { ja: translationOf('見積書') } }, { document: documentOf('d2', { name: 'Facture' }), used: false, translations: {} },
  ] }];
  const japaneseSheet = () => sheetViewOf({ is_draft: true, language: 'ja', permissions: { fill: true, validate: true, request_clarification: true, assign: true } });

  it('each document and its step in the language shown, or marked', async () => {
    fakeApi({ [`GET /api/projects/${PROJECT_ID}`]: project, 'GET /api/steps/s2/sheet': { json: japaneseSheet() }, 'GET /api/steps/s2/documents/available': { json: available } });
    const map = japaneseMap();
    const { canvas } = await showEditor({ ...map, steps: map.steps.map((step) => (step.id === 's1' ? { ...step, translations: { ja: '依頼受付' } } : step)) });
    openSheetOf(canvas, 's2');
    fireEvent.click(await screen.findByRole('button', { name: 'Autre…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Documents produits par les autres étapes' });
    expect(await within(dialog).findByRole('checkbox', { name: 'Utiliser « 見積書 »' })).toBeInTheDocument();
    expect(within(dialog).getByRole('checkbox', { name: 'Utiliser « Facture »' })).toBeInTheDocument();
    expect(dialog).toHaveTextContent('VIS-E001 · 依頼受付');
    expect(within(dialog).getAllByTestId('origin-mark')).toHaveLength(1);
  });

  it('a reading refused is said in the dialog, never as a map without outputs', async () => {
    fakeApi({ [`GET /api/projects/${PROJECT_ID}`]: project, 'GET /api/steps/s2/sheet': { json: japaneseSheet() }, 'GET /api/steps/s2/documents/available': { refused: 503, code: 'BASE_INDISPONIBLE', message: 'La base ne répond pas.' } });
    const { canvas } = await showEditor(japaneseMap());
    openSheetOf(canvas, 's2');
    fireEvent.click(await screen.findByRole('button', { name: 'Autre…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Documents produits par les autres étapes' });
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('La base ne répond pas.');
    expect(within(dialog).queryByTestId('other-documents-empty')).toBeNull();
  });
});
