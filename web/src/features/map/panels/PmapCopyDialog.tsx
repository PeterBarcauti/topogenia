// PmapCopyDialog.tsx
// The .pmap copy of the project, or of the map shown and its detailed maps, before it is saved (3.6, lot 13, cadrage 6.3): the format of the version 3.5 on option, and what the file leaves out.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api, type Schema } from '../../../api/client.ts';
import { messageOf } from '../../../shared/i18n/errorMessage.ts';
import { Button } from '../../../shared/ui/Button.tsx';
import { Dialog } from '../../../shared/ui/Dialog.tsx';
import { Compatible35 } from '../../project/files/Compatible35.tsx';
import { LeftOutNotice, useLeftOut } from '../../project/files/LeftOutNotice.tsx';
import { downloadCopy, downloadMapCopy } from '../state/actions/files.ts';
import { useEditor } from '../state/EditorContext.tsx';

interface PmapCopyDialogProps {
  readonly map: Schema<'MapView'>;
  readonly scope: 'project' | 'map';
  readonly onClose: () => void;
}

/** The host counts what the copy of a project leaves out before it is made; for the copy of a map it says it with the file, and the notification tells it. */
export function PmapCopyDialog({ map, scope, onClose }: PmapCopyDialogProps) {
  const { t } = useTranslation();
  const editor = useEditor();
  const [compatible35, setCompatible35] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const leftOut = useLeftOut(scope === 'project' ? String(compatible35) : null, async (signal) => ({
    ...await api.get('/api/projects/{id}/pmap/left-out', { path: { id: map.project_id }, query: { with_sheets: 'false', ...(compatible35 ? { compatible_35: 'true' } : {}) }, signal }),
  }));
  const save = async () => {
    setSending(true);
    setRefusal(null);
    try {
      await (scope === 'project' ? downloadCopy(editor, map, compatible35) : downloadMapCopy(editor, map, compatible35));
      onClose();
    } catch (failure) {
      setRefusal(messageOf(failure));
      setSending(false);
    }
  };
  const footer = (
    <>
      <Button testId="pmap-copy-cancel" variant="secondary" onClick={onClose}>{t('app.cancel')}</Button>
      <Button testId="pmap-copy-confirm" variant="primary" disabled={sending || (compatible35 && leftOut.counting)} data-autofocus onClick={() => void save()}>{t('pmap_copy.save')}</Button>
    </>
  );
  return (
    <Dialog title={t(scope === 'project' ? 'files.download' : 'files.map_download')} testId="pmap-copy" onClose={onClose} footer={footer}>
      <p className="muted">{t(`pmap_copy.${scope}`)}</p>
      <Compatible35 checked={compatible35} testId="pmap-copy-compatible-35" onChange={setCompatible35} />
      <LeftOutNotice state={leftOut} testId="pmap-copy-left-out" />
      {refusal !== null && <p className="message-error" role="alert" data-testid="pmap-copy-refusal">{refusal}</p>}
    </Dialog>
  );
}
