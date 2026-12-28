// translationByModel.ts
// A translation of the whole project run by a model (lot 13, cadrage 6.1): read as a stream batch after batch, left by the person who stops it, by the panel closed or by a network lost, the batch under way then ended and saved by the host; the end of that batch awaited before « Resume » and before any new run of the project, whatever its language, which the host would refuse.

import type { StoreApi } from 'zustand/vanilla';
import { api, type Schema } from '../../api/client.ts';
import { sendStream } from '../../api/request.ts';
import { messageOf } from '../../shared/i18n/errorMessage.ts';
import type { RunAim, RunEvents, TranslationRunState } from './translationRun.ts';

type RunEvent = Schema<'TranslationEvent'>;

/** What the page read of a stream: the host began the run, a progress came, the last line came (the host then frees the project and the language). */
interface Reading {
  begun: boolean;
  progressed: boolean;
  over: boolean;
}

/** A run: what it asks, the texts given back by a resume, its stop, and what writes its state while it is the run shown. */
interface Run {
  readonly aim: RunAim;
  readonly done: readonly string[] | undefined;
  readonly signal: AbortSignal;
  readonly set: (change: (state: TranslationRunState) => Partial<TranslationRunState>) => void;
}

/** The lines of the stream of a run: its progress with the texts it saved, its account, or the failure of the code after its start. */
function onLineOf(run: Run, reading: Reading, events: RunEvents): (line: unknown) => void {
  return (line) => {
    const event = line as RunEvent;
    reading.begun = true;
    if (event.type === 'progress' && event.progress != null) {
      const { progress } = event;
      reading.progressed = true;
      run.set((state) => ({ progress, saved: [...state.saved, ...(progress.saved ?? [])] }));
    }
    if (event.type === 'result' && event.result != null) {
      const { result } = event;
      reading.over = true;
      run.set(() => ({ result, phase: 'done' }));
      events.written();
    }
    if (event.type === 'failure') {
      reading.over = true;
      run.set(() => ({ failure: event.failure ?? 'other', phase: 'done' }));
      if (reading.progressed) events.written();
    }
  };
}

/**
 * A run read as a stream, given the texts a run stopped saved (a resume); the person who stops it closes the request: the
 * host ends the batch under way and writes it, every batch written stays; the map is read again whenever a batch may have
 * been written (review m2). True when the page left the run before its last line, stopped or cut from the host (a network
 * lost): the host may still end its batch under way (review L).
 */
async function readRun(run: Run, events: RunEvents): Promise<boolean> {
  const { aim, done, signal, set } = run;
  const reading: Reading = { begun: false, progressed: false, over: false };
  // `done` given, even empty, says a resume: stopped during its first batch, the run saved nothing the page read (review L, M1).
  const body = { language: aim.language, scope: aim.scope, ...(done === undefined ? {} : { done: [...done] }) };
  try {
    await sendStream(`/api/maps/${aim.mapId}/assistant/translations`, { body, signal }, onLineOf(run, reading, events));
    if (reading.over) return false;
    set(() => ({ phase: 'done', failure: 'other', finishing: true }));
    if (reading.progressed) events.written();
    return true;
  } catch (failure) {
    if (reading.over) return false;
    if (signal.aborted) {
      set(() => ({ phase: 'done', stopped: true, finishing: true }));
      events.written();
      return true;
    }
    set(() => ({ phase: reading.begun ? 'done' : 'refused', error: messageOf(failure), finishing: reading.begun }));
    if (reading.progressed) events.written();
    return reading.begun;
  }
}

/** The most times the page asks whether the run it left is over: the host holds each question a while (15 s) for its end. */
const ASKED_MAX = 80;

/**
 * Asks the host until no run of the project is under way, the batch under way at the stop ended and written (review L). The
 * question names the language of the run left. One that fails ends the wait: the host refuses all the same a run of the
 * project started too early (IA_TRADUCTION_EN_COURS).
 */
async function untilEnded(aim: RunAim): Promise<void> {
  for (let asked = 0; asked < ASKED_MAX; asked += 1) {
    try {
      const state = await api.get('/api/maps/{id}/assistant/translations/run', { path: { id: aim.mapId }, query: { language: aim.language } });
      if (!state.under_way) return;
    } catch {
      return;
    }
  }
}

/** The end of another run awaited, or given up by the stop of this one; false when it was stopped. */
async function awaited(before: Promise<void>, signal: AbortSignal): Promise<boolean> {
  await Promise.race([before, new Promise<void>((resolve) => { signal.addEventListener('abort', () => { resolve(); }, { once: true }); })]);
  return !signal.aborted;
}

export interface ModelRuns {
  /** Runs a translation to its end, the end of the batch a stop leaves included; it waits first for the run of the project left before, whatever its language. */
  readonly run: (aim: RunAim, done: readonly string[] | undefined) => Promise<void>;
  readonly stop: () => void;
  /** The run left for another translation, or its account closed: it changes nothing of the state any more. */
  readonly forget: () => void;
}

/** The runs of a project by a model, one at a time as the host keeps them: another one, in whatever language, is sent only once the host ended the run left before. */
export function modelRuns(store: Pick<StoreApi<TranslationRunState>, 'setState' | 'getState'>, events: RunEvents): ModelRuns {
  let shown: AbortController | null = null;
  // The last run asked, those it waits for with it, until the host ended its last batch, even left or closed on the page.
  let last: Promise<void> | undefined;
  const play = async (run: Run, before: Promise<void> | undefined) => {
    if (before !== undefined && !(await awaited(before, run.signal))) {
      run.set(() => ({ phase: 'done', stopped: true, finishing: true }));
      await before;
      run.set(() => ({ finishing: false }));
      return;
    }
    run.set(() => ({ sent: true }));
    if (!(await readRun(run, events))) return;
    await untilEnded(run.aim);
    run.set(() => ({ finishing: false }));
    // The batch ended after the stop is on the map too.
    events.written();
  };
  return {
    async run(aim, done) {
      const controller = new AbortController();
      shown = controller;
      const set: Run['set'] = (change) => { if (shown === controller) store.setState(change(store.getState())); };
      const turn = play({ aim, done, signal: controller.signal, set }, last);
      last = turn;
      await turn;
      if (last === turn) last = undefined;
      if (shown === controller) shown = null;
    },
    stop() { shown?.abort(); },
    forget() {
      const left = shown;
      shown = null;
      left?.abort();
    },
  };
}
