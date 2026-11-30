// milestones.ts
// Fakes of the contract of the milestones and of the comparison of two states (contract D): the list of 2.1, the comparisons of 3.1 and 3.2, an empty difference, and the map of a side whose identifiers are new at every call.

import type { Schema } from '../api/client.ts';
import type {
  MapRef, MilestoneView, MilestonesView, StateChange, StateComparisonView, StateDifference, StateMapView, StateSideView,
} from '../features/milestones/api/milestonesApi.ts';
import { fakeApi, type FakeReply, type FakeRoutes, type SentCall } from './fakeApi.ts';
import { flowOf, laneOf, mapOf, stepOf } from './maps.ts';

/** The project ACH of the examples of the contract. */
export const ACH_PROJECT_ID = 'b3f1c2a4-5d6e-7f80-9a1b-2c3d4e5f6071';
/** The milestone « Avant l'atelier » (2.1, first line). */
export const BEFORE_WORKSHOP_ID = '0193a1b2-c3d4-7e5f-8a6b-1c2d3e4f5a60';
/** The milestone « Après l'atelier » (2.1, second line). */
export const AFTER_WORKSHOP_ID = '0193b4c5-d6e7-7f80-9a1b-2c3d4e5f6a71';
/** The origin of a target state made in 3.5 (2.1). */
export const ORIGIN_ID = '0193c6d7-e8f9-7a0b-8c1d-2e3f4a5b6c72';
/** The two members who set and renamed the milestones of the examples. */
export const AUTHOR_ID = '0193a000-0000-7000-8000-000000000001';
export const RENAMER_ID = '0193a000-0000-7000-8000-000000000002';

export const BEFORE_WORKSHOP: MilestoneView = {
  id: BEFORE_WORKSHOP_ID, name: 'Avant l’atelier', note: 'État du processus avant l’atelier d’amélioration.', kind: 'milestone',
  created_at: '2026-11-26T14:30:00Z', created_by: AUTHOR_ID, updated_at: '2026-11-27T08:15:00Z', updated_by: RENAMER_ID, version: 2,
  content_bytes: 311872,
};

export const AFTER_WORKSHOP: MilestoneView = {
  id: AFTER_WORKSHOP_ID, name: 'Après l’atelier', note: null, kind: 'milestone', created_at: '2026-11-28T10:00:00Z', created_by: AUTHOR_ID,
  updated_at: null, updated_by: null, version: 1, content_bytes: 328240,
};

export const ORIGIN: MilestoneView = {
  id: ORIGIN_ID, name: 'État d’origine', note: null, kind: 'origin', created_at: '2026-11-20T09:00:00Z', created_by: AUTHOR_ID,
  updated_at: null, updated_by: null, version: 1, content_bytes: 290016,
};

/** A milestone of the list, the first one of 2.1 changed by the values given. */
export const milestoneOf = (overrides: Partial<MilestoneView> = {}): MilestoneView => ({ ...BEFORE_WORKSHOP, ...overrides });

/** The list of 2.1: two milestones of a project that is not a target state, unless told otherwise. */
export const milestonesOf = (overrides: Partial<MilestonesView> = {}): MilestonesView => ({
  milestones: [BEFORE_WORKSHOP, AFTER_WORKSHOP], count: 2, max: 30, content_bytes: 640112, content_bytes_max: 104857600,
  before_after: { offered: false, origin_id: null, reason: 'not_a_target_state' }, ...overrides,
});

/** The list of a target state made in 3.5: its origin first, « before and after » offered. */
export const targetMilestones = (): MilestonesView => milestonesOf({
  milestones: [ORIGIN, BEFORE_WORKSHOP], count: 2, content_bytes: 601888, before_after: { offered: true, origin_id: ORIGIN_ID, reason: null },
});

/** The list of a target state made before 3.5: no origin, « before and after » not offered. */
export const oldTargetMilestones = (): MilestonesView => milestonesOf({
  milestones: [], count: 0, content_bytes: 0, before_after: { offered: false, origin_id: null, reason: 'target_without_origin' },
});

const root: MapRef = { parent_step: null };
const blank = { target_code: null, step: null, map: null, rank: null } as const;
const key = (number: number | null, target: number | null = null, direction: 'input' | 'output' | null = null, name: string | null = null) =>
  ({ number, target, direction, name });

