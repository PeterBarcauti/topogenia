// useBeforeAfter.ts
// State and network lifecycle of « Before and after » inside a presentation (lot 8, P2, IV.J): delegates every contract type and call to `milestonesApi.ts`, diff/absent-map logic to `differences.ts`, and `useComparison`, `useStateMap`, `useWaiting` to `useComparison.ts` (lot 6, ADR 130).

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useStore } from 'zustand';
import { createStore, type StoreApi } from 'zustand/vanilla';
import type { Schema } from '../../../api/client.ts';
import { isApiError, NETWORK_ERROR } from '../../../api/errors.ts';
import { messageOf } from '../../../shared/i18n/errorMessage.ts';
import {
  CURRENT_STATE,
  listMilestones,
  type BeforeAfter,
  type MilestoneView,
  type StateComparisonView,
  type StateMapView,
} from '../../milestones/api/milestonesApi.ts';
import { absentMapOf, codeNumber, marksOf, type SideMarks } from '../../milestones/model/differences.ts';
import { useComparison, useStateMap, useWaiting } from '../../milestones/model/useComparison.ts';
import type { MapEditor } from '../state/editor.ts';
import { PLAYER_START } from './model/player.ts';
import type { ComparisonSide } from './model/beforeAfterMarks.ts';

export interface BeforeAfterLevel {
  readonly step: number;
  readonly above: Schema<'MapView'> | null;
}

export interface BeforeAfterSessionTarget {
  readonly sessionId: number;
  readonly mapSeq: number;
  readonly side: ComparisonSide;
  readonly levels: readonly BeforeAfterLevel[];
  readonly gapOpen: boolean;
  readonly autoPlayNext: boolean;
}

export interface BeforeAfterStoreState {
  readonly lastSessionId: number;
  readonly target: BeforeAfterSessionTarget | null;
  readonly comparison: StateComparisonView | null;
  readonly mapView: Schema<'MapView'> | null;
  readonly absentMap: boolean;
  readonly loading: boolean;
  readonly waiting: boolean;
}

const EMPTY_SESSION: Omit<BeforeAfterStoreState, 'lastSessionId'> = {
  target: null,
  comparison: null,
  mapView: null,
  absentMap: false,
  loading: false,
  waiting: false,
};

export interface BeforeAfterController {
  readonly offered: boolean;
  readonly withoutOrigin: boolean;
  readonly active: boolean;
  readonly originId: string | null;
  readonly target: BeforeAfterSessionTarget | null;
  readonly store: StoreApi<BeforeAfterStoreState>;
  readonly side: ComparisonSide;
  readonly parentSteps: readonly number[];
  readonly parentStep: number | null;
  readonly loading: boolean;
  readonly waiting: boolean;
  readonly absentMap: boolean;
  readonly gapOpen: boolean;
  readonly comparison: StateComparisonView | null;
  readonly origin: MilestoneView | null;
  readonly mapView: Schema<'MapView'> | null;
  readonly marks: SideMarks | null;
  readonly toggle: () => void;
  readonly close: () => void;
  readonly selectSide: (side: ComparisonSide, autoPlay?: boolean) => void;
  readonly diveStep: (stepCode: string) => void;
  readonly surfaceStep: () => void;
  readonly toggleGap: () => void;
}

interface ProbeState {
  readonly availability: BeforeAfter | null;
  readonly listedOrigin: MilestoneView | null;
}

function seedSideComments(editor: MapEditor, reply: StateMapView): void {
  const presenter = editor.presenter.getState();
  presenter.keepComments(reply.view.id, reply.presentation_comments);
  presenter.keepFlowComments(reply.view.id, reply.flow_presentation_comments);
}

function resetStageForSide(editor: MapEditor, autoPlay: boolean): void {
  const presenter = editor.presenter.getState();
  const speed = presenter.player.speed;
  editor.presenter.setState({
    alert: null, asking: false, tuning: false, pointed: null, map: null, levels: [], from: null,
    writing: null, typed: null, sending: false, screen: 'map',
    player: { ...PLAYER_START, speed, playing: autoPlay },
    run: presenter.run + 1,
  });
}

