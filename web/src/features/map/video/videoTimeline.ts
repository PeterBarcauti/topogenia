// videoTimeline.ts
// Pure deterministic timeline of a presentation video (ADR 097, ADR 131, S-4.1-08, lot 13): bounded pain point texts, duration estimator, each sentence held at least the time the voice says it plus a pause when the video speaks, camera travels, counters, spotlight, passage flights, frame-deduplication keys and WebVTT companion file with escaped `<` and `&`.

import type { Schema } from '../../../api/client.ts';
import type { FlowEdge } from '../canvas/flowElements.ts';
import { LANE_HEADER_WIDTH } from '../model/geometry/constants.ts';
import type { Point, Rect } from '../model/geometry/grid.ts';
import type { Extent, View } from '../model/geometry/viewport.ts';
import type { MapLayout } from '../model/mapLayout.ts';
import { leadQuantity, workQuantity } from '../model/valueStream.ts';
import { frameOf, insideMap, keptOrFramed, travelMs, type Insets, type ZoomBounds } from '../presenter/model/camera.ts';
import { countersAt, leadInUnit, saidNumber, workInUnit } from '../presenter/model/counters.ts';
import { pointOn, traceOf, type Trace } from '../presenter/model/route.ts';
import { exitsOf, scenesOf, scriptOf, type CommentLine, type Names, type Scene } from '../presenter/model/script.ts';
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
   * at least the time to read it and the time it is said plus a short pause. Absent in a silent video, whose sentences
   * follow their reading time alone.
   */
  readonly lineEndsMs?: readonly number[];
}

export interface VideoTimeline {
  readonly map: MapView;
  readonly layout: MapLayout;
  readonly tour: Tour;
  readonly traces: ReadonlyMap<string, Trace>;
  readonly language: string;
  readonly t: TextFn;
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

/** Bounds a pain point description for video subtitles so a 2,000-character note cannot push a step over several minutes. */
export function truncatePainText(text: string, limit = VIDEO_PAIN_CHAR_LIMIT): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  const chars = Array.from(clean);
  if (chars.length <= limit) return clean;
  const slice = chars.slice(0, Math.max(1, limit - 1)).join('');
  const sentenceBreak = Math.max(slice.lastIndexOf('. '), slice.lastIndexOf('! '), slice.lastIndexOf('? '));
  if (sentenceBreak >= Math.floor(limit * 0.45)) return `${slice.slice(0, sentenceBreak + 1).trimEnd()}…`;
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

function computeCameraSchedule(
  scenes: readonly Scene[],
  layout: MapLayout,
  tour: Tour,
  map: MapView,
  traces: ReadonlyMap<string, Trace>,
  screen: Extent,
  speed: number,
): { fromView: View; toView: View; travelDurationMs: number }[] {
  const room: Rect = { x: -LANE_HEADER_WIDTH, y: 0, width: layout.width + LANE_HEADER_WIDTH, height: layout.height };
  const framed = { scenes, layout, tour, map, traces };
  const fallback: View = { x: PRESENTER_INSETS.left, y: PRESENTER_INSETS.top, zoom: 1 };
  let current: View | null = null;
  return scenes.map((scene, index) => {
    const bounds = scene.kind === 'opening' || scene.kind === 'closing' ? WIDE_ZOOM : CLOSE_ZOOM;
    const boxes = boxesOf(framed, index);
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
  readonly language: string;
  readonly t: TextFn;
  readonly settings: VideoExportSettings;
  readonly comments?: Readonly<Record<string, readonly CommentLine[]>>;
  /** With the voice (lot 13): the time each sentence takes said, in real milliseconds, by the sentence as shown; absent for a silent video. */
  readonly voiceMs?: ReadonlyMap<string, number>;
}

/** Where each sentence of a scene ends with the voice: its reading time, or the time it is said plus the pause when that is longer. */
function voicedLineEnds(lines: readonly string[], voiceMs: ReadonlyMap<string, number>, speed: number): number[] {
  let end = 0;
  return lines.map((line) => {
    const read = Math.round(lineMs(line) / speed);
    const said = voiceMs.get(line);
    end += said === undefined ? read : Math.max(read, Math.ceil(said + VIDEO_VOICE_PAUSE_MS));
    return end;
  });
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
  const context = {
    map: boundedMap, tour, names: namesOfLayout(input.layout), t: input.t, language: input.language,
    ...(input.comments === undefined ? {} : { comments: input.comments }),
  };
  const cameras = computeCameraSchedule(rawScenes, input.layout, tour, boundedMap, traces, screen, speed);
  const stepLane = new Map(boundedMap.steps.map((step) => [step.id, step.lane_id]));
  let cursorMs = 0;
  const scenes = rawScenes.map((scene, index): VideoScenePlan => {
    const muted = (scene.kind === 'step' && !input.settings.stepMessages) || (scene.kind === 'passage' && !input.settings.flowMessages);
    const lines = muted ? [] : scriptOf(scene, context).lines;
    const litFlows = scene.kind === 'passage' ? tour.stops[scene.stop]?.next?.flows ?? [] : [];
    const maxLength = Math.max(0, ...litFlows.map((flowId) => traces.get(flowId)?.total ?? 0));
    const storyDurationMs = sceneMs(scene, lines, maxLength);
    const lineEndsMs = input.voiceMs === undefined ? undefined : voicedLineEnds(lines, input.voiceMs, speed);
    const realDurationMs = Math.max(1, Math.round(storyDurationMs / speed), lineEndsMs?.at(-1) ?? 0);
    const startMs = cursorMs;
    cursorMs += realDurationMs;
    const spot = spotOf(scene, tour, edges);
    const cam = cameras[index] ?? { fromView: { x: 0, y: 0, zoom: 1 }, toView: { x: 0, y: 0, zoom: 1 }, travelDurationMs: 0 };
    return {
      index, scene, lines, storyDurationMs, realDurationMs, startMs, endMs: cursorMs, spot,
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
    map: boundedMap, layout: input.layout, tour, traces, language: input.language, t: input.t,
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
    const cargoText = at < 1 && figure.documents.length > 0 ? figure.documents.join(' · ') : null;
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
