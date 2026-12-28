// CaptureDialog.tsx
// A project from the photo of a whiteboard, by two ways that end at the same preview and the same button. The direct way (CaptureDirectPane): the photos chosen go, once « Envoyer » is pressed, through the host of the product to the AI provider of the settings, and the answer of the model is read here as one pasted. The way by copy and paste, without any call out of the product: the capture prompt copied for the AI the person chooses, its answer pasted and read at once in the page, once per text pasted, what it would create shown, a damaged answer told fault by fault and never sent. Besides the direct way, two calls go to the host of the product itself, none elsewhere: the proposal of a short code from the name of the project alone, once an answer without fault and without code is pasted, before any click (as for a file opened, decision 137); then « Créer le projet », which sends the file found. While it is sent the dialog is held: nothing in it changes and it is not left, so that the project made is the one shown and is always told. The project made is then shown with its points to check (task 13.30).

import { useState } from 'react';
import { ClipboardCopy } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { api } from '../../../api/client.ts';
import { useConfiguredLanguages } from '../../../app/profile/ProfileProvider.tsx';
import { listed } from '../../../shared/i18n/assembly.ts';
import { messageOf } from '../../../shared/i18n/errorMessage.ts';
import { Button } from '../../../shared/ui/Button.tsx';
import { copyText } from '../../../shared/ui/clipboard.ts';
import { Dialog } from '../../../shared/ui/Dialog.tsx';
import { Field } from '../../../shared/ui/Field.tsx';
import { ReportLink } from '../../assistant/panel/ReportLink.tsx';
import { CaptureDirectPane } from './CaptureDirectPane.tsx';
import { CAPTURE_PROMPT } from './capturePrompt.ts';
import type { ImageEnv } from './captureImage.ts';
import { readCapture, type CaptureFault, type CaptureReading, type CaptureSummary } from './captureResponse.ts';
import { faultsOf, type FileFault } from './fileFaults.ts';
import { Created, type Opened } from './PmapCreated.tsx';
import { PROJECT_CODE } from './pmapText.ts';
import { useCodeTyping } from './useCodeTyping.ts';
import { usePmapCode } from './usePmapCode.ts';
import { useSending } from './useSending.ts';

/** The faults listed under the sentence of refusal; the others are counted. */
const FAULTS_SHOWN = 12;

