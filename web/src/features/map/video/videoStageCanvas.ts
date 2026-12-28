// videoStageCanvas.ts
// Scene SVG rasterizer and Canvas 2D compositor for presentation video frames (ADR 097, ADR 131, S-4.1-08): charter tokens read from `:root` with zero colour literals outside `tokens.css`, one `ImageBitmap` at a time closed on scene change, masked passage light with spark and cargo, decision fork numbers, left lane fade via `globalAlpha` on `--surface`, breadcrumb title, counters, MiniMap, balanced two-line subtitles and permanent top-right classification badge.

import type { Schema } from '../../../api/client.ts';
import { isWrittenIn, localizedName } from '../../../shared/i18n/localizedName.ts';
import { joinPieces, piecesOf } from '../../../shared/text/lineBreak.ts';
import { mapSvg, svgStageFrame, type SvgAnalysis, type SvgLook, type SvgNotes, type SvgStageFrame } from '../export/svg.ts';
import type { SvgIcons } from '../export/svgIcons.ts';
import type { Rect } from '../model/geometry/grid.ts';
import type { LaneBand, MapLayout } from '../model/mapLayout.ts';
import { clampLines, type TextMeasure } from '../model/textSize.ts';
import { cargoLanguage, languageOr } from '../presenter/model/cargo.ts';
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
/** The room of a lane name: the width of the names of the presentation (its column less its margins), the line height 1.2 of the text (`presenter.css`). */
const LANE_NAME_WIDTH = 154;
const LANE_NAME_LINE = 1.2;
/** The title of the map: two lines at most in its box, 20 px a line under a margin of 18. */
const TITLE_LINES = 2;
const TITLE_LINE = 20;
const TITLE_MARGIN = 18;
/** The widest the label of the documents on a flight goes, its box included. */
const CARGO_WIDTH = 360;
const CARGO_PADDING = 24;
const FONT_FAMILY = '"Inter Variable", system-ui, sans-serif';

/** A context of the canvas told the language of its text: `lang` is not yet in the types of the DOM. */
type LanguagePen = CanvasRenderingContext2D & { lang: string };

/** The language the browser draws the next texts in: it picks the forms of the characters the writings share (M9). */
function setLanguage(ctx: CanvasRenderingContext2D, language: string): void {
  (ctx as LanguagePen).lang = language;
}

/** The measure of the canvas drawn on: the font set on it as the text is drawn, in the language it has been told. */
function penMeasure(ctx: CanvasRenderingContext2D): TextMeasure {
  return (text, font) => {
    ctx.font = `${String(font.weight)} ${String(font.size)}px ${FONT_FAMILY}`;
    return ctx.measureText(text).width;
  };
}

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
  /** The workshop notes of the map and their colour; absent, none is drawn (3.6, lot 13). */
  readonly notes?: SvgNotes;
}

export async function buildSceneBitmap(
  inputs: SceneSvgInputs,
  plan: VideoScenePlan,
  rasterize: SceneRasterizer = defaultSceneRasterizer,
): Promise<RasterizedScene> {
  const frame = svgStageFrame(inputs.layout, STAGE_MARGIN, inputs.notes?.layout);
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
    notes: inputs.notes ?? null,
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
  // The places a line may break, by the one rule of the lines (decision 147): the spaces, and between two characters of a writing without them.
  const words = piecesOf(text);
  let best: string[] | null = null;
  let bestDiff = Number.POSITIVE_INFINITY;
  for (let i = 1; i < words.length; i++) {
    const first = joinPieces(words.slice(0, i));
    const second = joinPieces(words.slice(i));
    const w1 = ctx.measureText(first).width;
    const w2 = ctx.measureText(second).width;
    if (w1 <= maxWidth && w2 <= maxWidth && Math.abs(w1 - w2) < bestDiff) {
      bestDiff = Math.abs(w1 - w2);
      best = [first, second];
    }
  }
  if (best !== null) return best;
  const mid = Math.ceil(words.length / 2);
  return [joinPieces(words.slice(0, mid)), joinPieces(words.slice(mid))].filter((line) => line !== '');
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
    // A document is in the language shown once translated, else in the one it was typed in: that of its marker when the view gives it, the map's otherwise.
    const language = cargoLanguage(timeline, flight.flowId);
    setLanguage(ctx, language);
    const cargoFont = { size: 12.5, weight: 500 };
    const cargoText = clampLines(flight.cargoText, CARGO_WIDTH - CARGO_PADDING, 1, penMeasure(ctx), cargoFont, language)[0] ?? '';
    ctx.font = `500 12.5px ${FONT_FAMILY}`;
    const boxW = ctx.measureText(cargoText).width + CARGO_PADDING;
    const boxH = 26;
    const boxX = flight.spark.x - boxW / 2;
    const boxY = flight.spark.y - 44;
    roundRect(ctx, boxX, boxY, boxW, boxH, 13);
    ctx.fillStyle = palette.glass;
    ctx.fill();
    ctx.fillStyle = palette.glassText;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(cargoText, flight.spark.x, boxY + boxH / 2);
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

interface LaneNameSlot {
  readonly top: number;
  readonly height: number;
  readonly lines: number;
  readonly size: number;
  readonly ink: string;
}

/** A lane name on the lines its band holds, as the presentation shows it: wrapped by the rule of the lines, the last line ended by an ellipsis when some text is left out, the whole centred on the band; in the language of the name. */
function drawLaneName(ctx: CanvasRenderingContext2D, band: LaneBand, slot: LaneNameSlot, shown: string): void {
  const language = band.untranslated ? band.lane.source_language : shown;
  setLanguage(ctx, language);
  const names = clampLines(band.name, LANE_NAME_WIDTH, slot.lines, penMeasure(ctx), { size: slot.size, weight: 600 }, language);
  const step = slot.size * LANE_NAME_LINE;
  const first = slot.top + slot.height / 2 - ((names.length - 1) * step) / 2;
  ctx.font = `600 ${String(slot.size)}px ${FONT_FAMILY}`;
  ctx.fillStyle = slot.ink;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  names.forEach((name, index) => {
    ctx.fillText(name, 16, first + index * step, LANE_NAME_WIDTH);
  });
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
    if (lines > 0) drawLaneName(ctx, band, { top, height, lines, size: active ? 17 : 15, ink }, timeline.language);
    ctx.restore();
  }
}

