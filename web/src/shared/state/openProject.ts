// openProject.ts
// The project of the map shown, declared by the editor of the map and read by the header: its code, the breadcrumb, the File menu, the Members and Translations buttons, its languages (B-7-13, B-1.2-12, annex B 2.1, ADR 083).

import { createStore } from 'zustand/vanilla';
import type { Schema } from '../../api/client.ts';
import { processLanguage, shownLanguage, type ProjectLanguages } from './processLanguage.ts';

/** A map of the breadcrumb: its name as entered, the language it was entered in, and its translations (1.x `ArianeVue`). */
export interface Crumb {
  readonly mapId: string;
  readonly name: string;
  readonly sourceLanguage: string;
  readonly translations: Readonly<Record<string, string>>;
}

/**
 * The summary of the map shown (plan 3.1, lot R): the map, its summary or none, the right to write it, whether its bubble
 * opens with the map, and the panel that shows it.
 */
export interface MapSummaryState {
  readonly mapId: string;
  readonly summary: Schema<'MapSummaryView'> | null;
  readonly canWrite: boolean;
  readonly showOnOpen: boolean;
  readonly open: () => void;
}

export interface OpenProject {
  readonly id: string;
  readonly code: string;
  /** The maps from the root map, named as the project, down to the map shown (B-2.1-01). */
  readonly breadcrumb: readonly Crumb[];
  /** Facilitator of the project or administrator: the Members button (B-2.1-06) and the translations (B-1.2-12). */
  readonly canEdit: boolean;
  /** Opens the File menu of the editor at a point of the window, under its button (B-2.1-05, B-2.4-52). */
  readonly openFileMenu: (at: { readonly x: number; readonly y: number }) => void;
  /** Opens the translations of the project over the map shown; declared with their screen (P6-T08). */
  readonly openTranslations?: () => void;
  /** Opens the panel of the rule set of the project, for every member (lot 4, 2.1). */
  readonly openRules?: () => void;
  /** Its language of origin and how far each language is written: the list of the languages of the process (ADR 083). */
  readonly languages: ProjectLanguages;
  /** The summary of the map shown, beside its title (plan 3.1, lot R). */
  readonly summary?: MapSummaryState;
  /** The structure version of the project, as the map shown gives it: the shared file reads « modified » again at each move of it. */
  readonly structureVersion?: number;
}

/** The project open, null on the screens without a map; the editor sets it when a map opens and clears it when it leaves. */
export const openProject = createStore<{ project: OpenProject | null }>()(() => ({ project: null }));

/** The language a project is shown in, read out of a component: the one of the header for the project open; for another, the one chosen in the page, else the one of the interface. */
export function languageShownOf(projectId: string, interfaceLanguage: string): string {
  const { project } = openProject.getState();
  const chosen = processLanguage.getState().chosen[projectId];
  return project?.id === projectId ? shownLanguage(chosen, project.languages, interfaceLanguage) : chosen ?? interfaceLanguage;
}
