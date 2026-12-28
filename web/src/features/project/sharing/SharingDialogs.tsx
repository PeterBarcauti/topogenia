// SharingDialogs.tsx
// The dialogs of the shared file (ADR 129 points 5 to 12): the conflict and its three choices, the file changed elsewhere, the preview of a reload, of an opening and of « Link and replace », the refusals, the faults; Cancel first and focused, each one saying that nothing was written; their gestures given in properties, no call to the host here.

import { useSyncExternalStore, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useStore } from 'zustand';
import { listed, sentences } from '../../../shared/i18n/assembly.ts';
import { titleIn, nameIn } from '../../../shared/i18n/languageNames.ts';
import { formsUnsaved, subscribeWrites } from '../../../shared/state/pendingWrites.ts';
import { Button } from '../../../shared/ui/Button.tsx';
import { Dialog } from '../../../shared/ui/Dialog.tsx';
import { PackagePreview } from '../package/PackagePreview.tsx';
import { closeSharing, sharingStore, type SharingDialog } from './sharingStore.ts';

/** What the buttons of the dialogs do; the caller runs them (`runSharing`) and shows the next dialog or closes. */
export interface SharingActions {
  /** « Save as… »: the picker of the system, then the export written there and the link moved to it. */
  readonly saveAs: () => void;
  /** « Reload the version of the file » from the conflict or the file changed elsewhere: the preview of the reload. */
  readonly reload: () => void;
  /** The reload confirmed after its preview: the same bytes sent. */
  readonly confirmReload: () => void;
  /** The opening confirmed after its preview: the import and the link. */
  readonly confirmOpen: () => void;
  /** « Link and replace with the file » confirmed after its preview. */
  readonly confirmLinkReplace: () => void;
  /** « Unlink from the file », for a file that cannot be found. */
  readonly unlink: () => void;
  /** The permission asked again, within the click on the button. */
  readonly askPermission: () => void;
}

type Of<K extends SharingDialog['kind']> = Extract<SharingDialog, { kind: K }>;

/** Closes the dialog unless a gesture of it runs: the confirmation under way goes to its end and says so (review, minor 4). */
const closeWhenIdle = (): void => {
  if (!sharingStore.getState().busy) closeSharing();
};

/**
 * A dialog of the shared file: Cancel (or Close) first, focused first (R11, as the confirmation of Quit), then its choices.
 * Cancel is never disabled: the dialog is shown from within its gesture, and a button disabled when it mounts would not
 * take the focus, which Enter would then give to nothing safe (R6); while a gesture runs it does nothing.
 */
function Shell({ title, testId, closeLabel, wide = false, choices, children }: {
  title: string; testId: string; closeLabel: string; wide?: boolean; choices?: ReactNode; children: ReactNode;
}) {
  const footer = (
    <>
      <Button testId={`${testId}-cancel`} variant="secondary" data-autofocus onClick={closeWhenIdle}>{closeLabel}</Button>
      {choices}
    </>
  );
  return <Dialog title={title} testId={testId} onClose={closeWhenIdle} footer={footer} wide={wide}>{children}</Dialog>;
}

/** A button of a choice, waiting while a gesture of the dialog runs. */
function Choice({ testId, variant = 'secondary', onClick, children }: { testId: string; variant?: 'secondary' | 'primary' | 'danger'; onClick: () => void; children: ReactNode }) {
  const busy = useStore(sharingStore, (state) => state.busy);
  return <Button testId={testId} variant={variant} disabled={busy} onClick={onClick}>{children}</Button>;
}

/** The conflict of « Save », or a file that differs from the project at « Link to a file »: save as, reload, cancel. */
function ThreeChoices({ dialog, actions }: { dialog: Of<'conflict'> | Of<'differs'>; actions: SharingActions }) {
  const { t } = useTranslation();
  const conflict = dialog.kind === 'conflict';
  return (
    <Shell title={t(conflict ? 'sharing.conflict_title' : 'sharing.differs_title')} testId={`sharing-${dialog.kind}`} closeLabel={t('app.cancel')}
      choices={<>
        <Choice testId="sharing-save-as" onClick={actions.saveAs}>{t('sharing.save_as')}</Choice>
        <Choice testId="sharing-reload" onClick={actions.reload}>{t('sharing.reload')}</Choice>
      </>}>
      <p>{t(conflict ? 'sharing.conflict_text' : 'sharing.differs_text', { file: dialog.fileName })}</p>
    </Shell>
  );
}