/** The changes of 3.1, in the order the host gives them, the sheet of step 4 included. */
const FACILITATOR_CHANGES: StateChange[] = [
  { object: 'project', nature: 'changed', key: key(null), before: { ...blank, code: null, text: 'Achats' }, after: { ...blank, code: null, text: 'Achats' }, fields: ['work_time'] },
  { object: 'lane', nature: 'changed', key: key(2), before: { ...blank, code: 'ACH-C002', map: root, text: 'Achats' },
    after: { ...blank, code: 'ACH-C002', map: root, text: 'Service achats' }, fields: ['name'] },
  { object: 'step', nature: 'changed', key: key(4), before: { ...blank, code: 'ACH-E004', step: 4, map: root, text: 'Commander' },
    after: { ...blank, code: 'ACH-E004', step: 4, map: root, text: 'Commander en ligne' }, fields: ['label', 'automation_status'] },
  { object: 'step', nature: 'removed', key: key(7), before: { ...blank, code: 'ACH-E007', step: 7, map: root, text: 'Relancer le fournisseur' }, after: null, fields: [] },
  { object: 'step', nature: 'added', key: key(12), before: null, after: { ...blank, code: 'ACH-E012', step: 12, map: root, text: 'Valider la commande' }, fields: [] },
  { object: 'flow', nature: 'added', key: key(4, 12), before: null, after: { ...blank, code: 'ACH-E004', target_code: 'ACH-E012', map: root, text: '' }, fields: [] },
  { object: 'sheet', nature: 'changed', key: key(4), before: { ...blank, code: 'ACH-E004', step: 4, map: root, text: 'Commander' },
    after: { ...blank, code: 'ACH-E004', step: 4, map: root, text: 'Commander en ligne' }, fields: ['purpose', 'duration_minutes'] },
  { object: 'document', nature: 'removed', key: key(4, null, 'output', 'Bon de commande papier'),
    before: { ...blank, code: 'ACH-E004', step: 4, map: root, rank: 1, text: 'Bon de commande papier' }, after: null, fields: [] },
  { object: 'use', nature: 'changed', key: key(4, 5, 'output', 'Bon de commande'),
    before: { code: 'ACH-E004', target_code: 'ACH-E005', step: 5, map: root, rank: 1, text: 'Bon de commande' },
    after: { code: 'ACH-E004', target_code: 'ACH-E005', step: 5, map: root, rank: 1, text: 'Bon de commande' }, fields: ['wait_hours'] },
  { object: 'pain_point', nature: 'changed', key: key(3), before: { ...blank, code: 'ACH-I003', step: 5, map: root, text: 'Saisie en double' },
    after: { ...blank, code: 'ACH-I003', step: 5, map: root, text: 'Saisie en double' }, fields: ['status', 'lost_hours_per_month'] },
];

const FACILITATOR_COUNTS: StateDifference['counts'] = [
  { object: 'project', nature: 'changed', count: 1 }, { object: 'lane', nature: 'changed', count: 1 },
  { object: 'step', nature: 'added', count: 1 }, { object: 'step', nature: 'changed', count: 1 }, { object: 'step', nature: 'removed', count: 1 },
  { object: 'flow', nature: 'added', count: 1 }, { object: 'sheet', nature: 'changed', count: 1 }, { object: 'document', nature: 'removed', count: 1 },
  { object: 'use', nature: 'changed', count: 1 }, { object: 'pain_point', nature: 'changed', count: 1 },
];

type IndicatorChange = Schema<'IndicatorChange'>;
const gap = (indicator: string, before: number | null, after: number | null, gain: number | null, share: number | null, better: boolean | null): IndicatorChange =>
  ({ indicator, before, after, gain, gain_share: share, better });

/** The twelve indicators of 3.1. */
const FACILITATOR_INDICATORS: IndicatorChange[] = [
  gap('lead_hours', 31.5, 24, -7.5, -0.2380952380952381, true), gap('handoff_wait_hours', 12, 8, -4, -0.3333333333333333, true),
  gap('other_wait_hours', 6, 6, 0, 0, null), gap('work_minutes', 95, 110, 15, 0.15789473684210525, false),
  gap('value_added_share', 0.42, 0.5, 0.08, 0.19047619047619052, true), gap('coverage', 0.8, 1, 0.2, 0.25, true),
  gap('handoffs', 7, 5, -2, -0.2857142857142857, true), gap('handoffs_per_case', 1.4, 1, -0.4, -0.2857142857142857, true),
  gap('media_breaks', 3, 3, 0, 0, null), gap('rolled_complete_accurate', null, 0.72, null, null, null),
  gap('lost_hours_per_month', 40, 25, -15, -0.375, true), gap('open_pain_points', 0, 2, 2, null, false),
];

