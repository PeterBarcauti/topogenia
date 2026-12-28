// improvementSheet.ts
// Fakes of the replies the summary sheet of an improvement reads (ADR 155, ADR 156): the project, the comparison of a milestone with the current state and the pain points of its two sides, the comparison of the current state with itself, the root map of a side with its charge, the photos and the indicators now, those read by the role apart from those read by the person.

import type { Schema } from '../api/client.ts';
import type { MilestoneView, StateComparisonView, StateMapView, StateSideView } from '../features/milestones/api/milestonesApi.ts';
import { MAP_ID, mapOf, streamOf } from './maps.ts';
import { AFTER_WORKSHOP, AUTHOR_ID, BEFORE_WORKSHOP, comparisonOf, differenceOf } from './milestones.ts';

type PainPointLine = Schema<'StatePainPointLine'>;
type IndicatorChange = Schema<'IndicatorChange'>;
type StreamIndicators = Schema<'StreamIndicators'>;
type SnapshotView = Schema<'SnapshotView'>;
type SnapshotsView = Schema<'SnapshotsView'>;
type MemberRole = Schema<'MemberRole'>;

/** The project of the sheet: an example code, its name translated into English and Japanese, a description, a classification. */
export const SHEET_PROJECT: Schema<'ProjectDetail'> = {
  id: '0193d000-0000-7000-8000-00000000c001', code: 'CONGES', name: 'Congés', source_language: 'fr', name_translations: { en: 'Leave', ja: '休暇' },
  description: 'Demander, valider et archiver un congé.', shared_folder: null, classification: 'confidential', sharing_group_label: null,
  translation_glossary: null, root_map_id: MAP_ID, role: 'facilitator', members: [], version: 3, workday_hours: 7, fte_hours_per_month: 151.67,
  structure_version: 7,
};

/** The milestones of the project: « Avant l'atelier », then « Après l'atelier », the last one. */
export const SHEET_MILESTONES: readonly MilestoneView[] = [BEFORE_WORKSHOP, AFTER_WORKSHOP];

/** A side of a comparison of the project: the current state, or a milestone. */
export const sideOf = (milestone: MilestoneView | null): StateSideView =>
  ({ state: milestone === null ? 'current' : 'milestone', milestone, project_code: 'CONGES', source_language: 'fr' });

/** The step of a line: its code and number, its label in its own language. */
const stepLine = (number: number, label: string, language = 'fr'): Schema<'StatePainPointStep'> =>
  ({ code: `CONGES-E${String(number).padStart(3, '0')}`, number, label, language });

/** A line of a side (ADR 155): open and reported, in French, without hours, action, owner, due date nor step, unless told otherwise. */
export const painPointLine = (number: number | null, description: string, overrides: Partial<PainPointLine> = {}): PainPointLine => ({
  code: number === null ? 'CONGES-I' : `CONGES-I${String(number).padStart(3, '0')}`, number, description, language: 'fr', status: 'reported', open: true,
  lost_hours_per_month: null, action: null, owner: null, due_date: null, step: null, ...overrides,
});

/**
 * The pain points of the milestone: 1, open, of a step put in the trash since (closed, removed); 2, open, its step in
 * Japanese (still open); 3, open, without hours (closed since); 4, dealt with (reopened since); 5, dropped, of the step put
 * in the trash (in no count, removed); 6, open, detached, as heavy as 1 (still open).
 */
export const BEFORE_PAIN_POINTS: readonly PainPointLine[] = [
  painPointLine(1, 'Papier égaré', {
    lost_hours_per_month: 6, action: 'Numériser les justificatifs', owner: 'Pôle archives', due_date: '2027-01-15', step: stepLine(15, 'Archiver le papier'),
  }),
  painPointLine(2, 'Saisie en double', {
    status: 'in_progress', lost_hours_per_month: 10, action: 'Relier les deux outils', owner: 'Équipe accueil', due_date: '2027-02-01', step: stepLine(4, '申請を入力', 'ja'),
  }),
  painPointLine(3, 'Relance manuelle', { status: 'scored', step: stepLine(7, 'Relancer le service') }),
  painPointLine(4, 'Validation tardive', { status: 'implemented', open: false, lost_hours_per_month: 2, step: stepLine(9, 'Valider la demande') }),
  painPointLine(5, 'Doublon de dossier', { status: 'dropped', open: false, step: stepLine(15, 'Archiver le papier') }),
  painPointLine(6, 'Formulaire perdu', { lost_hours_per_month: 6 }),
];

