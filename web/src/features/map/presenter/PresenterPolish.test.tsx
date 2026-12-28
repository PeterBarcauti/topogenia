// PresenterPolish.test.tsx
// Unit and stage tests for the presentation polish items F-125 (gateway exit shares without cartouches), F-126 + F-170 (scrubbable chapters track > 18 steps with aimed step label and keyboard Tab + Enter/Space preservation), F-155 (notice when a slow sub-map arrives after the auto-playing story moved past its step), F-162 (pointer actions keeping a typed comment first), and F-198 (Escape lock acquired when full screen starts after a field is already open).

import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schema } from '../../../api/client.ts';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { memoryComments, renderMapScreen, showEditorWith } from '../../../test/editor.tsx';
import { flowOf, laneOf, MAP_ID, mapOf, sampleMap, stepOf, streamOf } from '../../../test/maps.ts';
import { closed, field, key } from '../../../test/presenterStage.tsx';
import { createMapEditor } from '../state/editor.ts';
import { layoutPresentedMap } from './model/presenterLayout.ts';

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  Reflect.deleteProperty(document, 'fullscreenElement');
});

function twentyStepMap(): Schema<'MapView'> {
  const lane = laneOf('l1', 0, { name: 'Atelier' });
  const steps = Array.from({ length: 20 }, (_, index) =>
    stepOf(`s${String(index + 1)}`, 'l1', index, {
      type: index === 0 ? 'start' : index === 19 ? 'end' : 'task',
      label: `Étape ${String(index + 1)}`,
    }));
  const flows = Array.from({ length: 19 }, (_, index) =>
    flowOf(`f${String(index + 1)}`, `s${String(index + 1)}`, `s${String(index + 2)}`));
  return mapOf({ lanes: [lane], steps, flows });
}

describe('gateway exit shares in presentation without value-stream cartouches (F-125)', () => {
  it('keeps the share text on decision exit arrows while leaving step and lane cartouches off', () => {
    const stepStream: Schema<'StepStream'> = {
      step_id: 's2', throughput: 100, entry: null, entry_volume: null, inflows: [], opened_by: null, executions: 1,
      basis: 'per_case', work_minutes: 25, work_origin: 'sheet', lead_hours: 4, lead_origin: 'sheet',
      expected_lead_hours: 4, work_per_case_minutes: 25, charge_hours: 40, fte: 0.26, human: true, from_draft: false,
    };
    const map = sampleMap({
      value_stream: streamOf({
        flows: {
          f3: { flow_id: 'f3', share: 0.85, origin: 'entered' },
          f4: { flow_id: 'f4', share: 0.15, origin: 'remainder' },
        },
        steps: { s2: stepStream },
      }),
    });
    const layout = layoutPresentedMap(map, 'fr', (text) => text.length * 7, i18next.getFixedT('fr'));
    const yesFlow = layout.flows.find((flow) => flow.route.id === 'f3');
    const noFlow = layout.flows.find((flow) => flow.route.id === 'f4');
    expect(layout.valueStream).toBe(false);
    expect(layout.steps.every((step) => step.stream === null)).toBe(true);
    expect(layout.lanes.every((lane) => lane.stream === null)).toBe(true);
    expect(yesFlow?.share?.text).toBe('85\u00a0%');
    expect(noFlow?.share?.text).toBe('15\u00a0%');
  });
});

