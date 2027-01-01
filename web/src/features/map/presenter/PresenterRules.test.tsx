// PresenterRules.test.tsx
// Integration and contract tests for cited rules on the presentation stage (lot 8, P-regles2, contrat-api-A.md, 4.01 to 4.03) via `fakeApi` and `rulesApi`: presentation-language query, case-distinct rule pills, reuse of `RuleDefinition` (`RuleAddress`) for plain-text pre-wrap rendering with `lang` (`und` omitted) and raw LTR HTTPS address opened only on second gesture, Escape folding with focus restoration while keeping story keys alive, hiding the live rule set on « Before » (MQ3) and matching « After » steps by code.

import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schema } from '../../../api/client.ts';
import { i18next, loadLanguage } from '../../../shared/i18n/i18n.ts';
import { formatDay } from '../../../shared/i18n/formatDate.ts';
import { memoryComments, memoryVoices, showEditorWith } from '../../../test/editor.tsx';
import { callsTo, fakeApi } from '../../../test/fakeApi.ts';
import { flowOf, laneOf, mapOf, PROJECT_ID, sampleMap, stepOf } from '../../../test/maps.ts';
import { key } from '../../../test/presenterStage.tsx';
import { imageOf } from '../../../test/workshopNotes.ts';
import type { MilestonesView, StateComparisonView, StateMapView } from '../../milestones/api/milestonesApi.ts';
import type { RulesView } from '../../rules/model/rulesTypes.ts';
import type { LinkedImage } from '../documents/imageApi.ts';
import { citedRulesForStep } from './presenterRules.ts';

const ORIGIN_ID = '0193c6d7-e8f9-7a0b-8c1d-2e3f4a5b6c72';

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  cleanup();
});

function sampleRulesView(stepOneId: string, stepOneCode: string, language = 'fr'): RulesView {
  return {
    project_version: 12,
    language,
    rule_set: {
      loaded_at: '2026-11-28T09:15:00Z',
      source_name: 'regles-prets.json',
      generated_at: '2026-11-24T10:00:00+02:00',
      default_language: 'fr',
      count: 2,
    },
    rules: [
      {
        id: 'PRET-001',
        status: 'approved',
        title: { language: 'fr', text: 'Prêt d’une œuvre' },
        text: { language: 'fr', text: '  Ligne 1 avec <b>balise brute</b>\n\tLigne 2 indentée  ' },
        example: { language: 'en', text: 'One report before, one after.' },
        source_version: 2,
        approved_by: 'Conservation',
        approved_on: '2026-11-25',
        updated_on: null,
        url: 'https://localhost/xn--h-9ga/PRET%2F001?x=1&y=2',
        steps: [{ step_id: stepOneId, map_id: 'm1', code: stepOneCode, label: 'Étape 1' }],
      },
      {
        id: 'pret-001',
        status: 'retired',
        title: { language: 'und', text: 'Ancien prêt distinct par la casse' },
        text: { language: 'und', text: 'Texte sans langue connue.' },
        example: null,
        source_version: null,
        approved_by: null,
        approved_on: null,
        updated_on: '2026-11-20',
        url: 'http://localhost/non-https',
        steps: [{ step_id: stepOneId, map_id: 'm1', code: stepOneCode, label: 'Étape 1' }],
      },
    ],
    unknown: [
      {
        id: 'ASSUR-7',
        steps: [{ step_id: stepOneId, map_id: 'm1', code: stepOneCode, label: 'Étape 1' }],
      },
    ],
    retired_still_cited: ['pret-001'],
  };
}

