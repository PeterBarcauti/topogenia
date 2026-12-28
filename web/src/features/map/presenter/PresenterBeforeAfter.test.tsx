// PresenterBeforeAfter.test.tsx
// End-to-end stage tests for « Before and after » in presentation (lot 8, P2, IV.J) against contrat-api-D.md via `fakeApi` and lot 6's `milestonesApi`/`differences`/`gap`/`useComparison`: lane + step + flow marks without ghosts (B1, B2), single `comparison?indicators=true` call, « Avant : {name} du {date} » title (never « la source »), gap share with U+2212 (M4), no comment editor opened on ephemeral UUIDs even for a facilitator (MR1), root 404 spoken as refusal rather than absent map (MR2), comparison-only refusal spoken (MR3), and unreadable milestone list on opening spoken (m4); the way of a gap said in words, Escape closing the gap card first, the marks said partial on a list cut (neutral audit ERGO-03).

import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schema } from '../../../api/client.ts';
import { i18next, loadLanguage } from '../../../shared/i18n/i18n.ts';
import { memoryComments, memoryVoices, showEditorWith } from '../../../test/editor.tsx';
import { callsTo, fakeApi } from '../../../test/fakeApi.ts';
import { noteOf } from '../../../test/mapNotes.ts';
import { flowOf, laneOf, mapOf, PROJECT_ID, stepOf } from '../../../test/maps.ts';
import { key } from '../../../test/presenterStage.tsx';
import type { MilestonesView, StateComparisonView, StateMapView } from '../../milestones/api/milestonesApi.ts';

const ORIGIN_ID = '0193c6d7-e8f9-7a0b-8c1d-2e3f4a5b6c72';

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  cleanup();
});

function milestonesFixture(offered = true, reason: string | null = null): MilestonesView {
  return {
    milestones: offered ? [{
      id: ORIGIN_ID, name: 'État d’origine', note: null, kind: 'origin',
      created_at: '2026-11-26T14:30:00Z', created_by: 'u1', updated_at: null, updated_by: null, version: 1, content_bytes: 4096,
    }] : [],
    count: offered ? 1 : 0,
    max: 30,
    content_bytes: offered ? 4096 : 0,
    content_bytes_max: 104_857_600,
    before_after: { offered, origin_id: offered ? ORIGIN_ID : null, reason },
  };
}

function stateMapFixture(
  ephemeralPrefix: string,
  side: 'milestone' | 'current',
  extraStep = false,
  withSub = false,
  role: 'facilitator' | 'contributor' | 'reader' = 'contributor',
): StateMapView {
  const l1 = `${ephemeralPrefix}-l1`;
  const s1 = `${ephemeralPrefix}-s1`;
  const s4 = `${ephemeralPrefix}-s4`;
  const s12 = `${ephemeralPrefix}-s12`;
  const view: Schema<'MapView'> = mapOf({
    id: `${ephemeralPrefix}-map`,
    project_id: `${ephemeralPrefix}-ephemeral-project`,
    project_code: 'ACH',
    lanes: [laneOf(l1, 0, { code: 'ACH-C002', name: 'Achats' })],
    steps: [
      stepOf(s1, l1, 0, { code: 'ACH-E001', type: 'start', label: 'Début' }),
      stepOf(s4, l1, 1, { code: 'ACH-E004', label: 'Commander', sub_map_id: withSub ? `${ephemeralPrefix}-sub` : null, sub_map_empty: !withSub }),
      ...(extraStep ? [stepOf(s12, l1, 2, { code: 'ACH-E012', type: 'end', label: 'Valider' })] : []),
    ],
    flows: [
      flowOf(`${ephemeralPrefix}-f1`, s1, s4),
      ...(extraStep ? [flowOf(`${ephemeralPrefix}-f2`, s4, s12)] : []),
    ],
    rights: { structure: false, role },
  });
  return {
    state: {
      state: side,
      milestone: side === 'milestone' ? milestonesFixture().milestones[0] ?? null : null,
      project_code: 'ACH',
      source_language: 'fr',
    },
    map: { parent_step: null },
    view,
    presentation_comments: [{ step_id: s4, text: side === 'milestone' ? 'Commentaire figé avant.' : 'Commentaire après.', language: 'fr', source: 'manual', version: 1 }],
    flow_presentation_comments: [],
  };
}

