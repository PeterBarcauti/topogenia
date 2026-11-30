// tourSteps.ts
// Contextual tracks of the guided tour (Home and Map): adapts to mode, administrator and editor rights, folded ribbon, open sheet and missing DOM targets.

export type TourTrack = 'home' | 'map';
export type PreferredSide = 'bottom' | 'top' | 'left' | 'right' | 'center';
export type MissingTargetPolicy = 'skip' | 'center';

export interface TourStep {
  readonly id: string;
  readonly titleKey: string;
  readonly bodyKey: string;
  /** Selectors tried in order to anchor the bubble to existing data-testid targets; empty renders a centered card. */
  readonly targets: readonly string[];
  readonly preferredSide: PreferredSide;
  /** Whether a step whose targets are absent is skipped or shown as a centered card without an arrow. */
  readonly onMissing: MissingTargetPolicy;
  /** Shown only for users allowed to edit the map structure (skipped for readers). */
  readonly editorsOnly?: boolean;
  /** Shown only for administrators (skipped for non-admin server users). */
  readonly adminsOnly?: boolean;
}

export interface TourEnvironment {
  readonly track: TourTrack;
  readonly isAdmin: boolean;
  readonly canEditMap: boolean;
  readonly hasTarget: (selector: string) => boolean;
}

export interface ResolvedTourStep {
  readonly step: TourStep;
  /** First matching selector present in the page, or null for a centered card without an anchor arrow. */
  readonly selector: string | null;
}

export const HOME_STEPS: readonly TourStep[] = [
  {
    id: 'home_welcome',
    titleKey: 'tour.steps.home_welcome.title',
    bodyKey: 'tour.steps.home_welcome.body',
    targets: [],
    preferredSide: 'center',
    onMissing: 'center',
  },
  {
    id: 'home_create',
    titleKey: 'tour.steps.home_create.title',
    bodyKey: 'tour.steps.home_create.body',
    targets: ['[data-testid="home-new-project"]'],
    preferredSide: 'bottom',
    onMissing: 'skip',
    adminsOnly: true,
  },
  {
    id: 'home_sample',
    titleKey: 'tour.steps.home_sample.title',
    bodyKey: 'tour.steps.home_sample.body',
    targets: ['[data-testid="home-sample"]'],
    preferredSide: 'top',
    onMissing: 'skip',
    adminsOnly: true,
  },
  {
    id: 'home_projects',
    titleKey: 'tour.steps.home_projects.title',
    bodyKey: 'tour.steps.home_projects.body',
    targets: ['[data-testid^="project-"] a[data-testid$="-open"]'],
    preferredSide: 'bottom',
    onMissing: 'skip',
  },
  {
    id: 'home_help',
    titleKey: 'tour.steps.home_help.title',
    bodyKey: 'tour.steps.home_help.body',
    targets: ['[data-testid="header-help"]'],
    preferredSide: 'bottom',
    onMissing: 'center',
  },
];

export const MAP_STEPS: readonly TourStep[] = [
  {
    id: 'map_canvas',
    titleKey: 'tour.steps.map_canvas.title',
    bodyKey: 'tour.steps.map_canvas.body',
    targets: ['[data-testid="breadcrumb"]'],
    preferredSide: 'bottom',
    onMissing: 'center',
  },
  {
    id: 'map_add_step',
    titleKey: 'tour.steps.map_add_step.title',
    bodyKey: 'tour.steps.map_add_step.body',
    targets: ['[data-testid="ribbon-group-shapes"]'],
    preferredSide: 'bottom',
    onMissing: 'center',
    editorsOnly: true,
  },
  {
    id: 'map_sheet',
    titleKey: 'tour.steps.map_sheet.title',
    bodyKey: 'tour.steps.map_sheet.body',
    targets: ['[data-testid="side-dock"][data-panel="sheet"]', '.step[data-testid^="step-"]'],
    preferredSide: 'left',
    onMissing: 'center',
  },
  {
    id: 'map_assistant',
    titleKey: 'tour.steps.map_assistant.title',
    bodyKey: 'tour.steps.map_assistant.body',
    targets: ['[data-testid="ribbon-assistant"]'],
    preferredSide: 'bottom',
    onMissing: 'center',
  },
  {
    id: 'map_present',
    titleKey: 'tour.steps.map_present.title',
    bodyKey: 'tour.steps.map_present.body',
    targets: ['[data-testid="ribbon-present"]'],
    preferredSide: 'bottom',
    onMissing: 'center',
  },
  {
    id: 'map_export',
    titleKey: 'tour.steps.map_export.title',
    bodyKey: 'tour.steps.map_export.body',
    targets: ['[data-testid="header-file"]'],
    preferredSide: 'bottom',
    onMissing: 'center',
  },
  {
    id: 'map_home_help',
    titleKey: 'tour.steps.map_home_help.title',
    bodyKey: 'tour.steps.map_home_help.body',
    targets: ['[data-testid="header-help"]'],
    preferredSide: 'bottom',
    onMissing: 'center',
  },
];

/** Resolves the ordered bubbles for the active screen, skipping role-irrelevant or optional absent targets and falling back to centered cards when required. */
export function resolveSteps(environment: TourEnvironment): readonly ResolvedTourStep[] {
  const candidates = environment.track === 'map' ? MAP_STEPS : HOME_STEPS;
  const resolved: ResolvedTourStep[] = [];
  for (const step of candidates) {
    if (step.adminsOnly === true && !environment.isAdmin) continue;
    if (step.editorsOnly === true && !environment.canEditMap) continue;
    if (step.targets.length === 0) {
      resolved.push({ step, selector: null });
      continue;
    }
    const matched = step.targets.find((selector) => environment.hasTarget(selector)) ?? null;
    if (matched === null && step.onMissing === 'skip') continue;
    resolved.push({ step, selector: matched });
  }
  return resolved;
}
