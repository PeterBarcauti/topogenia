// svg.ts
// The image SVG of a map (plan 3.1, L7), and the scene SVG of a presentation stage (ADR 097): the map redrawn from its layout as the canvas shows it in its state of export or under a presentation spotlight, lanes with their margin (or bands alone on stage), flows with their heads and labels, steps with what hangs on them, the value stream under them, the marks of the layer « Analysis » when asked, the workshop notes when given (3.6, lot 13), the line of the classification on static exports; texts, paths and shapes only (no foreignObject, no variable, no script), Inter carried in the image; the copy of the map in its metadata when the person asks for it.

import { EDGE_LABEL, EDGE_STROKE, HANDOFF_STROKE, LANE_HEADER_WIDTH, LIT_STROKE } from '../model/geometry/constants.ts';
import type { Rect } from '../model/geometry/grid.ts';
import { labelWithShare, type FlowFigure, type LaneBand, type MapLayout, type StepFigure } from '../model/mapLayout.ts';
import type { NoteFigure, NotesLayout } from '../model/noteLayout.ts';
import { crossedCards } from '../model/streamCard.ts';
import { wrapLines, type TextFont, type TextMeasure } from '../model/textSize.ts';
import { officeMeasure } from './arialWidth.ts';
import { esc, headOf, iconOf, interfaceTag, languageTag, lineOf, num, originTag, rectOf, rootAttributes, rootFamily } from './svgDraw.ts';
import { notesOf, withNotes, type SvgNotes } from './svgNotes.ts';
import { stepLight, stepOf, streamOf, type StepPen, type SvgLight, type SvgPresentation } from './svgSteps.ts';

export type { SvgLanguages } from './svgDraw.ts';
export type { NoteLook, SvgNotes } from './svgNotes.ts';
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
  /** The workshop notes of the map (3.6, lot 13); without them (hidden, or none), the image is the one of a map without notes. */
  readonly notes?: SvgNotes | null;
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

function flowStateOf(presentation: SvgLight, id: string): SpotFlowState {
  const { spot } = presentation;
  if (!spot.dim) return 'open';
  if (spot.litFlows.has(id)) return 'lit';
  if (spot.ahead.has(id)) return 'ahead';
  if (spot.visitedFlows.has(id)) return 'visited';
  return 'faded';
}

/** What the line of a flow is drawn with. */
type FlowPen = Pick<SvgOptions, 'look' | 'analysis' | 'presentation'>;

/** The opacity of a flow on a presentation stage; null where it is drawn whole. */
function flowLight(presentation: SvgLight | null, id: string): number | null {
  if (presentation === null) return null;
  const state = flowStateOf(presentation, id);
  if (state === 'visited') return presentation.visitedOpacity ?? DEFAULT_VISITED_FLOW_OPACITY;
  return state === 'faded' ? (presentation.fadedFlowOpacity ?? DEFAULT_FADED_FLOW_OPACITY) : null;
}

/** The opacity of a note on a presentation stage: that of its step or its flow; a note of the map is left aside with the flows while a scene lights a part of it. */
export function noteLight(presentation: SvgLight | null, { note }: NoteFigure): number | null {
  if (note.step_id !== null) return stepLight(presentation, note.step_id);
  if (note.flow_id !== null) return flowLight(presentation, note.flow_id);
  return presentation?.spot.dim === true ? (presentation.fadedFlowOpacity ?? DEFAULT_FADED_FLOW_OPACITY) : null;
}

/** A flow and its head: in the colour of the analysis and thicker where the case changes hands, or lit/dimmed on a presentation stage. */
function flowOf(pen: FlowPen, figure: FlowFigure): string {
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
  const opacity = flowLight(presentation, figure.route.id);
  return `<g class="flow"${opacity === null ? '' : ` opacity="${num(opacity)}"`}><path d="${esc(figure.route.path)}" fill="none" stroke="${colour}" stroke-width="${num(width)}"/>${headOf(figure.route, colour)}</g>`;
}