function comparisonFixture(): StateComparisonView {
  return {
    before: { state: 'milestone', milestone: milestonesFixture().milestones[0] ?? null, project_code: 'ACH', source_language: 'fr' },
    after: { state: 'current', milestone: null, project_code: 'ACH', source_language: 'en' },
    role: 'contributor',
    sheets: 'validated',
    difference: {
      changes: [
        { object: 'lane', nature: 'changed', key: { number: 2, target: null, direction: null, name: null },
          before: { code: 'ACH-C002', target_code: null, step: null, map: { parent_step: null }, rank: null, text: 'Achats' },
          after: { code: 'ACH-C002', target_code: null, step: null, map: { parent_step: null }, rank: null, text: 'Purchasing' }, fields: ['name'] },
        { object: 'step', nature: 'changed', key: { number: 4, target: null, direction: null, name: null },
          before: { code: 'ACH-E004', target_code: null, step: 4, map: { parent_step: null }, rank: null, text: 'Commander' },
          after: { code: 'ACH-E004', target_code: null, step: 4, map: { parent_step: null }, rank: null, text: 'Commander en ligne' }, fields: ['label'] },
        { object: 'step', nature: 'added', key: { number: 12, target: null, direction: null, name: null },
          before: null, after: { code: 'ACH-E012', target_code: null, step: 12, map: { parent_step: null }, rank: null, text: 'Valider' }, fields: [] },
        { object: 'flow', nature: 'added', key: { number: 4, target: 12, direction: null, name: null },
          before: null, after: { code: 'ACH-E004', target_code: 'ACH-E012', step: null, map: { parent_step: null }, rank: null, text: '' }, fields: [] },
        { object: 'map', nature: 'removed', key: { number: 4, target: null, direction: null, name: null },
          before: { code: 'ACH-E004', target_code: null, step: 4, map: { parent_step: null }, rank: null, text: 'Détail' }, after: null, fields: [] },
      ],
      counts: [{ object: 'step', nature: 'added', count: 1 }],
      truncated: false,
      texts_not_compared: 3,
      before_language: 'fr',
      after_language: 'en',
      is_empty: false,
    },
    indicators: [
      { indicator: 'lead_hours', before: 20, after: 10, gain: -10, gain_share: -0.5, better: true },
      { indicator: 'other_wait_hours', before: 6, after: 6, gain: 0, gain_share: 0, better: null },
      { indicator: 'rolled_complete_accurate', before: null, after: 0.8, gain: null, gain_share: null, better: null },
      { indicator: 'open_pain_points', before: 0, after: 2, gain: 2, gain_share: null, better: false },
      { indicator: 'media_breaks', before: null, after: null, gain: null, gain_share: null, better: null },
    ],
  };
}

