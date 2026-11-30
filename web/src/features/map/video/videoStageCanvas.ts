// videoStageCanvas.ts
// Scene SVG rasterizer and Canvas 2D compositor for presentation video frames (ADR 097, ADR 131, S-4.1-08): charter tokens read from `:root` with zero colour literals outside `tokens.css`, one `ImageBitmap` at a time closed on scene change, masked passage light with spark and cargo, decision fork numbers, left lane fade via `globalAlpha` on `--surface`, breadcrumb title, counters, MiniMap, balanced two-line subtitles and permanent top-right classification badge.

import type { Schema } from '../../../api/client.ts';
import { localizedName } from '../../../shared/i18n/localizedName.ts';
import { mapSvg, svgStageFrame, type SvgAnalysis, type SvgLook, type SvgStageFrame } from '../export/svg.ts';
import type { SvgIcons } from '../export/svgIcons.ts';
import type { MapLayout } from '../model/mapLayout.ts';
import type { TextMeasure } from '../model/textSize.ts';
import { laneLines } from '../presenter/model/laneLines.ts';
import { lightHoles, pointOn } from '../presenter/model/route.ts';
import { titleLevels } from '../presenter/PresenterTitle.tsx';
import type { shownTexts } from '../state/shownTexts.ts';
import type { VideoFrameState, VideoScenePlan, VideoTimeline } from './videoTimeline.ts';

type TextFn = Awaited<ReturnType<typeof shownTexts>>;

const STAGE_MARGIN = 64;
const MAX_BITMAP_SIDE = 8_192;
const LANE_SOLID_WIDTH = 128;
const LANE_FADE_STRIPS = 28;
const LANE_FADE_STEP_PX = 2;

export interface VideoPalette {
  readonly bgApp: string;
  readonly surface: string;
  readonly border: string;
  readonly accent: string;
  readonly accentStrong: string;
  readonly minimapNode: string;
  readonly glass: string;
  readonly glassBorder: string;
  readonly glassText: string;
  readonly glassMuted: string;
  readonly svgLook: SvgLook;
}

export interface RasterizedScene {
  readonly source: CanvasImageSource;
  readonly frame: SvgStageFrame;
  readonly close: () => void;
}

export type SceneRasterizer = (svgText: string, frame: SvgStageFrame, scale: number) => Promise<RasterizedScene>;

function readToken(style: CSSStyleDeclaration, name: string, fallback = ''): string {
  const value = style.getPropertyValue(name).trim();
  return value === '' ? fallback : value;
}

/** Reads every colour of the presentation stage from `:root` CSS charter tokens, without writing any colour literal. */
export function readVideoPalette(): VideoPalette {
  const style = getComputedStyle(document.documentElement);
  const tints = [1, 2, 3, 4, 5, 6, 7, 8];
  const surface = readToken(style, '--surface');
  const laneEven = readToken(style, '--lane-even', surface);
  const border = readToken(style, '--border', surface);
  const text = readToken(style, '--text');
  const accentStrong = readToken(style, '--accent-strong', text);
  const svgLook: SvgLook = {
    surface,
    laneOdd: readToken(style, '--lane-odd', surface),
    laneEven,
    laneSeparator: readToken(style, '--lane-separator', border),
    border,
    text,
    textMuted: readToken(style, '--text-muted', text),
    accentStrong,
    edge: readToken(style, '--edge', text),
    frameLabelBg: readToken(style, '--frame-label-bg', laneEven),
    dangerMuted: readToken(style, '--danger-muted', text),
    warningSoft: readToken(style, '--warning-soft', laneEven),
    warningText: readToken(style, '--warning-text', text),
    warningGraphic: readToken(style, '--warning-graphic', text),
    raci: {
      A: readToken(style, '--raci-a-bg', laneEven),
      S: readToken(style, '--raci-s-bg', laneEven),
      C: readToken(style, '--raci-c-bg', laneEven),
      I: readToken(style, '--raci-i-bg', laneEven),
    },
    pastels: tints.map((n) => readToken(style, `--lane-${String(n)}-pastel`, laneEven)),
    inks: tints.map((n) => readToken(style, `--lane-${String(n)}-ink`, accentStrong)),
  };
  return {
    bgApp: readToken(style, '--bg-app', surface),
    surface,
    border,
    accent: readToken(style, '--accent', accentStrong),
    accentStrong,
    minimapNode: readToken(style, '--minimap-node', border),
    glass: readToken(style, '--presenter-glass', text),
    glassBorder: readToken(style, '--presenter-glass-border', border),
    glassText: readToken(style, '--presenter-glass-text', surface),
    glassMuted: readToken(style, '--presenter-glass-muted', surface),
    svgLook,
  };
}

