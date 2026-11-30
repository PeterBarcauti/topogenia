// tourSteps.test.ts
// Contextual step resolution for the guided tour and verification of every selector against the real screen components.

import { readFileSync } from 'node:fs';
import { HOME_READY_SELECTOR, MAP_READY_SELECTOR, READ_ONLY_MAP_SELECTOR } from './GuidedTour.tsx';
import { HOME_STEPS, MAP_STEPS, resolveSteps, type TourEnvironment } from './tourSteps.ts';

const withTargets = (present: readonly string[], overrides: Partial<Omit<TourEnvironment, 'hasTarget'>> = {}): TourEnvironment => ({
  track: 'home',
  isAdmin: true,
  canEditMap: true,
  ...overrides,
  hasTarget: (selector) => present.includes(selector),
});

function readScreenSource(relativePath: string): string {
  return readFileSync(new URL(relativePath, import.meta.url), 'utf8');
}

/** Extracts the exact CSS selectors backed by real screen components so any dead or renamed testId fails immediately. */
function realScreenSelectors(): Set<string> {
  const sources = [
    '../../app/Header.tsx',
    '../../app/EditorBar.tsx',
    '../../app/HelpMenu.tsx',
    '../../shared/ui/Toolbar.tsx',
    '../home/HomeScreen.tsx',
    '../home/SampleOffer.tsx',
    '../home/ProjectList.tsx',
    '../map/MapScreen.tsx',
    '../map/chrome/Ribbon.tsx',
    '../map/bpmn/view/BpmnToolbar.tsx',
    '../map/panels/SideDock.tsx',
    '../map/panels/MapSidePanel.tsx',
    '../map/nodes/StepNode.tsx',
    '../map/state/commands/mapCommands.ts',
  ].map(readScreenSource).join('\n');

  const found = new Set<string>();
  for (const match of sources.matchAll(/(?:data-testid|testId)="([a-z0-9-]+)"/g)) {
    found.add(`[data-testid="${match[1] ?? ''}"]`);
  }
  if (sources.includes('data-testid={`project-${project.code}`}')) found.add('[data-testid^="project-"]');
  if (sources.includes('data-testid={`project-${project.code}-open`}')) found.add('[data-testid^="project-"] a[data-testid$="-open"]');
  if (sources.includes('testId="ribbon"') && sources.includes('`${testId}-group-${group.id}`')) {
    for (const zone of sources.matchAll(/\{\s*id:\s*'([a-z-]+)',\s*label:\s*'ribbon\./g)) {
      found.add(`[data-testid="ribbon-group-${zone[1] ?? ''}"]`);
    }
  }
  if (sources.includes('data-testid="side-dock" data-panel={panel}') && sources.includes('panel="sheet"')) {
    found.add('[data-testid="side-dock"][data-panel="sheet"]');
  }
  if (sources.includes('data-testid={`step-${step.code}`}')) {
    found.add('.step[data-testid^="step-"]');
  }
  return found;
}

describe('home track step resolution', () => {
  it('shows welcome, create, sample and help on an empty desktop home for an administrator', () => {
    const steps = resolveSteps(withTargets([
      '[data-testid="home-new-project"]',
      '[data-testid="home-sample"]',
      '[data-testid="header-help"]',
    ]));
    expect(steps.map((item) => [item.step.id, item.selector])).toEqual([
      ['home_welcome', null],
      ['home_create', '[data-testid="home-new-project"]'],
      ['home_sample', '[data-testid="home-sample"]'],
      ['home_help', '[data-testid="header-help"]'],
    ]);
  });

  it('replaces the sample step with opening a project when projects already exist', () => {
    const steps = resolveSteps(withTargets([
      '[data-testid="home-new-project"]',
      '[data-testid^="project-"] a[data-testid$="-open"]',
      '[data-testid="header-help"]',
    ]));
    expect(steps.map((item) => item.step.id)).toEqual(['home_welcome', 'home_create', 'home_projects', 'home_help']);
  });

  it('skips administrator creation targets cleanly for a non-admin server user even if those targets exist in the DOM', () => {
    const steps = resolveSteps(withTargets([
      '[data-testid="home-new-project"]',
      '[data-testid="home-sample"]',
      '[data-testid="header-help"]',
    ], { isAdmin: false }));
    expect(steps.map((item) => [item.step.id, item.selector])).toEqual([
      ['home_welcome', null],
      ['home_help', '[data-testid="header-help"]'],
    ]);
  });

  it('keeps opening a project for a non-admin server user who has projects', () => {
    const steps = resolveSteps(withTargets([
      '[data-testid^="project-"] a[data-testid$="-open"]',
      '[data-testid="header-help"]',
    ], { isAdmin: false }));
    expect(steps.map((item) => item.step.id)).toEqual(['home_welcome', 'home_projects', 'home_help']);
  });

  it('falls back to centered cards when even header targets are absent', () => {
    const steps = resolveSteps(withTargets([], { isAdmin: false }));
    expect(steps.map((item) => [item.step.id, item.selector])).toEqual([
      ['home_welcome', null],
      ['home_help', null],
    ]);
  });
});

describe('map track step resolution', () => {
  const fullMapTargets = [
    '[data-testid="breadcrumb"]',
    '[data-testid="ribbon-group-shapes"]',
    '.step[data-testid^="step-"]',
    '[data-testid="ribbon-assistant"]',
    '[data-testid="ribbon-present"]',
    '[data-testid="header-file"]',
    '[data-testid="header-help"]',
  ];

  it('resolves all seven anchored bubbles for an editor with an unfolded ribbon and steps on the map', () => {
    const steps = resolveSteps(withTargets(fullMapTargets, { track: 'map', canEditMap: true }));
    expect(steps.map((item) => [item.step.id, item.selector])).toEqual([
      ['map_canvas', '[data-testid="breadcrumb"]'],
      ['map_add_step', '[data-testid="ribbon-group-shapes"]'],
      ['map_sheet', '.step[data-testid^="step-"]'],
      ['map_assistant', '[data-testid="ribbon-assistant"]'],
      ['map_present', '[data-testid="ribbon-present"]'],
      ['map_export', '[data-testid="header-file"]'],
      ['map_home_help', '[data-testid="header-help"]'],
    ]);
  });

  it('keeps the add-step bubble as a centered card when the ribbon is folded for an editor', () => {
    const foldedTargets = fullMapTargets.filter((selector) => selector !== '[data-testid="ribbon-group-shapes"]');
    const steps = resolveSteps(withTargets(foldedTargets, { track: 'map', canEditMap: true }));
    expect(steps.map((item) => item.step.id)).toHaveLength(7);
    expect(steps.find((item) => item.step.id === 'map_add_step')?.selector).toBeNull();
  });

  it('skips the editor-only add-step bubble for a reader, keeping six relevant steps', () => {
    const readerTargets = fullMapTargets.filter((selector) => selector !== '[data-testid="ribbon-group-shapes"]');
    const steps = resolveSteps(withTargets(readerTargets, { track: 'map', canEditMap: false }));
    expect(steps.map((item) => item.step.id)).toEqual([
      'map_canvas', 'map_sheet', 'map_assistant', 'map_present', 'map_export', 'map_home_help',
    ]);
  });

  it('anchors the sheet step to an open sheet dock first, and centers it when no step exists', () => {
    const withOpenSheet = resolveSteps(withTargets([...fullMapTargets, '[data-testid="side-dock"][data-panel="sheet"]'], { track: 'map' }));
    expect(withOpenSheet.find((item) => item.step.id === 'map_sheet')?.selector).toBe('[data-testid="side-dock"][data-panel="sheet"]');

    const emptyMapTargets = fullMapTargets.filter((selector) => selector !== '.step[data-testid^="step-"]');
    const emptyMap = resolveSteps(withTargets(emptyMapTargets, { track: 'map' }));
    expect(emptyMap.find((item) => item.step.id === 'map_sheet')?.selector).toBeNull();
  });
});

describe('tour selectors against real application screen sources', () => {
  it('matches every step target and readiness/read-only selector to a real data-testid in the screen components', () => {
    const known = realScreenSelectors();
    const splitList = (raw: string) => raw.split(',').map((part) => part.trim()).filter((part) => part.length > 0);
    const configured = [
      ...HOME_STEPS.flatMap((step) => step.targets),
      ...MAP_STEPS.flatMap((step) => step.targets),
      ...splitList(HOME_READY_SELECTOR),
      ...splitList(MAP_READY_SELECTOR),
      ...splitList(READ_ONLY_MAP_SELECTOR),
    ];
    expect(configured.length).toBeGreaterThanOrEqual(15);
    const missing = configured.filter((selector) => !known.has(selector));
    expect(missing).toEqual([]);
  });
});