describe('Before and after in presentation (lot 8, P2, IV.J, contrat-api-D.md)', () => {
  it('presents Before then After with lane/step/flow marks, U+2212 gap share, live project voices, and absent sub-maps', async () => {
    const comments = memoryComments();
    const voices = memoryVoices();
    const sent = fakeApi({
      [`GET /api/projects/${PROJECT_ID}/milestones`]: { json: milestonesFixture(true) },
      [`GET /api/projects/${PROJECT_ID}/comparison`]: { json: comparisonFixture() },
      [`GET /api/projects/${PROJECT_ID}/comparison/map`]: [
        { json: stateMapFixture('eph1', 'milestone', false, true, 'facilitator') },
        { json: stateMapFixture('eph2', 'current', true, true, 'facilitator') },
      ],
    });
    const live = mapOf({ rights: { structure: true, role: 'facilitator' }, steps: [stepOf('s1', 'l1', 0)], lanes: [laneOf('l1', 0)] });
    await showEditorWith({ comments: comments.source, voices: voices.source }, live);
    key('F5');
    const button = await screen.findByTestId('presenter-before-after');
    act(() => {
      button.click();
    });
    const title = await screen.findByTestId('presenter-before-after-title');
    expect(title.textContent).toContain('Avant : État d’origine du');
    expect(title.textContent).not.toContain('source');
    expect(await screen.findByTestId('presenter-before-after-contributor')).toBeInTheDocument();
    expect(screen.getByTestId('presenter-before-after-languages')).toHaveTextContent('3');
    expect(comments.reads).toEqual([live.id]);
    expect(voices.reads.every((id) => id === PROJECT_ID)).toBe(true);

    // B1 & B2: renamed lane `lane:eph1-l1` (`.lane-body`) and kept step `eph1-s4` (whose sub-map was removed) are both marked `is-diff-changed`.
    await waitFor(() => {
      const beforeCanvas = screen.getByTestId('presenter-canvas');
      const beforeLane = beforeCanvas.querySelector('.react-flow__node[data-id="lane:eph1-l1"]');
      const beforeStep4 = beforeCanvas.querySelector('.react-flow__node[data-id="eph1-s4"]');
      expect(beforeLane?.className).toContain('is-diff-changed');
      expect(beforeLane?.querySelector('.lane-body')).not.toBeNull();
      expect(beforeStep4?.className).toContain('is-diff-changed');
    });

    // MR1: even for a facilitator on a step scene, no comment button or editor opens in « Before and after ».
    key('ArrowRight');
    expect(screen.queryByTestId('presenter-comment')).toBeNull();
    key('t');
    expect(screen.queryByTestId('presenter-comment-editor')).toBeNull();
    expect(comments.writes).toEqual([]);

    act(() => {
      screen.getByTestId('presenter-side-after').click();
    });
    await waitFor(() => {
      expect(screen.getByTestId('presenter-before-after-title')).toHaveTextContent('Après : état actuel');
      const canvas = screen.getByTestId('presenter-canvas');
      expect(canvas.querySelector('.react-flow__node[data-id="lane:eph2-l1"]')?.className).toContain('is-diff-changed');
      expect(canvas.querySelector('.react-flow__node[data-id="eph2-s12"]')?.className).toContain('is-diff-added');
      expect(canvas.querySelector('.react-flow__node[data-id="eph2-s4"]')?.className).toContain('is-diff-changed');
      expect(canvas.querySelector('.react-flow__edge[data-id="eph2-f2"]')?.getAttribute('class')).toContain('is-diff-added');
    });
    expect(callsTo(sent, 'GET', `/api/projects/${PROJECT_ID}/comparison`).length).toBe(1);
    const afterCanvas = screen.getByTestId('presenter-canvas');

    act(() => {
      screen.getByTestId('presenter-before-after-gap').click();
    });
    const gap = screen.getByTestId('presenter-before-after-indicators');
    expect(within(gap).getByTestId('presenter-gap-lead_hours')).toHaveTextContent('−50');
    expect(within(gap).getByTestId('presenter-gap-lead_hours')).toHaveTextContent('par rapport à l’avant');
    expect(within(gap).getByTestId('presenter-gap-other_wait_hours')).toHaveTextContent('inchangé');
    expect(within(gap).getByTestId('presenter-gap-rolled_complete_accurate')).toHaveTextContent('non comparable');
    expect(within(gap).getByTestId('presenter-gap-open_pain_points')).toHaveTextContent('+2');
    expect(within(gap).getByTestId('presenter-gap-media_breaks')).toHaveTextContent('inconnu');

    const mapCallsBeforeDive = callsTo(sent, 'GET', `/api/projects/${PROJECT_ID}/comparison/map`).length;
    fireEvent.doubleClick(afterCanvas.querySelector('.react-flow__node[data-id="eph2-s4"]') as HTMLElement);
    expect(await screen.findByTestId('presenter-before-after-absent')).toHaveTextContent('Cette carte n’existe pas de ce côté.');
    expect(callsTo(sent, 'GET', `/api/projects/${PROJECT_ID}/comparison/map`).length).toBe(mapCallsBeforeDive);
  });
});