function useMilestonesProbe(editor: MapEditor, stageActive: boolean, rootProjectId: string): ProbeState {
  const [probe, setProbe] = useState<ProbeState>({ availability: null, listedOrigin: null });
  useEffect(() => {
    if (!stageActive) return undefined;
    const control = new AbortController();
    listMilestones(rootProjectId, control.signal).then((view) => {
      if (control.signal.aborted) return;
      const listedOrigin = view.milestones.find((item) => item.id === view.before_after.origin_id || item.kind === 'origin') ?? null;
      setProbe({ availability: view.before_after, listedOrigin });
    }, (failure: unknown) => {
      if (control.signal.aborted) return;
      if (isApiError(failure) && failure.code !== NETWORK_ERROR) editor.presenter.getState().say(messageOf(failure));
    });
    return () => {
      control.abort();
    };
  }, [editor, stageActive, rootProjectId]);
  return probe;
}

/**
 * Runs the active « Before and after » session via lot 6's `useComparison`, `useStateMap`, and `useWaiting` (`useComparison.ts`),
 * synchronizing results into the external `store` so `compareStates` is asked once per session and cancelled on close.
 */
export function useBeforeAfterSessionBridge(
  editor: MapEditor,
  rootProjectId: string,
  originId: string,
  target: BeforeAfterSessionTarget,
  store: StoreApi<BeforeAfterStoreState>,
): void {
  const comparisonReading = useComparison(rootProjectId, originId, CURRENT_STATE);
  const comparison = comparisonReading.state === 'ready' ? comparisonReading.value : null;
  const currentLevel = target.levels.at(-1);
  const parentStep = currentLevel?.step ?? null;
  const absentByDiff = parentStep !== null && comparison !== null
    && absentMapOf(comparison.difference, target.side, { parent_step: parentStep }, currentLevel?.above ?? null);
  const skipMap = absentByDiff || (parentStep !== null && comparison === null);
  const stateRef = target.side === 'before' ? originId : CURRENT_STATE;
  const mapReading = useStateMap(rootProjectId, stateRef, parentStep, skipMap);
  const notFoundSubMap = parentStep !== null && mapReading.state === 'failed'
    && (mapReading.status === 404 || mapReading.code === 'INTROUVABLE');
  const absentMap = absentByDiff || notFoundSubMap;
  const loading = comparisonReading.state === 'loading' || mapReading.state === 'loading';
  const waiting = useWaiting(loading);

  const hadMap = useRef(false);
  const handledMapSeq = useRef(false);

  useEffect(() => {
    handledMapSeq.current = false;
  }, [target.mapSeq]);

  useEffect(() => {
    if (comparisonReading.state !== 'failed') return;
    store.setState((prev) => ({ ...prev, ...EMPTY_SESSION }));
    if (hadMap.current) resetStageForSide(editor, false);
    editor.presenter.getState().say(comparisonReading.message);
  }, [comparisonReading, store, editor]);

  useEffect(() => {
    if (comparisonReading.state === 'failed' || handledMapSeq.current) return;
    if (mapReading.state === 'ready') {
      handledMapSeq.current = true;
      hadMap.current = true;
      seedSideComments(editor, mapReading.value);
      store.setState((prev) => (prev.target?.sessionId === target.sessionId ? { ...prev, mapView: mapReading.value.view } : prev));
      resetStageForSide(editor, target.autoPlayNext);
    } else if (mapReading.state === 'failed' && !notFoundSubMap) {
      handledMapSeq.current = true;
      if (!hadMap.current) store.setState((prev) => ({ ...prev, ...EMPTY_SESSION }));
      editor.presenter.getState().say(mapReading.message);
    }
  }, [comparisonReading.state, mapReading, notFoundSubMap, target.sessionId, target.autoPlayNext, store, editor]);

  useEffect(() => {
    store.setState((prev) => {
      if (prev.target?.sessionId !== target.sessionId) return prev;
      const nextMapView = mapReading.state === 'ready' ? mapReading.value.view : prev.mapView;
      if (prev.comparison === comparison && prev.mapView === nextMapView && prev.absentMap === absentMap
        && prev.loading === loading && prev.waiting === waiting) return prev;
      return { ...prev, comparison, mapView: nextMapView, absentMap, loading, waiting };
    });
  }, [target.sessionId, comparison, mapReading, absentMap, loading, waiting, store]);
}

