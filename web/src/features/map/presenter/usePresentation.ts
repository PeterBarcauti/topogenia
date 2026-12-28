// usePresentation.ts
// The presentation of the map shown (ADR 097, F-125, IV.J): the map turned towards the language shown, its pain points and its documents where they are translated (lot 13), and laid out in it with gateway exit shares kept (F-125), its tour from the step chosen, its scenes and what each says in that language (the comments of presentation of its steps included, ADR 099; nothing for the steps, or for the ways between them, while the presenter turned their messages off, lot J10), enriched in « Before and after » mode with the side title, step change notes and closing indicator gap (contrat-api-D.md sections 4.4 to 4.9), their times, the traces of the flows.

import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useStore } from 'zustand';
import type { Schema } from '../../../api/client.ts';
import type { Translate } from '../../../shared/i18n/i18n.ts';
import { codeNumber, type SideMarks } from '../../milestones/model/differences.ts';
import { useShownTexts } from '../state/shownTexts.ts';
import { useTextMeasure } from '../canvas/useTextMeasure.ts';
import { mapInLanguage } from '../export/translatedMap.ts';
import type { LaneRows } from '../model/gridShape.ts';
import type { MapLayout } from '../model/mapLayout.ts';
import { layoutNotes, type NotesLayout } from '../model/noteLayout.ts';
import { useEditor, useMapState } from '../state/EditorContext.tsx';
import {
  beforeAfterClosingLines,
  beforeAfterSideTitle,
  beforeAfterStepNote,
} from './model/beforeAfterMarks.ts';
import { commentsLeftOut } from './model/forecast.ts';
import { layoutPresentedMap } from './model/presenterLayout.ts';
import { NO_SCRIPT, otherLanguagesOf, scenesOf, scriptFrom, scriptOf, segmentsOf, sentenceOf, type Names, type Scene, type Script, type ScriptContext, type Sentence } from './model/script.ts';
import { textsAre, useOtherTexts, useTextsAwaited } from './otherTexts.ts';
import { sceneMs } from './model/timing.ts';
import { tourOf, type Tour } from './model/tour.ts';
import { traceOf, type Trace } from './model/route.ts';
import type { BeforeAfterController } from './useBeforeAfter.ts';