/** The state of a map with a note of the workshop on it. */
const annotated = (state: StateMapView): StateMapView => ({ ...state, view: { ...state.view, notes: [noteOf('n2', { text: 'Note du côté montré' })] } });

/** « Before and after » opened on the side After, the comparison given; its gap card opened by its button when asked. */
async function openAfterSide(comparison: StateComparisonView, gap: boolean, shown?: string) {
  fakeApi({
    [`GET /api/projects/${PROJECT_ID}/milestones`]: { json: milestonesFixture(true) },
    [`GET /api/projects/${PROJECT_ID}/comparison`]: { json: comparison },
    [`GET /api/projects/${PROJECT_ID}/comparison/map`]: [
      { json: stateMapFixture('eph1', 'milestone', false, false, 'facilitator') },
      { json: annotated(stateMapFixture('eph2', 'current', true, false, 'facilitator')) },
    ],
  });
  const live = mapOf({ rights: { structure: true, role: 'facilitator' }, steps: [stepOf('s1', 'l1', 0)], lanes: [laneOf('l1', 0)], notes: [noteOf('n1', { text: 'Atelier du 20 décembre' })] });
  const { editor } = await showEditorWith({ comments: memoryComments().source, voices: memoryVoices().source }, live);
  if (shown !== undefined) act(() => { editor.store.getState().show({ language: shown, origin: 'fr', locked: false }); });
  key('F5');
  const button = await screen.findByTestId('presenter-before-after');
  act(() => {
    button.click();
  });
  await screen.findByTestId('presenter-before-after-title');
  act(() => {
    screen.getByTestId('presenter-side-after').click();
  });
  await waitFor(() => {
    expect(screen.getByTestId('presenter-before-after-title')).toHaveTextContent('Après : état actuel');
  });
  if (gap) {
    act(() => {
      screen.getByTestId('presenter-before-after-gap').click();
    });
  }
}

describe('the way of a gap said in words, and the list cut said with its marks (neutral audit ERGO-03)', () => {
  it('each gain qualified says better or worse in its title and its text, the colour never alone; one unchanged says nothing more', async () => {
    await openAfterSide(comparisonFixture(), true);
    const gap = screen.getByTestId('presenter-before-after-indicators');
    const gain = (code: string) => within(within(gap).getByTestId(`presenter-gap-${code}`)).getAllByRole('cell')[2];
    expect([gain('lead_hours')?.getAttribute('title'), gain('lead_hours')?.className]).toEqual(['mieux', 'is-better']);
    expect(gain('lead_hours')).toHaveTextContent(/, mieux$/);
    expect([gain('open_pain_points')?.getAttribute('title'), gain('open_pain_points')?.className]).toEqual(['moins bien', 'is-worse']);
    expect(gain('open_pain_points')).toHaveTextContent(/, moins bien$/);
    expect([gain('other_wait_hours')?.getAttribute('title'), gain('other_wait_hours')?.textContent]).toEqual([null, 'inchangé']);
  });

  it('draws no note of the workshop on either side, and those of the map again once left (C5-01)', async () => {
    await openAfterSide(comparisonFixture(), false);
    expect(screen.getByTestId('presenter').querySelector('.export-notes')).toBeNull();
    act(() => { screen.getByTestId('presenter-side-before').click(); });
    expect(screen.getByTestId('presenter').querySelector('.export-notes')).toBeNull();
    key('Escape');
    await waitFor(() => { expect(screen.getByTestId('presenter').querySelector('.export-notes')).toHaveTextContent('Atelier du 20 décembre'); });
  });

  it('a first Escape closes the gap card, a second leaves « Before and after »', async () => {
    await openAfterSide(comparisonFixture(), true);
    expect(screen.getByTestId('presenter-before-after-indicators')).toBeInTheDocument();
    key('Escape');
    expect(screen.queryByTestId('presenter-before-after-indicators')).toBeNull();
    expect(screen.getByTestId('presenter-before-after-banner')).toBeInTheDocument();
    key('Escape');
    expect(screen.queryByTestId('presenter-before-after-banner')).toBeNull();
    expect(screen.getByTestId('presenter')).toBeInTheDocument();
  });

  it('a comparison cut says that the marks on the maps are partial', async () => {
    const cut = comparisonFixture();
    await openAfterSide({ ...cut, difference: { ...cut.difference, truncated: true } }, false);
    expect(screen.getByTestId('presenter-before-after-truncated')).toHaveTextContent(
      'Liste coupée à 2 000 différences. Les comptes restent complets. Les marques des cartes sont donc partielles : un élément sans marque a pu changer.');
  });
});

