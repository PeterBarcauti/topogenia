// TranslationRun.tsx
// The translation of the whole project by batches as the panel of the assistant shows it (lot 13, cadrage 6.1): where it is, the button that stops it and what closing the panel does, the batch to copy and the reply to paste without a model, then the account with a link to each text that failed and the tool names left to translate by hand.

import type { TFunction } from 'i18next';
import { useId } from 'react';
import { Languages, Square, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useStore } from 'zustand';
import type { StoreApi } from 'zustand/vanilla';
import { ownName } from '../../shared/i18n/languageNames.ts';
import type { LanguageCounts } from '../../shared/state/processLanguage.ts';
import { Button } from '../../shared/ui/Button.tsx';
import { Icon } from '../../shared/ui/Icon.tsx';
import { missingIn } from './OriginLanguage.tsx';
import { countsOf, type BatchFault, type RunProgress, type TranslationRunState } from './translationRun.ts';
import { TranslationPaste } from './TranslationPaste.tsx';
import { useKeptFocus } from './useKeptFocus.ts';

export interface TranslationRunProps {
  readonly run: StoreApi<TranslationRunState>;
  /** The texts of the sheets of the project, the names of tools among them, and how many are written in each language. */
  readonly sheets: LanguageCounts | undefined;
  /** Opens what a text that failed belongs to: its step, on its map. */
  readonly onOpen: (fault: BatchFault) => void;
  /** Shows the process in the language translated. */
  readonly onShow: (language: string) => void;
  /** Starts the same translation again, from where it stopped. */
  readonly onResume: () => void;
  /** Asks again a translation refused before its start. */
  readonly onRetry: () => void;
  /** The panel already shows an error, later than the refusal of the translation: one error is shown at a time. */
  readonly failedSince: boolean;
  /** The account was closed from its button, which leaves with it: where the focus goes on. */
  readonly onClosed: (card: HTMLElement | null) => void;
}

/** A run by a model at work: the batch, the texts done among those asked, a bar, the button that stops it, what closing the panel does. */
function Progress({ progress, onStop }: { progress: RunProgress | null; onStop: () => void }) {
  const { t } = useTranslation();
  const done = progress?.done ?? 0;
  const texts = progress?.texts ?? 0;
  return (
    <div className="translation-run-progress" data-testid="translation-run-progress">
      <p role="status">{progress === null || progress.batch === 0
        ? t('translations.run.preparing')
        : t(`translations.run.phase_${progress.phase}`, { batch: progress.batch, batches: progress.batches, defaultValue: t('translations.run.phase_sending', { batch: progress.batch, batches: progress.batches }) })}</p>
      <progress max={Math.max(texts, 1)} value={done} aria-label={t('translations.run.texts', { done, texts })} />
      <p className="muted">{t('translations.run.texts', { done, texts })}</p>
      <Button testId="translation-run-stop" icon={Square} data-focus="" onClick={onStop}>{t('translations.run.stop')}</Button>
      <p className="muted" data-testid="translation-run-close-hint">{t('translations.run.close_hint')}</p>
    </div>
  );
}

/** The texts that failed, each with why and a link to its step. */
function Faults({ faults, onOpen }: { faults: readonly BatchFault[]; onOpen: (fault: BatchFault) => void }) {
  const { t } = useTranslation();
  const id = useId();
  if (faults.length === 0) return null;
  return (
    <details className="translation-run-faults" data-testid="translation-run-faults" open={faults.length <= 5}>
      <summary>{t('translations.run.failed_title', { count: faults.length })}</summary>
      <ul>
        {faults.map((fault, index) => {
          const [text, open] = [`${id}-text-${String(index)}`, `${id}-open-${String(index)}`];
          return (
            <li key={`${fault.type}:${fault.id}:${fault.field}`}>
              <span id={text}>{fault.context}</span>
              {/* A reason a newer host gives and this page does not know: the text alone, never a code. */}
              <span className="muted"> {t(`translations.run.reason_${fault.reason}`, { defaultValue: '' })}</span>
              {fault.step_id !== null && (
                <button type="button" id={open} aria-labelledby={`${open} ${text}`} className="link-button" data-testid="translation-run-open"
                  onClick={() => { onOpen(fault); }}>{t('translations.run.open')}</button>
              )}
            </li>
          );
        })}
      </ul>
    </details>
  );
}

/**
 * Why the translation was interrupted, in words: those of the request that failed, or those of the code of the host; none
 * when it was not. A reply in another form is one without the form expected: the words of `form_refused` in the panel are
 * for a person who may not change the map, whom nothing here concerns.
 */
function interruptionOf({ result, failure, error }: TranslationRunState, t: TFunction): string | null {
  const code = result?.failure ?? failure;
  if (code === null) return error;
  return t(`assistant.panel.failures.${code === 'form_refused' ? 'invalid_reply' : code}`, { defaultValue: t('assistant.panel.failures.other') });
}

/** The bounds a run reaches in the host (`TranslationRunBudget`), told by the detail of the failure `limited`: the most calls, the longest time. */
const BOUNDS: Readonly<Record<string, string>> = { run_calls: 'translations.run.limit_calls', run_time: 'translations.run.limit_time' };

/** The bound of a run the host ended there, in its whole sentence: what is saved, and that a new run goes on; none for a limit of the provider, whose detail is its message. */
function boundOf({ result }: TranslationRunState, t: TFunction): string | null {
  const key = result?.failure === 'limited' ? BOUNDS[result.detail ?? ''] : undefined;
  return key === undefined ? null : t(key);
}

