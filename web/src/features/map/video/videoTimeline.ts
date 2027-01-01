// videoTimeline.ts
// Pure deterministic timeline of a presentation video (ADR 097, ADR 131, S-4.1-08, lot 13): bounded pain point texts, duration estimator, each sentence held at least the time the voice says it plus a pause when the video speaks, camera travels, counters, spotlight, passage flights, frame-deduplication keys and WebVTT companion file with escaped `<` and `&`.

import type { Schema } from '../../../api/client.ts';
import { takesHyphen } from '../../../shared/text/lineBreak.ts';
import type { FlowEdge } from '../canvas/flowElements.ts';
import { withNotes } from '../export/svgNotes.ts';
import { LANE_HEADER_WIDTH } from '../model/geometry/constants.ts';
import type { Point, Rect } from '../model/geometry/grid.ts';
import type { Extent, View } from '../model/geometry/viewport.ts';
import type { MapLayout } from '../model/mapLayout.ts';
import { leadQuantity, workQuantity } from '../model/valueStream.ts';
import type { NotesLayout } from '../model/noteLayout.ts';
import { frameOf, insideMap, keptOrFramed, travelMs, type Insets, type ZoomBounds } from '../presenter/model/camera.ts';
import { countersAt, leadInUnit, saidNumber, workInUnit } from '../presenter/model/counters.ts';
import { pointOn, traceOf, type Trace } from '../presenter/model/route.ts';
import { exitsOf, NO_SCRIPT, scenesOf, scriptOf, type CommentLine, type Names, type Scene, type ScriptContext, type ScriptSegment } from '../presenter/model/script.ts';
import type { OtherTexts } from '../presenter/otherTexts.ts';
import { spotOf, type Spot } from '../presenter/model/spotlight.ts';
import { flightMs, lineAt, lineMs, sceneMs } from '../presenter/model/timing.ts';
import { tourOf, type Tour } from '../presenter/model/tour.ts';
import { boxesOf } from '../presenter/usePresenterCamera.ts';
import type { shownTexts } from '../state/shownTexts.ts';
import {
  VIDEO_FPS,
  VIDEO_MAX_DURATION_MS,
  VIDEO_PAIN_CHAR_LIMIT,
  VIDEO_RESOLUTIONS,
  VIDEO_VOICE_PAUSE_MS,
  type VideoExportSettings,
} from './videoTypes.ts';
import { facts } from '../../../shared/i18n/assembly.ts';
import { chainFrom, turnsOf } from '../presenter/sentenceChain.ts';
import { soundKeyOf } from './videoSpeech.ts';

type MapView = Schema<'MapView'>;
type TextFn = Awaited<ReturnType<typeof shownTexts>>;

const PRESENTER_INSETS: Insets = { top: 100, right: 28, bottom: 224, left: 196 };
const CLOSE_ZOOM: ZoomBounds = { min: 0.35, max: 1.25 };
const WIDE_ZOOM: ZoomBounds = { min: 0.08, max: 1 };
const COUNT_UP_MS = 900;
const WRITTEN_WORK_FLOOR = 0.05;
const FORK_DISTANCE = 64;

const easeInOut = (t: number): number => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

export interface VideoForkBadge {
  readonly number: number;
  readonly point: Point;
  readonly followed: boolean;
}

export interface VideoFlightItem {
  readonly flowId: string;
  readonly trace: Trace;
  readonly at: number;
  readonly spark: Point | null;
  readonly cargoText: string | null;
}

export interface VideoCounterCard {
  readonly key: 'work' | 'lead';
  readonly label: string;
  readonly value: string;
  readonly unit: string;
}

