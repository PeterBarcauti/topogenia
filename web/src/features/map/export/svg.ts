// svg.ts
// The image SVG of a map (plan 3.1, L7), and the scene SVG of a presentation stage (ADR 097): the map redrawn from its layout as the canvas shows it in its state of export or under a presentation spotlight, lanes with their margin (or bands alone on stage), flows with their heads and labels, steps with what hangs on them, the value stream under them, the marks of the layer « Analysis » when asked, the line of the classification on static exports; texts, paths and shapes only (no foreignObject, no variable, no script), Inter carried in the image; the copy of the map in its metadata when the person asks for it.

import { EDGE_LABEL, EDGE_STROKE, HANDOFF_STROKE, LANE_HEADER_WIDTH, LIT_STROKE } from '../model/geometry/constants.ts';
import { labelWithShare, type FlowFigure, type LaneBand, type MapLayout, type StepFigure } from '../model/mapLayout.ts';
import { wrapLines, type TextFont } from '../model/textSize.ts';
import { arialMeasure } from './arialWidth.ts';
import { esc, headOf, iconOf, lineOf, num, rectOf, SANS } from './svgDraw.ts';
import { stepOf, streamOf, type StepPen, type SvgPresentation } from './svgSteps.ts';

export type { AnalysisLook, SvgAnalysis, SvgLook, SvgPresentation, SvgSpot } from './svgSteps.ts';

/** What the image is drawn with besides the steps: its title, the line of the classification, the faces of Inter, the copy of the map. */
export interface SvgOptions extends StepPen {
  readonly title: string;
  /** « Classification : Interne », under the map as a PNG writes it (S-4.1-08). */
  readonly caption: string;
  /** The `@font-face` of Inter with their files inside, null when the page could not read them. */
  readonly fonts: string | null;
  /** The metadata of the copy of the map (plan 3.1, L7), null without it. */
  readonly copy: string | null;
  /**
   * Whether the texts are wrapped for a suite of Office (F-92): true for the file .svg the person downloads only. The
   * poster, the PDF of the project and the presentation stage are drawn by the browser in Inter: absent, the canvas measure.
   */
  readonly officeMargin?: boolean;
}

/** The dimensions of a presentation stage SVG and the pixel origin corresponding to map coordinate `(0, 0)`. */
export interface SvgStageFrame {
  readonly width: number;
  readonly height: number;
  readonly originX: number;
  readonly originY: number;
}

type SpotFlowState = 'open' | 'lit' | 'ahead' | 'visited' | 'faded';

const DEFAULT_VISITED_FLOW_OPACITY = 0.62;
const DEFAULT_FADED_FLOW_OPACITY = 0.45;
const DEFAULT_STAGE_MARGIN = 64;

function flowStateOf(presentation: SvgPresentation, id: string): SpotFlowState {
  const { spot } = presentation;
  if (!spot.dim) return 'open';
  if (spot.litFlows.has(id)) return 'lit';
  if (spot.ahead.has(id)) return 'ahead';
  if (spot.visitedFlows.has(id)) return 'visited';
  return 'faded';
}

/** A flow and its head: in the colour of the analysis and thicker where the case changes hands, or lit/dimmed on a presentation stage. */
function flowOf(pen: SvgOptions, figure: FlowFigure): string {
  const presentation = pen.presentation ?? null;
  const handoff = pen.analysis?.marks.handoffs.has(figure.route.id) === true ? pen.analysis.look.handoff : null;
  if (presentation === null) {
    const [colour, width] = handoff === null ? [pen.look.edge, EDGE_STROKE] : [handoff, HANDOFF_STROKE];
    return `<g class="flow"><path d="${esc(figure.route.path)}" fill="none" stroke="${colour}" stroke-width="${num(width)}"/>${headOf(figure.route, colour)}</g>`;
  }
  const state = flowStateOf(presentation, figure.route.id);
  const [colour, width] = state === 'lit'
    ? [presentation.accent, LIT_STROKE]
    : handoff === null ? [pen.look.edge, EDGE_STROKE] : [handoff, HANDOFF_STROKE];
  const opacity = state === 'visited'
    ? (presentation.visitedOpacity ?? DEFAULT_VISITED_FLOW_OPACITY)
    : state === 'faded' ? (presentation.fadedFlowOpacity ?? DEFAULT_FADED_FLOW_OPACITY) : null;
  return `<g class="flow"${opacity === null ? '' : ` opacity="${num(opacity)}"`}><path d="${esc(figure.route.path)}" fill="none" stroke="${colour}" stroke-width="${num(width)}"/>${headOf(figure.route, colour)}</g>`;
}