/** The lines of flows drawn again over the notes that meet them, for the canvas captured (3.6, lot 13). */
export const flowsOver = (pen: FlowPen, figures: readonly FlowFigure[]): string[] => figures.map((figure) => flowOf(pen, figure));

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
  const own = originTag(pen.languages, band.untranslated, band.lane.source_language);
  const ui = interfaceTag(pen.languages);
  names.forEach((line, index) => out.push(lineOf(left, top + index * 17, 17, { font: NAME, fill: ink, tag: own }, esc(line))));
  top += names.length * 17 + 5;
  out.push(lineOf(left, top, normal(12), { font: SMALL, fill: ink, tag: ui }, esc(t(`map.lane_types.${band.lane.type}`))));
  top += normal(12) + 5;
  stream.forEach((line, index) => out.push(lineOf(left, top + index * 15, 15, { font: line.missing ? { size: 12, weight: 600 } : SMALL, fill: line.missing ? look.warningText : look.textMuted, tag: ui }, esc(line.text))));
  return out.join('');
}

/** A line of the label of a flow, the share of its cases in its weight and colour when the line ends with it. */
function labelLine(pen: SvgOptions, figure: FlowFigure, line: string, origin: string): string {
  const share = figure.share;
  const italic = figure.untranslated ? ' font-style="italic"' : '';
  // The lines are wrapped at their spaces and joined by plain ones: the share is found with its spaces made plain (« 15 % »).
  const shareText = share === null ? '' : share.text.replace(/\s+/g, ' ');
  if (share === null || !line.endsWith(shareText)) return italic === '' ? esc(line) : `<tspan${italic}>${esc(line)}</tspan>`;
  const before = line.slice(0, line.length - shareText.length);
  const weight = share.unknown ? 700 : share.remainder ? 500 : 600;
  // The share is written by the layout in the language of the interface: it says so when the text it ends differs.
  const language = pen.languages === undefined ? '' : languageTag(pen.languages, pen.languages.ui, figure.untranslated ? origin : pen.languages.shown);
  const style = `font-weight="${String(weight)}"${language} fill="${share.unknown ? pen.look.warningText : pen.look.text}"${share.remainder ? ' font-style="italic"' : ''}`;
  return `${before === '' ? '' : `<tspan${italic}>${esc(before)}</tspan>`}<tspan ${style}>${esc(shareText)}</tspan>`;
}

/** The label of a flow in the box the routing placed: its text wrapped as measured, centred, the icon of its documents and their count after it. */
function flowLabelOf(pen: SvgOptions, figure: FlowFigure, origin: string): string {
  const box = figure.route.label;
  if (box === null) return '';
  const { look, measure, icons } = pen;
  const text = labelWithShare(figure.text, figure.share, pen.t).trim();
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
  lines.forEach((line, index) => out.push(lineOf(start + textWidth / 2, top + index * EDGE_LABEL.lineHeight, EDGE_LABEL.lineHeight, { font: EDGE_FONT, fill: look.textMuted, anchor: 'middle', tag: originTag(pen.languages, figure.untranslated, origin) }, labelLine(pen, figure, line, origin))));
  if (documents > 0) {
    const x = start + textWidth + gap;
    const middle = box.y + box.height / 2;
    out.push(iconOf(icons, 'documents', x, middle - EDGE_LABEL.iconSize / 2, EDGE_LABEL.iconSize, look.textMuted, 2.25));
    out.push(lineOf(x + EDGE_LABEL.iconSize + EDGE_LABEL.iconGap, middle - EDGE_LABEL.lineHeight / 2, EDGE_LABEL.lineHeight, { font: EDGE_FONT, fill: look.textMuted }, String(documents)));
  }
  return out.join('');
}