export interface VideoScenePlan {
  readonly index: number;
  readonly scene: Scene;
  readonly lines: readonly string[];
  /** The same sentences, one a line, each with the language it is really written in (3.6, lot 13, task 13.29): what chooses its voice. */
  readonly segments: readonly ScriptSegment[];
  readonly storyDurationMs: number;
  readonly realDurationMs: number;
  readonly startMs: number;
  readonly endMs: number;
  readonly spot: Spot;
  readonly fromView: View;
  readonly toView: View;
  readonly travelDurationMs: number;
  readonly maxZoom: number;
  readonly flightDurationMs: number;
  readonly forks: readonly VideoForkBadge[];
  readonly activeLaneId: string | null;
  /**
   * With the voice (lot 13): where each sentence ends, in real milliseconds from the start of the scene, each one shown
   * at least the time to read it and the time it is said plus a short pause; a sentence no voice says (left in a
   * language without a voice, or of no single language) is shown the time to read it, in silence. Absent in a silent
   * video, whose sentences follow their reading time alone.
   */
  readonly lineEndsMs?: readonly number[];
}

export interface VideoTimeline {
  readonly map: MapView;
  readonly layout: MapLayout;
  /** The workshop notes drawn in the scenes, never said nor written in the subtitles (3.6, lot 13); absent when the map has none or the video hides them. */
  readonly notes?: NotesLayout;
  readonly tour: Tour;
  readonly traces: ReadonlyMap<string, Trace>;
  readonly language: string;
  readonly t: TextFn;
  /** The texts of the other languages the map is written in (task 13.29), for the voice alone: what the video and the slides made from this timeline write never depends on them. */
  readonly texts?: OtherTexts;
  /** False when `t` does not hold the texts of the language shown (it has none of its own): no voice of that language says them (task 13.29). */
  readonly shownTexts?: boolean;
  readonly speed: number;
  readonly screen: Extent;
  readonly scenes: readonly VideoScenePlan[];
  readonly totalDurationMs: number;
  readonly totalFrames: number;
  readonly withinLimit: boolean;
}

export interface VideoFrameState {
  readonly frameIndex: number;
  readonly timeMs: number;
  readonly sceneIndex: number;
  readonly scene: VideoScenePlan;
  readonly view: View;
  readonly subtitle: string;
  readonly counters: readonly VideoCounterCard[] | null;
  readonly flights: readonly VideoFlightItem[];
  readonly redrawKey: string;
}

const SENTENCE_END = /\p{Sentence_Terminal}/gu;

/** True for a sign of the class of the points (`.`, `．`, `﹒`, `․`): its compatibility form is the full stop. */
const isPoint = (sign: string): boolean => sign.normalize('NFKC') === '.';

/** What a list number may follow: the start of the text, a space, the end of another sentence, an opening or separating sign. */
const BEFORE_LIST_NUMBER = /(^|[\s：:、\p{Ps}\p{Sentence_Terminal}])$/u;

/**
 * True when a point written with no space after it does not end a sentence (rule SB6 of the boundaries of the sentences
 * of Unicode, and the use of administrative texts): the point before a digit (« 3.5 », « 3．5 », « 令和５．９．25 », « Ver.1.0 »),
 * or the point after the number that heads a list item (« １．手順 », « 手順。２．確認 »). A sign that is not a point
 * (« 。 », « ！ », « ？ ») always ends a sentence, between two digits too.
 */
function pointInNumber(text: string, at: number, after: number): boolean {
  if (/^\p{Nd}/u.test(text.slice(after))) return true;
  const run = /\p{Nd}+$/u.exec(text.slice(0, at));
  return run !== null && BEFORE_LIST_NUMBER.test(text.slice(0, run.index));
}

/**
 * Where the last sentence of a text ends, as the index after its sign; 0 without one. A sign of the sentence-final class
 * ends a sentence before a space, as ever (« fin. Suite »; a point inside « 3.5 » does not), and by itself when it is a
 * sign of a writing without spaces (the full stop of the ideographic and the full-width forms), which no space follows,
 * unless it is a point that belongs to a number.
 */
function lastSentenceEnd(text: string): number {
  let end = 0;
  for (const sign of text.matchAll(SENTENCE_END)) {
    const after = sign.index + sign[0].length;
    const alone = !takesHyphen(sign[0]) && !(isPoint(sign[0]) && pointInNumber(text, sign.index, after));
    if (text[after] === ' ' || alone) end = after;
  }
  return end;
}

