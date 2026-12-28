// translationRuns.ts
// The translations by batches of the projects open in the page (lot 13, cadrage 6.1): one per project, kept while the page lives as the language a project is shown in is, so that going from a map to another of the same project neither stops it nor loses its account; the project left, it stops after the batch under way and its account waits, « Resume » with it. Never kept in the browser.

import type { StoreApi } from 'zustand/vanilla';
import { NAVIGATION_EVENT, routeOf } from '../../app/router.ts';
import { createTranslationRunStore, stopOnClose, type TranslationRunState } from './translationRun.ts';

/** The translation of each project open in the page, by its identifier. */
const runs = new Map<string, StoreApi<TranslationRunState>>();

/** What reads again the map of a project shown, when a batch of it is written. */
const readers = new Map<string, () => void>();

let watching = false;

/** Stops the translation of every project but one (none: every project): the batch under way ends and is saved by the host, the account waits. */
function stopAllBut(projectId: string | null): void {
  for (const [id, run] of runs) if (id !== projectId) run.getState().stop();
}

/**
 * The address changed: the home page or a new project leaves every project, the members of a project stay in it, a map
 * waits for its project, known once it is read ({@link followTranslationRun}), or leaves every project when it cannot be
 * read ({@link leaveTranslationRuns}).
 */
function onNavigation(): void {
  const route = routeOf(window.location.pathname);
  if (route.screen === 'map') return;
  stopAllBut(route.screen === 'members' ? route.projectId : null);
}

/** The translation by batches of a project: made at its first use, kept while the page lives, its account and « Resume » with it. */
export function translationRunOf(projectId: string): StoreApi<TranslationRunState> {
  if (!watching) {
    watching = true;
    window.addEventListener('popstate', onNavigation);
    window.addEventListener(NAVIGATION_EVENT, onNavigation);
  }
  let run = runs.get(projectId);
  if (run === undefined) {
    run = createTranslationRunStore({ written: () => { readers.get(projectId)?.(); } });
    runs.set(projectId, run);
  }
  return run;
}

/** What a map shown gives to the translation of its project: its assistant, whose panel closed stops it, and the reading of the map again. */
export interface TranslationRunHost {
  readonly assistant: Parameters<typeof stopOnClose>[0];
  readonly reload: () => Promise<void>;
}

/**
 * A map of a project shown: the translation of every other project stops (that project is left), the map is read again
 * when a batch is written, the panel of its assistant closed stops the translation of the project (point 5 of the
 * review). A map of the same project shown after it takes the translation as it is, running or not. Gives the function
 * that stops following it.
 */
export function followTranslationRun(projectId: string, host: TranslationRunHost): () => void {
  stopAllBut(projectId);
  const read = () => { void host.reload(); };
  readers.set(projectId, read);
  const stopWatching = stopOnClose(host.assistant, translationRunOf(projectId));
  return () => {
    stopWatching();
    if (readers.get(projectId) === read) readers.delete(projectId);
  };
}

/**
 * The person is no longer the facilitator of the project shown: its translation, which the facilitator alone follows and
 * stops, stops as by its button, never going on without it. Its account waits for the role to come back.
 */
export function stopTranslationRun(projectId: string): void {
  runs.get(projectId)?.getState().stop();
}

/** Whether a map of a project is shown. */
export const projectShown = (projectId: string): boolean => readers.has(projectId);

/**
 * The map asked could not be read, so no map is shown and its project is never known: every project is left, as at the
 * home page. Without it, the translation of the project just left went on calling its provider behind the error page,
 * for {@link followTranslationRun} waits for a map read. A translation stopped so keeps its account and « Resume ».
 */
export function leaveTranslationRuns(): void {
  stopAllBut(null);
}