/** The margin round the map, the space under it and the line of the classification, as the PNG frames it (capture.ts). */
const MARGIN = 24;
const EXTRA = 20;
const CAPTION = 24;

const NAME: TextFont = { size: 13, weight: 600 };
const SMALL: TextFont = { size: 12, weight: 400 };
const EDGE_FONT: TextFont = { size: EDGE_LABEL.fontSize, weight: EDGE_LABEL.fontWeight };

/** The line height « normal » of Inter for a size: its ascent and its descent. */
const normal = (size: number): number => size * 1.2109375;

/** A lane on a presentation stage: its alternating band and its bottom separator only (the floating overlay names the lanes on the left). */
function stageLaneOf(pen: SvgOptions, band: LaneBand, width: number): string {
  const { look } = pen;
  const full = width + LANE_HEADER_WIDTH;
  return [
    `<rect x="${num(-LANE_HEADER_WIDTH)}" y="${num(band.top)}" width="${num(full)}" height="${num(band.height)}" fill="${band.parity === 'odd' ? look.laneOdd : look.laneEven}"/>`,
    `<rect x="${num(-LANE_HEADER_WIDTH)}" y="${num(band.top + band.height - 1)}" width="${num(full)}" height="1" fill="${look.laneSeparator}"/>`,
  ].join('');
}

/** A lane: its body in alternation, its separator, its margin in its pastel with its stripe of ink, its name, its type and, under the value stream, its headcount and workload. */
function laneOf(pen: SvgOptions, band: LaneBand, width: number): string {
  const { look, measure, t } = pen;
  const [pastel, ink] = [look.pastels[band.tint - 1] ?? look.surface, look.inks[band.tint - 1] ?? look.text];
  const full = width + LANE_HEADER_WIDTH;
  const out = [
    `<rect x="${num(-LANE_HEADER_WIDTH)}" y="${num(band.top)}" width="${num(full)}" height="${num(band.height)}" fill="${band.parity === 'odd' ? look.laneOdd : look.laneEven}"/>`,
    `<rect x="${num(-LANE_HEADER_WIDTH)}" y="${num(band.top + band.height - 1)}" width="${num(full)}" height="1" fill="${look.laneSeparator}"/>`,
    `<rect x="${num(-LANE_HEADER_WIDTH)}" y="${num(band.top)}" width="${num(LANE_HEADER_WIDTH)}" height="${num(band.height - 1)}" fill="${pastel}"/>`,
    `<rect x="-4" y="${num(band.top)}" width="4" height="${num(band.height - 1)}" fill="${ink}"/>`,
  ];
  // One pixel more than the margin holds, as the measure of the labels: the browser does not wrap a name the measure fits.
  const names = wrapLines(band.name, 151, measure, NAME);
  const stream = band.stream === null ? [] : [
    { text: band.stream.headcount === null ? t('stream.lane.headcount_missing') : t('stream.lane.headcount', { count: band.stream.headcount }), missing: band.stream.headcount === null },
    { text: band.stream.unknown ? t('stream.lane.fte_unknown') : t(band.stream.incomplete ? 'stream.lane.fte_minimum' : 'stream.lane.fte', { fte: band.stream.fte }), missing: false },
  ];
  const total = names.length * 17 + 5 + normal(12) + (stream.length > 0 ? 5 + 15 * stream.length : 0);
  let top = band.top + 12 + (band.height - 1 - 24 - total) / 2;
  const left = -LANE_HEADER_WIDTH + 14;
  names.forEach((line, index) => out.push(lineOf(left, top + index * 17, 17, { font: NAME, fill: ink }, esc(line))));
  top += names.length * 17 + 5;
  out.push(lineOf(left, top, normal(12), { font: SMALL, fill: ink }, esc(t(`map.lane_types.${band.lane.type}`))));
  top += normal(12) + 5;
  stream.forEach((line, index) => out.push(lineOf(left, top + index * 15, 15, { font: line.missing ? { size: 12, weight: 600 } : SMALL, fill: line.missing ? look.warningText : look.textMuted }, esc(line.text))));
  return out.join('');
}

