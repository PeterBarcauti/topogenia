// DuplicateDialog.tsx
// Duplicates a project under a new code: name « {name} (copie) » proposed, what the copy holds and what stays in the project of origin said, its root map opened (B-1.6-18 to 22, 3.6).

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api, apiForFile } from '../../../api/client.ts';
import { navigate, paths } from '../../../app/router.ts';
import { messageOf } from '../../../shared/i18n/errorMessage.ts';
import { Button } from '../../../shared/ui/Button.tsx';
import { Dialog } from '../../../shared/ui/Dialog.tsx';
import { Field } from '../../../shared/ui/Field.tsx';
import { notify } from '../../../shared/ui/toasts.ts';
import { leftOutText } from './leftOut.ts';
import { useLeftOut } from './LeftOutNotice.tsx';
import { PROJECT_CODE } from './pmapText.ts';
import { useCodeTyping } from './useCodeTyping.ts';

export function DuplicateDialog({ projectId, sourceName, onClose }: { projectId: string; sourceName: string; onClose: () => void }) {
  const { t } = useTranslation();
  const [code, setCode] = useState('');
  const typing = useCodeTyping(code, setCode);
  const [name, setName] = useState(() => t('files.copy_name', { name: sourceName }));
  const [error, setError] = useState<string | undefined>(undefined);
  const [sending, setSending] = useState(false);

  // The images stay, counted for their sentence, which stands without the count when it cannot be read; the marks « to review » and the translations the copy cannot hold are told beside.
  const { counts } = useLeftOut(projectId, async (signal) => ({ ...await api.get('/api/projects/{id}/pmap/left-out', { path: { id: projectId }, query: { with_sheets: 'false' }, signal }) }));
  const images = counts?.attachments ?? 0;
  const lost = leftOutText({ ...counts, attachments: 0 }, t);

  const submit = async () => {
    setSending(true);
    setError(undefined);
    try {
      const { content: copy, headers } = await apiForFile.post('/api/projects/{id}/duplicate', { path: { id: projectId }, body: { code, name: name.trim() } });
      const left = leftOutText(headers.pmapLeftOut, t);
      if (left !== null) notify(left, 'info');
      navigate(paths.map(copy.root_map_id));
    } catch (failure) {
      setError(messageOf(failure));
      setSending(false);
    }
  };

  const footer = (
    <>
      <Button testId="duplicate-cancel" variant="secondary" onClick={onClose}>{t('app.cancel')}</Button>
      <Button testId="duplicate-confirm" variant="primary" disabled={sending || !PROJECT_CODE.test(code) || name.trim() === ''} onClick={() => void submit()}>
        {t('files.duplicate_button')}
      </Button>
    </>
  );
  return (
    <Dialog title={t('files.duplicate_title')} testId="duplicate" onClose={onClose} footer={footer}>
      <p className="muted">{t('files.duplicate_help')}</p>
      <p className="muted" data-testid="duplicate-notes">{t('left_out.duplicate_notes')}</p>
      {images > 0 && <p className="message-warning" data-testid="duplicate-images">{t('left_out.duplicate_images', { count: images })}</p>}
      {lost !== null && <p className="message-warning" data-testid="duplicate-left-out">{lost}</p>}
      <Field label={t('project.code')} testId="duplicate-code" hint={typing.line ?? t('project.code_help')} error={error}>
        {(control) => <input {...control} {...typing.input} data-autofocus />}
      </Field>
      <Field label={t('files.name')} testId="duplicate-name">
        {(control) => <input {...control} value={name} maxLength={200} onChange={(event) => { setName(event.target.value); }} />}
      </Field>
    </Dialog>
  );
}