/** Why the translation ended: the panel closed, the button, the bound of a run, a failure, nothing to translate (the whole project translated, or tool names left), or its end. */
function endOf(state: TranslationRunState, reason: string | null, nothing: boolean, toolsLeft: boolean, t: TFunction): string {
  if (state.closed) return t('translations.run.closed');
  if (state.stopped) return t('translations.run.stopped');
  if (reason !== null) return boundOf(state, t) ?? t('translations.run.interrupted', { reason });
  if (nothing) return toolsLeft ? t('translations.nothing') : t('translations.run.nothing');
  return t('translations.run.done');
}

/** The account at the end: written, kept as typed by hand, left aside, failed; why it stopped, when it did; the tool names left to translate by hand. */
function Summary({ state, sheets, onOpen, onShow, onResume }: { state: TranslationRunState } & Pick<TranslationRunProps, 'sheets' | 'onOpen' | 'onShow' | 'onResume'>) {
  const { t } = useTranslation();
  const counts = countsOf(state);
  const reason = interruptionOf(state, t);
  const language = state.aim?.language ?? '';
  const nothing = counts.written + counts.kept + counts.failed === 0 && (state.result?.texts ?? state.plan?.texts ?? 0) === 0;
  // Nothing to ask, and texts of the sheets not written in the language: names of tools, which no batch carries.
  const toolsLeft = sheets !== undefined && missingIn({ origin: language, total: 0, written: {}, sheets }, language) > 0;
  return (
    <div className="translation-run-summary" data-testid="translation-run-summary">
      <p role="status" tabIndex={-1} data-focus="">{endOf(state, reason, nothing, toolsLeft, t)}</p>
      <ul className="translation-run-counts">
        <li data-testid="translation-run-written">{t('translations.run.written', { count: counts.written })}</li>
        {counts.kept > 0 && <li data-testid="translation-run-kept">{t('translations.run.kept', { count: counts.kept })}</li>}
        {counts.changed > 0 && <li data-testid="translation-run-changed">{t('translations.run.changed', { count: counts.changed })}</li>}
        {counts.failed > 0 && <li data-testid="translation-run-failed">{t('translations.run.failed', { count: counts.failed })}</li>}
      </ul>
      <Faults faults={counts.faults} onOpen={onOpen} />
      {(!nothing || toolsLeft) && <p className="muted" data-testid="translation-run-tools">{t('translations.run.tools_by_hand')}</p>}
      {/* The host still ends the batch under way at the stop: « Resume » waits until it confirms its end (review L). */}
      {state.finishing && <p className="muted" role="status" data-testid="translation-run-finishing">{t('translations.run.finishing')}</p>}
      <div className="dialog-actions">
        {(state.stopped || reason !== null) && <Button testId="translation-run-resume" disabled={state.finishing} onClick={onResume}>{t('translations.run.resume')}</Button>}
        {counts.written > 0 && <Button testId="translation-run-show" variant="primary" onClick={() => { onShow(language); }}>{t('translations.run.show', { language: ownName(language) })}</Button>}
      </div>
    </div>
  );
}

/** The batches to copy and paste: being planned by the host, then the one shown; a request that failed said beside it. */
function Pasting({ state }: { state: TranslationRunState }) {
  const { t } = useTranslation();
  return (
    <>
      {state.plan === null || state.step === null
        ? <p role="status" tabIndex={-1} data-focus="">{t('translations.run.preparing')}</p>
        : <TranslationPaste state={state} step={state.step} count={state.plan.batches.length} />}
      {state.error !== null && <p className="message-error" role="alert">{state.error}</p>}
    </>
  );
}

export function TranslationRun({ run, sheets, onOpen, onShow, onResume, onRetry, failedSince, onClosed }: TranslationRunProps) {
  const { t } = useTranslation();
  const state = useStore(run);
  const title = useId();
  const { ref, onFocus, onBlur } = useKeptFocus<HTMLElement>(state.busy);
  if (state.phase === 'idle' || state.aim === null) return null;
  const close = () => {
    state.dismiss();
    onClosed(ref.current);
  };
  return (
    <section ref={ref} className="translation-run" aria-labelledby={title} data-testid="translation-run" onFocus={onFocus} onBlur={onBlur}>
      <header className="translation-run-head">
        <h3 id={title}><Icon icon={Languages} size={16} />{t('translations.run.title', { language: ownName(state.aim.language) })}</h3>
        {state.phase !== 'running' && (
          <button type="button" className="icon-button" data-testid="translation-run-close" aria-label={t('app.close')} title={t('app.close')} onClick={close}><Icon icon={X} size={14} /></button>
        )}
      </header>
      {state.phase === 'running' && <Progress progress={state.progress} onStop={() => { state.stop(); }} />}
      {state.phase === 'pasting' && <Pasting state={state} />}
      {state.phase === 'refused' && (
        <>
          {!failedSince && <p className="message-error" role="alert">{state.error}</p>}
          <Button testId="translation-run-retry" disabled={state.busy} data-focus="" onClick={onRetry}>{t('app.retry')}</Button>
        </>
      )}
      {state.phase === 'done' && <Summary state={state} sheets={sheets} onOpen={onOpen} onShow={onShow} onResume={onResume} />}
    </section>
  );
}
