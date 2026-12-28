// translationByPaste.ts
// A translation of the whole project without a model (lot 13, cadrage 6.1): each batch copied into the AI of the person under the keys of the plan, its reply pasted, the texts at fault copied again; one request at a time, and what comes back for a batch passed, a translation left or an account closed changes nothing of what is shown.

import type { StoreApi } from 'zustand/vanilla';
import { api, type Schema } from '../../api/client.ts';
import { messageOf } from '../../shared/i18n/errorMessage.ts';
import { i18next } from '../../shared/i18n/i18n.ts';
import { copyText } from '../../shared/ui/clipboard.ts';
import { notify } from '../../shared/ui/toasts.ts';
import type { BatchFault, PasteStep, PasteTotals, RunAim, RunEvents, TranslationRunState } from './translationRun.ts';

type Copied = Schema<'TranslationCopiedView'>;
type Outcome = Schema<'TranslationBatchOutcomeView'>;
type Subjects = PasteStep['subjects'];

/** A batch to copy: nothing copied nor pasted yet, whatever the batch before held. */
const stepOf = (number: number, subjects: Subjects): PasteStep => ({ number, subjects, copied: null, clipboard: null, reply: '', read: null, outcome: null });

/** Whether a step copies again the texts at fault of its batch. */
export const isRetry = (step: PasteStep): boolean => step.subjects.some((subject) => subject.retry != null);

/** The texts at fault of a batch pasted, to copy again alone with why, under their keys of the plan (review M2). */
const faultsOf = (outcome: Outcome): Subjects =>
  outcome.faults.map((fault) => ({ key: fault.key, type: fault.type, id: fault.id, field: fault.field, retry: fault.reason }));

/** A text copied whose reply was never read: failed, as missing from the reply. */
const missingOf = (item: Schema<'BatchKeyView'>): BatchFault =>
  ({ key: item.key, type: item.type, id: item.id, field: item.field, reason: 'missing', context: item.context, step_id: item.step_id, map_id: item.map_id });

/**
 * The texts a batch leaves behind as « Next batch » passes it (review m3): those at fault not copied again, or every text
 * copied when its reply was refused (a text copied again included); failed, the account names them, the next
 * translation asks them again.
 */
function leftOf(step: PasteStep): readonly BatchFault[] {
  const { copied, outcome } = step;
  if (copied === null || outcome === null) return [];
  if (outcome.failure !== null) return copied.items.map(missingOf);
  return isRetry(step) ? [] : outcome.faults;
}

/** The totals with the outcome of a reply: the texts copied again and at fault once more are failed. */
const added = (totals: PasteTotals, step: PasteStep, outcome: Outcome): PasteTotals => ({
  written: totals.written + outcome.written, kept: totals.kept + outcome.kept, changed: totals.changed + outcome.changed,
  failed: outcome.failure === null && isRetry(step) ? [...totals.failed, ...outcome.faults] : totals.failed,
});

export interface PasteRuns extends Pick<TranslationRunState, 'copy' | 'type' | 'paste' | 'again' | 'next'> {
  /** The batches planned by the host; the first one ready to copy. */
  readonly plan: (aim: RunAim, done: readonly string[] | undefined) => Promise<void>;
  /** The translation left for another, or its account closed: a request under way changes nothing of the state any more. */
  readonly forget: () => void;
}

type Store = Pick<StoreApi<TranslationRunState>, 'setState' | 'getState'>;

/** The requests of the copy and paste, one at a time: each knows whether it is still the one awaited. */
function requestsOf({ setState }: Store) {
  let awaited: AbortController | null = null;
  return {
    /** Sends a request: `busy` until it is over; its failure said, unless it is not awaited any more. */
    async send(work: (signal: AbortSignal, current: () => boolean) => Promise<void>, failed: Partial<TranslationRunState> = {}) {
      const request = new AbortController();
      awaited = request;
      const current = () => awaited === request;
      setState({ busy: true, error: null });
      try {
        await work(request.signal, current);
      } catch (failure) {
        if (current()) setState({ ...failed, error: messageOf(failure) });
      } finally {
        if (current()) {
          awaited = null;
          setState({ busy: false });
        }
      }
    },
    forget() {
      awaited?.abort();
      awaited = null;
    },
  };
}

