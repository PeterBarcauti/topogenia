// associateDrop.ts
// A file dragged from the desk and dropped on a step of the canvas or on a cell of the strip (3.7, lot A, decision D4): the step whose box holds the pointer is marked while the file is held over it, and takes the images dropped; in link mode nothing is taken; dropped beside any step, the files wait for the step to be named. Each of these has its way without dragging: the menu of the step, the button of the cell.

import type { DragEvent } from 'react';
import type { Schema } from '../../../api/client.ts';
import type { Point } from '../model/geometry/grid.ts';
import type { MapEditor } from '../state/editor.ts';
import { askImage, associateFiles } from './associateImage.ts';
import { filesOf, stepsTaking } from './linkModel.ts';
import { stripPlace } from './stripPlace.ts';

/** The attribute that marks the step, or the cell, a file is held over; the style sheet draws it. */
const MARK = 'data-image-drop';

const carriesFiles = (event: DragEvent): boolean => Array.from(event.dataTransfer.types).includes('Files');

function mark(target: Element | null): void {
  for (const marked of document.querySelectorAll(`[${MARK}]`)) if (marked !== target) marked.removeAttribute(MARK);
  target?.setAttribute(MARK, 'true');
}

/** What a place that takes files hands to its element: the file held over it, gone, dropped. */
export interface DropHandlers {
  readonly onDragOver: (event: DragEvent) => void;
  readonly onDragLeave: (event: DragEvent) => void;
  readonly onDrop: (event: DragEvent) => void;
}

/**
 * The handlers of a place where files are dropped, for who may change the map only (none otherwise: the browser keeps its
 * own answer). `aimed` gives the element marked and the steps that may take the images there: one step takes them, several
 * or none ask which one.
 */
function dropHandlers(editor: MapEditor, canWrite: boolean, aimed: (event: DragEvent) => { readonly element: Element | null; readonly stepIds: readonly string[] }): DropHandlers | Record<string, never> {
  if (!canWrite) return {};
  // In link mode the map draws a flow: a file takes no step there. The drop is still answered, or the browser would open the file.
  const linking = (): boolean => editor.store.getState().mode === 'link';
  return {
    onDragOver: (event) => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = linking() ? 'none' : 'copy';
      mark(linking() ? null : aimed(event).element);
    },
    onDragLeave: (event) => {
      if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) mark(null);
    },
    onDrop: (event) => {
      if (!carriesFiles(event)) return;
      // Without this the browser leaves the application to show the file.
      event.preventDefault();
      mark(null);
      if (linking()) return;
      const files = filesOf(event.dataTransfer);
      const [stepId, ...others] = aimed(event).stepIds;
      if (files.length === 0) return;
      if (stepId !== undefined && others.length === 0) void associateFiles(editor, stepId, files);
      else askImage({ kind: 'step', intent: { files }, at: { x: event.clientX, y: event.clientY } });
    },
  };
}

const holds = (box: { readonly x: number; readonly y: number; readonly width: number; readonly height: number }, point: Point): boolean =>
  point.x >= box.x && point.x <= box.x + box.width && point.y >= box.y && point.y <= box.y + box.height;

/**
 * A file over the canvas: the step whose box holds the pointer takes it, found by the place of the pointer in the drawing
 * (`toFlow`), not by the element under it: a label, a marker or a note drawn over a step hides none, and the edge of a
 * neighbour names none. The element under the pointer tells only while the canvas has not told where its steps stand.
 */
export function stepDropHandlers(editor: MapEditor, map: Schema<'MapView'>, toFlow: (point: Point) => Point): DropHandlers | Record<string, never> {
  return dropHandlers(editor, map.rights.structure, (event) => {
    const { place } = stripPlace.getState();
    const placed = place?.mapId === map.id ? place.steps : undefined;
    if (placed === undefined) {
      const node = event.target instanceof Element ? event.target.closest('.react-flow__node-step') : null;
      const stepId = node?.getAttribute('data-id');
      return { element: node, stepIds: stepId == null ? [] : [stepId] };
    }
    const point = toFlow({ x: event.clientX, y: event.clientY });
    const code = placed.find((step) => holds(step.box, point))?.code;
    const step = map.steps.find((candidate) => candidate.code === code);
    if (step === undefined) return { element: null, stepIds: [] };
    return { element: [...event.currentTarget.querySelectorAll('.react-flow__node-step')].find((node) => node.getAttribute('data-id') === step.id) ?? null, stepIds: [step.id] };
  });
}

/** A file over a cell of the strip: the step of its column takes it, when the column has one only that may. */
export function cellDropHandlers(editor: MapEditor, map: Schema<'MapView'>, codes: readonly string[]): DropHandlers | Record<string, never> {
  return dropHandlers(editor, map.rights.structure, (event) => ({ element: event.currentTarget, stepIds: stepsTaking(map, codes).map((step) => step.id) }));
}