const BEFORE_SIDE: StateSideView = { state: 'milestone', milestone: BEFORE_WORKSHOP, project_code: 'ACH', source_language: 'fr' };
const CURRENT_SIDE: StateSideView = { state: 'current', milestone: null, project_code: 'ACH', source_language: 'fr' };

/** A difference of 3.1 changed by the values given. */
export const differenceOf = (overrides: Partial<StateDifference> = {}): StateDifference => ({
  changes: FACILITATOR_CHANGES, counts: FACILITATOR_COUNTS, truncated: false, texts_not_compared: 0, before_language: 'fr', after_language: 'fr',
  is_empty: false, ...overrides,
});

/** The reply of 6 for nothing changed (contract 6). */
export const EMPTY_DIFFERENCE: StateDifference = differenceOf({ changes: [], counts: [], is_empty: true });

/** What a facilitator receives (3.1), changed by the values given. */
export const comparisonOf = (overrides: Partial<StateComparisonView> = {}): StateComparisonView => ({
  before: BEFORE_SIDE, after: CURRENT_SIDE, role: 'facilitator', sheets: 'drafts', difference: differenceOf(), indicators: FACILITATOR_INDICATORS,
  ...overrides,
});

/** What a reader receives on the same request (3.2): no line of the draft sheet, no count of it, the work of the validated sheets. */
export const readerComparison = (): StateComparisonView => comparisonOf({
  role: 'reader', sheets: 'validated',
  difference: differenceOf({
    changes: FACILITATOR_CHANGES.filter((change) => change.object !== 'sheet'),
    counts: FACILITATOR_COUNTS.filter((count) => count.object !== 'sheet'),
  }),
  indicators: FACILITATOR_INDICATORS.map((indicator) => indicator.indicator === 'work_minutes' ? gap('work_minutes', 95, 95, 0, 0, null) : indicator),
});

/** The steps of a map of a side: code, label, lane number, column, the number of the step it details into or nothing. */
type SideStep = readonly [code: string, label: string, lane: number, column: number, detailed?: boolean];

/** The maps of each side of 3.1: the root map and the detail of step 5, the same on both sides. */
const SIDE_MAPS: Readonly<Record<'before' | 'after', Readonly<Record<string, { lanes: readonly string[]; steps: readonly SideStep[]; flows: readonly (readonly [string, string])[] }>>>> = {
  before: {
    root: {
      lanes: ['Demande', 'Achats'],
      steps: [['ACH-E004', 'Commander', 2, 0], ['ACH-E005', 'Recevoir', 1, 1, true], ['ACH-E007', 'Relancer le fournisseur', 2, 2]],
      flows: [['ACH-E004', 'ACH-E005'], ['ACH-E004', 'ACH-E007']],
    },
    5: { lanes: ['Demande'], steps: [['ACH-E020', 'Contrôler', 1, 0], ['ACH-E021', 'Ranger', 1, 1]], flows: [['ACH-E020', 'ACH-E021']] },
  },
  after: {
    root: {
      lanes: ['Demande', 'Service achats'],
      steps: [['ACH-E004', 'Commander en ligne', 2, 0], ['ACH-E005', 'Recevoir', 1, 1, true], ['ACH-E012', 'Valider la commande', 2, 2]],
      flows: [['ACH-E004', 'ACH-E005'], ['ACH-E004', 'ACH-E012']],
    },
    5: { lanes: ['Demande'], steps: [['ACH-E020', 'Contrôler', 1, 0], ['ACH-E021', 'Ranger', 1, 1]], flows: [['ACH-E020', 'ACH-E021']] },
  },
};

let drawn = 0;

/**
 * The map of a side (route 7) for a facilitator or a reader: its identifiers are new at every call, as those of a view
 * of a milestone are (contract 1.9), so that a screen that keeps one fails.
 */