function sideMapForRules(prefix: string, side: 'milestone' | 'current'): StateMapView {
  const l1 = `${prefix}-l1`;
  const s1 = `${prefix}-s1`;
  const s4 = `${prefix}-s4`;
  const view: Schema<'MapView'> = mapOf({
    id: `${prefix}-map`,
    project_id: `${prefix}-ephemeral`,
    project_code: 'ACH',
    lanes: [laneOf(l1, 0, { code: 'ACH-C001', name: 'Prêts' })],
    steps: [
      stepOf(s1, l1, 0, { code: 'ACH-E001', type: 'start', label: 'Début' }),
      stepOf(s4, l1, 1, { code: 'ACH-E004', label: 'Instruire' }),
    ],
    flows: [flowOf(`${prefix}-f1`, s1, s4)],
    rights: { structure: false, role: 'facilitator' },
  });
  const milestones: MilestonesView['milestones'] = [{
    id: ORIGIN_ID, name: 'Origine', note: null, kind: 'origin',
    created_at: '2026-11-26T14:30:00Z', created_by: 'u1', updated_at: null, updated_by: null, version: 1, content_bytes: 2048,
  }];
  return {
    state: { state: side, milestone: side === 'milestone' ? milestones[0] ?? null : null, project_code: 'ACH', source_language: 'fr' },
    map: { parent_step: null },
    view,
    presentation_comments: [],
    flow_presentation_comments: [],
  };
}

describe('the rules cited under the document of the step (3.7, lot A, relecture A.10, M1)', () => {
  it('are taken out of the walk of Tab and of the pointer while the document covers them, and given back when it closes', async () => {
    const firstTask = sampleMap().steps.find((step) => step.type === 'task');
    if (firstTask === undefined) throw new Error('Expected a task in sampleMap');
    const images: LinkedImage[] = [{ ...imageOf('a1', { name: 'Bon.png' }), has_thumbnail: false, step_id: firstTask.id }];
    const map = sampleMap({ attachments: images });
    fakeApi({ [`GET /api/projects/${PROJECT_ID}/rules`]: { json: sampleRulesView(firstTask.id, firstTask.code, 'fr') }, 'GET /api/attachments/a1/content': { blob: new Blob(['whole'], { type: 'image/png' }) } });
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:fake/1', revokeObjectURL: () => undefined }));
    const { editor } = await showEditorWith({ comments: memoryComments().source, voices: memoryVoices().source }, map);
    act(() => { editor.presenter.getState().start(firstTask.id); });
    key('Space');
    key('ArrowRight');
    await screen.findByTestId('presenter-rule-pill-PRET-001');
    const rules = screen.getByTestId('presenter-rules');
    expect(rules.hasAttribute('inert')).toBe(false);
    key('i');
    expect([screen.queryByTestId('presenter-document') === null, rules.hasAttribute('inert')]).toEqual([false, true]);
    key('i');
    expect([screen.queryByTestId('presenter-document'), rules.hasAttribute('inert')]).toEqual([null, false]);
  });
});

