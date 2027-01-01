// useReadingBox.ts
// The box of the reading window of the documents on the screen (3.7, lot A, decision D2): where it opens the first time, then where the person left it, kept by the browser; moved by its bar, sized by its sides, its corners and the arrows on its handles, sent to the other side or over the whole screen at one press. The screen and the canvas are measured when the window is drawn and when the browser is sized.

import { useLayoutEffect, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { useStore } from 'zustand';
import type { Rect } from '../model/geometry/grid.ts';
import type { Extent } from '../model/geometry/viewport.ts';
import { useEditor } from '../state/EditorContext.tsx';
import type { WindowBox } from '../state/preferences.ts';
import type { Reading } from './reading.ts';
import { fullBox, heldIn, movedBox, openingBox, otherSide, sizedBox, stageOf, steppedBox, type BoxHandle, type BoxSide } from './readingBox.ts';
import { dragFrom } from './readingDrag.ts';
import { stripPlace } from './stripPlace.ts';

/** A move of the bar shorter than this is a click, or the first of a double click: the window stays. */
const MOVE_THRESHOLD = 3;

interface Measured {
  readonly screen: Extent;
  readonly canvas: Rect;
}

export interface ReadingBox {
  /** The box drawn: the one being pulled, the one kept, or the whole screen. */
  readonly box: WindowBox;
  readonly full: boolean;
  /** The canvas of the view on the screen; without size while the browser has laid nothing out. */
  readonly canvas: Rect;
  /** The box the view of the map makes room for: the one kept, never the one being pulled; null over the whole screen. */
  readonly settled: WindowBox | null;
  readonly onBar: (event: ReactPointerEvent<HTMLElement>) => void;
  readonly onEdge: (side: BoxSide) => (event: ReactPointerEvent<HTMLElement>) => void;
  /** An arrow on a handle of the window; true when the key was its own. */
  readonly key: (handle: BoxHandle, chord: string) => boolean;
  readonly swapSide: () => void;
  readonly toggleFull: () => void;
}

const screenNow = (): Extent => ({ width: window.innerWidth, height: window.innerHeight });

/**
 * The canvas beside the window, measured on the page; its stage, which holds the strip as well, while the view has drawn
 * no canvas yet (the view in BPMN 2.0 reading its copy); the width the view tells when the browser has laid nothing out.
 */
function canvasOf(element: HTMLElement | null, width: number): Rect {
  const stage = element?.parentElement;
  const rect = [stage?.querySelector('.map-canvas'), stage].map((part) => part?.getBoundingClientRect()).find((part) => part !== undefined && part.width > 0);
  return rect === undefined ? { x: 0, y: 0, width, height: 0 } : { x: rect.left, y: rect.top, width: rect.width, height: rect.height };
}

/**
 * The screen and the canvas, measured before the window is painted, at each document read and each time the browser or
 * the stage is sized: a panel docked at the right opened, folded or closed, a strip or a banner shown above the canvas.
 */
function useMeasured(element: RefObject<HTMLElement | null>, mapId: string, read: unknown): Measured {
  const width = useStore(stripPlace, (state) => (state.place?.mapId === mapId ? state.place.width : 0));
  const [measured, setMeasured] = useState<Measured>(() => ({ screen: screenNow(), canvas: { x: 0, y: 0, width, height: 0 } }));
  useLayoutEffect(() => {
    const measure = (): void => {
      const now = { screen: screenNow(), canvas: canvasOf(element.current, width) };
      setMeasured((before) => (JSON.stringify(before) === JSON.stringify(now) ? before : now));
    };
    measure();
    window.addEventListener('resize', measure);
    const stage = element.current?.parentElement ?? null;
    const watcher = stage === null || typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    if (stage !== null) watcher?.observe(stage);
    return () => {
      window.removeEventListener('resize', measure);
      watcher?.disconnect();
    };
  }, [element, width, read]);
  return measured;
}

/**
 * The box of the window and its gestures. `onRight` says where it opens while the person placed it nowhere: at the right
 * unless the step read stands there, told once for each step read, so that the window stays still while the map glides.
 */
export function useReadingBox(element: RefObject<HTMLElement | null>, mapId: string, read: Reading, onRight: boolean): ReadingBox {
  const { preferences } = useEditor();
  const kept = useStore(preferences, (state) => state.readingWindow);
  const { screen, canvas } = useMeasured(element, mapId, read);
  const [opened, setOpened] = useState({ of: read.stepId, onRight });
  if (opened.of !== read.stepId) setOpened({ of: read.stepId, onRight });
  const side = opened.of === read.stepId ? opened.onRight : onRight;
  // The window is held in the room a panel docked at the right leaves: it never covers the sheet of a step opened beside it.
  const stage = stageOf(screen, canvas);
  const [pulled, setPulled] = useState<WindowBox | null>(null);
  const [full, setFull] = useState(false);
  const settled = heldIn(kept ?? openingBox(screen, canvas, side), stage);
  const box = full ? fullBox(stage) : (pulled ?? settled);
  const keep = (next: WindowBox): void => { preferences.getState().setReadingWindow(next); };
  const pull = (event: ReactPointerEvent<HTMLElement>, make: (dx: number, dy: number) => WindowBox | null): void => {
    if (event.button !== 0 || full) return;
    let last: WindowBox | null = null;
    dragFrom(event, (dx, dy) => {
      last = make(dx, dy) ?? last;
      setPulled(last);
    }, () => {
      setPulled(null);
      if (last !== null) keep(last);
    });
  };
  return {
    box, full, canvas, settled: full ? null : settled,
    onBar: (event) => {
      if (event.target instanceof Element && event.target.closest('button') !== null) return;
      pull(event, (dx, dy) => (Math.hypot(dx, dy) < MOVE_THRESHOLD ? null : movedBox(settled, dx, dy, stage)));
    },
    onEdge: (edge) => (event) => { pull(event, (dx, dy) => sizedBox(settled, edge, dx, dy, stage)); },
    key: (handle, chord) => {
      const next = full ? null : steppedBox(settled, handle, chord, stage);
      if (next !== null) keep(next);
      return next !== null;
    },
    swapSide: () => {
      setFull(false);
      keep(otherSide(settled, stage, canvas));
    },
    toggleFull: () => { setFull((on) => !on); },
  };
}