describe('the way of a gap and the list cut, in Japanese (task 2.22)', () => {
  it('the way of a gap follows its figure after the ideographic comma, the sentences of the list cut without a space', async () => {
    const cut = comparisonFixture();
    await loadLanguage('ja');
    // The map shown in Japanese too: the rows are in the language of the map, the list cut in the one of the interface.
    await openAfterSide({ ...cut, difference: { ...cut.difference, truncated: true } }, true, 'ja');
    await act(async () => { await i18next.changeLanguage('ja'); });
    const gap = screen.getByTestId('presenter-before-after-indicators');
    const gain = (code: string) => within(within(gap).getByTestId(`presenter-gap-${code}`)).getAllByRole('cell')[2];
    expect(gain('lead_hours')).toHaveTextContent(/、改善$/);
    expect(gain('open_pain_points')).toHaveTextContent(/、悪化$/);
    expect(screen.getByTestId('presenter-before-after-truncated').textContent).toBe(
      '一覧は 2,000 件の差分で切れています。件数は完全なままです。そのため、マップ上の印は一部だけです。印のない要素も変更されている可能性があります。');
  });
});

describe('the gap card of a map shown in Japanese, the interface in French (decision 158, point 8)', () => {
  it('writes every word of a row in the language shown, its headers and its title in the language of the interface', async () => {
    await loadLanguage('ja');
    await openAfterSide(comparisonFixture(), true, 'ja');
    const gap = screen.getByTestId('presenter-before-after-indicators');
    const row = (code: string) => within(gap).getByTestId(`presenter-gap-${code}`);
    const gain = (code: string) => within(row(code)).getAllByRole('cell')[2];
    await waitFor(() => { expect(gain('lead_hours')).toHaveTextContent(/、改善$/); });
    expect([gain('lead_hours')?.getAttribute('title'), gain('open_pain_points')?.getAttribute('title')]).toEqual(['改善', '悪化']);
    expect(gain('other_wait_hours')?.textContent).toBe('変化なし');
    expect([...gap.querySelectorAll('tbody tr')].filter((line) => /[à-ÿ]|inconnu|mieux|moins/u.test(line.textContent))).toEqual([]);
    expect(gap.querySelector('tbody')).toHaveAttribute('lang', 'ja');
    expect(within(gap).getAllByRole('columnheader').map((header) => header.textContent)).toEqual(
      ['snapshots.indicator', 'comparison.before', 'comparison.after', 'snapshots.gain'].map((name) => i18next.getFixedT('fr')(name)));
  });
});

