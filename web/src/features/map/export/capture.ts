// capture.ts
// The image of the map for the PNG and PDF exports and its copy: the bounds of its nodes without the frame, or of the steps of a selection and the flows between them, the margin, the pixel ratio, the elements left out, the wait for the steps drawn, the fonts of the page, the capture by html-to-image loaded on demand (annex B 2.14, S-5.4-04, ADR 066, ADR 109).

import { cardIdOf, LEFT_OUT_CLASS, type MapNode, type StepNode } from '../canvas/flowElements.ts';
import { UNDER_STEP } from '../model/geometry/constants.ts';
import type { RoutedFlow } from '../model/geometry/routing/model.ts';

/** A box on the map, in its own coordinates. */
export interface Bounds {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** The margin round the map in the image, in pixels (B-2.14-05). */
export const CAPTURE_MARGIN = 24;

/** The height added under the map, as the 1.x added it (B-2.14-05). */
export const EXTRA_HEIGHT = 20;

/** The line of the classification under the map of a PNG (S-4.1-08, AR-127). */
export const CAPTION_HEIGHT = 24;

/** The longest wait for the steps to be drawn, then the pause before the capture, in milliseconds (B-2.14-03). */
export const STEPS_WAIT = 3_000;
export const SETTLE_WAIT = 50;

/** What the canvas gives the exports while it is shown: its element and the bounds of its nodes. */
export interface CaptureTarget {
  readonly element: HTMLElement;
  readonly bounds: Bounds | null;
}

/** The box of the nodes drawn, the frame left out (B-2.9-20): the lanes from the margin of their headers, the steps; null without any. */
export function mapBounds(nodes: readonly MapNode[]): Bounds | null {
  return boxOf(nodes.filter((node) => node.type !== 'frame'));
}

/** The box of a node. */
const nodeBox = (node: MapNode): Bounds => ({ x: node.position.x, y: node.position.y, width: node.width ?? 0, height: node.height ?? 0 });

/** The box round boxes; null without any. */
function around(boxes: readonly Bounds[]): Bounds | null {
  if (boxes.length === 0) return null;
  const left = Math.min(...boxes.map((box) => box.x));
  const top = Math.min(...boxes.map((box) => box.y));
  const right = Math.max(...boxes.map((box) => box.x + box.width));
  const bottom = Math.max(...boxes.map((box) => box.y + box.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** The box of a set of nodes; null without any. */
const boxOf = (nodes: readonly MapNode[]): Bounds | null => around(nodes.map(nodeBox));

/** The pitch of the rows of RACI badges under a step, as the image SVG draws them (`svgSteps.ts`): a badge of 16, a gap. */
const RACI_ROW = 20;

/**
 * A step with what hangs under it: the label of a gateway, the frequency of a detailed step, then its RACI badges when
 * shown, counted one row each (they may share a row: never cut, at worst a little room left under them).
 */
function stepBox(node: StepNode): Bounds {
  const { raciTop, raci } = node.data.figure;
  const badges = node.data.showRaci && raci !== null ? raci.badges.length : 0;
  const under = badges === 0 ? raciTop - UNDER_STEP.gap : raciTop + badges * RACI_ROW;
  return { ...nodeBox(node), height: (node.height ?? 0) + under };
}

/** What a flow routed gives the box of a selection: its ends, its points and its label. */
export type SelectionFlow = Pick<RoutedFlow, 'sourceId' | 'targetId' | 'points' | 'label'>;

/**
 * The box of the steps of a selection (ADR 109, R8): the steps chosen and what hangs under them, their cartouches of the
 * value stream, the flows between two of them and their labels; nothing else of their lanes, the rest of the map being
 * left out of the image. The margin of the lanes, where their names stand, stays out. Null when none of the steps is drawn.
 */
export function selectionBounds(nodes: readonly MapNode[], steps: readonly string[], flows: readonly SelectionFlow[] = []): Bounds | null {
  const chosen = new Set(steps);
  const cards = new Set(steps.map(cardIdOf));
  const boxes = nodes.flatMap((node) => (node.type === 'step' && chosen.has(node.id) ? [stepBox(node)] : node.type === 'card' && cards.has(node.id) ? [nodeBox(node)] : []));
  if (boxes.length === 0) return null;
  const between = flows.filter((flow) => chosen.has(flow.sourceId) && chosen.has(flow.targetId));
  const lines = between.flatMap((flow) => [...flow.points.map((point) => ({ ...point, width: 0, height: 0 })), ...(flow.label === null ? [] : [flow.label])]);
  return around([...boxes, ...lines]);
}

/** The size of the image and the move of the view that brings the bounds into it past the margin; the caption adds its line. */
export interface CaptureFrame {
  readonly width: number;
  readonly height: number;
  readonly transform: string;
}

/**
 * The frame of the image: the bounds, a margin of 24 round them, 20 more pixels in height (B-2.14-05); as wide as the line
 * of the caption at least, which starts at their left edge (R8: a selection of one step is narrower than its caption).
 */
export function captureFrame(bounds: Bounds, caption = false, captionWidth = 0): CaptureFrame {
  return {
    width: Math.ceil(Math.max(bounds.width, caption ? captionWidth : 0) + 2 * CAPTURE_MARGIN),
    height: Math.ceil(bounds.height + 2 * CAPTURE_MARGIN + EXTRA_HEIGHT + (caption ? CAPTION_HEIGHT : 0)),
    transform: `translate(${String(CAPTURE_MARGIN - bounds.x)}px, ${String(CAPTURE_MARGIN - bounds.y)}px) scale(1)`,
  };
}

/** Where the line of the classification stands: under the map, from its left edge (S-4.1-08). */
export const captionPosition = (bounds: Bounds): { readonly x: number; readonly y: number } => ({ x: bounds.x, y: bounds.y + bounds.height + EXTRA_HEIGHT });

/** The longest side of the image of an export, in pixels: under the limit of the canvases of the browsers (B-2.14-06). */
export const EXPORT_MAXIMUM = 12_000;

/**
 * Twice the resolution, never under half, bounded last to stay under the limit of the canvases of the browsers
 * (B-2.14-06), or under the maximum given: a very long map goes under half rather than past the limit (EFF-01).
 */
export function pixelRatio(width: number, height: number, target = 2, maximum = EXPORT_MAXIMUM): number {
  return Math.min(Math.max(0.5, target), maximum / width, maximum / height);
}

/** The elements left out of the image: the « + » and their hover zone, the handles, the gauges, the frame (B-2.14-07, B-2.10-26, B-2.9-20). */
export const LEFT_OUT: readonly string[] = ['quick-add', 'quick-add-bridge', 'react-flow__handle', 'step-gauge', 'react-flow__node-frame'];

/**
 * Whether an element of the view goes into the image: not one of {@link LEFT_OUT}, nor a node or a flow left out of the
 * image of a selection (ADR 109). Those are not copied at all: hiding them by the style sheet is not enough, React Flow
 * writing `visibility: visible` in the style of each node it has measured, which wins over the sheet (R8).
 */
export const keptInCapture = (node: Node): boolean =>
  !(node instanceof Element && node.classList.contains(LEFT_OUT_CLASS)) && !(node instanceof HTMLElement && LEFT_OUT.some((name) => node.classList.contains(name)));

/**
 * Makes an element copied into the image in one piece, its children with it. html-to-image copies every element alone,
 * with each of its hundreds of computed styles: five hundred notes took most of a minute (3.6, lot 13). Only for a
 * drawing whose colours and sizes are all in its own attributes, and whose fonts are those of the element itself.
 */
export function copiedWhole(element: Element): void {
  const copy = element.cloneNode.bind(element);
  element.cloneNode = () => copy(true);
  Object.defineProperty(element, 'childNodes', { configurable: true, value: [] });
}

/** The clock of the wait: the page's by default, the tests give theirs. */
export interface WaitClock {
  readonly now: () => number;
  readonly frame: () => Promise<void>;
  readonly pause: (milliseconds: number) => Promise<void>;
}

const PAGE_CLOCK: WaitClock = {
  now: () => Date.now(),
  frame: () => new Promise((resolve) => {
    requestAnimationFrame(() => {
      resolve();
    });
  }),
  pause: (milliseconds) => new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  }),
};

/** Waits a frame at a time, 3 s at most, for every step to be drawn in the state of the export, then 50 ms (B-2.14-03). */
export async function waitForSteps(root: ParentNode, count: number, clock: WaitClock = PAGE_CLOCK): Promise<void> {
  const start = clock.now();
  while (clock.now() - start < STEPS_WAIT) {
    await clock.frame();
    if (root.querySelectorAll('.react-flow__node-step').length >= count) break;
  }
  await clock.pause(SETTLE_WAIT);
}

/** The image captured: the canvas drawn at its pixel ratio, and its size before it. */
export interface Captured {
  readonly canvas: HTMLCanvasElement;
  readonly width: number;
  readonly height: number;
}

/** The bytes turned into text a slice at a time, under the limit of the arguments of a call. */
const SLICE = 0x8000;

/** A file of the application as a data address, read by `fetch` (`connect-src 'self'`) and written in base 64. */
async function dataUrlOf(address: string, read: typeof fetch): Promise<string> {
  const reply = await read(address);
  if (!reply.ok) throw new Error(`The file ${address} could not be read.`);
  const bytes = new Uint8Array(await reply.arrayBuffer());
  let binary = '';
  for (let start = 0; start < bytes.length; start += SLICE) binary += String.fromCharCode(...bytes.subarray(start, start + SLICE));
  return `data:${reply.headers.get('Content-Type') ?? 'application/octet-stream'};base64,${btoa(binary)}`;
}

/** A face of a font with the files it names written in data addresses; null when one of them cannot be read (the text falls back). */
async function embeddedFace(css: string, base: string, files: Map<string, Promise<string>>, read: typeof fetch): Promise<string | null> {
  let embedded = css;
  try {
    for (const match of css.matchAll(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g)) {
      const address = new URL(match[2] ?? '', base).href;
      if (address.startsWith('data:')) continue;
      if (!files.has(address)) files.set(address, dataUrlOf(address, read));
      embedded = embedded.replace(match[0], `url("${await (files.get(address) ?? '')}")`);
    }
  } catch {
    return null;
  }
  return embedded;
}

/**
 * The fonts of the page as CSS whose files are data addresses: the image is an SVG drawn as a picture, which loads no file
 * of its own. html-to-image would read them itself by setting a base address in a document of its own, which the policy
 * of the host refuses (`base-uri 'none'`): they are read here, each address resolved against its style sheet by `URL`.
 */
export async function fontFaces(sheets: Iterable<CSSStyleSheet> = document.styleSheets, read: typeof fetch = fetch): Promise<string> {
  const faces: { readonly css: string; readonly base: string }[] = [];
  for (const sheet of sheets) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      // A sheet of another origin cannot be read; the application serves none.
      continue;
    }
    for (const rule of rules) if (rule instanceof CSSFontFaceRule) faces.push({ css: rule.cssText, base: sheet.href ?? document.baseURI });
  }
  const files = new Map<string, Promise<string>>();
  const embedded = await Promise.all(faces.map((face) => embeddedFace(face.css, face.base, files, read)));
  return embedded.filter((face): face is string => face !== null).join('\n');
}