export const defaultSceneRasterizer: SceneRasterizer = async (svgText, frame, scale) => {
  const url = URL.createObjectURL(new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const targetW = Math.max(1, Math.round(frame.width * scale));
    const targetH = Math.max(1, Math.round(frame.height * scale));
    if (typeof createImageBitmap === 'function') {
      const bitmap = await createImageBitmap(image, { resizeWidth: targetW, resizeHeight: targetH, resizeQuality: 'high' });
      return {
        source: bitmap,
        frame,
        close: () => {
          bitmap.close();
        },
      };
    }
    return { source: image, frame, close: () => undefined };
  } finally {
    URL.revokeObjectURL(url);
  }
};

export interface SceneSvgInputs {
  readonly layout: MapLayout;
  readonly palette: VideoPalette;
  readonly t: TextFn;
  readonly measure: TextMeasure;
  readonly icons: SvgIcons;
  readonly codes: boolean;
  readonly pictos: boolean;
  readonly raci: boolean;
  readonly analysis: SvgAnalysis | null;
  readonly fonts: string | null;
  readonly title: string;
}

export async function buildSceneBitmap(
  inputs: SceneSvgInputs,
  plan: VideoScenePlan,
  rasterize: SceneRasterizer = defaultSceneRasterizer,
): Promise<RasterizedScene> {
  const frame = svgStageFrame(inputs.layout, STAGE_MARGIN);
  const svgText = mapSvg(inputs.layout, {
    look: inputs.palette.svgLook,
    t: inputs.t,
    measure: inputs.measure,
    icons: inputs.icons,
    codes: inputs.codes,
    pictos: inputs.pictos,
    raci: inputs.raci,
    stream: inputs.layout.valueStream,
    analysis: inputs.analysis,
    presentation: {
      spot: plan.spot,
      accent: inputs.palette.accent,
      background: inputs.palette.bgApp,
      stageMargin: STAGE_MARGIN,
    },
    title: inputs.title,
    caption: '',
    fonts: inputs.fonts,
    copy: null,
  });
  const desiredScale = Math.min(2, Math.max(1, plan.maxZoom * 1.2));
  // The bound comes last: a very long map goes under half rather than past the side of a bitmap (EFF-01).
  const boundedScale = Math.min(desiredScale, MAX_BITMAP_SIDE / Math.max(1, frame.width), MAX_BITMAP_SIDE / Math.max(1, frame.height));
  return rasterize(svgText, frame, boundedScale);
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapBalancedTwoLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  if (ctx.measureText(text).width <= maxWidth) return [text];
  const words = text.split(/\s+/).filter((word) => word !== '');
  let best: string[] | null = null;
  let bestDiff = Number.POSITIVE_INFINITY;
  for (let i = 1; i < words.length; i++) {
    const first = words.slice(0, i).join(' ');
    const second = words.slice(i).join(' ');
    const w1 = ctx.measureText(first).width;
    const w2 = ctx.measureText(second).width;
    if (w1 <= maxWidth && w2 <= maxWidth && Math.abs(w1 - w2) < bestDiff) {
      bestDiff = Math.abs(w1 - w2);
      best = [first, second];
    }
  }
  if (best !== null) return best;
  const mid = Math.ceil(words.length / 2);
  return [words.slice(0, mid).join(' '), words.slice(mid).join(' ')].filter((line) => line !== '');
}

