// usePresentation.ts
// The presentation of the map shown (ADR 097, F-125, IV.J): the map laid out in the language shown with gateway exit shares kept (F-125), its tour from the step chosen, its scenes and what each says in that language (the comments of presentation of its steps included, ADR 099; nothing for the steps, or for the ways between them, while the presenter turned their messages off, lot J10), enriched in « Before and after » mode with the side title, step change notes and closing indicator gap (contrat-api-D.md sections 4.4 to 4.9), their times, the traces of the flows.

import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useStore } from 'zustand';
import type { Schema } from '../../../api/client.ts';
import type { Translate } from '../../../shared/i18n/i18n.ts';
import { codeNumber, type SideMarks } from '../../milestones/model/differences.ts';
import { useShownTexts } from '../state/shownTexts.ts';
import { useTextMeasure } from '../canvas/useTextMeasure.ts';
import type { LaneRows } from '../model/gridShape.ts';
import type { MapLayout } from '../model/mapLayout.ts';
import { useEditor, useMapState } from '../state/EditorContext.tsx';
import {
  beforeAfterClosingLines,
  beforeAfterSideTitle,
  beforeAfterStepNote,
} from './model/beforeAfterMarks.ts';
import { layoutPresentedMap } from './model/presenterLayout.ts';
import { scenesOf, scriptOf, type Names, type Scene, type Script } from './model/script.ts';
import { chunksOf } from './model/subtitles.ts';
import { sceneMs } from './model/timing.ts';
import { tourOf, type Tour } from './model/tour.ts';
import { traceOf, type Trace } from './model/route.ts';
import type { BeforeAfterController } from './useBeforeAfter.ts';

export interface Presentation {
  readonly map: Schema<'MapView'>;
  readonly layout: MapLayout;
  readonly tour: Tour;
  readonly scenes: readonly Scene[];
  readonly scripts: readonly Script[];
  readonly durations: readonly number[];
  /** The sentences of each scene, for the presenter who moves by them. */
  readonly lines: readonly (readonly string[])[];
  readonly traces: ReadonlyMap<string, Trace>;
  /** The language the map is shown in, which the presentation speaks, and its texts. */
  readonly language: string;
  readonly t: Translate;
  readonly marks: SideMarks | null;
  readonly beforeAfter?: BeforeAfterController;
}

/** The names of the map as the layout writes them, in the language shown. */
function namesOf(layout: MapLayout): Names {
  const steps = new Map(layout.steps.map((figure) => [figure.step.id, { label: figure.label, laneId: figure.step.lane_id, code: figure.step.code }]));
  const lanes = new Map(layout.lanes.map((band) => [band.lane.id, { name: band.name, tint: band.tint }]));
  const flows = new Map(layout.flows.map((flow) => [flow.route.id, { text: flow.text, documents: flow.documents }]));
  return { step: (id) => steps.get(id) ?? null, lane: (id) => lanes.get(id) ?? null, flow: (id) => flows.get(id) ?? null };
}

/** No rows kept for a lane: a detail dived into or a before/after side (F-120). */
const NO_ROWS: LaneRows = {};

function enrichBeforeAfterScript(
  scene: Scene,
  base: Script,
  map: Schema<'MapView'>,
  tour: Tour,
  language: string,
  t: Translate,
  comments: Readonly<Record<string, readonly { readonly language: string }[]>> | undefined,
  beforeAfter: BeforeAfterController | undefined,
): Script {
  if (beforeAfter?.active !== true) return base;
  if (scene.kind === 'opening') {
    const head = beforeAfterSideTitle(beforeAfter.side, beforeAfter.origin, language, t);
    return { lines: [...chunksOf(`${head}.`), ...base.lines] };
  }
  if (scene.kind === 'step' && beforeAfter.marks !== null) {
    const stop = tour.stops[scene.stop];
    const step = map.steps.find((candidate) => candidate.id === stop?.stepId);
    const hasManual = step !== undefined && comments?.[step.id]?.some((line) => line.language === language) === true;
    const num = step === undefined ? null : codeNumber(step.code);
    const note = !hasManual && stop?.again !== true && num !== null
      ? beforeAfterStepNote(beforeAfter.marks.steps.get(num), beforeAfter.side, t)
      : null;
    return note === null ? base : { lines: [...base.lines, ...chunksOf(note)] };
  }
  if (scene.kind === 'closing' && beforeAfter.side === 'after' && beforeAfter.comparison !== null) {
    const extra = beforeAfterClosingLines(beforeAfter.comparison, {
      language,
      workdayHours: map.value_stream.work_time.workday_hours,
      t,
    });
    return extra.length === 0 ? base : { lines: [...base.lines, ...extra.flatMap((line) => chunksOf(line))] };
  }
  return base;
}

/** The presentation of the map, made again when the map, the language, the step chosen or before/after state changes. */
export function usePresentation(map: Schema<'MapView'>, beforeAfter?: BeforeAfterController): Presentation {
  const editor = useEditor();
  const { i18n } = useTranslation();
  const language = useMapState((state) => state.shown?.language ?? i18n.language);
  // The rows a lane keeps at least are those of the map of the editor: a detail dived into has none (F-120).
  const own = useMapState((state) => state.map?.id === map.id) && beforeAfter?.active !== true;
  const kept = useMapState((state) => state.rowsAtLeast);
  const rows = own ? kept : NO_ROWS;
  const from = useStore(editor.presenter, (state) => state.from);
  const comments = useStore(editor.presenter, (state) => state.comments[map.id]);
  // The messages of the steps and those of the ways between them, each said or not: the presenter may speak in their place (lot J10).
  const stepMessages = useStore(editor.preferences, (state) => state.presenterStepMessages);
  const flowMessages = useStore(editor.preferences, (state) => state.presenterFlowMessages);
  const measure = useTextMeasure();
  const t = useShownTexts(language);
  const layout = useMemo(() => layoutPresentedMap(map, language, measure, rows), [map, language, measure, rows]);
  const tour = useMemo(() => tourOf(map, from), [map, from]);
  const scenes = useMemo(() => scenesOf(tour), [tour]);
  const scripts = useMemo(() => {
    const context = { map, tour, names: namesOf(layout), t, language, ...(comments === undefined ? {} : { comments }) };
    const silent = (scene: Scene): boolean => (scene.kind === 'step' && !stepMessages) || (scene.kind === 'passage' && !flowMessages);
    return scenes.map((scene): Script => {
      if (silent(scene)) return { lines: [] };
      return enrichBeforeAfterScript(scene, scriptOf(scene, context), map, tour, language, t, comments, beforeAfter);
    });
  }, [map, tour, layout, t, language, scenes, comments, stepMessages, flowMessages, beforeAfter]);
  const traces = useMemo(() => new Map(layout.flows.map((flow) => [flow.route.id, traceOf(flow.route)])), [layout]);
  const durations = useMemo(() => scenes.map((scene, index) => {
    // The flows of a passage fly together: its time is the one of the longest (lot J10, independent review, M6).
    const lit = scene.kind === 'passage' ? tour.stops[scene.stop]?.next?.flows ?? [] : [];
    return sceneMs(scene, scripts[index]?.lines ?? [], Math.max(0, ...lit.map((flow) => traces.get(flow)?.total ?? 0)));
  }), [scenes, scripts, tour, traces]);
  const lines = useMemo(() => scripts.map((script) => script.lines), [scripts]);
  const marks = beforeAfter?.marks ?? null;
  return { map, layout, tour, scenes, scripts, durations, lines, traces, language, t, marks, ...(beforeAfter === undefined ? {} : { beforeAfter }) };
}