describe('Before and after refusals and unreadable milestone errors (MR2, MR3, m4)', () => {
  it('announces an unreadable milestone list on opening (m4) and explains a pre-3.5 target state without origin', async () => {
    const baseMap = mapOf({ steps: [stepOf('s1', 'l1', 0)], lanes: [laneOf('l1', 0)] });
    fakeApi({
      [`GET /api/projects/${PROJECT_ID}/milestones`]: { refused: 409, code: 'JALON_ILLISIBLE', message: 'Liste des jalons illisible.' },
    });
    await showEditorWith({ comments: memoryComments().source }, baseMap);
    key('F5');
    expect(await within(screen.getByTestId('presenter')).findByRole('alert')).toHaveTextContent('Liste des jalons illisible.');
    expect(screen.queryByTestId('presenter-before-after')).toBeNull();
    cleanup();

    vi.unstubAllGlobals();
    fakeApi({
      [`GET /api/projects/${PROJECT_ID}/milestones`]: { json: milestonesFixture(false, 'target_without_origin') },
    });
    await showEditorWith({ comments: memoryComments().source }, baseMap);
    key('F5');
    const unavailableBtn = await screen.findByTestId('presenter-before-after');
    act(() => {
      unavailableBtn.click();
    });
    expect(within(screen.getByTestId('presenter')).getByRole('alert')).toHaveTextContent('créé avant la version 3.5');
  });

  it('announces a comparison-only refusal (MR3) and treats a root-map 404 as a refusal rather than an absent map (MR2)', async () => {
    const baseMap = mapOf({ steps: [stepOf('s1', 'l1', 0)], lanes: [laneOf('l1', 0)] });
    // MR3: `comparison` alone is refused while `comparison/map` succeeds.
    fakeApi({
      [`GET /api/projects/${PROJECT_ID}/milestones`]: { json: milestonesFixture(true) },
      [`GET /api/projects/${PROJECT_ID}/comparison`]: { refused: 409, code: 'JALON_ILLISIBLE', message: 'Comparaison refusée seule.' },
      [`GET /api/projects/${PROJECT_ID}/comparison/map`]: { json: stateMapFixture('eph-ok', 'milestone') },
    });
    await showEditorWith({ comments: memoryComments().source }, baseMap);
    key('F5');
    const firstBtn = await screen.findByTestId('presenter-before-after');
    act(() => {
      firstBtn.click();
    });
    expect(await within(screen.getByTestId('presenter')).findByRole('alert')).toHaveTextContent('Comparaison refusée seule.');
    expect(screen.queryByTestId('presenter-before-after-banner')).toBeNull();
    cleanup();

    // MR2: `comparison` succeeds while the root `comparison/map` returns 404 -> spoken refusal, never `absentMap`.
    vi.unstubAllGlobals();
    fakeApi({
      [`GET /api/projects/${PROJECT_ID}/milestones`]: { json: milestonesFixture(true) },
      [`GET /api/projects/${PROJECT_ID}/comparison`]: { json: comparisonFixture() },
      [`GET /api/projects/${PROJECT_ID}/comparison/map`]: { refused: 404, code: 'INTROUVABLE', message: 'Carte racine introuvable.' },
    });
    await showEditorWith({ comments: memoryComments().source }, baseMap);
    key('F5');
    const secondBtn = await screen.findByTestId('presenter-before-after');
    act(() => {
      secondBtn.click();
    });
    expect(await within(screen.getByTestId('presenter')).findByRole('alert')).toHaveTextContent('Carte racine introuvable.');
    expect(screen.queryByTestId('presenter-before-after-absent')).toBeNull();
    expect(screen.queryByTestId('presenter-before-after-banner')).toBeNull();
    expect(screen.getByTestId('presenter')).toBeInTheDocument();
  });
});

function setPlayer(
  editor: Awaited<ReturnType<typeof showEditorWith>>['editor'],
  patch: Partial<{ scene: number; elapsed: number; playing: boolean }>,
): void {
  act(() => {
    const current = editor.presenter.getState().player;
    editor.presenter.setState({ player: { ...current, ...patch } });
  });
}

async function openBeforeStage() {
  const live = mapOf({ rights: { structure: true, role: 'facilitator' }, steps: [stepOf('s1', 'l1', 0)], lanes: [laneOf('l1', 0)] });
  const { editor } = await showEditorWith({ comments: memoryComments().source, voices: memoryVoices().source }, live);
  key('F5');
  const button = await screen.findByTestId('presenter-before-after');
  act(() => {
    button.click();
  });
  await waitFor(() => {
    expect(screen.getByTestId('presenter-canvas').querySelector('.react-flow__node[data-id="eph1-s4"]')).not.toBeNull();
  });
  return editor;
}

