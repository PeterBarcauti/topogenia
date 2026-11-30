// LoadRulesDialog.tsx
// « Load a rules file » (lot 4, 2.3 and 2.8): a file chosen or dropped, previewed at once, its faults listed when it is refused; « Load » only on the preview of the file chosen at the version read; a conflict of version, or a version read again while it is open, previews the same file again and says the project changed. It receives its calls: no call of its own.

import { useEffect, useEffectEvent, useRef, useState, type DragEvent } from 'react';
import { FileUp } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { isApiError } from '../../api/errors.ts';
import { messageOf } from '../../shared/i18n/errorMessage.ts';
import { Button } from '../../shared/ui/Button.tsx';
import { Dialog } from '../../shared/ui/Dialog.tsx';
import type { RuleFault, RulesPreview as Preview, RulesReply } from './model/rulesTypes.ts';
import { RuleFaults, type RuleFaultList } from './RuleFaults.tsx';
import { RulesPreview } from './RulesPreview.tsx';

export interface LoadRulesDialogProps {
  /** The version of the project read with the rules (`project_version`): a preview holds for it only. */
  readonly version: number;
  readonly preview: (file: File) => Promise<Preview>;
  readonly load: (file: File) => Promise<RulesReply>;
  /** Reads the rules again after a conflict; gives the version read. */
  readonly reread: () => Promise<number>;
  readonly onLoaded: (reply: RulesReply) => void;
  readonly onClose: () => void;
}

/** A preview and what it was made for: the file and the version of the project. */
interface Previewed {
  readonly file: File;
  readonly version: number;
  readonly result: Preview;
}

/** The faults of a refusal `FICHIER_INVALIDE`, as the host gives them; null for any other error. */
function faultsOf(failure: unknown): RuleFaultList | null {
  if (!isApiError(failure, 'FICHIER_INVALIDE')) return null;
  const { count, errors } = failure.details;
  const list = Array.isArray(errors) ? (errors as RuleFault[]) : [];
  return { count: typeof count === 'number' ? count : list.length, errors: list };
}

/** The state of the dialog and its gestures: preview a file, load it, recover from a conflict. */
function useLoad({ version, preview, load, reread, onLoaded }: LoadRulesDialogProps) {
  const [file, setFile] = useState<File | null>(null);
  const [previewed, setPreviewed] = useState<Previewed | null>(null);
  const [faults, setFaults] = useState<RuleFaultList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [conflict, setConflict] = useState(false);
  // The last file asked: the preview of a file chosen before it, come back later, is not kept.
  const asked = useRef(0);
  const fail = (failure: unknown) => {
    setFaults(faultsOf(failure));
    setError(messageOf(failure));
  };
  const ask = async (chosen: File, at: number) => {
    setFile(chosen);
    setPreviewed(null);
    setFaults(null);
    setError(null);
    asked.current += 1;
    const round = asked.current;
    try {
      const result = await preview(chosen);
      if (round === asked.current) setPreviewed({ file: chosen, version: at, result });
    } catch (failure) {
      if (round === asked.current) fail(failure);
    }
  };
  // A version read again while the dialog is open (another member changed the project, the panel read the rules again):
  // the same file is previewed again at it, and the dialog says the project changed, as after a conflict (R2-8).
  const [seen, setSeen] = useState(version);
  const [again, setAgain] = useState<File | null>(null);
  if (seen !== version) {
    setSeen(version);
    if (previewed !== null && previewed.file === file && previewed.version !== version && !sending) {
      setConflict(true);
      setPreviewed(null);
      setAgain(previewed.file);
    }
  }
  // The file and the version say all the preview asks: `preview` and `fail` are new functions at every render, read at the time of the call.
  const previewAt = useEffectEvent((chosen: File, at: number) => {
    asked.current += 1;
    const round = asked.current;
    preview(chosen).then((result) => {
      if (round === asked.current) setPreviewed({ file: chosen, version: at, result });
    }, (failure: unknown) => {
      if (round === asked.current) fail(failure);
    });
  });
  useEffect(() => {
    if (again !== null) previewAt(again, version);
  }, [again, version]);
  const current = previewed !== null && previewed.file === file && previewed.version === version ? previewed : null;
  const loadIt = async () => {
    if (current === null) return;
    setSending(true);
    try {
      onLoaded(await load(current.file));
    } catch (failure) {
      if (!isApiError(failure, 'CONFLIT_VERSION')) fail(failure);
      else {
        setConflict(true);
        setPreviewed(null);
        const read = await reread().catch(() => null);
        if (read !== null) await ask(current.file, read);
      }
    } finally {
      setSending(false);
    }
  };
  const choose = (chosen: File | undefined) => {
    if (chosen === undefined) return;
    setConflict(false);
    void ask(chosen, version);
  };
  return { file, current, faults, error, sending, conflict, choose, loadIt };
}

export function LoadRulesDialog(props: LoadRulesDialogProps) {
  const { t } = useTranslation();
  const chooser = useRef<HTMLInputElement>(null);
  const { file, current, faults, error, sending, conflict, choose, loadIt } = useLoad(props);
  const drop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    choose(event.dataTransfer.files[0]);
  };
  const footer = (
    <>
      <Button testId="rules-load-cancel" variant="secondary" onClick={props.onClose}>{t('app.cancel')}</Button>
      <Button testId="rules-load-confirm" variant="primary" disabled={sending || current === null} onClick={() => void loadIt()}>{t('rules.load_button')}</Button>
    </>
  );
  return (
    <Dialog title={t('rules.load_title')} testId="rules-load-dialog" onClose={props.onClose} footer={footer} wide>
      <div className="file-choice rules-drop" data-testid="rules-load-drop" onDragOver={(event) => { event.preventDefault(); }} onDrop={drop}>
        <Button testId="rules-load-choose" icon={FileUp} variant="secondary" onClick={() => chooser.current?.click()}>{t('rules.choose')}</Button>
        <input ref={chooser} type="file" accept=".json" hidden aria-label={t('rules.choose')} data-testid="rules-load-file"
          onChange={(event) => {
            const input = event.target;
            choose(input.files?.[0]);
            input.value = '';
          }} />
        {file === null ? <span className="field-hint">{t('rules.drop')}</span> : <span className="file-name">{file.name}</span>}
      </div>
      {conflict && <p className="message-warning" role="alert" data-testid="rules-load-conflict">{t('rules.conflict')}</p>}
      {current !== null && <RulesPreview preview={current.result} />}
      {error !== null && <p className="message-error" role="alert" data-testid="rules-load-error">{error}</p>}
      {faults !== null && <RuleFaults faults={faults} />}
    </Dialog>
  );
}