describe('PresenterRules stage pills, RuleDefinition reuse, and Escape folding', () => {
  it('queries rules via rulesApi in the presentation language, keeps case-distinct pills, unfolds RuleDefinition, and folds on Escape', async () => {
    const map = sampleMap();
    const firstTask = map.steps.find((step) => step.type === 'task');
    if (firstTask === undefined) throw new Error('Expected a task in sampleMap');
    const comments = memoryComments();
    const voices = memoryVoices();
    const sent = fakeApi({
      [`GET /api/projects/${PROJECT_ID}/rules`]: { json: sampleRulesView(firstTask.id, firstTask.code, 'fr') },
    });
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
    const { editor } = await showEditorWith({ comments: comments.source, voices: voices.source }, map);
    act(() => {
      editor.presenter.getState().start(firstTask.id);
    });
    key('Space');
    key('ArrowRight');

    const pillUpper = await screen.findByTestId('presenter-rule-pill-PRET-001');
    const pillLower = screen.getByTestId('presenter-rule-pill-pret-001');
    const rulesCalls = callsTo(sent, 'GET', `/api/projects/${PROJECT_ID}/rules`);
    expect(rulesCalls).toHaveLength(1);
    expect(rulesCalls[0]?.query.get('language')).toBe('fr');
    expect(pillUpper).toHaveAttribute('aria-label', expect.stringContaining('PRET-001'));
    expect(screen.getByTestId('presenter-rule-pill-ASSUR-7')).toHaveTextContent('ASSUR-7');
    expect(screen.queryByTestId('presenter-rule-definition')).toBeNull();
    expect(openSpy).not.toHaveBeenCalled();

    fireEvent.click(pillUpper);
    const body = await screen.findByTestId('rule-text');
    expect(body.textContent).toBe('  Ligne 1 avec <b>balise brute</b>\n\tLigne 2 indentée  ');
    expect(body.querySelector('b')).toBeNull();
    expect(body).toHaveAttribute('lang', 'fr');
    expect(screen.getByTestId('rule-example')).toHaveAttribute('lang', 'en');
    const address = screen.getByTestId('rule-address');
    expect([address.tagName, address.getAttribute('dir')]).toEqual(['BDI', 'ltr']);
    const link = screen.getByTestId('rule-address-link');
    expect(link).toHaveAttribute('href', 'https://localhost/xn--h-9ga/PRET%2F001?x=1&y=2');
    expect([link.getAttribute('target'), link.getAttribute('rel')]).toEqual(['_blank', 'noopener noreferrer']);
    expect(openSpy).not.toHaveBeenCalled();

    fireEvent.click(pillLower);
    expect(screen.getByTestId('rule-title')).not.toHaveAttribute('lang');
    expect(screen.getByTestId('rule-text')).not.toHaveAttribute('lang');
    expect(screen.queryByTestId('rule-example')).toBeNull();
    expect(screen.queryByTestId('rule-address-link')).toBeNull();
    expect(screen.getByTestId('rule-address').textContent).toBe('http://localhost/non-https');

    key('Escape');
    await waitFor(() => {
      expect(screen.queryByTestId('presenter-rule-definition')).toBeNull();
    });
    expect(editor.presenter.getState().active).toBe(true);
    expect(document.activeElement).toBe(pillLower);
  });
});

