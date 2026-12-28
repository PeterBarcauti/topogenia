// usePresenterCamera.ts
// The camera of a presentation (ADR 097): at each scene, the view that frames what it shows in the room the bands of the stage leave, read on the screen, kept when it shows it already, the step shown, with what its drawing hangs out of its shape (the label of a gateway), held in the room and clear of the bands (F-252); the way drawn by React Flow, the smooth zoom of van Wijk and Nuij, timed by its length and the speed; a cut under prefers-reduced-motion. It moves when the scene changes, never because the stage is drawn again: a map moved by hand stays where it was put until the next scene.

import { useEffect, useMemo, useRef, useState } from 'react';
import { useReactFlow, useStore as useFlowStore } from '@xyflow/react';
import { useStore } from 'zustand';
import { LANE_HEADER_WIDTH } from '../model/geometry/constants.ts';
import type { Rect } from '../model/geometry/grid.ts';
import { withNotes } from '../export/svgNotes.ts';
import type { MapEditor } from '../state/editor.ts';
import { clearOfBands, insetsOf, insideMap, keptOrFramed, travelMs, type EdgeBands, type Insets, type ZoomBounds } from './model/camera.ts';
import type { Presentation } from './usePresentation.ts';

/**
 * The slots the stage keeps along its edges for what comes during a scene: the counters above, the lanes on the left, the
 * bar and a caption of two lines over it below. The bands read on the screen widen them where they are deeper (F-252).
 */
const PRESENTER_SLOTS: Insets = { top: 100, right: 28, bottom: 224, left: 196 };

/** The bands of the stage along each edge, read on the screen: the title and the counters, the sentence and the bar, the names of the lanes. */
const EDGE_BANDS: Readonly<Record<keyof EdgeBands, readonly string[]>> = {
  top: ['.presenter-title', '.presenter-counters'], right: [], bottom: ['.presenter-line', '.presenter-bar'], left: ['.presenter-lanes'],
};

/** The other bands laid over the map, which the step shown keeps clear of too: the small map, the rules of the step, the banner of a before and after. */
const OTHER_BANDS: readonly string[] = ['.presenter-minimap', '.presenter-rules', '.presenter-ba'];

/** The bands of the stage as the screen shows them, in pixels of the pane of the map; none before the pane is drawn in its stage. */
function bandsOn(pane: HTMLElement | null): { edges: EdgeBands; all: Rect[] } {
  const stage = pane?.closest('.presenter') ?? null;
  if (pane === null || stage === null) return { edges: { top: [], right: [], bottom: [], left: [] }, all: [] };
  const origin = pane.getBoundingClientRect();
  const read = (selectors: readonly string[]): Rect[] => selectors.flatMap((selector) => [...stage.querySelectorAll(selector)])
    .map((element) => element.getBoundingClientRect())
    .filter((box) => box.width > 0 && box.height > 0)
    .map((box) => ({ x: box.left - origin.left, y: box.top - origin.top, width: box.width, height: box.height }));
  const edges = { top: read(EDGE_BANDS.top), right: read(EDGE_BANDS.right), bottom: read(EDGE_BANDS.bottom), left: read(EDGE_BANDS.left) };
  return { edges, all: [...edges.top, ...edges.right, ...edges.bottom, ...edges.left, ...read(OTHER_BANDS)] };
}

/** Whether a part of the node of a step is seen: not a handle of a flow, shown under the pointer only, nor a part hidden. */
const seen = (part: Element): boolean => {
  if (part.closest('.react-flow__handle') !== null) return false;
  const style = getComputedStyle(part);
  return style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0';
};

/**
 * The step shown as the screen draws it, in units of the map (F-252): its box, and what its drawing hangs out of it, the
 * label written under a gateway (AR-57), the code above it, the frequency under a detailed step; read on its node, scaled
 * by the width of the node on the screen. Its box alone while its node is not drawn.
 */
