// GuidedTour.tsx
// Host of the guided tour mounted in the shell: auto-opens on Home then on the first Map via profile.first_visit_done, replays from Help without touching the profile, observes DOM targets and card height, and owns the modal keyboard layer.

import { useEffect, useLayoutEffect, useReducer, useRef, useState, type RefObject } from 'react';
import { useStore } from 'zustand';
import { useProfile } from '../../app/profile/ProfileProvider.tsx';
import { routeOf, usePath } from '../../app/router.ts';
import { useKeyLayer } from '../../shared/keyboard/KeyboardContext.tsx';
import { openProject } from '../../shared/state/openProject.ts';
import '../../styles/tour.css';
import { comparisonView } from '../milestones/comparisonView.ts';
import { TourCard } from './TourCard.tsx';
import { computePlacement, type Rect, type Size } from './tourPlacement.ts';
import { resolveSteps, type TourTrack } from './tourSteps.ts';
import { tourPanel } from './tourStore.ts';

export const ANCHORED_WIDTH = 400;
export const CENTERED_WIDTH = 420;
const FALLBACK_HEIGHT = 210;
const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
export const HOME_READY_SELECTOR = '[data-testid="home-empty"], [data-testid^="project-"]';
export const MAP_READY_SELECTOR = '[data-testid="map-screen"], [data-testid="bpmn-toolbar"]';
export const READ_ONLY_MAP_SELECTOR = '[data-testid="map-read-only"], [data-testid="map-translation"], [data-testid="map-translation-preview"], [data-testid="bpmn-toolbar"]';

/** Checks whether a target selector points to a mounted, non-hidden element in the page, never one made inert. */
function isTargetVisible(selector: string): boolean {
  const element = document.querySelector(selector);
  if (!(element instanceof HTMLElement) || !element.isConnected) return false;
  if (element.hidden || element.closest('[hidden]') !== null || element.closest('[inert]') !== null) return false;
  const style = window.getComputedStyle(element);
  return style.display !== 'none' && style.visibility !== 'hidden';
}

function measureRect(selector: string | null): Rect | null {
  if (selector === null) return null;
  const element = document.querySelector(selector);
  if (!(element instanceof HTMLElement)) return null;
  const box = element.getBoundingClientRect();
  return { left: box.left, top: box.top, width: box.width, height: box.height };
}

function readCardSize(element: HTMLDivElement | null): Size {
  if (element === null) return { width: 0, height: 0 };
  const box = element.getBoundingClientRect();
  return { width: element.offsetWidth || Math.round(box.width), height: element.offsetHeight || Math.round(box.height) };
}

/** Keeps Tab and Shift+Tab cycling strictly inside the tour card controls, even if focus slipped outside. */
function trapCardTab(card: HTMLElement | null, shiftKey: boolean): boolean {
  if (card === null) return false;
  const items = [...card.querySelectorAll<HTMLElement>(FOCUSABLE)];
  const first = items[0];
  const last = items.at(-1);
  if (first === undefined || last === undefined) return true;
  if (!card.contains(document.activeElement)) {
    (shiftKey ? last : first).focus();
    return true;
  }
  if (shiftKey && document.activeElement === first) {
    last.focus();
    return true;
  }
  if (!shiftKey && document.activeElement === last) {
    first.focus();
    return true;
  }
  return false;
}

function isTourNode(node: Node, card: HTMLElement | null): boolean {
  if (card?.contains(node) === true) return true;
  return node instanceof HTMLElement && node.dataset.testid?.startsWith('tour-') === true;
}

function isExternalMutation(mutation: MutationRecord, card: HTMLElement | null): boolean {
  if (mutation.type !== 'childList') return !isTourNode(mutation.target, card);
  return [...mutation.addedNodes, ...mutation.removedNodes].some((node) => !isTourNode(node, card));
}

/** Subscribes to window resize and scroll only while the tour is open. */
function useOpenViewport(open: boolean): void {
  const [, bump] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    if (!open) return undefined;
    window.addEventListener('resize', bump);
    window.addEventListener('scroll', bump, { capture: true, passive: true });
    return () => {
      window.removeEventListener('resize', bump);
      window.removeEventListener('scroll', bump, true);
    };
  }, [open]);
}

/** Observes DOM changes while waiting to auto-open or while open so asynchronous screen targets resolve immediately. */
function useDomTargets(enabled: boolean, cardRef: RefObject<HTMLElement | null>): number {
  const [tick, bump] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    if (!enabled || typeof MutationObserver === 'undefined') return undefined;
    const observer = new MutationObserver((mutations) => {
      if (mutations.some((mutation) => isExternalMutation(mutation, cardRef.current))) bump();
    });
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'style', 'inert'] });
    return () => {
      observer.disconnect();
    };
  }, [enabled, cardRef]);
  return tick;
}