/** The title of the map in its box: wrapped on two lines at most, the box as high as its lines; the one line of a short title as before. */
function drawTitle(ctx: CanvasRenderingContext2D, timeline: VideoTimeline, palette: VideoPalette): void {
  const levels = titleLevels(timeline.map.breadcrumb).map((crumb: Schema<'BreadcrumbView'>) => ({ name: crumb.name, source_language: crumb.source_language, name_translations: crumb.translations }));
  const current = levels.at(-1);
  if (current === undefined) return;
  const crumbs = levels.map((level) => localizedName(level, timeline.language));
  // The title is written in the language of its current level: its own when it is shown untranslated. One language for the
  // whole title: the levels above it are drawn in the forms of that one (limit).
  const language = isWrittenIn(current, timeline.language) ? timeline.language : languageOr(current.source_language, timeline.language);
  ctx.save();
  setLanguage(ctx, language);
  const font = { size: 16, weight: 600 };
  const measure = penMeasure(ctx);
  const maxW = Math.max(160, timeline.screen.width / 2 - 230);
  const lines = clampLines(crumbs.join(' › '), maxW - 32, TITLE_LINES, measure, font, language);
  const pillW = Math.min(maxW, Math.max(0, ...lines.map((line) => measure(line, font))) + 32);
  roundRect(ctx, TITLE_MARGIN, TITLE_MARGIN, pillW, TITLE_MARGIN + lines.length * TITLE_LINE, 12);
  ctx.fillStyle = palette.glass;
  ctx.fill();
  ctx.fillStyle = palette.glassText;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  lines.forEach((line, index) => {
    ctx.fillText(line, 34, 37 + index * TITLE_LINE, pillW - 32);
  });
  ctx.restore();
}

/**
 * The badge of the classification at the top right of a stage of a width (S-4.1-08), on every frame of the video; alone on
 * a small canvas for a slide without the image of a stop (lot 10). Gives the box it is drawn in.
 */
export function drawClassificationBadge(ctx: CanvasRenderingContext2D, screenW: number, palette: VideoPalette, classification: string): Rect {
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
  return { x: badgeX, y: 18, width: badgeW, height: badgeH };
}

function drawHeaderOverlays(
  ctx: CanvasRenderingContext2D,
  timeline: VideoTimeline,
  state: VideoFrameState,
  palette: VideoPalette,
  classification: string,
  titleBox: boolean,
): void {
  const screenW = timeline.screen.width;
  if (titleBox) drawTitle(ctx, timeline, palette);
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
  drawClassificationBadge(ctx, screenW, palette, classification);
}

/** The mini-map at the bottom right: the steps, the one presented and those visited marked, and the view on the map. */
function drawMiniMap(ctx: CanvasRenderingContext2D, timeline: VideoTimeline, state: VideoFrameState, palette: VideoPalette): void {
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
}

function drawFooterOverlays(ctx: CanvasRenderingContext2D, timeline: VideoTimeline, state: VideoFrameState, palette: VideoPalette, miniMap: boolean): void {
  const { width: screenW, height: screenH } = timeline.screen;
  if (miniMap) drawMiniMap(ctx, timeline, state, palette);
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

/** What a frame draws over the map besides the lane names and the badge (lot 10): the title box and the mini-map, both unless told not to. */
export interface StageFrameOptions {
  readonly titleBox?: boolean;
  readonly miniMap?: boolean;
}

/** A frame of the stage; the video gives no options and draws all, a slide leaves out the title box and the mini-map. */
export function drawVideoFrame(
  ctx: CanvasRenderingContext2D,
  timeline: VideoTimeline,
  state: VideoFrameState,
  sceneBitmap: RasterizedScene,
  palette: VideoPalette,
  classification: string,
  options: StageFrameOptions = {},
): void {
  const { width, height } = timeline.screen;
  ctx.save();
  // The legible rendering of the measure of the lines (decision 147), and the language of the texts drawn below.
  (ctx as CanvasRenderingContext2D & { textRendering: string }).textRendering = 'optimizeLegibility';
  setLanguage(ctx, timeline.language);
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
  drawHeaderOverlays(ctx, timeline, state, palette, classification, options.titleBox ?? true);
  drawFooterOverlays(ctx, timeline, state, palette, options.miniMap ?? true);
  ctx.restore();
}
