// useComparison.ts
// The loading of a comparison of two states and of the map of a side (contract 2.6, 2.7, ADR 130): the comparison asked once per pair of states, its indicators with it; the map of a side apart, without computing again; a pair given up cancelled and its late reply dropped; the wait said after 300 ms.

import { useEffect, useEffectEvent, useState } from 'react';
import { isApiError } from '../../../api/errors.ts';
import { messageOf } from '../../../shared/i18n/errorMessage.ts';
import { compareStates, stateMap, type StateComparisonView, type StateMapView, type StateRef } from '../api/milestonesApi.ts';

/** What a reading gives: nothing asked (`idle`), on its way, its value, or the refusal with its message, its code and its status. */
export type Loading<T> =
  | { readonly state: 'idle' }
  | { readonly state: 'loading' }
  | { readonly state: 'ready'; readonly value: T }
  | { readonly state: 'failed'; readonly message: string; readonly code: string; readonly status: number };

/** The time a reading takes before the screen says it waits (contract 2.6: about 2 s on 5 000 steps). */
export const WAITING_DELAY_MS = 300;

const IDLE = { state: 'idle' } as const;
const LOADING = { state: 'loading' } as const;

/** A failure in words: the message of the host, its code, its status (0 without answer). */
const failureOf = (error: unknown): Loading<never> => ({
  state: 'failed', message: messageOf(error), code: isApiError(error) ? error.code : '', status: isApiError(error) ? error.status : 0,
});

/**
 * A reading keyed by what it asks: a new key cancels the call of the one before, whose reply is dropped, and shows
 * `loading` until its own reply; a key null asks nothing.
 */
function useKeyedReading<T>(key: string | null, read: (signal: AbortSignal) => Promise<T>): Loading<T> {
  const [done, setDone] = useState<{ readonly key: string; readonly result: Loading<T> } | null>(null);
  // The key says all the reading asks: `read` is a new function at every render, read at the time of the call.
  const readNow = useEffectEvent(read);
  useEffect(() => {
    if (key === null) return undefined;
    const abort = new AbortController();
    readNow(abort.signal).then((value) => {
      if (!abort.signal.aborted) setDone({ key, result: { state: 'ready', value } });
    }, (error: unknown) => {
      if (!abort.signal.aborted) setDone({ key, result: failureOf(error) });
    });
    return () => { abort.abort(); };
  }, [key]);
  if (key === null) return IDLE;
  return done?.key === key ? done.result : LOADING;
}

/** The comparison of two states with its indicators, asked once per pair (contract 2.6). */
export function useComparison(projectId: string, before: StateRef, after: StateRef): Loading<StateComparisonView> {
  return useKeyedReading(JSON.stringify([projectId, before, after]), (signal) => compareStates(projectId, before, after, { indicators: true, signal }));
}

/** The map of a side by its state and its parent step (contract 2.7); `skip` asks nothing, for a map absent from that side. */
export function useStateMap(projectId: string, state: StateRef, parentStep: number | null, skip: boolean): Loading<StateMapView> {
  return useKeyedReading(skip ? null : JSON.stringify([projectId, state, parentStep]), (signal) => stateMap(projectId, state, parentStep, signal));
}

/** Whether a reading has lasted 300 ms: before that, the screen shows nothing of the wait. */
export function useWaiting(loading: boolean): boolean {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!loading) return undefined;
    const timer = setTimeout(() => { setLate(true); }, WAITING_DELAY_MS);
    return () => {
      clearTimeout(timer);
      setLate(false);
    };
  }, [loading]);
  return loading && late;
}
