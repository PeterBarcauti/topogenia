// MilestoneForm.tsx
// The form of a milestone set or renamed (contract D 2.2, 2.3): a name of 100 characters, required, and a note of 1 000, optional; a refusal of the host under the field it names, else under the form; a text typed and not sent followed for « Quit »; a rename takes the focus as it opens, Escape gives it up alone and the focus goes back to its button.

import { useEffect, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { isApiError } from '../../../api/errors.ts';
import { messageOf } from '../../../shared/i18n/errorMessage.ts';
import { useUnsavedForm } from '../../../shared/state/useUnsavedForm.ts';
import { Button } from '../../../shared/ui/Button.tsx';
import { Field } from '../../../shared/ui/Field.tsx';
import type { MilestoneBody } from '../api/milestonesApi.ts';

const NAME_MAX = 100;
const NOTE_MAX = 1000;

type FormFault = { readonly field: 'name' | 'note' | 'form'; readonly message: string };

/** Where a refusal is said: under the name or the note when its details name them, else under the form. */
function faultOf(failure: unknown): FormFault {
  const field = isApiError(failure) ? failure.details.field : undefined;
  return { field: field === 'name' || field === 'note' ? field : 'form', message: messageOf(failure) };
}

interface MilestoneFormProps {
  readonly testId: string;
  readonly action: string;
  readonly initial?: MilestoneBody;
  /** Why the form cannot be sent, said as the title of its button (the limit of milestones reached). */
  readonly blocked?: string;
  readonly hint?: string;
  /** Sends the name and the note; a refusal it throws is said by the form. */
  readonly onSend: (body: MilestoneBody) => Promise<void>;
  readonly onCancel?: () => void;
  /** The test identifier of the button drawn again in the place of the form, which gets the focus back when the form leaves. */
  readonly returnTo?: string;
}

/**
 * At its leaving, a form drawn in the place of a button gives the focus to that button drawn again (`returnTo`), when the
 * focus left with the form; a focus taken elsewhere meanwhile (the form of another line) stays where it is.
 */
export function useFocusOnLeave(returnTo: string | undefined): void {
  useEffect(() => () => {
    if (returnTo === undefined || (document.activeElement !== null && document.activeElement !== document.body)) return;
    document.querySelector<HTMLElement>(`[data-testid="${returnTo}"]`)?.focus();
  }, [returnTo]);
}

/** Escape in a form that can be given up gives it up alone, never the dialog around it (neutral audit ERGO-01). */
export function cancelOnEscape(event: KeyboardEvent, onCancel: (() => void) | undefined): void {
  if (event.key !== 'Escape' || onCancel === undefined) return;
  event.stopPropagation();
  onCancel();
}

export function MilestoneForm({ testId, action, initial, blocked, hint, onSend, onCancel, returnTo }: MilestoneFormProps) {
  const { t } = useTranslation();
  const [name, setName] = useState(initial?.name ?? '');
  const [note, setNote] = useState(initial?.note ?? '');
  const [fault, setFault] = useState<FormFault | null>(null);
  const [sending, setSending] = useState(false);
  useUnsavedForm(name !== (initial?.name ?? '') || note !== (initial?.note ?? ''));
  useFocusOnLeave(returnTo);

  const send = async () => {
    setSending(true);
    setFault(null);
    try {
      // A note emptied is none: the host clears it (contract D 2.3).
      await onSend({ name: name.trim(), note: note.trim() === '' ? null : note.trim() });
      if (initial === undefined) {
        setName('');
        setNote('');
      }
    } catch (failure) {
      setFault(faultOf(failure));
    }
    setSending(false);
  };
  const errorOn = (field: FormFault['field']) => (fault?.field === field ? fault.message : undefined);
  return (
    <form data-testid={testId} onSubmit={(event) => { event.preventDefault(); void send(); }} onKeyDown={(event) => { cancelOnEscape(event, onCancel); }}>
      {/* A rename opens in the place of its button, long after the dialog: its name takes the focus as it appears. */}
      <Field label={t('milestones.name')} testId={`${testId}-name`} error={errorOn('name')}>
        {(control) => <input {...control} value={name} maxLength={NAME_MAX} autoFocus={initial !== undefined} onChange={(event) => { setName(event.target.value); }} />}
      </Field>
      <Field label={t('milestones.note')} testId={`${testId}-note`} error={errorOn('note')}>
        {(control) => <textarea {...control} value={note} maxLength={NOTE_MAX} rows={2} onChange={(event) => { setNote(event.target.value); }} />}
      </Field>
      {hint !== undefined && <p className="field-hint">{hint}</p>}
      <div className="form-actions">
        <Button testId={`${testId}-send`} variant="primary" type="submit" disabled={sending || blocked !== undefined || name.trim() === ''} title={blocked}>{action}</Button>
        {onCancel !== undefined && <Button testId={`${testId}-cancel`} variant="secondary" onClick={onCancel}>{t('app.cancel')}</Button>}
      </div>
      {fault?.field === 'form' && <p className="field-error" role="alert" data-testid={`${testId}-error`}>{fault.message}</p>}
    </form>
  );
}
