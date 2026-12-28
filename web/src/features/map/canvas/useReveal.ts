// useReveal.ts
// What the canvas puts in view: the steps a panel names, by the editor; the workshop note a result of the search leads to, where it is drawn (3.6, lot 13); what was named before this map was shown (F-64).

import { useEffect } from 'react';
import { useReactFlow, useStoreApi } from '@xyflow/react';
import type { Schema } from '../../../api/client.ts';
import type { View } from '../model/geometry/viewport.ts';
import type { MapLayout } from '../model/mapLayout.ts';
import { placedNotes } from '../model/notes.ts';
import { leadOn } from '../state/actions/lead.ts';
import { takeArrival } from '../state/arrival.ts';
import { useEditor } from '../state/EditorContext.tsx';
import type { FlowEdge, MapNode } from './flowElements.ts';

/** A box of the drawing; a node not measured yet has no size. */
interface Boxed {
  readonly x: number;
  readonly y: number;
  readonly width?: number | undefined;
  readonly height?: number | undefined;
}

/**
 * Puts a box at the centre of the canvas, at the zoom of now, by the bounded view itself and at once, as « Back to the
 * start » and « Show all » do: React Flow gliding there was stopped at the first place out of the bounds, near its start.
 */
function useCentre(change: (view: View) => void): (box: Boxed) => void {
  const flow = useReactFlow<MapNode, FlowEdge>();
  const flowStore = useStoreApi<MapNode, FlowEdge>();
  return (box) => {
    const { width, height } = flowStore.getState();
    const { zoom } = flow.getViewport();
    change({ x: width / 2 - (box.x + (box.width ?? 0) / 2) * zoom, y: height / 2 - (box.y + (box.height ?? 0) / 2) * zoom, zoom });
  };
}

/** Gives the editor the way to put steps in view (the codes of a reply of the assistant, spec 3.0 section 3.4): the first step at the centre. */
function useStepsInView(centre: (box: Boxed) => void): void {
  const editor = useEditor();
  const flow = useReactFlow<MapNode, FlowEdge>();
  useEffect(() => {
    editor.canvas.showReveal((stepIds) => {
      const node = stepIds[0] === undefined ? undefined : flow.getNode(stepIds[0]);
      if (node !== undefined) centre({ ...node.position, width: node.width, height: node.height });
    });
    return () => {
      editor.canvas.showReveal(null);
    };
  }, [editor, flow, centre]);
}

/**
 * Puts the note sought at the centre when it is asked, never at a later drawing nor when the canvas comes back from the
 * view in BPMN 2.0: the note itself, for one moved by hand may stand far from its step. A note the canvas does not draw is
 * in the strip, which scrolls to it.
 */
function useSoughtNoteInView(map: Schema<'MapView'>, layout: MapLayout, centre: (box: Boxed) => void): void {
  const editor = useEditor();
  useEffect(() => editor.store.subscribe(({ soughtNote }, before) => {
    if (soughtNote === null || soughtNote === before.soughtNote) return;
    const placed = placedNotes(map, layout).find(({ note }) => note.id === soughtNote.id);
    if (placed !== undefined) centre(placed.box);
  }), [editor, map, layout, centre]);
}

/** Puts in view what is named on this map, each time it is asked; at its opening, what was named before it was shown, chosen then (F-64). */
export function useReveal(map: Schema<'MapView'>, layout: MapLayout, change: (view: View) => void): void {
  const editor = useEditor();
  const centre = useCentre(change);
  useStepsInView(centre);
  useSoughtNoteInView(map, layout, centre);
  // After the two above, which it moves the canvas by.
  useEffect(() => {
    const subject = takeArrival(map.id);
    if (subject !== null) leadOn(editor, map, subject);
  }, [editor, map]);
}
