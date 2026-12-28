// translationStart.ts
// The translation of the whole project started from the interface (lot 13, cadrage 6.1): the way it takes, a model or the copy and paste, read from the host as it is now, never guessed; nothing starts when the state of the AI cannot be read, when the administrator does not send the project to the AI, or behind a panel or a project left meanwhile, the panel then saying why.

import type { StoreApi } from 'zustand/vanilla';
import type { Schema } from '../../api/client.ts';
import type { RunAim } from './translationRun.ts';
import { projectShown, translationRunOf } from './translationRuns.ts';

/** What the panel of the assistant gives to a translation that starts: it is opened, and its state of the AI is read. */
export interface StartPanel {
  readonly open: boolean;
  readonly status: Schema<'AssistantStatusView'> | null;
  readonly statusError: unknown;
  readonly setOpen: (open: boolean) => void;
  readonly loadStatus: () => Promise<void>;
}

/** The translations asked: of two that wait for the state of the AI, the last asked alone starts. */
let asked = 0;

/** The way a translation of a project takes now, the state of the AI read again; null when it cannot start. */
async function modeNow(panel: Pick<StoreApi<StartPanel>, 'getState'>, projectId: string): Promise<RunAim['mode'] | null> {
  const mine = ++asked;
  await panel.getState().loadStatus();
  if (mine !== asked) return null;
  const { open, status, statusError } = panel.getState();
  if (!open || statusError !== null || status?.allowed !== true || !projectShown(projectId)) return null;
  return status.mode === 'model' ? 'model' : 'copy_paste';
}

/** Starts the translation of a project in the panel, opened to follow it; what was shown of the one before stays when it cannot start. */
export async function startTranslation(panel: Pick<StoreApi<StartPanel>, 'getState'>, projectId: string, aim: Omit<RunAim, 'mode'>): Promise<void> {
  panel.getState().setOpen(true);
  const mode = await modeNow(panel, projectId);
  if (mode !== null) await translationRunOf(projectId).getState().start({ ...aim, mode });
}

/** Asks again a translation the host refused before its start, in the way the AI has now. */
export async function retryTranslation(panel: Pick<StoreApi<StartPanel>, 'getState'>, projectId: string): Promise<void> {
  await translationRunOf(projectId).getState().retry(() => modeNow(panel, projectId));
}