describe('scrubbable chapters bar beyond 18 steps (F-126, F-170)', () => {
  it('renders a single interactive track that previews the aimed step label on pointer and never resets to step 1 on keyboard Enter or Space', async () => {
    const comments = memoryComments();
    const { editor } = await showEditorWith({ comments: comments.source }, twentyStepMap());
    key('F5');
    const track = screen.getByTestId('presenter-chapters-track');
    vi.spyOn(track, 'getBoundingClientRect').mockReturnValue({
      x: 100, y: 0, left: 100, top: 0, right: 300, bottom: 24, width: 200, height: 24, toJSON: () => ({}),
    });
    for (let step = 0; step < 7; step++) key('ArrowRight');
    expect(screen.getByTestId('presenter-progress')).toHaveTextContent('Étape 7 sur 20');
    for (let tabs = 0; tabs < 12 && document.activeElement !== track; tabs++) key('Tab');
    expect(document.activeElement).toBe(track);
    key('Enter');
    expect(screen.getByTestId('presenter-progress')).toHaveTextContent('Étape 7 sur 20');
    key(' ');
    expect(screen.getByTestId('presenter-progress')).toHaveTextContent('Étape 7 sur 20');

    fireEvent.mouseMove(track, { clientX: 205 });
    expect(screen.getByTestId('presenter-chapters-tooltip')).toHaveTextContent('Étape 11');
    expect(track.getAttribute('title')).toBe('Étape 11');
    fireEvent.click(track, { clientX: 205 });
    expect(screen.getByTestId('presenter-progress')).toHaveTextContent('Étape 11 sur 20');
    expect(editor.presenter.getState().player.scene).toBeGreaterThan(0);
  });
});

describe('late detailed sub-map notice when auto-play already passed the step (F-155)', () => {
  it('tells the presenter why the dive did not open once the playing story moved past the step', async () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
    let resolveSub: (reply: { map: Schema<'MapView'>; history: { undo: never[]; redo: never[] } }) => void = () => undefined;
    const main = sampleMap({
      steps: sampleMap().steps.map((step) => (step.id === 's2' ? { ...step, sub_map_id: 'sub', sub_map_empty: false } : step)),
    });
    const sub = sampleMap({ id: 'sub', parent_step_id: 's2', depth: 2 });
    const editor = createMapEditor({
      source: (id) => (id === 'sub'
        ? new Promise((resolve) => { resolveSub = resolve; })
        : Promise.resolve({ map: main, history: { undo: [], redo: [] } })),
      comments: memoryComments().source,
      onlineVoices: () => Promise.resolve(true),
    });
    renderMapScreen({ mapId: MAP_ID, editor });
    await screen.findByTestId('map-canvas');
    key('F5');
    key(' ');
    const node = screen.getByTestId('presenter-canvas').querySelector('.react-flow__node[data-id="s2"]') as HTMLElement;
    fireEvent.doubleClick(node);
    act(() => {
      vi.advanceTimersByTime(20_000);
    });
    await act(async () => {
      resolveSub({ map: sub, history: { undo: [], redo: [] } });
      await Promise.resolve();
    });
    expect(within(screen.getByTestId('presenter')).getByRole('alert')).toHaveTextContent(
      'Le parcours a dépassé cette étape pendant la lecture de son détail.',
    );
  });
});

describe('pointer actions keep a typed comment before acting (F-162) and Escape lock tracks fullscreen (F-198)', () => {
  it('saves the typed comment when clicking a decision fork button', async () => {
    const comments = memoryComments();
    const { editor } = await showEditorWith({ comments: comments.source }, sampleMap());
    key('F5');
    key('ArrowRight');
    key('ArrowRight');
    key('ArrowRight');
    key('t');
    fireEvent.change(field(), { target: { value: 'Note sur la décision.' } });
    act(() => {
      screen.getByTestId('presenter-fork-2').click();
    });
    await closed();
    expect(comments.writes.map((write) => write.text)).toEqual(['Note sur la décision.']);
    expect(editor.presenter.getState().player.playing).toBe(true);
  });

  it('acquires keyboard.lock(["Escape"]) if full screen is entered after the comment field is already open (F-198)', async () => {
    const lock = vi.fn(() => Promise.resolve());
    const unlock = vi.fn();
    Object.defineProperty(navigator, 'keyboard', { configurable: true, value: { lock, unlock } });
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => null });
    await showEditorWith({ comments: memoryComments().source }, sampleMap());
    key('F5');
    key('ArrowRight');
    key('t');
    expect(lock).not.toHaveBeenCalled();
    const stage = screen.getByTestId('presenter');
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => stage });
    await act(async () => {
      document.dispatchEvent(new Event('fullscreenchange'));
      await Promise.resolve();
    });
    expect(lock).toHaveBeenCalledWith(['Escape']);
    Reflect.deleteProperty(navigator, 'keyboard');
  });
});
