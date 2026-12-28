// useSending.ts
// The sending of a file by a dialog that makes a project: while the host answers, the dialog holds its fields and is not left, so that what was sent is what is shown and the project made is always told; one sending at a time, a second click that comes before the page is drawn again runs nothing; a dialog taken away meanwhile is told nothing and does nothing more (task 13.30).

import { useEffect, useRef, useState } from 'react';

/** Whether a sending is under way, and the way to run one. */
export interface Sending {
  readonly sending: boolean;
  /** Runs one sending, unless one is under way, then gives its result to `done` or its failure to `failed`, unless the dialog is gone. */
  readonly send: <T>(call: () => Promise<T>, done: (result: T) => void, failed: (failure: unknown) => void) => Promise<void>;
}

export function useSending(): Sending {
  const [sending, setSending] = useState(false);
  const alive = useRef(true);
  // Read at once, where `sending` waits for the page to be drawn again: two clicks faster than that run one sending.
  const busy = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const send: Sending['send'] = async (call, done, failed) => {
    if (busy.current) return;
    busy.current = true;
    setSending(true);
    let outcome: { readonly result: Awaited<ReturnType<typeof call>> } | { readonly failure: unknown };
    try {
      outcome = { result: await call() };
    } catch (failure) {
      outcome = { failure };
    } finally {
      busy.current = false;
    }
    // A dialog gone writes nothing in its state and opens no map behind the person.
    if (!alive.current) return;
    setSending(false);
    if ('failure' in outcome) failed(outcome.failure);
    else done(outcome.result);
  };
  return { sending, send };
}