/** A line of the label of a flow, the share of its cases in its weight and colour when the line ends with it. */
function labelLine(pen: SvgOptions, figure: FlowFigure, line: string): string {
  const share = figure.share;
  const italic = figure.untranslated ? ' font-style="italic"' : '';
  // The lines are wrapped at their spaces and joined by plain ones: the share is found with its spaces made plain (« 15 % »).
  const shareText = share === null ? '' : share.text.replace(/\s+/g, ' ');
  if (share === null || !line.endsWith(shareText)) return italic === '' ? esc(line) : `<tspan${italic}>${esc(line)}</tspan>`;
  const before = line.slice(0, line.length - shareText.length);
  const weight = share.unknown ? 700 : share.remainder ? 500 : 600;
  const style = `font-weight="${String(weight)}" fill="${share.unknown ? pen.look.warningText : pen.look.text}"${share.remainder ? ' font-style="italic"' : ''}`;
  return `${before === '' ? '' : `<tspan${italic}>${esc(before)}</tspan>`}<tspan ${style}>${esc(shareText)}</tspan>`;
}

/** The label of a flow in the box the routing placed: its text wrapped as measured, centred, the icon of its documents and their count after it. */
function flowLabelOf(pen: SvgOptions, figure: FlowFigure): string {
  const box = figure.route.label;
  if (box === null) return '';
  const { look, measure, icons } = pen;
  const text = labelWithShare(figure.text, figure.share).trim();
  const documents = figure.documents.length;
  const frame = 2 * EDGE_LABEL.paddingX + 2 * EDGE_LABEL.border;
  const badge = documents === 0 ? 0 : EDGE_LABEL.iconSize + EDGE_LABEL.iconGap + measure(String(documents), EDGE_FONT);
  const gap = text !== '' && documents > 0 ? EDGE_LABEL.documentsGap : 0;
  const room = EDGE_LABEL.maxWidth - frame - badge - gap;
  const lines = text === '' ? [] : wrapLines(text, room, measure, EDGE_FONT);
  const textWidth = Math.min(room, Math.max(0, ...lines.map((line) => measure(line, EDGE_FONT))));
  const start = box.x + (box.width - textWidth - gap - badge) / 2;
  const top = box.y + (box.height - lines.length * EDGE_LABEL.lineHeight) / 2;
  const out = [rectOf(box.x + 0.5, box.y + 0.5, box.width - 1, box.height - 1, 5.5, `fill="${look.surface}" stroke="${look.border}"`)];
  lines.forEach((line, index) => out.push(lineOf(start + textWidth / 2, top + index * EDGE_LABEL.lineHeight, EDGE_LABEL.lineHeight, { font: EDGE_FONT, fill: look.textMuted, anchor: 'middle' }, labelLine(pen, figure, line))));
  if (documents > 0) {
    const x = start + textWidth + gap;
    const middle = box.y + box.height / 2;
    out.push(iconOf(icons, 'documents', x, middle - EDGE_LABEL.iconSize / 2, EDGE_LABEL.iconSize, look.textMuted, 2.25));
    out.push(lineOf(x + EDGE_LABEL.iconSize + EDGE_LABEL.iconGap, middle - EDGE_LABEL.lineHeight / 2, EDGE_LABEL.lineHeight, { font: EDGE_FONT, fill: look.textMuted }, String(documents)));
  }
  return out.join('');
}

function flowLabelGroupOf(pen: SvgOptions, figure: FlowFigure): string[] {
  if (figure.route.label === null) return [];
  const presentation = pen.presentation ?? null;
  const faded = presentation !== null && flowStateOf(presentation, figure.route.id) === 'faded';
  const opacity = faded ? ` opacity="${num(presentation.fadedFlowOpacity ?? DEFAULT_FADED_FLOW_OPACITY)}"` : '';
  return [`<g class="flow-label"${opacity}>${flowLabelOf(pen, figure)}</g>`];
}

function orderedSteps(steps: readonly StepFigure[], presentation: SvgPresentation | null): readonly StepFigure[] {
  const presented = presentation?.spot.presented ?? null;
  if (presented === null) return steps;
  return [
    ...steps.filter((figure) => figure.step.id !== presented),
    ...steps.filter((figure) => figure.step.id === presented),
  ];
}