function drawFlightStrokeAndSpark(ctx: CanvasRenderingContext2D, flight: VideoFrameState['flights'][number], palette: VideoPalette): void {
  const first = flight.trace.points[0];
  if (first === undefined) return;
  const targetLength = flight.trace.total * flight.at;
  ctx.beginPath();
  ctx.moveTo(first.x, first.y);
  for (let i = 1; i < flight.trace.points.length; i++) {
    const point = flight.trace.points[i];
    const len = flight.trace.lengths[i] ?? 0;
    if (point === undefined) continue;
    if (len <= targetLength) {
      ctx.lineTo(point.x, point.y);
    } else {
      const tip = pointOn(flight.trace, flight.at);
      ctx.lineTo(tip.x, tip.y);
      break;
    }
  }
  ctx.save();
  ctx.globalAlpha = 0.9;
  ctx.strokeStyle = palette.accent;
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();
  if (flight.spark !== null) {
    ctx.save();
    ctx.globalAlpha = 0.28;
    ctx.beginPath();
    ctx.arc(flight.spark.x, flight.spark.y, 13, 0, Math.PI * 2);
    ctx.fillStyle = palette.accent;
    ctx.fill();
    ctx.restore();
    ctx.beginPath();
    ctx.arc(flight.spark.x, flight.spark.y, 5.5, 0, Math.PI * 2);
    ctx.fillStyle = palette.surface;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = palette.accent;
    ctx.stroke();
  }
}

function drawPassageLights(ctx: CanvasRenderingContext2D, timeline: VideoTimeline, state: VideoFrameState, palette: VideoPalette): void {
  if (state.flights.length === 0) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(-STAGE_MARGIN, -STAGE_MARGIN, timeline.layout.width + 2 * STAGE_MARGIN, timeline.layout.height + 2 * STAGE_MARGIN);
  for (const hole of lightHoles(timeline.layout.steps.map((figure) => figure.box))) {
    ctx.rect(hole.x, hole.y, hole.width, hole.height);
  }
  ctx.clip('evenodd');
  for (const flight of state.flights) drawFlightStrokeAndSpark(ctx, flight, palette);
  ctx.restore();
  for (const flight of state.flights) {
    if (flight.spark === null || flight.cargoText === null) continue;
    ctx.save();
    ctx.font = '500 12.5px "Inter Variable", system-ui, sans-serif';
    const boxW = ctx.measureText(flight.cargoText).width + 24;
    const boxH = 26;
    const boxX = flight.spark.x - boxW / 2;
    const boxY = flight.spark.y - 44;
    roundRect(ctx, boxX, boxY, boxW, boxH, 13);
    ctx.fillStyle = palette.glass;
    ctx.fill();
    ctx.fillStyle = palette.glassText;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(flight.cargoText, flight.spark.x, boxY + boxH / 2);
    ctx.restore();
  }
}

function drawForkBadges(ctx: CanvasRenderingContext2D, state: VideoFrameState, palette: VideoPalette): void {
  for (const fork of state.scene.forks) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(fork.point.x, fork.point.y, 14, 0, Math.PI * 2);
    ctx.fillStyle = fork.followed ? palette.accent : palette.surface;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = palette.accent;
    ctx.stroke();
    ctx.font = '700 14px "Inter Variable", system-ui, sans-serif';
    ctx.fillStyle = fork.followed ? palette.glassText : palette.accentStrong;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(fork.number), fork.point.x, fork.point.y + 0.5);
    ctx.restore();
  }
}