/**
 * What the preview of a replacement adds (ADR 129 point 8): the trash, the main map, the undo, the other tabs, the people
 * the file does not carry, and, while a form is still open, that what is typed in it is lost.
 */
function ReplacementEffects({ days }: { days: number }) {
  const { t } = useTranslation();
  const formOpen = useSyncExternalStore(subscribeWrites, formsUnsaved);
  return (
    <>
      {formOpen && <p className="message-warning" data-testid="sharing-reload-form">{t('sharing.form_lost_on_reload')}</p>}
      <p className="message-warning" data-testid="sharing-reload-effects">{t('sharing.reload_effects', { days })}</p>
      <p data-testid="sharing-reload-people">{t('sharing.reload_people')}</p>
    </>
  );
}

function Reload({ dialog, actions }: { dialog: Of<'reload'>; actions: SharingActions }) {
  const { t } = useTranslation();
  return (
    <Shell title={t('sharing.reload_title', { file: dialog.fileName })} testId="sharing-reload-preview" closeLabel={t('app.cancel')} wide
      choices={<Choice testId="sharing-reload-confirm" variant="danger" onClick={actions.confirmReload}>{t('sharing.reload_button')}</Choice>}>
      <PackagePreview preview={dialog.preview.preview} replacing />
      <ReplacementEffects days={dialog.retentionDays} />
    </Shell>
  );
}

function LinkReplace({ dialog, actions }: { dialog: Of<'link_replace'>; actions: SharingActions }) {
  const { t } = useTranslation();
  return (
    <Shell title={t('sharing.link_replace_title')} testId="sharing-link-replace" closeLabel={t('app.cancel')} wide
      choices={<Choice testId="sharing-link-replace-confirm" variant="danger" onClick={actions.confirmLinkReplace}>{t('sharing.link_replace_button')}</Choice>}>
      <p>{dialog.otherFile === null ? t('sharing.link_replace_text', { code: dialog.code }) : t('sharing.other_file', { code: dialog.code, file: dialog.otherFile })}</p>
      <PackagePreview preview={dialog.preview.preview} replacing />
      <ReplacementEffects days={dialog.retentionDays} />
    </Shell>
  );
}

function Open({ dialog, actions }: { dialog: Of<'open'>; actions: SharingActions }) {
  const { t } = useTranslation();
  return (
    <Shell title={t('sharing.open_title')} testId="sharing-open" closeLabel={t('app.cancel')} wide
      choices={<Choice testId="sharing-open-confirm" variant="primary" onClick={actions.confirmOpen}>{t('sharing.open_button')}</Choice>}>
      <p className="file-name">{dialog.fileName}</p>
      <PackagePreview preview={dialog.preview.preview} replacing={false} />
    </Shell>
  );
}

/** A notice without a choice but Close, or with « Save as… » when the project changed and the file cannot take it. */
function Notice({ testId, title, offerSaveAs = false, actions, children }: { testId: string; title?: string; offerSaveAs?: boolean; actions: SharingActions; children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <Shell title={title ?? t('sharing.notice_title')} testId={testId} closeLabel={t('app.close')}
      choices={offerSaveAs ? <Choice testId="sharing-save-as" variant="primary" onClick={actions.saveAs}>{t('sharing.save_as')}</Choice> : undefined}>
      {children}
    </Shell>
  );
}

/** The languages left out, by their names in the language of the interface (ADR 129 point 10). */
function Languages({ dialog, actions }: { dialog: Of<'refuse_languages'>; actions: SharingActions }) {
  const { t, i18n } = useTranslation();
  const names = dialog.languages.map((code, index) => (index === 0 ? titleIn(code, i18n.language) : nameIn(code, i18n.language)));
  return (
    <Notice testId="sharing-languages" title={t('sharing.languages_title')} offerSaveAs={dialog.offerSaveAs} actions={actions}>
      <p role="alert">{t('sharing.languages_refused', { languages: listed(names, t) })}</p>
    </Notice>
  );
}