/** The pain points now: 2 still open, 3 dealt with, 4 reopened, 6 still detached, 8 new and open in English, 9 new and adopted. */
export const AFTER_PAIN_POINTS: readonly PainPointLine[] = [
  painPointLine(2, 'Saisie en double', {
    status: 'in_progress', lost_hours_per_month: 4, action: 'Relier les deux outils', owner: 'Équipe accueil', due_date: '2027-02-01', step: stepLine(4, '申請を入力', 'ja'),
  }),
  painPointLine(3, 'Relance manuelle', { status: 'implemented', open: false, step: stepLine(7, 'Relancer le service') }),
  painPointLine(4, 'Validation tardive', { status: 'in_progress', lost_hours_per_month: 2, step: stepLine(9, 'Valider la demande') }),
  painPointLine(6, 'Formulaire perdu', { lost_hours_per_month: 6 }),
  painPointLine(8, 'Missing receipt', { language: 'en', lost_hours_per_month: 1.5, action: 'Send it at once', owner: 'Front desk', step: stepLine(12, 'Send the receipt', 'en') }),
  painPointLine(9, 'Pièce jointe illisible', { status: 'adopted', open: false, step: stepLine(12, 'Send the receipt', 'en') }),
];

/** The twelve indicators in the order of the core (`IndicatorComparison.Indicators`) and whether a higher value is better. */
const INDICATORS: readonly (readonly [keyof StreamIndicators, boolean])[] = [
  ['lead_hours', false], ['handoff_wait_hours', false], ['other_wait_hours', false], ['work_minutes', false], ['value_added_share', true], ['coverage', true],
  ['handoffs', false], ['handoffs_per_case', false], ['media_breaks', false], ['rolled_complete_accurate', true], ['lost_hours_per_month', false],
  ['open_pain_points', false],
];

/** The comparison of two sets of indicators as the core makes it (`IndicatorComparison.Of`): after minus before, its share, its way. */
export const changesOf = (before: StreamIndicators, after: StreamIndicators): IndicatorChange[] => INDICATORS.map(([indicator, higher]) => {
  const [from, to] = [before[indicator], after[indicator]];
  const gain = from === null || to === null ? null : to - from;
  return {
    indicator, before: from, after: to, gain, gain_share: gain === null || from === null || from === 0 ? null : gain / Math.abs(from),
    better: gain === null || gain === 0 ? null : (gain > 0) === higher,
  };
});

/** The indicators of the milestone: the other waits summed in another order than now (a remainder), the %C&A unknown. */
export const MILESTONE_INDICATORS: StreamIndicators = {
  lead_hours: 31.5, handoff_wait_hours: 12, other_wait_hours: 0.1 + 0.2 + 0.3, work_minutes: 95, value_added_share: 0.42, coverage: 0.8, handoffs: 7,
  handoffs_per_case: 1.4, media_breaks: 3, rolled_complete_accurate: null, lost_hours_per_month: 22, open_pain_points: 4,
};

/** The indicators now, read by the role: the open lines of AFTER_PAIN_POINTS and their hours. */
export const NOW_INDICATORS: StreamIndicators = {
  lead_hours: 24, handoff_wait_hours: 8, other_wait_hours: 0.1 + (0.2 + 0.3), work_minutes: 110, value_added_share: 0.5, coverage: 1, handoffs: 6,
  handoffs_per_case: 1.2, media_breaks: 3, rolled_complete_accurate: 0.72, lost_hours_per_month: 13.5, open_pain_points: 4,
};

/** The steps removed, added and changed, and the other counts of the difference of the milestone with now. */
const SHEET_COUNTS: StateComparisonView['difference']['counts'] = [
  { object: 'lane', nature: 'changed', count: 1 }, { object: 'step', nature: 'added', count: 2 }, { object: 'step', nature: 'changed', count: 3 },
  { object: 'step', nature: 'removed', count: 1 }, { object: 'flow', nature: 'removed', count: 1 }, { object: 'pain_point', nature: 'removed', count: 2 },
];