/** Bounds a pain point description for video subtitles so a 2,000-character note cannot push a step over several minutes. */
export function truncatePainText(text: string, limit = VIDEO_PAIN_CHAR_LIMIT): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  const chars = Array.from(clean);
  if (chars.length <= limit) return clean;
  const slice = chars.slice(0, Math.max(1, limit - 1)).join('');
  const sentenceEnd = lastSentenceEnd(slice);
  if (sentenceEnd > 0 && sentenceEnd - 1 >= Math.floor(limit * 0.45)) return `${slice.slice(0, sentenceEnd).trimEnd()}…`;
  const wordBreak = slice.lastIndexOf(' ');
  const cut = wordBreak >= Math.floor(limit * 0.5) ? slice.slice(0, wordBreak) : slice;
  return `${cut.trimEnd()}…`;
}

export function boundedMapForVideo(map: MapView, limit = VIDEO_PAIN_CHAR_LIMIT): MapView {
  return {
    ...map,
    steps: map.steps.map((step) => ({
      ...step,
      markers: {
        ...step.markers,
        pain_points: step.markers.pain_points.map((pain) => ({
          ...pain,
          description: truncatePainText(pain.description, limit),
        })),
      },
    })),
  };
}

function namesOfLayout(layout: MapLayout): Names {
  const steps = new Map(layout.steps.map((figure) => [figure.step.id, { label: figure.label, laneId: figure.step.lane_id, code: figure.step.code }]));
  const lanes = new Map(layout.lanes.map((band) => [band.lane.id, { name: band.name, tint: band.tint }]));
  const flows = new Map(layout.flows.map((flow) => [flow.route.id, { text: flow.text, documents: flow.documents }]));
  return { step: (id) => steps.get(id) ?? null, lane: (id) => lanes.get(id) ?? null, flow: (id) => flows.get(id) ?? null };
}

/**
 * The context the story of a timeline is said in (lot 10): its bounded map, its tour, the names of its layout, its texts
 * and its language, with the comments of presentation read; the one the video says its scenes in and the slides write
 * theirs in, so that both say one text.
 */
export function scriptContextOf(
  timeline: Pick<VideoTimeline, 'map' | 'layout' | 'tour' | 't' | 'language' | 'texts' | 'shownTexts'>,
  comments?: Readonly<Record<string, readonly CommentLine[]>>,
): ScriptContext {
  return {
    map: timeline.map, tour: timeline.tour, names: namesOfLayout(timeline.layout), t: timeline.t, language: timeline.language,
    ...(timeline.texts === undefined ? {} : { texts: timeline.texts }), ...(timeline.shownTexts === undefined ? {} : { shownTexts: timeline.shownTexts }),
    ...(comments === undefined ? {} : { comments }),
  };
}

function forksForScene(map: MapView, tour: Tour, traces: ReadonlyMap<string, Trace>, scene: Scene): VideoForkBadge[] {
  if (scene.kind !== 'step') return [];
  const stop = tour.stops[scene.stop];
  const step = map.steps.find((candidate) => candidate.id === stop?.stepId);
  if (stop === undefined || step === undefined || (step.type !== 'decision' && step.type !== 'inclusive')) return [];
  const exits = exitsOf(map, step.id);
  if (exits.length < 2) return [];
  const followed = stop.next?.flows[0] ?? null;
  return exits.flatMap((exit, index) => {
    const trace = traces.get(exit.id);
    if (trace === undefined) return [];
    const point = pointOn(trace, Math.min(0.5, FORK_DISTANCE / Math.max(1, trace.total)));
    return [{ number: index + 1, point, followed: exit.id === followed }];
  });
}