/** A failure of the browser: its message says that nothing was written; a file not found offers « Save as » or « Unlink ». */
function Fault({ dialog, actions }: { dialog: Of<'fault'>; actions: SharingActions }) {
  const { t } = useTranslation();
  const lost = dialog.fault === 'not_found';
  return (
    <Shell title={t('sharing.notice_title')} testId="sharing-fault" closeLabel={t('app.close')}
      choices={lost ? <>
        <Choice testId="sharing-save-as" onClick={actions.saveAs}>{t('sharing.save_as')}</Choice>
        <Choice testId="sharing-unlink" onClick={actions.unlink}>{t('sharing.unlink_button')}</Choice>
      </> : undefined}>
      <p role="alert" data-testid="sharing-fault-text">{t(`sharing.fault.${dialog.fault}`)}</p>
      {dialog.fault === 'blocked' && <p>{t('sharing.nothing_written')}</p>}
    </Shell>
  );
}

function Permission({ dialog, actions }: { dialog: Of<'permission'>; actions: SharingActions }) {
  const { t } = useTranslation();
  return (
    <Shell title={t('sharing.permission_title')} testId="sharing-permission" closeLabel={t('app.cancel')}
      choices={<Choice testId="sharing-permission-ask" variant="primary" onClick={actions.askPermission}>{t('sharing.permission_button')}</Choice>}>
      <p>{t('sharing.permission_text', { file: dialog.fileName })}</p>
    </Shell>
  );
}

/** The dialog with a single message: a refusal or a notice, each saying that nothing was written. */
function Message({ dialog, actions }: { dialog: Of<'other_project'> | Of<'in_trash'> | Of<'busy_other_tab'> | Of<'host_refused'>; actions: SharingActions }) {
  const { t } = useTranslation();
  const offerSaveAs = 'offerSaveAs' in dialog && dialog.offerSaveAs;
  const text = dialog.kind === 'other_project' ? sentences([t('sharing.other_project', { file_code: dialog.fileCode, code: dialog.code }), t('sharing.nothing_written')], t)
    : dialog.kind === 'in_trash' ? t('sharing.in_trash', { code: dialog.code })
      : dialog.kind === 'busy_other_tab' ? sentences([t('sharing.busy_other_tab'), t('sharing.nothing_written')], t)
        : sentences([dialog.message, t('sharing.nothing_written')], t);
  return (
    <Notice testId={`sharing-${dialog.kind.replaceAll('_', '-')}`} offerSaveAs={offerSaveAs} actions={actions}>
      <p role="alert">{text}</p>
    </Notice>
  );
}

/** The dialog of the shared file shown, if any. */
export function SharingDialogs({ actions }: { actions: SharingActions }) {
  const { t } = useTranslation();
  const dialog = useStore(sharingStore, (state) => state.dialog);
  if (dialog === null) return null;
  switch (dialog.kind) {
    case 'conflict':
    case 'differs':
      return <ThreeChoices dialog={dialog} actions={actions} />;
    case 'changed_elsewhere':
      return (
        <Shell title={t('sharing.changed_elsewhere_title')} testId="sharing-changed-elsewhere" closeLabel={t('app.cancel')}
          choices={<Choice testId="sharing-reload" variant="primary" onClick={actions.reload}>{t('sharing.reload')}</Choice>}>
          <p>{dialog.fileName}</p>
          <p>{t('sharing.changed_elsewhere_text')}</p>
        </Shell>
      );
    case 'reload':
      return <Reload dialog={dialog} actions={actions} />;
    case 'link_replace':
      return <LinkReplace dialog={dialog} actions={actions} />;
    case 'open':
      return <Open dialog={dialog} actions={actions} />;
    case 'refuse_languages':
      return <Languages dialog={dialog} actions={actions} />;
    case 'fault':
      return <Fault dialog={dialog} actions={actions} />;
    case 'permission':
      return <Permission dialog={dialog} actions={actions} />;
    default:
      return <Message dialog={dialog} actions={actions} />;
  }
}