/** Measures the rendered card dimensions via useLayoutEffect and ResizeObserver instead of assuming a fixed height. */
function useCardSize(open: boolean, stepId: string | null, cardRef: RefObject<HTMLDivElement | null>): Size {
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  useLayoutEffect(() => {
    if (!open || cardRef.current === null) return undefined;
    const element = cardRef.current;
    const sync = () => {
      const next = readCardSize(element);
      setSize((prev) => (prev.width === next.width && prev.height === next.height ? prev : next));
    };
    sync();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(sync);
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [open, stepId, cardRef]);
  return size;
}

/** Registers Escape, arrows, Tab focus trap and F5 reload prevention on the modal keyboard layer while the tour is open. */
function useTourKeys(open: boolean, cardRef: RefObject<HTMLDivElement | null>, onPrev: () => void, onNext: () => void, onDismiss: () => void): void {
  useKeyLayer('modal', (event, chord) => {
    if (event.type !== 'keydown') return false;
    if (event.key === 'F5') {
      event.preventDefault();
      return true;
    }
    if (chord === 'Tab' || chord === 'Shift+Tab') return trapCardTab(cardRef.current, event.shiftKey);
    if (chord === 'Escape') { onDismiss(); return true; }
    if (chord === 'ArrowRight') { onNext(); return true; }
    if (chord === 'ArrowLeft') { onPrev(); return true; }
    return false;
  }, open);
}

function makeTourActions(mode: 'auto' | 'replay' | null, track: TourTrack, safeIndex: number, total: number, saveDone: () => void) {
  return {
    dismiss: () => {
      if (mode !== 'auto') { tourPanel.getState().closeReplay(); return; }
      tourPanel.getState().dismiss();
      saveDone();
    },
    complete: () => {
      if (mode !== 'auto') { tourPanel.getState().closeReplay(); return; }
      if (track === 'home') { tourPanel.getState().completeHome(); return; }
      tourPanel.getState().dismiss();
      saveDone();
    },
    previous: () => { if (safeIndex > 0) tourPanel.getState().goTo(safeIndex - 1); },
    next: () => { if (safeIndex < total - 1) tourPanel.getState().goTo(safeIndex + 1); },
  };
}

export function GuidedTour() {
  const route = routeOf(usePath());
  const profile = useProfile((state) => state.profile);
  const changeProfile = useProfile((state) => state.change);
  const project = useStore(openProject, (state) => state.project);
  const open = useStore(tourPanel, (state) => state.open);
  const mode = useStore(tourPanel, (state) => state.mode);
  const index = useStore(tourPanel, (state) => state.index);
  const dismissed = useStore(tourPanel, (state) => state.dismissed);
  const homeSeen = useStore(tourPanel, (state) => state.homeSeen);
  const cardRef = useRef<HTMLDivElement>(null);

  const track: TourTrack = route.screen === 'map' ? 'map' : 'home';
  const firstVisitDone = profile?.first_visit_done ?? true;
  const canAutoOpen = profile !== null && !firstVisitDone && !dismissed && !open;
  useOpenViewport(open);
  const domTick = useDomTargets(open || (canAutoOpen && (route.screen === 'home' || route.screen === 'map')), cardRef);

  const readyForAuto = route.screen === 'home'
    ? !homeSeen && document.querySelector(HOME_READY_SELECTOR) !== null
    : route.screen === 'map' && project !== null && document.querySelector(MAP_READY_SELECTOR) !== null;

  useEffect(() => {
    if (canAutoOpen && readyForAuto) tourPanel.getState().openAuto();
  }, [canAutoOpen, readyForAuto, domTick]);

  useEffect(() => {
    if (open) tourPanel.getState().goTo(0);
  }, [track, open]);

  // The tour shows the map and its ribbon: opened, it closes a comparison, which would cover it and leave its targets inert.
  useEffect(() => {
    if (open) comparisonView.getState().close();
  }, [open]);

  const canEditMap = project?.canEdit !== false && document.querySelector(READ_ONLY_MAP_SELECTOR) === null;
  const steps = open ? resolveSteps({ track, isAdmin: profile?.is_admin === true, canEditMap, hasTarget: isTargetVisible }) : [];
  const safeIndex = steps.length === 0 ? 0 : Math.min(index, steps.length - 1);
  const active = steps[safeIndex] ?? null;

  useEffect(() => {
    if (open && steps.length > 0 && index >= steps.length) tourPanel.getState().goTo(steps.length - 1);
  }, [open, steps.length, index]);

  const measured = useCardSize(open, active?.step.id ?? null, cardRef);
  const actions = makeTourActions(mode, track, safeIndex, steps.length, () => {
    if (profile !== null && !profile.first_visit_done) void changeProfile({ first_visit_done: true }).catch(() => undefined);
  });
  useTourKeys(open, cardRef, actions.previous, actions.next, actions.dismiss);

  if (!open || active === null) return null;

  const viewport: Size = { width: window.innerWidth, height: window.innerHeight };
  const fallbackWidth = Math.min(active.selector === null ? CENTERED_WIDTH : ANCHORED_WIDTH, Math.max(0, viewport.width - 32));
  const cardSize: Size = { width: measured.width || fallbackWidth, height: measured.height || FALLBACK_HEIGHT };
  const placement = computePlacement(measureRect(active.selector), cardSize, viewport, active.step.preferredSide);

  return (
    <>
      <div className="tour-backdrop" aria-hidden="true" data-testid="tour-backdrop" onMouseDown={(event) => { event.preventDefault(); }} />
      {placement.spotlight !== null && (
        <div className="tour-spotlight" aria-hidden="true" data-testid="tour-spotlight"
          style={{ left: placement.spotlight.left, top: placement.spotlight.top, width: placement.spotlight.width, height: placement.spotlight.height }} />
      )}
      <TourCard step={active.step} index={safeIndex} total={steps.length} placement={placement} width={fallbackWidth} cardRef={cardRef}
        onPrevious={actions.previous} onNext={actions.next} onDismiss={actions.dismiss} onComplete={actions.complete} />
    </>
  );
}
