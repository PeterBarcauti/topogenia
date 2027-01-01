// CaptureParts.tsx
// What the dialogs that read the photo of a whiteboard share: the capture prompt to copy, with the prompt itself to select when the browser refuses the clipboard; a refusal with its faults; the faults of an answer read in the page, told in the words of the way it came by. Taken out of the dialog of a new project for the one that details a step (3.7, lot B).

import { useState, type ReactNode } from 'react';
import { ClipboardCopy } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { listed } from '../../../shared/i18n/assembly.ts';
import { Button } from '../../../shared/ui/Button.tsx';
import { copyText } from '../../../shared/ui/clipboard.ts';
import { Field } from '../../../shared/ui/Field.tsx';
import { CAPTURE_PROMPT } from './capturePrompt.ts';
import type { CaptureFault, CaptureReading } from './captureResponse.ts';
import type { FileFault } from './fileFaults.ts';

/** The faults listed under the sentence of refusal; the others are counted. */
const FAULTS_SHOWN = 12;

/** The prompt to copy: the button, what became of the copy, and the prompt itself to select when the browser refuses the clipboard. */
export function PromptCopy() {
  const { t } = useTranslation();
  const [copied, setCopied] = useState<boolean | null>(null);
  return (
    <>
      <div className="file-choice">
        <Button testId="capture-copy" icon={ClipboardCopy} variant="secondary" onClick={() => { void copyText(CAPTURE_PROMPT).then(setCopied); }}>{t('capture.copy')}</Button>
        {copied === true && <span role="status" data-testid="capture-copied">{t('capture.copied')}</span>}
      </div>
      {copied === false && (
        <Field label={t('capture.copy_refused')} testId="capture-prompt">
          {(control) => <textarea {...control} className="field-control file-content" rows={4} readOnly spellCheck={false} value={CAPTURE_PROMPT} onFocus={(event) => { event.target.select(); }} />}
        </Field>
      )}
    </>
  );
}

/** A refusal: its sentence, then the faults with their places, those of the reading or those of the host; `testId` names it where a dialog shows more than one kind. */
export function Refused({ message, faults, testId = 'capture-error', children }: { message: string; faults: readonly FileFault[]; testId?: string; children?: ReactNode }) {
  const { t } = useTranslation();
  return (
    <div className="message-error" role="alert" data-testid={testId}>
      <p>{message}</p>
      {faults.length > 0 && (
        <ul className="file-faults">
          {faults.slice(0, FAULTS_SHOWN).map((fault, index) => <li key={index}>{fault.path !== '' && <code>{fault.path}</code>} {fault.message}</li>)}
          {faults.length > FAULTS_SHOWN && <li>{t('capture.more_faults', { count: faults.length - FAULTS_SHOWN })}</li>}
        </ul>
      )}
      {children}
    </div>
  );
}

/**
 * The faults of an answer read in the page, none for an answer without fault. An answer the direct way brought has
 * nothing to copy again: its sentence sends the photo again, or goes by copy and paste. A fault without a place is about
 * the whole answer: it is the sentence itself.
 */
export function AnswerFaults({ reading, direct }: { reading: CaptureReading | null; direct: boolean }) {
  const { t } = useTranslation();
  // The text of a fault of the reading, in the language of the interface, which joins the values of a list its own way.
  const told = (fault: CaptureFault): FileFault => {
    const values = Object.fromEntries(Object.entries(fault.values).map(([name, value]) => [name, typeof value === 'object' ? listed(value, t) : value]));
    return { path: fault.path, message: t(`capture.fault.${fault.kind}`, values) };
  };
  const faults = reading?.faults ?? [];
  if (faults.length === 0) return null;
  const whole = faults.length === 1 && faults[0]?.path === '' ? faults[0] : undefined;
  if (direct) return <Refused message={t('capture.direct.refused')} faults={whole === undefined ? faults.map(told) : []} />;
  return whole === undefined ? <Refused message={t('capture.refused')} faults={faults.map(told)} /> : <Refused message={told(whole).message} faults={[]} />;
}