function drawnStep(pane: HTMLElement | null, id: string | null, box: Rect | null): Rect | null {
  const stage = pane?.closest('.presenter') ?? null;
  if (box === null || id === null || stage === null) return box;
  const node = [...stage.querySelectorAll<HTMLElement>('.react-flow__node')].find((each) => each.dataset.id === id);
  const origin = node?.getBoundingClientRect();
  if (node === undefined || origin === undefined || origin.width <= 0) return box;
  const scale = box.width / origin.width;
  const parts = [...node.querySelectorAll('*')].filter(seen).map((part) => part.getBoundingClientRect()).filter((rect) => rect.width > 0 && rect.height > 0);
  const left = Math.min(box.x, ...parts.map((rect) => box.x + (rect.left - origin.left) * scale));
  const top = Math.min(box.y, ...parts.map((rect) => box.y + (rect.top - origin.top) * scale));
  const right = Math.max(box.x + box.width, ...parts.map((rect) => box.x + (rect.right - origin.left) * scale));
  const bottom = Math.max(box.y + box.height, ...parts.map((rect) => box.y + (rect.bottom - origin.top) * scale));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** A step and its way framed close, never past a zoom that would make a small object jump; the whole map from afar. */
const CLOSE: ZoomBounds = { min: 0.35, max: 1.25 };
const WIDE: ZoomBounds = { min: 0.08, max: 1 };

/** Whether the person asked the system for less motion (WCAG 2.3.3): the camera cuts instead of travelling. */
export function useReducedMotion(): boolean {
  const query = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const [reduced, setReduced] = useState(query?.matches ?? false);
  useEffect(() => {
    if (query === null) return undefined;
    const changed = () => {
      setReduced(query.matches);
    };
    query.addEventListener('change', changed);
    return () => {
      query.removeEventListener('change', changed);
    };
  }, [query]);
  return reduced;
}

/** What the camera reads of a presentation: the parts that stay the same objects while the map, its layout, its notes and its tour do. */
type Framed = Pick<Presentation, 'scenes' | 'layout' | 'tour' | 'map' | 'traces'> & Partial<Pick<Presentation, 'notes'>>;

/** The box of the trace of a flow, its loop under the steps included. */
function boxOfTrace(presentation: Framed, flowId: string): Rect[] {
  const points = presentation.traces.get(flowId)?.points ?? [];
  if (points.length === 0) return [];
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  return [{ x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) }];
}

/** The box of each step of the layout, by its id. */
const boxesById = (presentation: Framed): Map<string, Rect> => new Map(presentation.layout.steps.map((figure) => [figure.step.id, figure.box]));

/**
 * The stop of a scene, the flows it frames (those that leave the step of a stop, all those of a passage), and the step
 * it is about: the step of the stop, or where a passage without a flow, a jump, lands; null at the opening and the closing.
 */
function stopOf(presentation: Framed, scene: number) {
  const current = presentation.scenes[scene];
  if (current === undefined || current.kind === 'opening' || current.kind === 'closing') return null;
  const stop = presentation.tour.stops[current.stop];
  if (stop === undefined) return null;
  const lit = stop.next?.flows ?? [];
  const flows = presentation.map.flows.filter((flow) => lit.includes(flow.id) && (current.kind === 'passage' || flow.source_step_id === stop.stepId));
  const about = current.kind === 'passage' && flows.length === 0 ? stop.next?.to ?? stop.stepId : stop.stepId;
  return { stop, flows, about };
}

/**
 * What a scene shows: the whole map at the opening and the closing, with the notes round it that the stage draws; a stop with the flows that leave it and the steps
 * they lead to; a passage with its flows and their ends. The stop the story goes to next is framed only when a flow lit
 * leads to it: the tour jumps from the end of a branch to the next one and comes back to a decision from afar (lot J10),
 * and framing both ends of such a way pushed the step shown out of the screen (independent review, S2). A passage
 * without a flow, a jump, frames where it lands.
 */
