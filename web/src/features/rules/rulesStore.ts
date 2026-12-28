// rulesStore.ts
// The rule set of the project shown, a store of the page and not of the editor (as the search), so that it outlives the change of map: the project, the language it was read in, the view, the refusal of the reading, the panel open; another project opened empties it, a write puts in it the rules the host read again, a sheet saved that cites other rules reads it again.

import { createStore, type StoreApi } from 'zustand/vanilla';
import { messageOf } from '../../shared/i18n/errorMessage.ts';
import type { RulesReply, RulesView } from './model/rulesTypes.ts';
import { loadRules, previewRules, readRules, removeRules } from './rulesApi.ts';

export interface RulesState {
  /** The project read, null before the first reading. */
  readonly projectId: string | null;
  /** The language the view was asked in (the one the maps of the project are shown in). */
  readonly language: string | null;
  readonly view: RulesView | null;
  /** The message of the refusal of the last reading, null without one. */
  readonly error: string | null;
  /** The panel of the rule set is open. */
  readonly open: boolean;
}

export const EMPTY_RULES: RulesState = { projectId: null, language: null, view: null, error: null, open: false };

export const rulesStore: StoreApi<RulesState> = createStore<RulesState>()(() => ({ ...EMPTY_RULES }));

/** The reading under way, with what it asks; cancelled by the next one. */
let reading: { readonly controller: AbortController; readonly projectId: string; readonly language: string } | null = null;

/** Empties the store when another project is shown: nothing of a project stays for the next one. */
export function leaveOtherProject(projectId: string): void {
  const kept = rulesStore.getState().projectId;
  if (kept === null || kept === projectId) return;
  reading?.controller.abort();
  reading = null;
  rulesStore.setState({ ...EMPTY_RULES });
}

/** Reads the rule set of a project in a language; the view it gives is kept only while it is still the reading asked last. */
export async function readRulesOf(projectId: string, language: string): Promise<RulesView | null> {
  leaveOtherProject(projectId);
  reading?.controller.abort();
  const asked = { controller: new AbortController(), projectId, language };
  reading = asked;
  rulesStore.setState({ projectId, language });
  try {
    const view = await readRules(projectId, language, asked.controller.signal);
    if (reading !== asked) return null;
    rulesStore.setState({ view, error: null });
    return view;
  } catch (failure) {
    if (reading !== asked) return null;
    rulesStore.setState({ error: messageOf(failure) });
    return null;
  } finally {
    if (reading === asked) reading = null;
  }
}

/** Reads the rule set unless it is read, or being read, for this project and this language: the components that show it share one reading. */
export function ensureRulesOf(projectId: string, language: string): void {
  const { projectId: kept, language: read, view } = rulesStore.getState();
  if (kept === projectId && read === language && view !== null) return;
  if (reading !== null && reading.projectId === projectId && reading.language === language) return;
  void readRulesOf(projectId, language);
}

/**
 * A sheet saved cites other rules: the rule set of its project, when it is the one shown and asked in a language, is read again
 * in the language it was read in, so that the steps of each rule and the numbers without a rule follow (cross review 1, defect 1).
 */
export function rulesCitedChanged(projectId: string): void {
  const { projectId: kept, language } = rulesStore.getState();
  if (kept !== projectId || language === null) return;
  void readRulesOf(projectId, language);
}

/** The view a write gives back replaces the one shown (the host read it again after the writing). */
function kept(projectId: string, reply: RulesReply): RulesReply {
  if (rulesStore.getState().projectId === projectId) rulesStore.setState({ view: reply.rules, error: null });
  return reply;
}

/** The project, the version and the language to write with: those of the view read. */
function writing(): { projectId: string; version: number; language: string } {
  const { projectId, view, language } = rulesStore.getState();
  if (projectId === null || view === null) throw new Error('No rule set read.');
  return { projectId, version: view.project_version, language: language ?? view.language };
}

/** The four gestures of the screen on the project read: read again (the version read is given back), preview, load, remove. */
export const rulesActions = {
  reread: async (): Promise<number> => {
    const { projectId, language } = rulesStore.getState();
    if (projectId === null || language === null) throw new Error('No rule set read.');
    const view = await readRulesOf(projectId, language);
    if (view === null) throw new Error(rulesStore.getState().error ?? 'The rule set could not be read again.');
    return view.project_version;
  },
  preview: (file: File) => previewRules(writing().projectId, file),
  load: async (file: File) => {
    const { projectId, version, language } = writing();
    return kept(projectId, await loadRules(projectId, file, version, language));
  },
  remove: async () => {
    const { projectId, version, language } = writing();
    return kept(projectId, await removeRules(projectId, version, language));
  },
};

/** Opens the panel of the rule set of a project (another project left first), or closes it (null). */
export function openRulesPanel(projectId: string | null): void {
  if (projectId === null) {
    rulesStore.setState({ open: false });
    return;
  }
  leaveOtherProject(projectId);
  rulesStore.setState({ projectId, open: true });
}