export interface Presentation {
  /** The map presented, its pain points and its documents in the language shown where they are translated (lot 13). */
  readonly map: Schema<'MapView'>;
  readonly layout: MapLayout;
  /** The workshop notes seen on the stage, never said (3.6, lot 13); null when the map has none, when the person hides them, and in « Before and after ». */
  readonly notes: NotesLayout | null;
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
  /** The comments of presentation of the tour that are not said: written, and without a line in the language shown (task 13.29). */
  readonly leftOutComments: number;
  /**
   * The texts the sentences are made of are awaited (task 13.29): those of the language shown, or those of another
   * language the map is written in, are not read yet. The voice waits for them a moment before it says anything.
   */
  readonly textsAwaited: boolean;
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

/**
 * The script of a scene of « Before and after »: the title of the side before the opening, the note of a step changed
 * after its sentences, the gap of the indicators after the closing. Each sentence added has its real language as any
 * other (task 13.29). The name of a milestone, which nobody translates and whose language the contract does not tell,
 * is taken as written in the language the map was entered in: the likeliest one, not a certain one (a milestone named
 * in another language, or before the language of origin of the map was changed, is said by the voice of that
 * language of origin; a limit told in the report of the task, which only a language kept on the milestone would lift).
 */
function enrichBeforeAfterScript(scene: Scene, base: Script, context: ScriptContext, beforeAfter: BeforeAfterController | undefined): Script {
  if (beforeAfter?.active !== true) return base;
  const { map, tour, language, t, comments } = context;
  const said = (text: string): Sentence => ({ text, actualLanguage: context.shownTexts === false ? null : language, source: 'sentence', t });
  if (scene.kind === 'opening') {
    const named = beforeAfter.side === 'before' && beforeAfter.origin !== null;
    const head = sentenceOf(context, named ? [map.source_language] : [], (wording) => `${beforeAfterSideTitle(beforeAfter.side, beforeAfter.origin, wording.language, wording.t)}.`);
    return scriptFrom([...segmentsOf(head), ...base.segments]);
  }
  if (scene.kind === 'step' && beforeAfter.marks !== null) {
    const stop = tour.stops[scene.stop];
    const step = map.steps.find((candidate) => candidate.id === stop?.stepId);
    const hasManual = step !== undefined && comments?.[step.id]?.some((line) => line.language.toLowerCase() === language.toLowerCase()) === true;
    const num = step === undefined ? null : codeNumber(step.code);
    const note = !hasManual && stop?.again !== true && num !== null
      ? beforeAfterStepNote(beforeAfter.marks.steps.get(num), beforeAfter.side, t)
      : null;
    return note === null ? base : scriptFrom([...base.segments, ...segmentsOf(said(note))]);
  }
  if (scene.kind === 'closing' && beforeAfter.side === 'after' && beforeAfter.comparison !== null) {
    const extra = beforeAfterClosingLines(beforeAfter.comparison, {
      language,
      workdayHours: map.value_stream.work_time.workday_hours,
      t,
    });
    return extra.length === 0 ? base : scriptFrom([...base.segments, ...extra.flatMap((line) => segmentsOf(said(line)))]);
  }
  return base;
}

/** The presentation of the map, made again when the map, the language, the step chosen or before/after state changes. */
export function usePresentation(asWritten: Schema<'MapView'>, beforeAfter?: BeforeAfterController): Presentation {
  const editor = useEditor();
  const { i18n } = useTranslation();
  const language = useMapState((state) => state.shown?.language ?? i18n.language);
  // What the room reads and hears of the pain points and the documents is in the language shown where they are translated, as on the slides (lot 13).
  const map = useMemo(() => mapInLanguage(asWritten, language), [asWritten, language]);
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
  const layout = useMemo(() => layoutPresentedMap(map, language, measure, t, rows), [map, language, measure, t, rows]);
  const unseen = useStore(editor.preferences, (state) => state.hideNotes) || beforeAfter?.active === true;
  const notes = useMemo(() => (unseen ? null : layoutNotes(map.notes, layout, language, measure)), [unseen, map.notes, layout, language, measure]);
  const tour = useMemo(() => tourOf(map, from), [map, from]);
  const scenes = useMemo(() => scenesOf(tour), [tour]);
  // The texts of the languages the map is written in beside the one shown: a text not translated is said in its own (task 13.29).
  const others = useMemo(() => otherLanguagesOf(map, language), [map, language]);
  const { texts, ready: othersRead } = useOtherTexts(others);
  // The texts of the language shown come a moment after the first image: until then those of the interface stand in, and are not said as its own.
  const shownTexts = textsAre(t, language);
  const scripts = useMemo(() => {
    const context: ScriptContext = { map, tour, names: namesOf(layout), t, language, texts, shownTexts, ...(comments === undefined ? {} : { comments }) };
    const silent = (scene: Scene): boolean => (scene.kind === 'step' && !stepMessages) || (scene.kind === 'passage' && !flowMessages);
    return scenes.map((scene): Script => {
      if (silent(scene)) return NO_SCRIPT;
      return enrichBeforeAfterScript(scene, scriptOf(scene, context), context, beforeAfter);
    });
  }, [map, tour, layout, t, language, texts, shownTexts, scenes, comments, stepMessages, flowMessages, beforeAfter]);
  const traces = useMemo(() => new Map(layout.flows.map((flow) => [flow.route.id, traceOf(flow.route)])), [layout]);
  const durations = useMemo(() => scenes.map((scene, index) => {
    // The flows of a passage fly together: its time is the one of the longest (lot J10, independent review, M6).
    const lit = scene.kind === 'passage' ? tour.stops[scene.stop]?.next?.flows ?? [] : [];
    return sceneMs(scene, scripts[index]?.lines ?? [], Math.max(0, ...lit.map((flow) => traces.get(flow)?.total ?? 0)));
  }), [scenes, scripts, tour, traces]);
  const lines = useMemo(() => scripts.map((script) => script.lines), [scripts]);
  const marks = beforeAfter?.marks ?? null;
  const leftOutComments = useMemo(() => commentsLeftOut(tour, comments, language, { stepMessages, flowMessages }), [tour, comments, language, stepMessages, flowMessages]);
  // Texts made for another language than the one shown are on their way; a language without texts of its own waits for nothing.
  const shownOnTheWay = !shownTexts && (t as { readonly lng?: unknown }).lng !== language;
  const textsAwaited = useTextsAwaited(!othersRead || shownOnTheWay, `${language}\n${others.join('\n')}`);
  return { map, layout, notes, tour, scenes, scripts, durations, lines, traces, language, t, marks, leftOutComments, textsAwaited, ...(beforeAfter === undefined ? {} : { beforeAfter }) };
}