/** The views of the scenes and the travels between them; the views of the whole map hold its notes too, and no view goes past them. */
function computeCameraSchedule(
  scenes: readonly Scene[],
  layout: MapLayout,
  notes: NotesLayout | null,
  tour: Tour,
  map: MapView,
  traces: ReadonlyMap<string, Trace>,
  screen: Extent,
  speed: number,
): { fromView: View; toView: View; travelDurationMs: number }[] {
  const room: Rect = withNotes({ x: -LANE_HEADER_WIDTH, y: 0, width: layout.width + LANE_HEADER_WIDTH, height: layout.height }, notes);
  const framed = { scenes, layout, tour, map, traces };
  const fallback: View = { x: PRESENTER_INSETS.left, y: PRESENTER_INSETS.top, zoom: 1 };
  let current: View | null = null;
  return scenes.map((scene, index) => {
    const wide = scene.kind === 'opening' || scene.kind === 'closing';
    const bounds = wide ? WIDE_ZOOM : CLOSE_ZOOM;
    const boxes = wide && notes !== null ? [...boxesOf(framed, index), notes.bounds] : boxesOf(framed, index);
    if (current === null) {
      const initial = frameOf(boxes, screen, PRESENTER_INSETS, bounds) ?? fallback;
      const settled = insideMap(initial, room, boxes, screen, PRESENTER_INSETS);
      current = settled;
      return { fromView: settled, toView: settled, travelDurationMs: 0 };
    }
    const chosen = keptOrFramed(current, boxes, screen, PRESENTER_INSETS, bounds);
    if (chosen === null || chosen === current) {
      return { fromView: current, toView: current, travelDurationMs: 0 };
    }
    const target = insideMap(chosen, room, boxes, screen, PRESENTER_INSETS);
    const rawTravel = travelMs(current, target, screen);
    const travelDurationMs = rawTravel === 0 ? 0 : Math.max(250, Math.round(rawTravel / speed));
    const previous = current;
    current = target;
    return { fromView: previous, toView: target, travelDurationMs };
  });
}

export interface TimelineBuildInput {
  readonly map: MapView;
  readonly layout: MapLayout;
  /** The workshop notes laid out over the map; null or absent, none is drawn. */
  readonly notes?: NotesLayout | null;
  readonly language: string;
  readonly t: TextFn;
  readonly settings: VideoExportSettings;
  readonly comments?: Readonly<Record<string, readonly CommentLine[]>>;
  /**
   * With the voice (lot 13): the time each sentence takes said, in real milliseconds, by the key of its sound
   * (`soundKeyOf`: the sentence as shown, when it is written in the language shown); absent for a silent video.
   */
  readonly voiceMs?: ReadonlyMap<string, number>;
  /** The texts of the other languages the map is written in, read before (task 13.29); absent, a sentence left in one of them is not said. What is written is the same with or without them. */
  readonly texts?: OtherTexts;
  /** False when `t` does not hold the texts of the language shown: see `ScriptContext.shownTexts`. */
  readonly shownTexts?: boolean;
}

/** Where each sentence of a scene ends with the voice: its reading time, or the time it is said plus the pause when that is longer. */
function voicedLineEnds(segments: readonly ScriptSegment[], shown: string, voiceMs: ReadonlyMap<string, number>, speed: number): number[] {
  const ends: number[] = [];
  let end = 0;
  for (let index = 0; index < segments.length; index++) {
    const segment = segments[index];
    if (segment === undefined) break;
    const read = Math.round(lineMs(segment.text) / speed);
    const said = voiceMs.get(soundKeyOf(segment.onward ?? segment.text, segment.actualLanguage, shown));
    const { last, counts } = chainFrom(segments, index);
    if (said !== undefined && last > index) {
      // A sentence said in one go over several subtitles (3.7): each next subtitle is shown when the voice reaches it, the pause after the last.
      for (const turn of turnsOf(said / 1000, counts)) ends.push(end + turn);
      end += Math.ceil(said + VIDEO_VOICE_PAUSE_MS);
      index = last;
    } else end += said === undefined ? read : Math.max(read, Math.ceil(said + VIDEO_VOICE_PAUSE_MS));
    ends.push(end);
  }
  return ends;
}

/** The sentence shown at a real time of a scene with the voice: the one whose time it is, the last one until the scene ends; -1 without sentences. */
function lineAtEnds(ends: readonly number[], elapsedMs: number): number {
  const index = ends.findIndex((end) => elapsedMs < end);
  return index >= 0 ? index : ends.length - 1;
}

