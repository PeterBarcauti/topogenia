// tourPlacement.ts
// Viewport-safe placement of a guided tour bubble: anchored with automatic flip, edge clamping, arrow offset and spotlight, or centered fallback on small screens and off-screen targets.

import type { PreferredSide } from './tourSteps.ts';

export interface Rect {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export interface Size {
  readonly width: number;
  readonly height: number;
}

export type PlacedSide = 'bottom' | 'top' | 'left' | 'right' | 'center';

export interface TourPlacement {
  readonly anchored: boolean;
  readonly side: PlacedSide;
  readonly left: number;
  readonly top: number;
  /** Offset along the card edge (horizontal for top/bottom, vertical for left/right) pointing toward the target center. */
  readonly arrowOffset: number | null;
  /** Highlight frame around the target element when anchored, null for a centered card. */
  readonly spotlight: Rect | null;
}

const MARGIN = 16;
const GAP = 14;
const SPOTLIGHT_PAD = 4;
const ARROW_INSET = 22;
const MIN_ANCHORED_WIDTH = 560;
const MIN_ANCHORED_HEIGHT = 360;

type AnchorSide = Exclude<PlacedSide, 'center'>;

const SIDE_ORDER: Readonly<Record<PreferredSide, readonly AnchorSide[]>> = {
  bottom: ['bottom', 'top', 'right', 'left'],
  top: ['top', 'bottom', 'right', 'left'],
  left: ['left', 'right', 'bottom', 'top'],
  right: ['right', 'left', 'bottom', 'top'],
  center: ['bottom', 'top', 'right', 'left'],
};

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));

function centered(card: Size, viewport: Size): TourPlacement {
  const left = Math.round(clamp((viewport.width - card.width) / 2, MARGIN, Math.max(MARGIN, viewport.width - card.width - MARGIN)));
  const top = Math.round(clamp((viewport.height - card.height) / 2, MARGIN, Math.max(MARGIN, viewport.height - card.height - MARGIN)));
  return { anchored: false, side: 'center', left, top, arrowOffset: null, spotlight: null };
}

function isAnchorable(target: Rect | null, viewport: Size): target is Rect {
  if (target === null || target.width <= 0 || target.height <= 0) return false;
  if (viewport.width < MIN_ANCHORED_WIDTH || viewport.height < MIN_ANCHORED_HEIGHT) return false;
  if (target.left + target.width <= 0 || target.left >= viewport.width) return false;
  if (target.top + target.height <= 0 || target.top >= viewport.height) return false;
  return !(target.width > viewport.width - MARGIN * 3 && target.height > viewport.height - MARGIN * 3);
}

function spotlightOf(target: Rect, viewport: Size): Rect {
  const left = Math.max(2, Math.round(target.left - SPOTLIGHT_PAD));
  const top = Math.max(2, Math.round(target.top - SPOTLIGHT_PAD));
  const right = Math.min(viewport.width - 2, Math.round(target.left + target.width + SPOTLIGHT_PAD));
  const bottom = Math.min(viewport.height - 2, Math.round(target.top + target.height + SPOTLIGHT_PAD));
  return { left, top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
}

function trySide(side: AnchorSide, target: Rect, card: Size, viewport: Size): TourPlacement | null {
  const maxLeft = Math.max(MARGIN, viewport.width - MARGIN - card.width);
  const maxTop = Math.max(MARGIN, viewport.height - MARGIN - card.height);
  const centerX = target.left + target.width / 2;
  const centerY = target.top + target.height / 2;

  if (side === 'bottom') {
    const top = Math.round(target.top + target.height + GAP);
    if (top + card.height > viewport.height - MARGIN) return null;
    const left = Math.round(clamp(centerX - card.width / 2, MARGIN, maxLeft));
    const arrowOffset = Math.round(clamp(centerX - left, ARROW_INSET, card.width - ARROW_INSET));
    return { anchored: true, side, left, top, arrowOffset, spotlight: spotlightOf(target, viewport) };
  }
  if (side === 'top') {
    const top = Math.round(target.top - GAP - card.height);
    if (top < MARGIN) return null;
    const left = Math.round(clamp(centerX - card.width / 2, MARGIN, maxLeft));
    const arrowOffset = Math.round(clamp(centerX - left, ARROW_INSET, card.width - ARROW_INSET));
    return { anchored: true, side, left, top, arrowOffset, spotlight: spotlightOf(target, viewport) };
  }
  if (side === 'left') {
    const left = Math.round(target.left - GAP - card.width);
    if (left < MARGIN) return null;
    const top = Math.round(clamp(centerY - card.height / 2, MARGIN, maxTop));
    const arrowOffset = Math.round(clamp(centerY - top, ARROW_INSET, card.height - ARROW_INSET));
    return { anchored: true, side, left, top, arrowOffset, spotlight: spotlightOf(target, viewport) };
  }
  const left = Math.round(target.left + target.width + GAP);
  if (left + card.width > viewport.width - MARGIN) return null;
  const top = Math.round(clamp(centerY - card.height / 2, MARGIN, maxTop));
  const arrowOffset = Math.round(clamp(centerY - top, ARROW_INSET, card.height - ARROW_INSET));
  return { anchored: true, side, left, top, arrowOffset, spotlight: spotlightOf(target, viewport) };
}

/** Computes the coordinates of the tour card and its spotlight, falling back to a centered card when no anchored side fits cleanly. */
export function computePlacement(target: Rect | null, card: Size, viewport: Size, preferred: PreferredSide): TourPlacement {
  if (preferred === 'center' || !isAnchorable(target, viewport)) return centered(card, viewport);
  for (const side of SIDE_ORDER[preferred]) {
    const placed = trySide(side, target, card, viewport);
    if (placed !== null) return placed;
  }
  return centered(card, viewport);
}