/**
 * What the capture needs besides the view: the background of the charter (`--surface`), the fonts of the page, whether the
 * caption has its line, the longest side of the image ({@link EXPORT_MAXIMUM} by default; less for a copy, ADR 109).
 */
export interface CaptureOptions {
  readonly background: string;
  readonly fonts: string;
  readonly caption: boolean;
  readonly maximum?: number;
  /** The width of the line of the caption drawn, which the image keeps whole (R8). */
  readonly captionWidth?: number;
}

/**
 * The view of React Flow drawn whole into a canvas by html-to-image loaded on demand (B-0-04): on the background of the
 * charter, framed on the bounds, at twice the resolution at most, without the elements left out, with the fonts read by
 * {@link fontFaces} (B-2.14-04 to B-2.14-07, S-5.4-04).
 */
export async function captureView(view: HTMLElement, bounds: Bounds, options: CaptureOptions): Promise<Captured> {
  const frame = captureFrame(bounds, options.caption, options.captionWidth);
  const { toCanvas } = await import('html-to-image');
  const canvas = await toCanvas(view, {
    ...(options.background.trim() === '' ? {} : { backgroundColor: options.background.trim() }),
    width: frame.width,
    height: frame.height,
    pixelRatio: pixelRatio(frame.width, frame.height, 2, options.maximum ?? EXPORT_MAXIMUM),
    style: { width: `${String(frame.width)}px`, height: `${String(frame.height)}px`, transform: frame.transform },
    filter: keptInCapture,
    fontEmbedCSS: options.fonts,
  });
  return { canvas, width: frame.width, height: frame.height };
}

/** The PNG of a canvas, as a file to save (B-2.14-12). */
export function pngOf(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob === null) reject(new Error('The canvas gave no image.'));
      else resolve(blob);
    }, 'image/png');
  });
}