export function buildVideoTimeline(input: TimelineBuildInput): VideoTimeline {
  const boundedMap = boundedMapForVideo(input.map);
  const speed = input.settings.speed > 0 ? input.settings.speed : 1;
  const resolution = VIDEO_RESOLUTIONS[input.settings.resolution];
  const screen: Extent = { width: resolution.width, height: resolution.height };
  const tour = tourOf(boundedMap, input.settings.fromStepId ?? null);
  const rawScenes = scenesOf(tour);
  const traces = new Map(input.layout.flows.map((flow) => [flow.route.id, traceOf(flow.route)]));
  const edges: FlowEdge[] = boundedMap.flows.map((flow) => ({ id: flow.id, source: flow.source_step_id, target: flow.target_step_id, type: 'flow' }));
  const spoken = { ...(input.texts === undefined ? {} : { texts: input.texts }), ...(input.shownTexts === undefined ? {} : { shownTexts: input.shownTexts }) };
  const context = scriptContextOf({ map: boundedMap, layout: input.layout, tour, t: input.t, language: input.language, ...spoken }, input.comments);
  const cameras = computeCameraSchedule(rawScenes, input.layout, input.notes ?? null, tour, boundedMap, traces, screen, speed);
  const stepLane = new Map(boundedMap.steps.map((step) => [step.id, step.lane_id]));
  let cursorMs = 0;
  const scenes = rawScenes.map((scene, index): VideoScenePlan => {
    const muted = (scene.kind === 'step' && !input.settings.stepMessages) || (scene.kind === 'passage' && !input.settings.flowMessages);
    const { lines, segments } = muted ? NO_SCRIPT : scriptOf(scene, context);
    const litFlows = scene.kind === 'passage' ? tour.stops[scene.stop]?.next?.flows ?? [] : [];
    const maxLength = Math.max(0, ...litFlows.map((flowId) => traces.get(flowId)?.total ?? 0));
    const storyDurationMs = sceneMs(scene, lines, maxLength);
    const lineEndsMs = input.voiceMs === undefined ? undefined : voicedLineEnds(segments, input.language, input.voiceMs, speed);
    const realDurationMs = Math.max(1, Math.round(storyDurationMs / speed), lineEndsMs?.at(-1) ?? 0);
    const startMs = cursorMs;
    cursorMs += realDurationMs;
    const spot = spotOf(scene, tour, edges);
    const cam = cameras[index] ?? { fromView: { x: 0, y: 0, zoom: 1 }, toView: { x: 0, y: 0, zoom: 1 }, travelDurationMs: 0 };
    return {
      index, scene, lines, segments, storyDurationMs, realDurationMs, startMs, endMs: cursorMs, spot,
      fromView: cam.fromView, toView: cam.toView, travelDurationMs: Math.min(realDurationMs, cam.travelDurationMs),
      maxZoom: Math.max(cam.fromView.zoom, cam.toView.zoom),
      flightDurationMs: scene.kind === 'passage' ? flightMs(maxLength) : 0,
      forks: forksForScene(boundedMap, tour, traces, scene),
      activeLaneId: spot.presented === null ? null : (stepLane.get(spot.presented) ?? null),
      ...(lineEndsMs === undefined ? {} : { lineEndsMs }),
    };
  });
  const totalDurationMs = cursorMs;
  const totalFrames = totalDurationMs === 0 ? 0 : Math.max(1, Math.ceil((totalDurationMs / 1000) * VIDEO_FPS));
  return {
    map: boundedMap, layout: input.layout, ...(input.notes == null ? {} : { notes: input.notes }), tour, traces, language: input.language, t: input.t, ...spoken,
    speed, screen, scenes, totalDurationMs, totalFrames, withinLimit: totalDurationMs <= VIDEO_MAX_DURATION_MS,
  };
}