function flowLabelGroupOf(pen: SvgOptions, figure: FlowFigure, origin: string): string[] {
  if (figure.route.label === null) return [];
  const presentation = pen.presentation ?? null;
  const faded = presentation !== null && flowStateOf(presentation, figure.route.id) === 'faded';
  const opacity = faded ? ` opacity="${num(presentation.fadedFlowOpacity ?? DEFAULT_FADED_FLOW_OPACITY)}"` : '';
  return [`<g class="flow-label"${opacity}>${flowLabelOf(pen, figure, origin)}</g>`];
}

function orderedSteps(steps: readonly StepFigure[], presentation: SvgPresentation | null): readonly StepFigure[] {
  const presented = presentation?.spot.presented ?? null;
  if (presented === null) return steps;
  return [
    ...steps.filter((figure) => figure.step.id !== presented),
    ...steps.filter((figure) => figure.step.id === presented),
  ];
}

/** What the image shows of the map: the lanes with their margin, and the notes past them. */
const roomOf = (layout: MapLayout, notes: NotesLayout | null | undefined): Rect => withNotes({ x: -LANE_HEADER_WIDTH, y: 0, width: layout.width + LANE_HEADER_WIDTH, height: layout.height }, notes);

/** The bounds of the image: the lanes with their margin and the notes, as the PNG takes them, the margins round them and the line under them. */
export function svgSize(layout: MapLayout, notes?: NotesLayout | null): { readonly width: number; readonly height: number } {
  const room = roomOf(layout, notes);
  return { width: Math.ceil(room.width + 2 * MARGIN), height: Math.ceil(room.height + 2 * MARGIN + EXTRA + CAPTION) };
}

/** The bounds and pixel origin of a presentation stage: the lanes, their left band and the notes, surrounded by `stageMargin`. */
export function svgStageFrame(layout: MapLayout, stageMargin = DEFAULT_STAGE_MARGIN, notes?: NotesLayout | null): SvgStageFrame {
  const safeMargin = Number.isFinite(stageMargin) ? Math.max(0, stageMargin) : DEFAULT_STAGE_MARGIN;
  const room = roomOf(layout, notes);
  return {
    width: Math.ceil(room.width + 2 * safeMargin),
    height: Math.ceil(room.height + 2 * safeMargin),
    originX: safeMargin - room.x,
    originY: safeMargin - room.y,
  };
}

/**
 * The pen of the file .svg downloaded (F-92): its texts wrapped by the wider of the measure of the canvas and that of
 * Arial, in its weight, a wide character at 1.15 em (measure M10). Word and PowerPoint do not read the fonts an SVG carries and write its texts in Arial or Segoe UI,
 * a little wider than Inter: a line measured right in Inter would pass its box there. Every image the browser draws itself
 * in Inter (the poster, the PDF of the project, a presentation stage) keeps the measure of the canvas: its boxes do not
 * grow, and a label the canvas shows whole would end in an ellipsis there.
 */
function withOfficeMargin(options: SvgOptions): SvgOptions {
  if (options.officeMargin !== true || options.presentation != null) return options;
  return { ...options, measure: withArial(options.measure) };
}

/** The wider of a measure and that of Arial: what the texts, and the notes laid out before, of the file downloaded are wrapped by. */
export const withArial = (measure: TextMeasure): TextMeasure => (text, font) => Math.max(measure(text, font), officeMeasure(text, font));

/**
 * The image SVG of a map from its layout, painted in the order of the canvas: lanes, cartouches of the value stream, notes,
 * flows and their heads, their labels, the cartouches a flow runs across, steps; the line of the classification under it (omitted on a presentation stage).
 * A note hides nothing of the map: it lies under the flows and the steps; one a person put over a step is painted over the
 * steps, so that it stays read, and the flows it meets after it; the cartouche such a flow runs across is painted after
 * it in its turn, the flow passing under it as on the canvas (3.7, review m3).
 */