/** The prompt to copy: the button, what became of the copy, and the prompt itself to select when the browser refuses the clipboard. */
function PromptCopy() {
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

/** A refusal: its sentence, then the faults with their places, those of the reading or those of the host. */
function Refused({ message, faults }: { message: string; faults: readonly FileFault[] }) {
  const { t } = useTranslation();
  return (
    <div className="message-error" role="alert" data-testid="capture-error">
      <p>{message}</p>
      {faults.length > 0 && (
        <ul className="file-faults">
          {faults.slice(0, FAULTS_SHOWN).map((fault, index) => <li key={index}>{fault.path !== '' && <code>{fault.path}</code>} {fault.message}</li>)}
          {faults.length > FAULTS_SHOWN && <li>{t('capture.more_faults', { count: faults.length - FAULTS_SHOWN })}</li>}
        </ul>
      )}
    </div>
  );
}

/** What the answer would create, before anything is written: the counts, always the warning that the reading of a photo can be wrong, a board that is not a process said, the points the answer flags. */
function Preview({ summary, direct }: { summary: CaptureSummary; direct: boolean }) {
  const { t } = useTranslation();
  return (
    <div data-testid="capture-preview">
      {/* An answer the application asked a model for can be reported to the publisher, as in the panel of the assistant (ADR 088). */}
      <p className="dialog-subtitle file-choice">{t('capture.preview')}{direct && <ReportLink />}</p>
      <p role="status">{t('capture.preview_counts', { ...summary })}</p>
      <p className="message-warning" data-testid="capture-warning">{t('capture.preview_warning')}</p>
      {!summary.process && <p className="message-warning" data-testid="capture-not-process">{t('capture.not_process')}</p>}
      {summary.uncertainties.length > 0 && (
        <>
          <p className="dialog-subtitle">{t('capture.uncertainties')}</p>
          <ul className="uncertainties">{summary.uncertainties.map((text, index) => <li key={index}>{text}</li>)}</ul>
        </>
      )}
    </div>
  );
}

/** The state of the dialog: the answer pasted and its reading, the code and name it proposes or the person types, the refusal of the host, the project made. */
function useCaptureForm() {
  const configured = useConfiguredLanguages();
  // The answer and its reading are kept together: a text pasted is read once, where it is pasted.
  const [{ answer, reading, direct }, setPasted] = useState<{ readonly answer: string; readonly reading: CaptureReading | null; readonly direct: boolean }>(
    { answer: '', reading: null, direct: false });
  const [name, setName] = useState('');
  const [nameTyped, setNameTyped] = useState(false);
  const { code, proposed, read, type: typeCode } = usePmapCode(undefined, name);
  const [refusal, setRefusal] = useState<{ message: string; faults: FileFault[] } | null>(null);
  const sent = useSending();
  const { sending, send } = sent;
  const [opened, setOpened] = useState<Opened | null>(null);

  // `received` is true for the answer the direct way brings; a text the person then types or pastes is theirs again.
  const paste = (text: string, received = false) => {
    const next = text.trim() === '' ? null : readCapture(text, configured);
    setPasted({ answer: text, reading: next, direct: received });
    setRefusal(null);
    // The code and the name follow the answer until the person changes them, as for a file opened (B-1.6-09).
    const summary = next?.summary ?? null;
    read({ code: PROJECT_CODE.test(summary?.code ?? '') ? summary?.code ?? '' : '', name: summary?.name ?? '' });
    if (!nameTyped) setName(summary?.name ?? '');
  };
  const typeName = (value: string) => {
    setName(value);
    setNameTyped(true);
  };
  const json = reading?.json ?? null;
  const create = async () => {
    if (json === null) return;
    setRefusal(null);
    // The file is sent as it was pasted, without the words around it: the host stays the one that reads and writes it.
    await send(() => api.post('/api/projects/import-pmap', { body: { content: json, code, name: name.trim() } }), setOpened, (failure) => {
      setRefusal({ message: messageOf(failure), faults: faultsOf(failure) });
    });
  };
  const ready = !sending && json !== null && PROJECT_CODE.test(code) && name.trim() !== '';
  return { answer, reading, direct, code, proposed, name, refusal, opened, sending, sent, ready, paste, typeCode, typeName, create };
}

/**
 * The dialog. `images` stands for the browser where a test has none to decode a photo. Nothing is written before « Créer le projet », which waits for an answer without fault, a code and a name.
 * The project made is always shown before its map: its counts and the points to check the answer flags, the first of
 * which may ask to join the photo to the map. While the file is sent, the answer, the code and the name are held and the
 * dialog is not left: an answer pasted then would not be the project made, and a dialog closed then would let the project
 * be made unseen.
 */
export function CaptureDialog({ onClose, images }: { onClose: () => void; images?: ImageEnv }) {
  const { t } = useTranslation();
  const { answer, reading, direct, code, proposed, name, refusal, opened, sending, sent, ready, paste, typeCode, typeName, create } = useCaptureForm();
  const typing = useCodeTyping(code, typeCode);
  if (opened !== null) return <Created opened={opened} />;
  // A sending under way is not left, by the button, the cross or Escape: its end is told here.
  const close = () => {
    if (!sending) onClose();
  };
  // The text of a fault of the reading, in the language of the interface, which joins the values of a list its own way.
  const told = (fault: CaptureFault): FileFault => {
    const values = Object.fromEntries(Object.entries(fault.values).map(([name, value]) => [name, typeof value === 'object' ? listed(value, t) : value]));
    return { path: fault.path, message: t(`capture.fault.${fault.kind}`, values) };
  };
  const faults = reading?.faults ?? [];
  // A fault without a place is about the whole answer: it is the sentence itself.
  const whole = faults.length === 1 && faults[0]?.path === '' ? faults[0] : undefined;
  const footer = (
    <>
      <Button testId="capture-cancel" variant="secondary" disabled={sending} onClick={close}>{t('app.cancel')}</Button>
      <Button testId="capture-create" variant="primary" disabled={!ready} onClick={() => { void create(); }}>{t('capture.create')}</Button>
    </>
  );
  return (
    <Dialog title={t('capture.title')} testId="capture" onClose={close} footer={footer} wide>
      <CaptureDirectPane sending={sent} onReply={(text) => { paste(text, true); }} images={images} />
      <p className="dialog-subtitle">{t('capture.direct.other_way')}</p>
      <p className="muted">{t('capture.help')}</p>
      <PromptCopy />
      <Field label={t('capture.paste')} testId="capture-answer">
        {(control) => <textarea {...control} className="field-control file-content" rows={8} spellCheck={false} value={answer} placeholder={t('capture.area')} disabled={sending}
          onChange={(event) => { paste(event.target.value); }} />}
      </Field>
      {/* An answer the direct way brought has nothing to copy again: its sentence sends the photo again, or goes by copy and paste. */}
      {direct && faults.length > 0 && <Refused message={t('capture.direct.refused')} faults={whole === undefined ? faults.map(told) : []} />}
      {!direct && whole !== undefined && <Refused message={told(whole).message} faults={[]} />}
      {!direct && whole === undefined && faults.length > 0 && <Refused message={t('capture.refused')} faults={faults.map(told)} />}
      {reading?.summary != null && <Preview summary={reading.summary} direct={direct} />}
      <div className="form-row">
        <Field label={t('project.code')} testId="capture-code" hint={typing.line ?? (proposed ? t('project.code_proposed') : t('project.code_help'))}>
          {(control) => <input {...control} {...typing.input} disabled={sending} />}
        </Field>
        <Field label={t('files.name')} testId="capture-name">
          {(control) => <input {...control} value={name} maxLength={200} disabled={sending} onChange={(event) => { typeName(event.target.value); }} />}
        </Field>
      </div>
      {refusal !== null && <Refused message={refusal.message} faults={refusal.faults} />}
    </Dialog>
  );
}