function interpolateView(from: View, to: View, screen: Extent, progress: number): View {
  if (progress >= 1) return to;
  if (progress <= 0) return from;
  const eased = easeInOut(progress);
  const fromCx = (screen.width / 2 - from.x) / from.zoom;
  const fromCy = (screen.height / 2 - from.y) / from.zoom;
  const toCx = (screen.width / 2 - to.x) / to.zoom;
  const toCy = (screen.height / 2 - to.y) / to.zoom;
  const cx = fromCx + (toCx - fromCx) * eased;
  const cy = fromCy + (toCy - fromCy) * eased;
  const zoom = from.zoom * (to.zoom / from.zoom) ** eased;
  return { x: screen.width / 2 - cx * zoom, y: screen.height / 2 - cy * zoom, zoom };
}

function countersForFrame(timeline: VideoTimeline, plan: VideoScenePlan, realElapsedMs: number): readonly VideoCounterCard[] | null {
  const { map, tour, t, language } = timeline;
  const whole = countersAt(map, tour, tour.stops.length - 1);
  if (plan.scene.kind === 'opening' || (whole.workMinutes === 0 && whole.leadHours === 0)) return null;
  const stop = plan.scene.kind === 'closing' ? tour.stops.length - 1 : plan.scene.stop;
  const now = countersAt(map, tour, stop);
  const before = countersAt(map, tour, stop - 1);
  const done = plan.scene.kind === 'step' ? Math.min(1, Math.max(0, realElapsedMs / COUNT_UP_MS)) : 1;
  const work = before.workMinutes + (now.workMinutes - before.workMinutes) * done;
  const lead = before.leadHours + (now.leadHours - before.leadHours) * done;
  if (work < WRITTEN_WORK_FLOOR && lead === 0) return null;
  const writing = { language, workdayHours: map.value_stream.work_time.workday_hours, t };
  const workQ = workQuantity(work, writing);
  const leadQ = leadQuantity(lead, writing);
  return [
    { key: 'work', label: t('presenter.counters.work'), value: saidNumber(workInUnit(work), language), unit: workQ.unit },
    { key: 'lead', label: t('presenter.counters.lead'), value: saidNumber(leadInUnit(lead, writing.workdayHours), language), unit: leadQ.unit },
  ];
}

function flightsForFrame(timeline: VideoTimeline, plan: VideoScenePlan, storyElapsedMs: number): readonly VideoFlightItem[] {
  if (plan.scene.kind !== 'passage' || plan.flightDurationMs <= 0) return [];
  const flows = timeline.tour.stops[plan.scene.stop]?.next?.flows ?? [];
  const rawProgress = Math.min(1, Math.max(0, storyElapsedMs / plan.flightDurationMs));
  const quantized = Math.round(rawProgress * 400) / 400;
  const at = easeInOut(quantized);
  return flows.flatMap((flowId): VideoFlightItem[] => {
    const trace = timeline.traces.get(flowId);
    const figure = timeline.layout.flows.find((candidate) => candidate.route.id === flowId);
    if (trace === undefined || figure === undefined) return [];
    const spark = at < 1 ? pointOn(trace, at) : null;
    const named = figure.documents.filter((document) => document.trim() !== '');
    const cargoText = at < 1 && named.length > 0 ? facts(named, timeline.t) : null;
    return [{ flowId, trace, at, spark, cargoText }];
  });
}

function locateScene(scenes: readonly VideoScenePlan[], timeMs: number): VideoScenePlan | undefined {
  let low = 0;
  let high = scenes.length - 1;
  while (low <= high) {
    const mid = (low + high) >>> 1;
    const candidate = scenes[mid];
    if (candidate === undefined) break;
    if (timeMs < candidate.startMs) high = mid - 1;
    else if (timeMs >= candidate.endMs && mid < scenes.length - 1) low = mid + 1;
    else return candidate;
  }
  return scenes.at(-1);
}

