// translationRun.ts
// A translation of the whole project by the assistant, by batches (lot 13, cadrage 6.1): run by a model and followed batch after batch, stopped by the person or by the panel closed (the batch under way ends and is saved), resumed once the host confirmed the end of that batch without asking again what it saved, summed up at its end; or, without a model, each batch copied into the AI of the person under the keys of the plan and its reply pasted, the texts at fault copied again. All that is shown of it is here, the reply typed and not read yet included, so that the panel closed and opened again loses nothing. Kept by the page only.

import { createStore, type StoreApi } from 'zustand/vanilla';
import type { Schema } from '../../api/client.ts';
import { modelRuns } from './translationByModel.ts';
import { pasteRuns } from './translationByPaste.ts';

export type RunProgress = Schema<'TranslationRunProgress'>;
export type RunResult = Schema<'TranslationRunResult'>;
export type BatchFault = Schema<'BatchFaultView'>;
type Plan = Schema<'TranslationPlanView'>;
type Copied = Schema<'TranslationCopiedView'>;
type Outcome = Schema<'TranslationBatchOutcomeView'>;

/** What a translation asks: the root map of the project, the language, the scope (`missing`, or `auto` to write again the automatic translations and those to review). */
export interface RunAim {
  readonly mapId: string;
  readonly language: string;
  readonly scope: 'missing' | 'auto';
  readonly mode: 'model' | 'copy_paste';
}

/** The batch to copy and paste: its number, the texts it names (again the texts at fault, with why), its prompt once given by the host, the reply of the AI of the person, its outcome. */
export interface PasteStep {
  readonly number: number;
  readonly subjects: readonly Schema<'BatchSubjectAsk'>[];
  readonly copied: Copied | null;
  /** Whether the prompt is in the clipboard; false when the browser refused it, null before it is known. */
  readonly clipboard: boolean | null;
  /** The reply typed, kept until it is read and its batch copied again or passed. */
  readonly reply: string;
  /** The reply read last, whose outcome is shown. */
  readonly read: string | null;
  readonly outcome: Outcome | null;
}

/** Where a translation is: idle, running (by a model), pasting (batch by batch), done (with its account), or refused before its start. */
export type RunPhase = 'idle' | 'running' | 'pasting' | 'done' | 'refused';

/** The account of the copy and paste, added up batch after batch, as a run by a model gives it at its end. */
export interface PasteTotals {
  readonly written: number;
  readonly kept: number;
  readonly changed: number;
  readonly failed: readonly BatchFault[];
}

/** The account shown at the end: written, kept as typed by hand, left aside, failed (with the texts when they are known). */
export interface RunCounts {
  readonly written: number;
  readonly kept: number;
  readonly changed: number;
  readonly failed: number;
  readonly faults: readonly BatchFault[];
}

export interface TranslationRunState {
  readonly phase: RunPhase;
  readonly aim: RunAim | null;
  readonly progress: RunProgress | null;
  readonly result: RunResult | null;
  readonly stopped: boolean;
  /** The run asked last was sent to the host: stopped from then on, it is resumed, and names the texts it saved, even none (review L, M1). */
  readonly sent: boolean;
  /** Why a run ended before its account, as a code of the failures of the assistant. */
  readonly failure: string | null;
  /** Why a request failed, in the words shown. */
  readonly error: string | null;
  readonly plan: Plan | null;
  readonly step: PasteStep | null;
  readonly totals: PasteTotals;
  readonly busy: boolean;
  /** The texts the run by a model saved, as its progress named them: given back by « Resume », they are not asked again (review M1). */
  readonly saved: readonly string[];
  /** Stopped because the panel closed or gave its place, not by the button. */
  readonly closed: boolean;
  /** The run left, the host still ends the batch under way at the stop and writes it: « Resume » waits for its end (review L). */
  readonly finishing: boolean;
  /** A new translation without `done`; a resume with the texts it read, even none (review L, M1): the host then adds those it kept. */
  readonly start: (aim: RunAim, done?: readonly string[]) => Promise<void>;
  readonly stop: () => void;
  /** The panel closed: a run by a model stops as by its button. */
  readonly close: () => void;
  /** The same translation started again, without the texts it saved. */
  readonly resume: () => Promise<void>;
  /** A translation refused before its start asked again as it was, in the way the AI has now, `busy` while it is read; none when it cannot start. */
  readonly retry: (modeNow: () => Promise<RunAim['mode'] | null>) => Promise<void>;
  /** Copies the batch shown into the clipboard. */
  readonly copy: () => Promise<void>;
  readonly type: (reply: string) => void;
  /** Reads the reply typed. */
  readonly paste: () => Promise<void>;
  readonly again: () => void;
  readonly next: () => void;
  readonly dismiss: () => void;
}