export function sideMapOf(side: 'before' | 'after', parentStep: number | null = null, role: 'reader' | 'contributor' | 'facilitator' = 'facilitator'): StateMapView {
  drawn += 1;
  const id = (name: string) => `${side}-${String(drawn)}-${name}`;
  const shape = SIDE_MAPS[side][parentStep === null ? 'root' : String(parentStep)];
  if (shape === undefined) throw new Error(`No map of ${side} under the step ${String(parentStep)}.`);
  const lanes = shape.lanes.map((name, index) => laneOf(id(`lane${String(index + 1)}`), index, { code: `ACH-C00${String(index + 1)}`, name }));
  const steps = shape.steps.map(([code, label, lane, column, detailed]) =>
    stepOf(id(code), id(`lane${String(lane)}`), column, { code, label, sub_map_id: detailed === true ? id(`map-${code}`) : null, sub_map_empty: detailed !== true }));
  const flows = shape.flows.map(([source, target]) => flowOf(id(`${source}>${target}`), id(source), id(target)));
  const mapId = id('map');
  const view = mapOf({
    id: mapId, project_id: ACH_PROJECT_ID, project_code: 'ACH', name: parentStep === null ? 'Achats' : 'Recevoir',
    parent_step_id: parentStep === null ? null : id('parent'), breadcrumb: [{ map_id: mapId, name: 'Achats', source_language: 'fr', translations: {} }],
    lanes, steps, flows, rights: { structure: false, role },
  });
  return { state: side === 'before' ? BEFORE_SIDE : CURRENT_SIDE, map: { parent_step: parentStep }, view, presentation_comments: [], flow_presentation_comments: [] };
}

/** Replies of route 7 for a side, one per call, each with new identifiers. */
export const sideMapReplies = (side: 'before' | 'after', parentStep: number | null = null, calls = 8): FakeReply[] =>
  Array.from({ length: calls }, () => ({ json: sideMapOf(side, parentStep) }));

/** The paths of the routes of the contract D for a project. */
export const milestoneRoutes = (projectId: string = ACH_PROJECT_ID) => ({
  list: `/api/projects/${projectId}/milestones`,
  one: (milestoneId: string) => `/api/projects/${projectId}/milestones/${milestoneId}`,
  open: (milestoneId: string) => `/api/projects/${projectId}/milestones/${milestoneId}/open`,
  comparison: `/api/projects/${projectId}/comparison`,
  sideMap: `/api/projects/${projectId}/comparison/map`,
  export: `/api/projects/${projectId}/export`,
});

/** What the fake host of a comparison answers: the list, the comparison, and the map of a side by its state and its parent step. */
export interface ComparisonFakes {
  readonly list?: FakeReply;
  readonly comparison?: FakeReply | FakeReply[];
  readonly sideMap?: (state: string, parentStep: number | null) => FakeReply;
  readonly routes?: FakeRoutes;
}

/** The map of a side by default: « after » for the current state and the second milestone, « before » else, new identifiers each time. */
const defaultSideMap = (state: string, parentStep: number | null): FakeReply =>
  ({ json: sideMapOf(state === 'current' || state === AFTER_WORKSHOP_ID ? 'after' : 'before', parentStep) });

const responseOf = (reply: FakeReply): Response => {
  if ('json' in reply) return new Response(JSON.stringify(reply.json), { status: reply.status ?? 200, headers: { 'Content-Type': 'application/json' } });
  if ('refused' in reply) {
    const body = { code: reply.code, message: reply.message ?? '', details: reply.details ?? {} };
    return new Response(JSON.stringify(body), { status: reply.refused, headers: { 'Content-Type': 'application/json' } });
  }
  throw new Error('A map of a side is answered by JSON or a refusal.');
};

/**
 * A fake host of the comparison (fakeApi, with route 7 answered by its query, which fakeApi does not read): every call
 * recorded as fakeApi records it.
 */
export function comparisonApi(fakes: ComparisonFakes = {}): SentCall[] {
  const routes = milestoneRoutes();
  const sent = fakeApi({
    [`GET ${routes.list}`]: fakes.list ?? { json: milestonesOf() }, [`GET ${routes.comparison}`]: fakes.comparison ?? { json: comparisonOf() }, ...fakes.routes,
  });
  const others = vi.mocked(fetch).getMockImplementation();
  vi.stubGlobal('fetch', vi.fn((input: string, init?: RequestInit) => {
    const url = new URL(input, 'http://localhost');
    if (url.pathname !== routes.sideMap) return others === undefined ? Promise.reject(new Error('No fake.')) : others(input, init);
    sent.push({ method: (init?.method ?? 'GET').toUpperCase(), path: url.pathname, query: url.searchParams, headers: new Headers(init?.headers), body: undefined });
    const parent = url.searchParams.get('parent_step');
    return Promise.resolve(responseOf((fakes.sideMap ?? defaultSideMap)(url.searchParams.get('state') ?? '', parent === null ? null : Number(parent))));
  }));
  return sent;
}