export function frameStateAt(timeline: VideoTimeline, frameIndex: number): VideoFrameState {
  const timeMs = (frameIndex * 1000) / VIDEO_FPS;
  const plan = locateScene(timeline.scenes, timeMs);
  if (plan === undefined) {
    throw new Error('Cannot compute a video frame on an empty timeline.');
  }
  const realElapsedMs = Math.max(0, Math.min(plan.realDurationMs - 0.001, timeMs - plan.startMs));
  const storyElapsedMs = realElapsedMs * timeline.speed;
  const travelProgress = plan.travelDurationMs <= 0 ? 1 : Math.min(1, realElapsedMs / plan.travelDurationMs);
  const view = interpolateView(plan.fromView, plan.toView, timeline.screen, travelProgress);
  const lineIndex = plan.lineEndsMs === undefined ? lineAt(plan.lines, storyElapsedMs) : lineAtEnds(plan.lineEndsMs, realElapsedMs);
  const subtitle = lineIndex >= 0 ? (plan.lines[lineIndex] ?? '') : '';
  const counters = countersForFrame(timeline, plan, realElapsedMs);
  const flights = flightsForFrame(timeline, plan, storyElapsedMs);
  const counterKey = counters === null ? 'none' : counters.map((card) => `${card.value}:${card.unit}`).join('|');
  const flightKey = flights.map((item) => item.at.toFixed(4)).join(',');
  const viewKey = `${view.x.toFixed(2)},${view.y.toFixed(2)},${view.zoom.toFixed(4)}`;
  const redrawKey = `${String(plan.index)}#${viewKey}#${String(lineIndex)}#${counterKey}#${flightKey}`;
  return { frameIndex, timeMs, sceneIndex: plan.index, scene: plan, view, subtitle, counters, flights, redrawKey };
}

function formatVttTimestamp(ms: number): string {
  const whole = Math.max(0, Math.round(ms));
  const hours = Math.floor(whole / 3_600_000);
  const minutes = Math.floor((whole % 3_600_000) / 60_000);
  const seconds = Math.floor((whole % 60_000) / 1000);
  const millis = whole % 1000;
  const pad2 = (n: number) => String(n).padStart(2, '0');
  return `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}.${String(millis).padStart(3, '0')}`;
}

function escapeVttCueText(raw: string): string {
  return raw
    .replace(/-->/g, '->')
    .replace(/[\r\n]+/g, ' ')
    .trim()
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;');
}

/** The start and the end of each sentence of a scene in the video: on the times of the voice when it speaks, else on the reading times. */
function cueSpans(plan: VideoScenePlan, speed: number): [number, number][] {
  const last = plan.lines.length - 1;
  const ends = plan.lineEndsMs;
  if (ends !== undefined) {
    return plan.lines.map((_, index) => [
      plan.startMs + (index === 0 ? 0 : (ends[index - 1] ?? 0)),
      index === last ? plan.endMs : plan.startMs + (ends[index] ?? 0),
    ]);
  }
  let storyCursor = 0;
  return plan.lines.map((line, index) => {
    const startMs = plan.startMs + Math.round(storyCursor / speed);
    storyCursor += lineMs(line);
    const rawEnd = plan.startMs + Math.round(storyCursor / speed);
    return [startMs, index === last ? plan.endMs : Math.min(plan.endMs, Math.max(startMs + 1, rawEnd))];
  });
}

/** Builds the companion WebVTT subtitle file with permanent classification metadata (`S-4.1-08`) and escaped cue text. */
export function buildWebVtt(timeline: VideoTimeline, classification: string): string {
  const safeClassification = classification.replace(/-->/g, '->').replace(/[\r\n]+/g, ' ').trim();
  const blocks = ['WEBVTT', '', `NOTE ${safeClassification}`];
  let cueNumber = 1;
  for (const plan of timeline.scenes) {
    const spans = cueSpans(plan, timeline.speed);
    plan.lines.forEach((line, index) => {
      const text = escapeVttCueText(line);
      const [startMs, endMs] = spans[index] ?? [0, 0];
      if (text !== '' && endMs > startMs) {
        blocks.push('', String(cueNumber), `${formatVttTimestamp(startMs)} --> ${formatVttTimestamp(endMs)}`, text);
        cueNumber += 1;
      }
    });
  }
  return `${blocks.join('\n')}\n`;
}

/** Formats an estimated duration in milliseconds as a readable `mm:ss` string. */
export function formatVideoDuration(durationMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(durationMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes)}:${String(seconds).padStart(2, '0')}`;
}