describe('PresenterRules Before/After side filtering (MQ3) and unknown rule popover', () => {
  it('hides the live rule set on « Before » and shows it matched by step code on « After »', async () => {
    const milestones: MilestonesView = {
      milestones: [{
        id: ORIGIN_ID, name: 'Origine', note: null, kind: 'origin',
        created_at: '2026-11-26T14:30:00Z', created_by: 'u1', updated_at: null, updated_by: null, version: 1, content_bytes: 2048,
      }],
      count: 1, max: 30, content_bytes: 2048, content_bytes_max: 104_857_600,
      before_after: { offered: true, origin_id: ORIGIN_ID, reason: null },
    };
    const comparison: StateComparisonView = {
      before: { state: 'milestone', milestone: milestones.milestones[0] ?? null, project_code: 'ACH', source_language: 'fr' },
      after: { state: 'current', milestone: null, project_code: 'ACH', source_language: 'fr' },
      role: 'facilitator',
      sheets: 'drafts',
      difference: { changes: [], counts: [], truncated: false, texts_not_compared: 0, before_language: 'fr', after_language: 'fr', is_empty: true },
      indicators: [],
    };
    fakeApi({
      [`GET /api/projects/${PROJECT_ID}/milestones`]: { json: milestones },
      [`GET /api/projects/${PROJECT_ID}/comparison`]: { json: comparison },
      [`GET /api/projects/${PROJECT_ID}/comparison/map`]: [
        { json: sideMapForRules('bef', 'milestone') },
        { json: sideMapForRules('aft', 'current') },
      ],
      [`GET /api/projects/${PROJECT_ID}/rules`]: { json: sampleRulesView('live-step-uuid', 'ACH-E004', 'fr') },
    });
    const live = mapOf({ steps: [stepOf('s1', 'l1', 0, { code: 'ACH-E004' })], lanes: [laneOf('l1', 0)] });
    await showEditorWith({ comments: memoryComments().source, voices: memoryVoices().source }, live);
    key('F5');
    const baBtn = await screen.findByTestId('presenter-before-after');
    act(() => {
      baBtn.click();
    });
    await waitFor(() => {
      expect(screen.getByTestId('presenter-canvas').querySelector('.react-flow__node[data-id="bef-s4"]')).not.toBeNull();
    });
    // Step onto `bef-s4` (`ACH-E004`) on « Before »: live rules must NOT be shown on a past milestone (MQ3).
    fireEvent.click(screen.getByTestId('presenter-chapter-1'));
    expect(screen.getByTestId('presenter-chapter-1')).toHaveAttribute('aria-current', 'step');
    expect(screen.queryByTestId('presenter-rules')).toBeNull();

    // Switch to « After » and step onto `aft-s4` (`ACH-E004` with ephemeral UUID): rules appear matched by `step.code`.
    act(() => {
      screen.getByTestId('presenter-side-after').click();
    });
    await waitFor(() => {
      expect(screen.getByTestId('presenter-before-after-title')).toHaveTextContent('Après : état actuel');
      expect(screen.getByTestId('presenter-canvas').querySelector('.react-flow__node[data-id="aft-s4"]')).not.toBeNull();
    });
    fireEvent.click(screen.getByTestId('presenter-chapter-1'));
    const pillUnknown = await screen.findByTestId('presenter-rule-pill-ASSUR-7');
    expect(screen.getByTestId('presenter-rule-pill-PRET-001')).toBeInTheDocument();
    fireEvent.click(pillUnknown);
    expect(await screen.findByTestId('presenter-rule-definition')).toHaveTextContent('ASSUR-7');
    fireEvent.click(screen.getByTestId('presenter-rule-close'));
    expect(screen.queryByTestId('presenter-rule-definition')).toBeNull();
    expect(document.activeElement).toBe(pillUnknown);

    const view = sampleRulesView('live-step-uuid', 'PRJ-E004');
    expect(citedRulesForStep(view, { id: 'ephemeral-uuid', code: 'PRJ-E004' }, false)).toEqual([]);
    expect(citedRulesForStep(view, { id: 'ephemeral-uuid', code: 'PRJ-E004' }, true).map((r) => r.id)).toEqual(['PRET-001', 'pret-001', 'ASSUR-7']);
  });
});

describe('PresenterRules in the language the map is shown in', () => {
  it('unfolds a rule in the language the map is shown in, the interface staying in French: its state, its facts, its example', async () => {
    await loadLanguage('ja');
    const map = sampleMap();
    const firstTask = map.steps.find((step) => step.type === 'task');
    if (firstTask === undefined) throw new Error('Expected a task in sampleMap');
    fakeApi({ [`GET /api/projects/${PROJECT_ID}/rules`]: { json: sampleRulesView(firstTask.id, firstTask.code, 'ja') } });
    const { editor } = await showEditorWith({ comments: memoryComments().source, voices: memoryVoices().source }, map);
    act(() => { editor.store.getState().show({ language: 'ja', origin: 'fr', locked: false }); });
    act(() => { editor.presenter.getState().start(firstTask.id); });
    key('Space');
    key('ArrowRight');
    fireEvent.click(await screen.findByTestId('presenter-rule-pill-PRET-001'));
    const ja = i18next.getFixedT('ja');
    const card = await screen.findByTestId('presenter-rule-definition');
    await waitFor(() => { expect(screen.getByTestId('rule-status')).toHaveTextContent(ja('rules.status.approved')); });
    const words = ['rules.example', 'rules.address'].map((name) => ja(name));
    for (const word of [...words, ja('rules.version', { version: 2 }), formatDay('2026-11-25', 'ja')]) expect(card).toHaveTextContent(word);
    expect(card).not.toHaveTextContent(i18next.getFixedT('fr')('rules.status.approved'));
  });
});