function drawLaneNames(ctx: CanvasRenderingContext2D, timeline: VideoTimeline, state: VideoFrameState, palette: VideoPalette): void {
  const { view } = state;
  const screenH = timeline.screen.height;
  for (const band of timeline.layout.lanes) {
    const top = band.top * view.zoom + view.y;
    const height = band.height * view.zoom;
    if (top + height <= 0 || top >= screenH) continue;
    const active = band.lane.id === state.scene.activeLaneId;
    const lines = laneLines(height, active);
    const ink = palette.svgLook.inks[band.tint - 1] ?? palette.svgLook.text;
    const baseAlpha = state.scene.spot.dim && !active ? 0.45 : 1;
    ctx.save();
    ctx.fillStyle = palette.surface;
    ctx.globalAlpha = baseAlpha;
    ctx.fillRect(0, top, LANE_SOLID_WIDTH, height);
    for (let step = 0; step < LANE_FADE_STRIPS; step++) {
      ctx.globalAlpha = baseAlpha * ((LANE_FADE_STRIPS - step) / (LANE_FADE_STRIPS + 1));
      ctx.fillRect(LANE_SOLID_WIDTH + step * LANE_FADE_STEP_PX, top, LANE_FADE_STEP_PX, height);
    }
    ctx.globalAlpha = baseAlpha;
    ctx.fillStyle = ink;
    ctx.fillRect(0, top, 4, height);
    if (lines > 0) {
      const fontSize = active ? 17 : 15;
      ctx.font = `600 ${String(fontSize)}px "Inter Variable", system-ui, sans-serif`;
      ctx.fillStyle = ink;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(band.name, 16, top + height / 2, 154);
    }
    ctx.restore();
  }
}

function drawHeaderOverlays(
  ctx: CanvasRenderingContext2D,
  timeline: VideoTimeline,
  state: VideoFrameState,
  palette: VideoPalette,
  classification: string,
): void {
  const screenW = timeline.screen.width;
  const crumbs = titleLevels(timeline.map.breadcrumb).map((crumb: Schema<'BreadcrumbView'>) =>
    localizedName({ name: crumb.name, source_language: crumb.source_language, name_translations: crumb.translations }, timeline.language));
  if (crumbs.length > 0) {
    ctx.save();
    const titleText = crumbs.join(' › ');
    ctx.font = '600 16px "Inter Variable", system-ui, sans-serif';
    const maxW = Math.max(160, screenW / 2 - 230);
    const pillW = Math.min(maxW, ctx.measureText(titleText).width + 32);
    roundRect(ctx, 18, 18, pillW, 38, 12);
    ctx.fillStyle = palette.glass;
    ctx.fill();
    ctx.fillStyle = palette.glassText;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(titleText, 34, 37, pillW - 32);
    ctx.restore();
  }
  if (state.counters !== null) {
    ctx.save();
    const cardW = 140;
    const gap = 10;
    let x = (screenW - (state.counters.length * cardW + (state.counters.length - 1) * gap)) / 2;
    for (const counter of state.counters) {
      roundRect(ctx, x, 18, cardW, 60, 12);
      ctx.fillStyle = palette.glass;
      ctx.fill();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.font = '600 12px "Inter Variable", system-ui, sans-serif';
      ctx.fillStyle = palette.glassMuted;
      ctx.fillText(counter.label.toUpperCase(), x + 16, 26, cardW - 24);
      ctx.font = '600 25px "Inter Variable", system-ui, sans-serif';
      ctx.fillStyle = palette.glassText;
      ctx.fillText(counter.value, x + 16, 44);
      const valueW = ctx.measureText(counter.value).width;
      ctx.font = '500 14px "Inter Variable", system-ui, sans-serif';
      ctx.fillStyle = palette.glassMuted;
      ctx.fillText(counter.unit, x + 20 + valueW, 52, Math.max(20, cardW - 26 - valueW));
      x += cardW + gap;
    }
    ctx.restore();
  }
  ctx.save();
  ctx.font = '600 13px "Inter Variable", system-ui, sans-serif';
  const badgeW = Math.min(360, ctx.measureText(classification).width + 28);
  const badgeH = 34;
  const badgeX = screenW - 18 - badgeW;
  roundRect(ctx, badgeX, 18, badgeW, badgeH, 12);
  ctx.fillStyle = palette.glass;
  ctx.fill();
  ctx.strokeStyle = palette.glassBorder;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = palette.glassText;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(classification, badgeX + badgeW / 2, 18 + badgeH / 2, badgeW - 20);
  ctx.restore();
}