describe('Automatic transition from Before to After at the end of root playback (m6)', () => {
  it('stays on Before when playback pauses mid-tour (M6-1) or finishes on a detailed sub-map (M6-2)', async () => {
    const sent = fakeApi({
      [`GET /api/projects/${PROJECT_ID}/milestones`]: { json: milestonesFixture(true) },
      [`GET /api/projects/${PROJECT_ID}/comparison`]: { json: comparisonFixture() },
      [`GET /api/projects/${PROJECT_ID}/comparison/map`]: [
        { json: stateMapFixture('eph1', 'milestone', false, true, 'facilitator') },
        { json: { ...stateMapFixture('eph1-sub', 'milestone', false, false, 'facilitator'), map: { parent_step: 4 } } },
      ],
    });
    const editor = await openBeforeStage();

    // M6-1: pausing during playback before the end of the closing scene keeps « Before ».
    setPlayer(editor, { scene: 1, elapsed: 0, playing: true });
    setPlayer(editor, { scene: 1, elapsed: 200, playing: false });
    expect(screen.getByTestId('presenter-before-after-title')).toHaveTextContent('Avant : État d’origine');
    expect(callsTo(sent, 'GET', `/api/projects/${PROJECT_ID}/comparison/map`).length).toBe(1);

    // M6-2: finishing the closing scene while playing a detailed sub-map of « Before » (`parentSteps` non-empty) keeps « Before ».
    fireEvent.doubleClick(screen.getByTestId('presenter-canvas').querySelector('.react-flow__node[data-id="eph1-s4"]') as HTMLElement);
    await waitFor(() => {
      expect(screen.getByTestId('presenter-canvas').querySelector('.react-flow__node[data-id="eph1-sub-s4"]')).not.toBeNull();
    });
    key('End');
    const subLastScene = editor.presenter.getState().player.scene;
    setPlayer(editor, { scene: subLastScene, elapsed: 0, playing: true });
    setPlayer(editor, { scene: subLastScene, elapsed: 60_000, playing: false });
    expect(screen.getByTestId('presenter-before-after-title')).toHaveTextContent('Avant : État d’origine');
    expect(callsTo(sent, 'GET', `/api/projects/${PROJECT_ID}/comparison/map`).length).toBe(2);
  });

  it('switches from Before to After with playback resumed when root playback finishes its closing scene (m6)', async () => {
    fakeApi({
      [`GET /api/projects/${PROJECT_ID}/milestones`]: { json: milestonesFixture(true) },
      [`GET /api/projects/${PROJECT_ID}/comparison`]: { json: comparisonFixture() },
      [`GET /api/projects/${PROJECT_ID}/comparison/map`]: [
        { json: stateMapFixture('eph1', 'milestone', false, false, 'facilitator') },
        { json: stateMapFixture('eph2', 'current', true, false, 'facilitator') },
      ],
    });
    const editor = await openBeforeStage();

    key('End');
    const lastScene = editor.presenter.getState().player.scene;
    setPlayer(editor, { scene: lastScene, elapsed: 60_000, playing: false });
    expect(screen.getByTestId('presenter-before-after-title')).toHaveTextContent('Avant : État d’origine');

    setPlayer(editor, { scene: lastScene, elapsed: 0, playing: true });
    setPlayer(editor, { scene: lastScene, elapsed: 60_000, playing: false });
    await waitFor(() => {
      expect(screen.getByTestId('presenter-before-after-title')).toHaveTextContent('Après : état actuel');
      expect(screen.getByTestId('presenter-canvas').querySelector('.react-flow__node[data-id="eph2-s12"]')).not.toBeNull();
    });
    expect([editor.presenter.getState().player.scene, editor.presenter.getState().player.playing]).toEqual([0, true]);
    act(() => {
      editor.presenter.getState().stop();
    });
  });
});
