// LeftOutNotice.tsx
// What a file about to be made leaves out, counted by the host before the button that makes it (3.6, lot 13, cadrage 6.3): read again when an option changes, nothing said when nothing is left out.

import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { messageOf } from '../../../shared/i18n/errorMessage.ts';
import { leftOutLines, type LeftOutCounts } from './leftOut.ts';

/** The answer to a question: what is left out, or why the host does not say. */
interface Answer {
  readonly question: string;
  readonly counts?: LeftOutCounts;
  readonly failure?: string;
}

/** What a file leaves out: still counted, counted, or why it cannot be. */
export interface LeftOutState {
  readonly counting: boolean;
  readonly counts: LeftOutCounts | undefined;
  readonly failure: string | undefined;
}

/**
 * The counts of the options of the moment; `question` names them, null to ask nothing. An answer that comes after the
 * options changed is dropped with its call.
 */
export function useLeftOut(question: string | null, read: (signal: AbortSignal) => Promise<LeftOutCounts>): LeftOutState {
  const [answer, setAnswer] = useState<Answer | null>(null);
  // The question names what `read` reads: a new function for the same question asks nothing again.
  const latest = useRef(read);
  useEffect(() => {
    latest.current = read;
  });
  useEffect(() => {
    if (question === null) return undefined;
    const abort = new AbortController();
    latest.current(abort.signal).then((counts) => { setAnswer({ question, counts }); }, (failure: unknown) => {
      if (!abort.signal.aborted) setAnswer({ question, failure: messageOf(failure) });
    });
    return () => {
      abort.abort();
    };
  }, [question]);
  const current = answer !== null && answer.question === question ? answer : null;
  return { counting: question !== null && current === null, counts: current?.counts, failure: current?.failure };
}

/** The lines of what is left out, under their title; the refusal of the host as an alert (an image that cannot be read, which it names). */
export function LeftOutNotice({ state, testId }: { readonly state: LeftOutState; readonly testId: string }) {
  const { t } = useTranslation();
  if (state.failure !== undefined) return <p className="message-error" role="alert" data-testid={`${testId}-failure`}>{state.failure}</p>;
  const lines = leftOutLines(state.counts, t);
  if (lines.length === 0) return null;
  return (
    <div className="left-out" role="status" data-testid={testId}>
      <p className="field-label">{t('left_out.title')}</p>
      <ul>{lines.map((line) => <li key={line}>{line}</li>)}</ul>
    </div>
  );
}