export function useBeforeAfter(editor: MapEditor, rootProjectId: string): BeforeAfterController {
  const { t } = useTranslation();
  const stageActive = useStore(editor.presenter, (state) => state.active);
  const { availability, listedOrigin } = useMilestonesProbe(editor, stageActive, rootProjectId);
  const [store] = useState(() => createStore<BeforeAfterStoreState>(() => ({ lastSessionId: 0, ...EMPTY_SESSION })));
  const snap = useStore(store);
  const originId = availability?.offered === true ? availability.origin_id : null;

  const close = useCallback(() => {
    store.setState((prev) => ({ ...prev, ...EMPTY_SESSION }));
    resetStageForSide(editor, false);
  }, [store, editor]);

  const toggle = useCallback(() => {
    if (availability?.reason === 'target_without_origin') {
      editor.presenter.getState().say(t('target.without_origin'));
      return;
    }
    if (originId === null) return;
    if (store.getState().target !== null) {
      close();
      return;
    }
    store.setState((prev) => {
      const sessionId = prev.lastSessionId + 1;
      return {
        lastSessionId: sessionId,
        target: { sessionId, mapSeq: 1, side: 'before', levels: [], gapOpen: false, autoPlayNext: false },
        comparison: null, mapView: null, absentMap: false, loading: true, waiting: false,
      };
    });
  }, [availability, originId, store, close, editor, t]);

  const selectSide = useCallback((next: ComparisonSide, autoPlay = false) => {
    store.setState((prev) => (prev.target === null ? prev : {
      ...prev, target: { ...prev.target, mapSeq: prev.target.mapSeq + 1, side: next, gapOpen: false, autoPlayNext: autoPlay },
    }));
  }, [store]);
  const diveStep = useCallback((stepCode: string) => {
    const num = codeNumber(stepCode);
    if (num === null) return;
    const playing = editor.presenter.getState().player.playing;
    store.setState((prev) => (prev.target === null ? prev : {
      ...prev, target: { ...prev.target, mapSeq: prev.target.mapSeq + 1, levels: [...prev.target.levels, { step: num, above: prev.mapView }], autoPlayNext: playing },
    }));
  }, [editor, store]);
  const surfaceStep = useCallback(() => {
    store.setState((prev) => (prev.target === null ? prev : {
      ...prev, target: { ...prev.target, mapSeq: prev.target.mapSeq + 1, levels: prev.target.levels.slice(0, -1), autoPlayNext: false },
    }));
  }, [store]);
  const toggleGap = useCallback(() => {
    store.setState((prev) => (prev.target === null ? prev : { ...prev, target: { ...prev.target, gapOpen: !prev.target.gapOpen } }));
  }, [store]);

  const { target, comparison, mapView, absentMap, loading, waiting } = snap;
  const active = target !== null;
  const side = target?.side ?? 'before';
  const parentSteps = useMemo(() => target?.levels.map((level) => level.step) ?? [], [target?.levels]);
  const parentStep = parentSteps.at(-1) ?? null;
  const marks = useMemo(
    () => (active && comparison !== null && !absentMap ? marksOf(comparison.difference, side, { parent_step: parentStep }) : null),
    [active, comparison, absentMap, side, parentStep],
  );

  return {
    offered: originId !== null, withoutOrigin: availability?.reason === 'target_without_origin', active, originId, target, store, side,
    parentSteps, parentStep, loading: active ? loading : false, waiting: active ? waiting : false, absentMap: active ? absentMap : false,
    gapOpen: target?.gapOpen ?? false, comparison: active ? comparison : null,
    origin: (active ? comparison?.before.milestone : null) ?? listedOrigin, mapView: active ? mapView : null, marks,
    toggle, close, selectSide, diveStep, surfaceStep, toggleGap,
  };
}

/** Transitions automatically from « Before » to « After » when « Before » finishes playing its closing scene (contrat-api-D.md section 4.9). */
export function useBeforeAfterAutoAdvance(editor: MapEditor, beforeAfter: BeforeAfterController, durations: readonly number[]): void {
  // Two booleans, never the player itself: the stage is drawn again when they change, not at each frame of the clock.
  const playing = useStore(editor.presenter, (state) => state.player.playing);
  const atEnd = useStore(editor.presenter, (state) => durations.length > 0 && state.player.scene === durations.length - 1
    && state.player.elapsed >= (durations[durations.length - 1] ?? 0));
  const wasPlaying = useRef(false);
  useEffect(() => {
    if (!beforeAfter.active || beforeAfter.side !== 'before' || beforeAfter.loading) {
      wasPlaying.current = false;
      return;
    }
    if (playing) {
      wasPlaying.current = true;
      return;
    }
    if (wasPlaying.current && atEnd && beforeAfter.parentSteps.length === 0) {
      wasPlaying.current = false;
      beforeAfter.selectSide('after', true);
    }
  }, [beforeAfter, playing, atEnd]);
}