export function mapSvg(layout: MapLayout, options: SvgOptions): string {
  const pen = withOfficeMargin(options);
  const { look } = pen;
  const presentation = pen.presentation ?? null;
  const origins = new Map(layout.steps.map((figure) => [figure.step.id, figure.step.source_language]));
  const ui = interfaceTag(pen.languages);
  const notes = pen.notes ?? null;
  const room = roomOf(layout, notes?.layout);
  const noted = (over: boolean): string[] => (notes === null ? [] : notesOf(notes, over, pen.languages, (figure) => noteLight(pen.presentation ?? null, figure)));
  const late = notes?.layout.crossing ?? new Set<string>();
  const frame = presentation === null
    ? { ...svgSize(layout, notes?.layout), originX: MARGIN - room.x, originY: MARGIN - room.y }
    : svgStageFrame(layout, presentation.stageMargin, notes?.layout);
  const { width, height, originX, originY } = frame;
  // A route of no finite number (a flow of a step to itself, which the host never keeps) is left out rather than written broken.
  const flowsOf = (figures: readonly FlowFigure[]): string[] => [
    ...figures.filter((figure) => !/NaN|Infinity/.test(figure.route.path)).map((figure) => flowOf(pen, figure)),
    ...figures.flatMap((figure) => flowLabelGroupOf(pen, figure, origins.get(figure.route.sourceId) ?? '')),
  ];
  // The cartouche of a gateway a flow runs across is painted after the flows, which pass under it (3.7, E.2).
  // The one a flow painted last runs across is painted after it: 'last', the others 'over' the flows painted first.
  const crossed = pen.stream ? crossedCards(layout) : new Set<string>();
  const last = pen.stream && late.size > 0 ? crossedCards({ steps: layout.steps, flows: layout.flows.filter((figure) => late.has(figure.route.id)) }) : new Set<string>();
  const turnOf = (id: string): 'under' | 'over' | 'last' => (last.has(id) ? 'last' : crossed.has(id) ? 'over' : 'under');
  const cards = (turn: 'under' | 'over' | 'last'): string[] => (pen.stream
    ? layout.steps.flatMap((figure) => (figure.stream === null || turnOf(figure.step.id) !== turn ? [] : [`<g class="stream"${ui}>${streamOf(pen, figure, figure.stream)}</g>`]))
    : []);
  const ground = presentation === null ? look.surface : (presentation.background ?? look.surface);
  const body = [
    ...layout.lanes.map((band) => `<g class="lane">${presentation === null ? laneOf(pen, band, layout.width) : stageLaneOf(pen, band, layout.width)}</g>`),
    ...cards('under'),
    ...noted(false),
    ...flowsOf(layout.flows.filter((figure) => !late.has(figure.route.id))),
    ...cards('over'),
    ...orderedSteps(layout.steps, presentation).map((figure) => stepOf(pen, figure)),
    ...noted(true),
    ...flowsOf(layout.flows.filter((figure) => late.has(figure.route.id))),
    ...cards('last'),
    ...(presentation === null
      ? [`<g class="caption"${ui}>${lineOf(room.x, room.y + room.height + EXTRA, CAPTION, { font: { size: 12, weight: 600 }, fill: look.text }, esc(pen.caption))}</g>`]
      : []),
  ];
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<svg xmlns="http://www.w3.org/2000/svg" width="${String(width)}" height="${String(height)}" viewBox="0 0 ${String(width)} ${String(height)}"${rootAttributes(pen.languages)} font-family="${rootFamily(pen.languages)}">`,
    `<title>${esc(pen.title)}</title>`,
    ...(pen.copy === null ? [] : [pen.copy]),
    ...(pen.fonts === null ? [] : [`<defs><style><![CDATA[${pen.fonts.replace(/\]\]>/g, '')}]]></style></defs>`]),
    `<rect width="${String(width)}" height="${String(height)}" fill="${ground}"/>`,
    `<g transform="translate(${num(originX)} ${num(originY)})">${body.join('')}</g>`,
    '</svg>',
    '',
  ].join('\n');
}