/** What the page does when translations were written: the map read again, so that they show. */
export interface RunEvents {
  readonly written: () => void;
}

const EMPTY: PasteTotals = { written: 0, kept: 0, changed: 0, failed: [] };

const IDLE = {
  phase: 'idle', aim: null, progress: null, result: null, stopped: false, sent: false, failure: null, error: null, plan: null, step: null, totals: EMPTY, busy: false, saved: [],
  closed: false, finishing: false,
} as const;

/** The account shown: the result of a run, or its last progress when it stopped before it (review m2); the totals of the copy and paste. */
export function countsOf(state: TranslationRunState): RunCounts {
  const { result, progress, totals } = state;
  if (result !== null) return { written: result.written, kept: result.kept, changed: result.changed, failed: result.failed.length, faults: result.failed };
  if (state.aim?.mode === 'model') return { written: progress?.written ?? 0, kept: progress?.kept ?? 0, changed: 0, failed: progress?.failed ?? 0, faults: [] };
  return { written: totals.written, kept: totals.kept, changed: totals.changed, failed: totals.failed.length, faults: totals.failed };
}

/**
 * The panel that follows the translation closed, or given to another (a sheet, the search, the plan, a layer): the run by
 * a model stops as by its button, the batch under way ended and saved by the host, and « Resume » waits in the panel
 * opened again (point 5 of the review). Gives the function that stops watching.
 */
export function stopOnClose(
  panel: { readonly subscribe: (listener: (state: { readonly open: boolean }, before: { readonly open: boolean }) => void) => () => void },
  run: StoreApi<TranslationRunState>,
): () => void {
  return panel.subscribe((state, before) => {
    if (before.open && !state.open) run.getState().close();
  });
}

export function createTranslationRunStore(events: RunEvents): StoreApi<TranslationRunState> {
  return createStore<TranslationRunState>()((setState, get, store) => {
    const model = modelRuns(store, events);
    const pasted = pasteRuns(store, events);
    // The texts given with the translation asked last (a resume), none for a new one: asked again the same when the host never began it.
    let given: readonly string[] | undefined;
    return {
      ...IDLE,
      async start(aim, done) {
        model.forget();
        pasted.forget();
        given = done;
        setState({ ...IDLE, aim, saved: done ?? [], phase: aim.mode === 'model' ? 'running' : 'pasting' });
        await (aim.mode === 'model' ? model.run(aim, done) : pasted.plan(aim, done));
      },
      stop: model.stop,
      close() {
        if (get().phase !== 'running') return;
        setState({ closed: true });
        model.stop();
      },
      async resume() {
        const { aim, saved, finishing, sent } = get();
        if (aim !== null && !finishing) await get().start(aim, sent ? saved : given);
      },
      async retry(modeNow) {
        const { aim, phase, busy } = get();
        if (aim === null || phase !== 'refused' || busy) return;
        setState({ busy: true });
        const mode = await modeNow();
        // Closed, or another translation asked, while the way was read.
        if (get().aim !== aim) return;
        if (mode === null) setState({ busy: false });
        else await get().start({ ...aim, mode }, given);
      },
      copy: pasted.copy, type: pasted.type, paste: pasted.paste, again: pasted.again, next: pasted.next,
      dismiss() {
        model.forget();
        pasted.forget();
        setState({ ...IDLE });
      },
    };
  });
}
