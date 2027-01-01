// useReadingFollow.ts
// The map beside the reading window of the documents (3.7, lot A, decision D3 and point 5 of the design): the window tells the canvas what it covers, the view glides to keep the step read and the next one in the room left, and a step chosen on the map while the window is open shows its documents.

import { useEffect } from 'react';
import { useStore } from 'zustand';
import { STEP_WIDTH } from '../model/geometry/constants.ts';
import type { Rect } from '../model/geometry/grid.ts';
import { UNCOVERED } from '../model/geometry/viewport.ts';
import { useEditor } from '../state/EditorContext.tsx';
import type { WindowBox } from '../state/preferences.ts';
import type { Reading } from './reading.ts';
import { coveredBy } from './readingBox.ts';
import { followedView, glide, reducedMotion } from './readingFollow.ts';
import { showStepDocuments } from './readingModel.ts';
import { coverCanvas, useReadingRoom } from './readingRoom.ts';
import { stripPlace } from './stripPlace.ts';

/** What the pointer does on a step, each heard before the canvas hears it: the canvas chooses a step at one or the other. */
const PRESSES = ['pointerdown', 'mousedown', 'click'] as const;

/** The room a step needs beside the window, around its width at the zoom of the view. */
const STEP_MARGIN = 24;

/**
 * Tells the canvas what the window covers, and leads the view to the step read at each document read, each time the
 * window is put elsewhere and each time another view takes the place (the map, its view in BPMN 2.0), once the browser
 * measured that view: never while the window is being pulled, nor when it leaves no room for a step, nor when the
 * person moves the view, which is theirs to move.
 */
export function useMapBeside(reading: Reading, settled: WindowBox | null, canvas: Rect): void {
  const editor = useEditor();
  const head = useStore(stripPlace, (state) => (state.place?.mapId === reading.mapId ? state.place.head : 0));
  const zoom = useStore(stripPlace, (state) => (state.place?.mapId === reading.mapId ? state.place.view.zoom : 1));
  const covered = settled === null ? UNCOVERED : coveredBy(settled, canvas, head, STEP_WIDTH * zoom + STEP_MARGIN);
  useEffect(() => { coverCanvas({ left: covered.left, right: covered.right }); }, [covered.left, covered.right]);
  useEffect(() => () => { coverCanvas(UNCOVERED); }, []);
  const room = useReadingRoom();
  // The surface of the view shown, once it has a width: a view not measured yet bounds nothing and would be led too early. Its moves change nothing here.
  const surface = useStore(stripPlace, (state) => (state.place?.mapId === reading.mapId && state.place.width > 0 ? (state.place.surface ?? 0) : null));
  useEffect(() => {
    const { place } = stripPlace.getState();
    const { map } = editor.store.getState();
    const step = map?.steps.find((candidate) => candidate.id === reading.stepId);
    if (surface === null || place?.mapId !== reading.mapId || map === null || step === undefined || (room.left === 0 && room.right === 0)) return undefined;
    const boxOf = (code: string | undefined): Rect[] => (place.steps ?? []).filter((placed) => placed.code === code).map((placed) => placed.box);
    const [box] = boxOf(step.code);
    if (box === undefined) return undefined;
    const next = map.flows.filter((flow) => flow.source_step_id === step.id).flatMap((flow) => boxOf(map.steps.find((candidate) => candidate.id === flow.target_step_id)?.code));
    const free = { left: Math.max(place.head, room.left), right: canvas.width - room.right, top: 0, bottom: canvas.height };
    return glide(place.view, followedView(place.view, box, next, free), (view) => { stripPlace.getState().place?.change?.(view); }, reducedMotion());
  }, [editor, reading, surface, room.left, room.right, canvas.width, canvas.height]);
}

/**
 * A step chosen alone on the map while the window is open shows its documents (decision D3): by a click, and by the keys
 * that choose a step as well. The same step chosen again by a map read again changes nothing, nor a step pressed with
 * Shift, Ctrl or Cmd, which is added to a choice.
 */
export function useStepChosen(): void {
  const editor = useEditor();
  useEffect(() => {
    // A press with Shift, Ctrl or Cmd adds to a choice: noted before the canvas hears it, forgotten once it has answered.
    let added = false;
    const note = (event: MouseEvent): void => {
      added = event.shiftKey || event.ctrlKey || event.metaKey;
      if (added) setTimeout(() => { added = false; }, 0);
    };
    for (const press of PRESSES) window.addEventListener(press, note, true);
    const stop = editor.store.subscribe((state, before) => {
      const [only, ...others] = state.selection.steps;
      if (state.map === null || only === undefined || others.length > 0 || state.selection.flows.length > 0 || added) return;
      if (before.selection.steps.length === 1 && before.selection.steps[0] === only && before.selection.flows.length === 0) return;
      showStepDocuments(state.map, only);
    });
    return () => {
      stop();
      for (const press of PRESSES) window.removeEventListener(press, note, true);
    };
  }, [editor]);
}
