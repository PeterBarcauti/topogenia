// useNoteMove.ts
// A workshop note moved on the canvas (3.6, lot 13, task 13.26): dragged, dropped at a place near its object, on another step or above the map to hang there, or pushed by the arrows and written once they are released.

import { useState, type PointerEvent } from 'react';
import { useReactFlow, useStoreApi } from '@xyflow/react';
import { DRAG_START } from '../canvas/RouteHandles.tsx';
import type { Schema } from '../../../api/client.ts';
import type { Point } from '../model/geometry/grid.ts';
import type { MapLayout } from '../model/mapLayout.ts';
import { noteOffset, reachable, stepAt, type NoteAnchor, type PlacedNote } from '../model/notes.ts';
import { moveNote, reanchorNote } from '../state/actions/notes.ts';
import type { MapEditor } from '../state/editor.ts';
import { useEditor } from '../state/EditorContext.tsx';
import type { CardArrows, CardGestures } from './NoteCard.tsx';

/** A note under a gesture: where its corner stands, and the other object it would hang on if it were dropped now. */
export interface NoteDraft {
  readonly corner: Point;
  readonly aim: NoteAnchor | null;
}

/** A press on a card: where it was on the screen, from its corner to the pointer in the drawing, whether it went far enough to move. */
interface Press {
  readonly from: Point;
  readonly grip: Point;
  readonly moved: boolean;
}

/** What a gesture remembers between two events, beside what is drawn: the press, the corner the arrows pushed, whether the click to come ends a drag. */
interface Held {
  press: Press | null;
  pushed: Point | null;
  dragged: boolean;
}

interface MoveContext {
  readonly editor: MapEditor;
  readonly layout: MapLayout;
  readonly placed: PlacedNote;
  readonly held: Held;
  readonly setDraft: (draft: NoteDraft | null) => void;
}

/** The note stays where it was dropped until the host answers, then where the map says. */
async function write({ editor, layout, placed, held, setDraft }: MoveContext, { corner, aim }: NoteDraft): Promise<void> {
  if (aim !== null) {
    const refusal = await reanchorNote(editor, placed.note.id, aim);
    if (refusal !== null) editor.notify(refusal, 'error');
  } else await moveNote(editor, placed.note.id, noteOffset(placed.origin, reachable(corner, layout)));
  if (held.press === null && held.pushed === null) setDraft(null);
}

/** The drag, with the capture of the pointer; `pointAt` gives a point of the window in the drawing, `aimAt` what the pointer is over. */
function dragHandlers(context: MoveContext, pointAt: (point: Point) => Point, aimAt: (clientY: number, pointer: Point) => NoteAnchor | null): CardGestures {
  const { layout, placed, held, setDraft } = context;
  const draftAt = (event: PointerEvent<HTMLElement>, { grip }: Press): NoteDraft => {
    const pointer = pointAt({ x: event.clientX, y: event.clientY });
    return { corner: { x: pointer.x - grip.x, y: pointer.y - grip.y }, aim: aimAt(event.clientY, pointer) };
  };
  const letGo = (event: PointerEvent<HTMLElement>): Press | null => {
    // The browser may have taken the pointer back already (`pointercancel`): giving it back then is an error of some engines.
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    const { press } = held;
    held.press = null;
    return press;
  };
  return {
    onPointerDown: (event) => {
      held.dragged = false;
      if (event.button !== 0) return;
      const pointer = pointAt({ x: event.clientX, y: event.clientY });
      event.currentTarget.setPointerCapture(event.pointerId);
      held.press = { from: { x: event.clientX, y: event.clientY }, grip: { x: pointer.x - placed.box.x, y: pointer.y - placed.box.y }, moved: false };
    },
    onPointerMove: (event) => {
      const { press } = held;
      if (press === null || (!press.moved && Math.hypot(event.clientX - press.from.x, event.clientY - press.from.y) < DRAG_START)) return;
      held.dragged = true;
      held.press = { ...press, moved: true };
      setDraft(draftAt(event, press));
    },
    onPointerUp: (event) => {
      const press = letGo(event);
      if (press?.moved !== true) return;
      const dropped = draftAt(event, press);
      setDraft({ corner: reachable(dropped.corner, layout), aim: null });
      void write(context, dropped);
    },
    onPointerCancel: (event) => {
      letGo(event);
      setDraft(null);
    },
    endsDrag: () => {
      const { dragged } = held;
      held.dragged = false;
      return dragged;
    },
  };
}

/** The arrows: each press pushes the note, its release writes the whole way at once; Escape gives a gesture up. */
function arrowHandlers(context: MoveContext, draft: NoteDraft | null): CardArrows {
  const { layout, placed, held, setDraft } = context;
  return {
    press: (step) => {
      const from = held.pushed ?? draft?.corner ?? placed.box;
      const corner = reachable({ x: from.x + step.x, y: from.y + step.y }, layout);
      held.pushed = corner;
      setDraft({ corner, aim: null });
    },
    release: () => {
      const corner = held.pushed;
      held.pushed = null;
      if (corner !== null) void write(context, { corner, aim: null });
    },
    cancel: () => {
      const under = held.press?.moved === true || held.pushed !== null;
      held.press = null;
      held.pushed = null;
      if (under) setDraft(null);
      return under;
    },
  };
}

export function useNoteMove(map: Schema<'MapView'>, layout: MapLayout, placed: PlacedNote) {
  const editor = useEditor();
  const flow = useStoreApi();
  const { screenToFlowPosition } = useReactFlow();
  const [draft, setDraft] = useState<NoteDraft | null>(null);
  const [held] = useState<Held>(() => ({ press: null, pushed: null, dragged: false }));
  const { note } = placed;
  if (!note.permissions.move || !map.rights.structure) return { draft, gestures: undefined, arrows: undefined };
  /** What the pointer is over: another step than the one of the note, or the header above the canvas, for the whole map. */
  const aimAt = (clientY: number, pointer: Point): NoteAnchor | null => {
    if (!note.permissions.reanchor) return null;
    const top = flow.getState().domNode?.getBoundingClientRect().top ?? 0;
    if (clientY < top) return { kind: 'map', id: map.id };
    const stepId = stepAt(layout, pointer);
    return stepId === null || stepId === note.step_id ? null : { kind: 'step', id: stepId };
  };
  const context: MoveContext = { editor, layout, placed, held, setDraft };
  return { draft, gestures: dragHandlers(context, screenToFlowPosition, aimAt), arrows: arrowHandlers(context, draft) };
}