export function boxesOf(presentation: Framed, scene: number): Rect[] {
  const current = presentation.scenes[scene];
  const boxOf = boxesById(presentation);
  if (current === undefined || current.kind === 'opening' || current.kind === 'closing') return [...boxOf.values(), ...(presentation.notes == null ? [] : [presentation.notes.bounds])];
  const at = stopOf(presentation, scene);
  if (at === null) return [];
  const ends = at.flows.flatMap((flow) => [flow.source_step_id, flow.target_step_id]);
  const steps = new Set(current.kind === 'step' ? [at.stop.stepId, ...ends] : at.flows.length === 0 ? [at.about] : ends);
  return [...[...steps].flatMap((id) => { const box = boxOf.get(id); return box === undefined ? [] : [box]; }), ...at.flows.flatMap((flow) => boxOfTrace(presentation, flow.id))];
}

/** The box of the step a scene is about, held in the room before the rest of its frame (F-252); null at the opening and the closing. */
export function stepOf(presentation: Framed, scene: number): Rect | null {
  const at = stopOf(presentation, scene);
  return at === null ? null : boxesById(presentation).get(at.about) ?? null;
}

/**
 * Moves the camera at each scene, a new run of the presentation framed at once. Its effect hangs on the scene, the size of
 * the screen and the parts of the presentation that only change with the map, its layout or its tour, never on the
 * object of the presentation, made again at each drawing of the stage, nor on the speed, read when the camera leaves:
 * the stage drawn again (a move of the mouse, a sentence) started the travel again from where it was, and brought back
 * a map moved by hand in pause (R6-03, as the voice at the essai J2).
 */
export function usePresenterCamera(editor: MapEditor, presentation: Presentation): void {
  const flow = useReactFlow();
  const width = useFlowStore((state) => state.width);
  const height = useFlowStore((state) => state.height);
  const pane = useFlowStore((state) => state.domNode);
  const scene = useStore(editor.presenter, (state) => state.player.scene);
  const run = useStore(editor.presenter, (state) => state.run);
  const reduced = useReducedMotion();
  const framed = useRef(false);
  const { scenes, layout, notes, tour, map, traces } = presentation;
  const shown = useMemo<Framed>(() => ({ scenes, layout, notes, tour, map, traces }), [scenes, layout, notes, tour, map, traces]);
  useEffect(() => {
    framed.current = false;
  }, [run]);
  useEffect(() => {
    if (width === 0 || height === 0) return;
    const current = shown.scenes[scene];
    const bounds = current === undefined || current.kind === 'opening' || current.kind === 'closing' ? WIDE : CLOSE;
    const now = flow.getViewport();
    const screen = { width, height };
    const boxes = boxesOf(shown, scene);
    // The step shown with the label a gateway writes under its shape, and the room the bands of the stage leave, read on the screen as the scene is reached (F-252).
    const step = drawnStep(pane, stopOf(shown, scene)?.about ?? null, stepOf(shown, scene));
    const bands = bandsOn(pane);
    const insets = insetsOf(screen, PRESENTER_SLOTS, bands.edges);
    const chosen = keptOrFramed(now, boxes, screen, insets, bounds);
    if (chosen === null) return;
    // The map kept on the screen: no void past an edge of a map larger than the room (the editor bounds its view the same way);
    // the lanes are drawn from the margin of their headers, under the names on the left.
    const room = withNotes({ x: -LANE_HEADER_WIDTH, y: 0, width: shown.layout.width + LANE_HEADER_WIDTH, height: shown.layout.height }, shown.notes);
    const target = clearOfBands(chosen === now ? now : insideMap(chosen, room, boxes, screen, insets, step), step, screen, PRESENTER_SLOTS, bands.all);
    if (target === now) return;
    const { speed } = editor.presenter.getState().player;
    const duration = reduced || !framed.current ? 0 : Math.max(250, Math.round(travelMs(now, target, screen) / speed));
    framed.current = true;
    void flow.setViewport(target, { duration });
  }, [flow, editor, shown, scene, width, height, pane, reduced, run]);
}