/** The comparison of the milestone « Avant l'atelier » with now, asked with its indicators (ADR 156 point 6), changed by the values given. */
export const milestoneComparison = (overrides: Partial<StateComparisonView> = {}): StateComparisonView => comparisonOf({
  before: sideOf(BEFORE_WORKSHOP), after: sideOf(null), difference: differenceOf({ counts: SHEET_COUNTS }),
  indicators: changesOf(MILESTONE_INDICATORS, NOW_INDICATORS), before_pain_points: [...BEFORE_PAIN_POINTS], after_pain_points: [...AFTER_PAIN_POINTS], ...overrides,
});

/** The comparison of the current state with itself, without indicators: the pain points now, for a photo or none (ADR 155 point 6). */
export const presentComparison = (role: MemberRole = 'facilitator'): StateComparisonView => comparisonOf({
  before: sideOf(null), after: sideOf(null), role, sheets: role === 'facilitator' ? 'drafts' : 'validated',
  difference: differenceOf({ changes: [], counts: [], is_empty: true }), indicators: null, before_pain_points: [...AFTER_PAIN_POINTS],
  after_pain_points: [...AFTER_PAIN_POINTS],
});

/** The root map of a side (route 7, without parent_step), its charge and its completeness as the core totals them. */
export function sheetSideMap(side: StateSideView, charge: number, complete: boolean): StateMapView {
  const totals = { ...streamOf().totals, charge_hours: charge, charge_complete: complete };
  const view = mapOf({ project_code: 'CONGES', name: side.milestone === null ? 'Congés' : 'Congés avant', value_stream: streamOf({ totals }) });
  return { state: side, map: { parent_step: null }, view, presentation_comments: [], flow_presentation_comments: [] };
}

/** The indicators kept by the photo « Avant l'atelier »: five open pain points, 18.5 hours lost a month. */
export const PHOTO_INDICATORS: StreamIndicators = {
  lead_hours: 30, handoff_wait_hours: 11, other_wait_hours: 6, work_minutes: 100, value_added_share: 0.4, coverage: 0.9, handoffs: 7,
  handoffs_per_case: 1.4, media_breaks: 4, rolled_complete_accurate: 0.6, lost_hours_per_month: 18.5, open_pain_points: 5,
};

/** The indicators now read by the role, as `current_by_role` gives them: two unknown, seven open pain points (not the four lines). */
export const CURRENT_BY_ROLE: StreamIndicators = {
  lead_hours: 24, handoff_wait_hours: 8, other_wait_hours: null, work_minutes: 110, value_added_share: 0.5, coverage: null, handoffs: 6,
  handoffs_per_case: 1.2, media_breaks: 3, rolled_complete_accurate: 0.72, lost_hours_per_month: 13.5, open_pain_points: 7,
};

/** The indicators now read by the person (`current`), with a draft of her own: figures the sheet never prints. */
export const CURRENT_BY_PERSON: StreamIndicators = {
  lead_hours: 99, handoff_wait_hours: 98, other_wait_hours: 97, work_minutes: 96, value_added_share: 0.95, coverage: 0.94, handoffs: 93,
  handoffs_per_case: 9.2, media_breaks: 91, rolled_complete_accurate: 0.9, lost_hours_per_month: 89, open_pain_points: 88,
};

/** A photo, « Avant l'atelier » unless told otherwise: its comparison with now by the role and, apart, by the person. */
export const photoOf = (overrides: Partial<SnapshotView> = {}): SnapshotView => ({
  id: '0193e000-0000-7000-8000-00000000d001', label: 'Avant l’atelier', origin: 'photo', created_at: '2026-11-20T09:00:00Z', created_by: AUTHOR_ID,
  updated_at: null, version: 1, indicators: PHOTO_INDICATORS, changes: changesOf(PHOTO_INDICATORS, CURRENT_BY_PERSON),
  changes_by_role: changesOf(PHOTO_INDICATORS, CURRENT_BY_ROLE), ...overrides,
});

/** The reference of a target state, refreshed on the day given, or never (null). */
export const referenceOf = (updatedAt: string | null): SnapshotView =>
  photoOf({ id: '0193e000-0000-7000-8000-00000000d002', label: 'État de la source', origin: 'baseline', updated_at: updatedAt });

/** The route of the photos: one photo, the indicators now by the person and by the role, changed by the values given. */
export const snapshotsOf = (overrides: Partial<SnapshotsView> = {}): SnapshotsView => ({
  photos: [photoOf()], current: CURRENT_BY_PERSON, baseline_project_id: null, baseline: null, comparison: null, source: null,
  current_by_role: CURRENT_BY_ROLE, ...overrides,
});
