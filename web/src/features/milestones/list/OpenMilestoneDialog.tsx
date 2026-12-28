// OpenMilestoneDialog.tsx
// Opens a milestone as a new project, for an administrator (contract D 2.5): a new code, the name of the milestone proposed; a refusal of the code under its field, of the name under its field, any other in the dialog; the root map of the new project opened.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isApiError } from '../../../api/errors.ts';
import { navigate, paths } from '../../../app/router.ts';
import { messageOf } from '../../../shared/i18n/errorMessage.ts';
import { Button } from '../../../shared/ui/Button.tsx';
import { Dialog } from '../../../shared/ui/Dialog.tsx';
import { Field } from '../../../shared/ui/Field.tsx';
import { PROJECT_CODE } from '../../project/files/pmapText.ts';
import { useCodeTyping } from '../../project/files/useCodeTyping.ts';
import { openMilestone, type MilestoneView } from '../api/milestonesApi.ts';

/** Where a refusal of the host is shown: under the code, under the name, or in the dialog. */
type OpenFault = { readonly field: 'code' | 'name' | 'dialog'; readonly message: string };

const CODE_REFUSALS: readonly string[] = ['PROJET_CODE_INVALIDE', 'PROJET_CODE_EXISTANT', 'PROJET_CODE_CORBEILLE'];

/** The place of a refusal of route 5: its code, else the field its details name, else the dialog. */
function openFaultOf(failure: unknown): OpenFault {
  const message = messageOf(failure);
  if (!isApiError(failure)) return { field: 'dialog', message };
  if (CODE_REFUSALS.includes(failure.code)) return { field: 'code', message };
  const field = failure.details.field;
  return { field: field === 'code' || field === 'name' ? field : 'dialog', message };
}

interface OpenMilestoneDialogProps {
  readonly projectId: string;
  readonly milestone: Pick<MilestoneView, 'id' | 'name'>;
  readonly onClose: () => void;
}

export function OpenMilestoneDialog({ projectId, milestone, onClose }: OpenMilestoneDialogProps) {
  const { t } = useTranslation();
  const [code, setCode] = useState('');
  const typing = useCodeTyping(code, setCode);
  const [name, setName] = useState(milestone.name);
  const [fault, setFault] = useState<OpenFault | null>(null);
  const [sending, setSending] = useState(false);

  const submit = async () => {
    setSending(true);
    setFault(null);
    try {
      const created = await openMilestone(projectId, milestone.id, { code, name: name.trim() === '' ? null : name.trim() });
      navigate(paths.map(created.root_map_id));
    } catch (failure) {
      setFault(openFaultOf(failure));
      setSending(false);
    }
  };

  const errorOn = (field: OpenFault['field']): string | undefined => (fault?.field === field ? fault.message : undefined);
  const footer = (
    <>
      <Button testId="milestone-open-cancel" variant="secondary" onClick={onClose}>{t('app.cancel')}</Button>
      <Button testId="milestone-open-confirm" variant="primary" disabled={sending || !PROJECT_CODE.test(code)} onClick={() => void submit()}>
        {t('milestones.open_button')}
      </Button>
    </>
  );
  return (
    <Dialog title={t('milestones.open_title', { name: milestone.name })} testId="milestone-open" onClose={onClose} footer={footer}>
      <p className="muted">{t('milestones.open_help')}</p>
      <Field label={t('project.code')} testId="milestone-open-code" hint={typing.line ?? t('project.code_help')} error={errorOn('code')}>
        {(control) => <input {...control} {...typing.input} data-autofocus />}
      </Field>
      <Field label={t('files.name')} testId="milestone-open-name" error={errorOn('name')}>
        {(control) => <input {...control} value={name} maxLength={200} onChange={(event) => { setName(event.target.value); }} />}
      </Field>
      {fault?.field === 'dialog' && <p className="field-error" role="alert" data-testid="milestone-open-error">{fault.message}</p>}
    </Dialog>
  );
}
