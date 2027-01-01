// useReadingZoom.ts
// The zoom of the image in the reading window of the documents (3.7, lot A, decision D2): fitted whole at each image, then where the wheel, the buttons, the double click, the drag and the arrows put it; a fitted image follows the window sized again.

import { useState } from 'react';
import type { Point } from '../model/geometry/grid.ts';
import type { Extent } from '../model/geometry/viewport.ts';
import type { LinkedImage } from './imageApi.ts';
import { dragFrom, type Press } from './readingDrag.ts';
import { doubleClicked, FITTED, pannedBy, shownView, zoomedAt, type ImageView } from './readingView.ts';

/** The step of an arrow on the image, in pixels of the screen. */
const PAN_STEP = 48;

/** What an arrow shows more of: the image goes the other way. */
const PANS: Readonly<Record<string, readonly [number, number]>> = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };

export interface ReadingZoom {
  /** The view drawn, in the room of now. */
  readonly shown: ImageView;
  /** Zooms by a factor on a point of the room, its middle when none is given. */
  readonly zoomBy: (factor: number, at?: Point) => void;
  readonly fit: () => void;
  readonly doubleClick: () => void;
  readonly startPan: (press: Press) => void;
  /** An arrow on the image; true when the key was its own. */
  readonly key: (chord: string) => boolean;
}

/** The view of the image read, kept for that image alone: another image starts fitted. `room` is what the window leaves the image. */
export function useReadingZoom(image: LinkedImage | null, room: Extent): ReadingZoom {
  const [kept, setKept] = useState<{ readonly of: string; readonly view: ImageView } | null>(null);
  const of = image?.id ?? '';
  const size = { width: image?.width_px ?? 0, height: image?.height_px ?? 0 };
  const shown = shownView(kept?.of === of ? kept.view : FITTED, size, room);
  const keep = (view: ImageView): void => { setKept({ of, view }); };
  return {
    shown,
    zoomBy: (factor, at = { x: room.width / 2, y: room.height / 2 }) => { keep(zoomedAt(shown, factor, at, size, room)); },
    fit: () => { keep(FITTED); },
    doubleClick: () => { keep(doubleClicked(shown, size, room)); },
    startPan: (press) => { dragFrom(press, (dx, dy) => { keep(pannedBy(shown, dx, dy, size, room)); }); },
    key: (chord) => {
      const pan = PANS[chord];
      if (pan !== undefined) keep(pannedBy(shown, pan[0] * PAN_STEP, pan[1] * PAN_STEP, size, room));
      return pan !== undefined;
    },
  };
}