function drawFooterOverlays(ctx: CanvasRenderingContext2D, timeline: VideoTimeline, state: VideoFrameState, palette: VideoPalette): void {
  const { width: screenW, height: screenH } = timeline.screen;
  const mapW = Math.max(1, timeline.layout.width);
  const mapH = Math.max(1, timeline.layout.height);
  const mmW = 200;
  const mmH = 112;
  const mmX = screenW - 18 - mmW;
  const mmY = screenH - 96 - mmH;
  ctx.save();
  roundRect(ctx, mmX, mmY, mmW, mmH, 8);
  ctx.fillStyle = palette.surface;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.clip();
  const scale = Math.min((mmW - 12) / mapW, (mmH - 12) / mapH);
  const ox = mmX + (mmW - mapW * scale) / 2;
  const oy = mmY + (mmH - mapH * scale) / 2;
  for (const figure of timeline.layout.steps) {
    const id = figure.step.id;
    ctx.fillStyle = id === state.scene.spot.presented ? palette.accent : state.scene.spot.visited.has(id) ? palette.svgLook.edge : palette.minimapNode;
    ctx.fillRect(ox + figure.box.x * scale, oy + figure.box.y * scale, Math.max(2, figure.box.width * scale), Math.max(2, figure.box.height * scale));
  }
  const invZoom = 1 / Math.max(0.05, state.view.zoom);
  ctx.strokeStyle = palette.accent;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(ox + (-state.view.x * invZoom) * scale, oy + (-state.view.y * invZoom) * scale, screenW * invZoom * scale, screenH * invZoom * scale);
  ctx.restore();
  if (state.subtitle !== '') {
    ctx.save();
    ctx.font = '500 26px "Inter Variable", system-ui, sans-serif';
    const maxCapW = Math.max(360, Math.min(920, screenW - 480));
    const lines = wrapBalancedTwoLines(ctx, state.subtitle, maxCapW - 44);
    const lineH = 34;
    const widest = Math.max(0, ...lines.map((line) => ctx.measureText(line).width));
    const boxW = Math.min(maxCapW, widest + 44);
    const boxH = lines.length * lineH + 24;
    const boxX = (screenW - boxW) / 2;
    const boxY = screenH - 124 - boxH;
    roundRect(ctx, boxX, boxY, boxW, boxH, 14);
    ctx.fillStyle = palette.glass;
    ctx.fill();
    ctx.fillStyle = palette.glassText;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    lines.forEach((line, index) => {
      ctx.fillText(line, screenW / 2, boxY + 12 + (index + 0.5) * lineH, boxW - 28);
    });
    ctx.restore();
  }
}

export function drawVideoFrame(
  ctx: CanvasRenderingContext2D,
  timeline: VideoTimeline,
  state: VideoFrameState,
  sceneBitmap: RasterizedScene,
  palette: VideoPalette,
  classification: string,
): void {
  const { width, height } = timeline.screen;
  ctx.save();
  ctx.fillStyle = palette.bgApp;
  ctx.fillRect(0, 0, width, height);
  ctx.save();
  ctx.translate(state.view.x, state.view.y);
  ctx.scale(state.view.zoom, state.view.zoom);
  const { frame } = sceneBitmap;
  ctx.drawImage(sceneBitmap.source, -frame.originX, -frame.originY, frame.width, frame.height);
  drawPassageLights(ctx, timeline, state, palette);
  drawForkBadges(ctx, state, palette);
  ctx.restore();
  drawLaneNames(ctx, timeline, state, palette);
  drawHeaderOverlays(ctx, timeline, state, palette, classification);
  drawFooterOverlays(ctx, timeline, state, palette);
  ctx.restore();
}
