// onDemand.tsx
// A dialog kept out of the first file of the interface (F-26): its file read once the page is shown, so that it opens at once; asked for before it is read, the dialog shows already, its title and « Chargement… »; a file that cannot be read says the application does not answer, and « Réessayer » reads the page again.

import { useEffect, useState, type ComponentType, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from './Button.tsx';
import { Dialog } from './Dialog.tsx';

/** What the dialog shows while its file is read, or when it cannot be: the title of the dialog, its test name, its width. */
export interface DialogLook {
  readonly title: string;
  readonly testId: string;
  readonly wide?: boolean;
}

export interface OnDemandDialog<P extends { onClose: () => void }> {
  /** Reads the file of the dialog, once: called when the page is shown, and by the dialog asked for before. */
  readonly read: () => Promise<void>;
  /** The dialog: itself once its file is read, drawn at once from then on. */
  readonly Dialog: (props: P) => ReactElement;
}

/** A dialog read from a file of its own; `look` says what it shows before it is there. */
export function onDemand<P extends { onClose: () => void }>(load: () => Promise<ComponentType<P>>, look: DialogLook): OnDemandDialog<P> {
  // What is known of the file: not read yet, read, or refused (an update while the page was open, the host stopped).
  let found: { readonly Shown: ComponentType<P> } | 'failed' | null = null;
  let reading: Promise<void> | null = null;
  const read = (): Promise<void> => {
    reading ??= load().then((Shown) => { found = { Shown }; }, () => { found = 'failed'; });
    return reading;
  };

  function Waiting({ onClose, failed }: { onClose: () => void; failed: boolean }) {
    const { t } = useTranslation();
    const footer = failed
      ? <Button testId={`${look.testId}-error-action`} variant="primary" onClick={() => { window.location.reload(); }}>{t('app.retry')}</Button>
      : undefined;
    return (
      <Dialog title={t(look.title)} testId={`${look.testId}-${failed ? 'error' : 'loading'}`} onClose={onClose} wide={look.wide === true} {...(footer === undefined ? {} : { footer })}>
        {failed ? <p role="alert">{t('errors.RESEAU')}</p> : <p className="page-loading">{t('app.loading')}</p>}
      </Dialog>
    );
  }

  function OnDemand(props: P) {
    const [, setRead] = useState(found !== null);
    useEffect(() => {
      let mounted = true;
      if (found === null) void read().then(() => { if (mounted) setRead(true); });
      return () => { mounted = false; };
    }, []);
    if (found === null) return <Waiting onClose={props.onClose} failed={false} />;
    if (found === 'failed') return <Waiting onClose={props.onClose} failed />;
    return <found.Shown {...props} />;
  }

  return { read, Dialog: OnDemand };
}