/** The prompt of a batch put in the clipboard: said there, or shown to select when the browser refuses, unless its batch was passed meanwhile. */
async function toClipboard({ setState, getState }: Store, copied: Copied): Promise<void> {
  const clipboard = await copyText(copied.prompt);
  const { step } = getState();
  if (step?.copied !== copied) return;
  setState({ step: { ...step, clipboard } });
  if (!clipboard) notify(i18next.t('assistant.panel.copy_refused'), 'error');
}

/** The batch shown copied: its prompt asked of the host, then put in the clipboard. */
async function copyStep(store: Store, requests: ReturnType<typeof requestsOf>): Promise<void> {
  const { aim, plan, step, busy } = store.getState();
  if (aim === null || plan === null || step === null || busy) return;
  // The prompt is there and the browser refused it: it is put in the clipboard in the gesture of the person, nothing awaited before.
  if (step.copied !== null && step.clipboard === false && step.outcome === null) {
    await toClipboard(store, step.copied);
    return;
  }
  const received: { copied: Copied | null } = { copied: null };
  await requests.send(async (signal, current) => {
    const copied = await api.post('/api/maps/{id}/assistant/translations/prompt', {
      path: { id: aim.mapId }, body: { language: aim.language, number: step.number, count: plan.batches.length, items: [...step.subjects] }, signal,
    });
    const now = store.getState().step;
    if (!current() || now === null) return;
    // A reply typed and not read yet stays; the one already read, refused or not, leaves the field to the new one.
    store.setState({ step: { ...now, copied, clipboard: null, outcome: null, reply: now.reply === now.read ? '' : now.reply, read: null } });
    received.copied = copied;
  });
  // A batch left empty has no prompt: the clipboard of the person stays as it is.
  if (received.copied !== null && received.copied.items.length > 0) await toClipboard(store, received.copied);
}

/** The reply typed read for the batch copied: written at once by the host; the texts at fault kept to copy again, or counted as failed. */
async function pasteStep(store: Store, requests: ReturnType<typeof requestsOf>, events: RunEvents): Promise<void> {
  const { aim, step, busy } = store.getState();
  if (aim === null || step?.copied == null || step.reply.trim() === '' || busy) return;
  const { copied, reply } = step;
  store.setState({ step: { ...step, outcome: null } });
  await requests.send(async (_, current) => {
    try {
      // Never cut: the host may be writing.
      const outcome = await api.post('/api/maps/{id}/assistant/translations/replies', {
        path: { id: aim.mapId }, body: { language: aim.language, scope: aim.scope, items: copied.items, reply },
      });
      if (outcome.written > 0) events.written();
      const { step: now, totals } = store.getState();
      if (current() && now !== null) store.setState({ step: { ...now, outcome, read: reply }, totals: added(totals, now, outcome) });
    } catch (failure) {
      const now = store.getState().step;
      if (current() && now !== null) store.setState({ step: { ...now, outcome: step.outcome } });
      throw failure;
    }
  });
}

/** The batches of the copy and paste of a project, one request at a time. */
export function pasteRuns(store: Store, events: RunEvents): PasteRuns {
  const { setState, getState } = store;
  const requests = requestsOf(store);
  return {
    plan: (aim, done) => requests.send(async (signal, current) => {
      const body = { language: aim.language, scope: aim.scope, ...(done === undefined ? {} : { done: [...done] }) };
      const plan = await api.post('/api/maps/{id}/assistant/translations/plan', { path: { id: aim.mapId }, body, signal });
      if (!current()) return;
      const totals = { ...getState().totals, kept: plan.kept };
      const first = plan.batches[0];
      setState(first === undefined ? { plan, phase: 'done', totals } : { plan, totals, step: stepOf(1, first.items) });
    }, { phase: 'refused' }),
    copy: () => copyStep(store, requests),
    type(reply) {
      const { step } = getState();
      if (step !== null) setState({ step: { ...step, reply } });
    },
    paste: () => pasteStep(store, requests, events),
    again() {
      const { step, busy } = getState();
      if (busy || step?.outcome == null || step.outcome.faults.length === 0) return;
      setState({ step: stepOf(step.number, faultsOf(step.outcome)), error: null });
    },
    next() {
      const { plan, step, totals, busy } = getState();
      if (plan === null || step === null || busy) return;
      const following = plan.batches[step.number];
      setState({
        // A request that failed is told of its batch only, never of the next one nor of the end.
        error: null, totals: { ...totals, failed: [...totals.failed, ...leftOf(step)] },
        ...(following === undefined ? { phase: 'done', step: null } : { step: stepOf(following.number, following.items) }),
      });
    },
    forget: () => { requests.forget(); },
  };
}
