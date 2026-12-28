// ExportPackageDialog.tsx
// Exports a project as a package of exchange, without the people by default (spec 5.4: the option is ticked for every export, and can be unticked); with its milestones by default, the box saying how many and that they keep past states (contract D 2.8); on option for the version 3.5, what the package then leaves out counted before it is made (3.6).

import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { download, exportFileName } from '../../../shared/download.ts';
import { sentences } from '../../../shared/i18n/assembly.ts';
import { messageOf } from '../../../shared/i18n/errorMessage.ts';
import { PACKAGE_EXTENSION } from '../../../shared/i18n/i18n.ts';
import { Button } from '../../../shared/ui/Button.tsx';
import { Dialog } from '../../../shared/ui/Dialog.tsx';
import { notify } from '../../../shared/ui/toasts.ts';
import { exportProject, listMilestones, packageLeftOut } from '../../milestones/api/milestonesApi.ts';
import { Compatible35 } from '../files/Compatible35.tsx';
import { LeftOutNotice, useLeftOut } from '../files/LeftOutNotice.tsx';

export interface ExportPackageDialogProps {
  readonly project: { readonly id: string; readonly code: string; readonly name: string };
  readonly onClose: () => void;
}

/** The milestones of the project as the box says them: still read, their number, or unknown when the list could not be read. */
type MilestoneCount = 'reading' | 'unknown' | number;

/** The number of milestones of the project, read once at the opening; a list that cannot be read leaves it unknown. */
function useMilestoneCount(projectId: string): MilestoneCount {
  const [count, setCount] = useState<MilestoneCount>('reading');
  useEffect(() => {
    const abort = new AbortController();
    listMilestones(projectId, abort.signal).then((list) => { setCount(list.count); }, () => {
      if (!abort.signal.aborted) setCount('unknown');
    });
    return () => {
      abort.abort();
    };
  }, [projectId]);
  return count;
}

export function ExportPackageDialog({ project, onClose }: ExportPackageDialogProps) {
  const { t } = useTranslation();
  const [withoutPeople, setWithoutPeople] = useState(true);
  const [withMilestones, setWithMilestones] = useState(true);
  const [compatible35, setCompatible35] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const count = useMilestoneCount(project.id);
  // Without a milestone there is no box: the field is still sent, true, as the host takes it when absent.
  const boxShown = count === 'unknown' || (typeof count === 'number' && count > 0);

  // The box unticked, the body is the one of the version 3.5: the format the project needs, nothing left out.
  const body = { without_people: withoutPeople, with_milestones: !boxShown || withMilestones, ...(compatible35 ? { compatible_35: true } : {}) };
  const leftOut = useLeftOut(compatible35 ? JSON.stringify(body) : null, async (signal) => ({ ...(await packageLeftOut(project.id, body, signal)).left_out }));

  const submit = async () => {
    setSending(true);
    setError(null);
    try {
      const archive = await exportProject(project.id, body);
      const file = exportFileName(project.code, project.name, PACKAGE_EXTENSION);
      download(archive, file);
      notify(t('package.exported', { file }), 'success');
      onClose();
    } catch (failure) {
      setError(messageOf(failure));
      setSending(false);
    }
  };

  const footer = (
    <>
      <Button testId="export-package-cancel" variant="secondary" onClick={onClose}>{t('app.cancel')}</Button>
      <Button testId="export-package-confirm" variant="primary" disabled={sending || leftOut.counting} onClick={() => void submit()}>{t('package.export_button')}</Button>
    </>
  );
  return (
    <Dialog title={t('package.export_title', { code: project.code })} testId="export-package" onClose={onClose} footer={footer}>
      <p className="muted">{t('package.export_help')}</p>
      <label className="check">
        <input type="checkbox" checked={withoutPeople} data-testid="export-package-without-people" aria-describedby="export-without-people-help"
          onChange={(event) => { setWithoutPeople(event.target.checked); }} />
        <span>{t('package.without_people')}</span>
      </label>
      {/* What stays is named family by family (CONF-02): the names written in the project, only the accounts and the authors left out. */}
      <p id="export-without-people-help" className="field-hint">{sentences([t('package.people_kept'), t('package.without_people_untick')], t)}</p>
      {boxShown && (
        <>
          <label className="check">
            <input type="checkbox" checked={withMilestones} data-testid="export-package-with-milestones" aria-describedby="export-with-milestones-help"
              onChange={(event) => { setWithMilestones(event.target.checked); }} />
            <span>{typeof count === 'number' ? t('package.with_milestones', { count }) : t('package.with_milestones_unknown')}</span>
          </label>
          <p id="export-with-milestones-help" className="field-hint">{t('package.with_milestones_help')}</p>
        </>
      )}
      <Compatible35 checked={compatible35} testId="export-package-compatible-35" onChange={setCompatible35} />
      <LeftOutNotice state={leftOut} testId="export-package-left-out" />
      {error !== null && <p className="message-error" role="alert">{error}</p>}
    </Dialog>
  );
}
