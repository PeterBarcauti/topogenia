// TranslationPaste.tsx
// A batch of the translation without a model, as the panel of the assistant shows it (lot 13, cadrage 6.1): its prompt copied into the AI of the person, or shown to select when the browser refuses the clipboard, its reply pasted, what it wrote, the texts at fault copied again or left, the next batch.

import { useTranslation } from 'react-i18next';
import { ClipboardCopy } from 'lucide-react';
import { Button } from '../../shared/ui/Button.tsx';
import { Field } from '../../shared/ui/Field.tsx';
import { isRetry } from './translationByPaste.ts';
import type { PasteStep, TranslationRunState } from './translationRun.ts';

/** What became of the batch, said in one place always there, so that a screen reader reads each change: copied, left empty, or what its reply wrote. */
function StepNews({ step, gone }: { step: PasteStep; gone: boolean }) {
  const { t } = useTranslation();
  const { outcome } = step;
  return (
    <div role="status">
      {gone && <span data-testid="translation-run-gone">{t('translations.run.batch_gone')}</span>}
      {step.clipboard === true && (outcome === null || outcome.failure !== null) && <span className="muted">{t('translations.run.copied')}</span>}
      {outcome !== null && outcome.failure === null && (
        <span data-testid="translation-run-outcome">{t('translations.run.outcome', { written: outcome.written, faults: outcome.faults.length })}
          {outcome.unrecognized > 0 && ` ${t('translations.run.unrecognized', { count: outcome.unrecognized })}`}</span>
      )}
    </div>
  );
}

/** The reply of the AI of the person, pasted then read; one refused can be pasted again (review m3). */
function Reply({ state, step }: { state: TranslationRunState; step: PasteStep }) {
  const { t } = useTranslation();
  return (
    <>
      <textarea className="input" rows={5} aria-label={t('translations.run.reply')} data-testid="translation-run-reply" value={step.reply}
        onChange={(event) => { state.type(event.target.value); }} />
      <Button testId="translation-run-read" variant="primary" disabled={state.busy || step.reply.trim() === ''} onClick={() => void state.paste()}>
        {t('translations.run.read')}
      </Button>
    </>
  );
}

/** A batch to copy into the AI of the person, its reply pasted, what it wrote, the texts at fault copied again or left. */
export function TranslationPaste({ state, step, count }: { state: TranslationRunState; step: PasteStep; count: number }) {
  const { t } = useTranslation();
  const { copied, outcome } = step;
  const retried = isRetry(step);
  // Every text of the batch gone or translated meanwhile: nothing to paste, the next batch.
  const gone = copied !== null && copied.items.length === 0;
  const failure = outcome?.failure ?? null;
  const againOffered = outcome !== null && failure === null && outcome.faults.length > 0 && !retried;
  return (
    <div className="translation-run-paste" data-testid="translation-run-paste">
      <p role="status">{retried ? t('translations.run.paste_again', { count: step.subjects.length }) : t('translations.run.paste_batch', { number: step.number, count })}</p>
      <Button testId="translation-run-copy" icon={ClipboardCopy} disabled={state.busy} data-focus={outcome === null ? '' : undefined}
        onClick={() => void state.copy()}>{t('translations.run.copy')}</Button>
      <StepNews step={step} gone={gone} />
      {copied !== null && !gone && step.clipboard === false && (
        <Field label={t('capture.copy_refused')} testId="translation-run-prompt">
          {(control) => <textarea {...control} className="input" rows={4} readOnly spellCheck={false} value={copied.prompt} onFocus={(event) => { event.target.select(); }} />}
        </Field>
      )}
      {copied !== null && !gone && (outcome === null || failure !== null) && <Reply state={state} step={step} />}
      {failure !== null && <p className="message-error" role="alert">{t(`translations.run.${failure}`, { defaultValue: t('assistant.panel.failures.other') })}</p>}
      {/* « Next batch » even after a reply refused: the texts left are failed in the account (review m3). */}
      {(outcome !== null || gone) && (
        <div className="dialog-actions">
          {againOffered && <Button testId="translation-run-again" disabled={state.busy} data-focus="" onClick={() => { state.again(); }}>{t('translations.run.again')}</Button>}
          <Button testId="translation-run-next" variant="primary" disabled={state.busy} data-focus="" onClick={() => { state.next(); }}>
            {step.number < count ? t('translations.run.next') : t('translations.run.finish')}
          </Button>
        </div>
      )}
    </div>
  );
}
