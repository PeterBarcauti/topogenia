// viewport.ts
// The view hooked to the top of the map: bounded above, below, left and right, the zoom kept (annex B 2.2, AR-19).

import { BOTTOM_MARGIN, INITIAL_VIEW, MIN_ZOOM, RIGHT_MARGIN, TOP_MARGIN } from './constants.ts';

/** A view of the canvas: its shift in pixels of the screen and its zoom. */
export interface View {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
}

/** A size: of the map in units of the canvas, of the screen in pixels. */
export interface Extent {
  readonly width: number;
  readonly height: number;
}

/** What a window over the canvas covers of its screen (3.7, lot A): its left up to `left`, its right from `right` pixels before its end. */
export interface Covered {
  readonly left: number;
  readonly right: number;
}

export const UNCOVERED: Covered = { left: 0, right: 0 };

/**
 * The view bounded to the map, as Visio and Lucidchart hook lanes: the first lane never goes down under the top margin
 * (B-2.2-04); the view goes up past the last lane only when the map is taller than the screen (B-2.2-05); never left of
 * the column 0 (B-2.2-06); right, up to the end of the map, free columns included (B-2.2-07). The zoom is kept (B-2.2-08).
 * A screen not measured yet (0 × 0) leaves the view as it is. What a window covers of the screen moves the bounds of its
 * side, so that the first column and the last one can stand beside it (3.7, lot A).
 */
export function boundView(view: View, map: Extent, screen: Extent, covered: Covered = UNCOVERED): View {
  if (screen.width <= 0 || screen.height <= 0) return view;
  const { zoom } = view;
  const yMax = TOP_MARGIN;
  const yMin = Math.min(yMax, screen.height - map.height * zoom - BOTTOM_MARGIN);
  const xMax = Math.max(INITIAL_VIEW.x, covered.left);
  const xMin = Math.min(xMax, screen.width - covered.right - map.width * zoom - RIGHT_MARGIN);
  return { x: Math.min(xMax, Math.max(xMin, view.x)), y: Math.min(yMax, Math.max(yMin, view.y)), zoom };
}

/**
 * The view that shows the whole map: the largest zoom that holds it between the headers and the right margin, the top
 * margin and the bottom margin, never above 1 (the texts of the steps are made for 100 %) nor under the smallest zoom;
 * from the start of the map. A map too large even at the smallest zoom shows its start. A screen not measured yet, or a
 * map without size, gives the opening view.
 */
export function fitView(map: Extent, screen: Extent): View {
  if (screen.width <= 0 || screen.height <= 0) return INITIAL_VIEW;
  const across = map.width > 0 ? (screen.width - INITIAL_VIEW.x - RIGHT_MARGIN) / map.width : Infinity;
  const down = map.height > 0 ? (screen.height - TOP_MARGIN - BOTTOM_MARGIN) / map.height : Infinity;
  const zoom = Math.min(1, Math.max(MIN_ZOOM, Math.min(across, down)));
  return { x: INITIAL_VIEW.x, y: TOP_MARGIN, zoom };
}