/** The bounds of the image: the lanes with their margin, as the PNG takes them, the margins round it and the line under it. */
export function svgSize(layout: MapLayout): { readonly width: number; readonly height: number } {
  return { width: Math.ceil(layout.width + LANE_HEADER_WIDTH + 2 * MARGIN), height: Math.ceil(layout.height + 2 * MARGIN + EXTRA + CAPTION) };
}

/** The bounds and pixel origin of a presentation stage: the lanes and their left band, surrounded by `stageMargin`. */
export function svgStageFrame(layout: MapLayout, stageMargin = DEFAULT_STAGE_MARGIN): SvgStageFrame {
  const safeMargin = Number.isFinite(stageMargin) ? Math.max(0, stageMargin) : DEFAULT_STAGE_MARGIN;
  return {
    width: Math.ceil(layout.width + LANE_HEADER_WIDTH + 2 * safeMargin),
    height: Math.ceil(layout.height + 2 * safeMargin),
    originX: safeMargin + LANE_HEADER_WIDTH,
    originY: safeMargin,
  };
}

/**
 * The pen of the file .svg downloaded (F-92): its texts wrapped by the wider of the measure of the canvas and that of
 * Arial, in its weight. Word and PowerPoint do not read the fonts an SVG carries and write its texts in Arial or Segoe UI,
 * a little wider than Inter: a line measured right in Inter would pass its box there. Every image the browser draws itself
 * in Inter (the poster, the PDF of the project, a presentation stage) keeps the measure of the canvas: its boxes do not
 * grow, and a label the canvas shows whole would end in an ellipsis there.
 */
function withOfficeMargin(options: SvgOptions): SvgOptions {
  if (options.officeMargin !== true || options.presentation != null) return options;
  const { measure } = options;
  return { ...options, measure: (text, font) => Math.max(measure(text, font), arialMeasure(text, font)) };
}

/**
 * The image SVG of a map from its layout, painted in the order of the canvas: lanes, cartouches of the value stream,
 * flows and their heads, their labels, steps; the line of the classification under it (omitted on a presentation stage).
 */
export function mapSvg(layout: MapLayout, options: SvgOptions): string {
  const pen = withOfficeMargin(options);
  const { look } = pen;
  const presentation = pen.presentation ?? null;
  const frame = presentation === null
    ? { ...svgSize(layout), originX: MARGIN + LANE_HEADER_WIDTH, originY: MARGIN }
    : svgStageFrame(layout, presentation.stageMargin);
  const { width, height, originX, originY } = frame;
  const ground = presentation === null ? look.surface : (presentation.background ?? look.surface);
  const body = [
    ...layout.lanes.map((band) => `<g class="lane">${presentation === null ? laneOf(pen, band, layout.width) : stageLaneOf(pen, band, layout.width)}</g>`),
    ...(pen.stream ? layout.steps.flatMap((figure) => (figure.stream === null ? [] : [`<g class="stream">${streamOf(pen, figure, figure.stream)}</g>`])) : []),
    // A route of no finite number (a flow of a step to itself, which the host never keeps) is left out rather than written broken.
    ...layout.flows.filter((figure) => !/NaN|Infinity/.test(figure.route.path)).map((figure) => flowOf(pen, figure)),
    ...layout.flows.flatMap((figure) => flowLabelGroupOf(pen, figure)),
    ...orderedSteps(layout.steps, presentation).map((figure) => stepOf(pen, figure)),
    ...(presentation === null
      ? [`<g class="caption">${lineOf(-LANE_HEADER_WIDTH, layout.height + EXTRA, CAPTION, { font: { size: 12, weight: 600 }, fill: look.text }, esc(pen.caption))}</g>`]
      : []),
  ];
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<svg xmlns="http://www.w3.org/2000/svg" width="${String(width)}" height="${String(height)}" viewBox="0 0 ${String(width)} ${String(height)}" font-family="${SANS}">`,
    `<title>${esc(pen.title)}</title>`,
    ...(pen.copy === null ? [] : [pen.copy]),
    ...(pen.fonts === null ? [] : [`<defs><style><![CDATA[${pen.fonts.replace(/\]\]>/g, '')}]]></style></defs>`]),
    `<rect width="${String(width)}" height="${String(height)}" fill="${ground}"/>`,
    `<g transform="translate(${num(originX)} ${num(originY)})">${body.join('')}</g>`,
    '</svg>',
    '',
  ].join('\n');
}
