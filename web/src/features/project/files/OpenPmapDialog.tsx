// OpenPmapDialog.tsx
// Opens a .pmap as a new project: a file chosen, dropped or pasted, its code and name proposed (the code of a file without one asked of the host, decision 137), the faults of a refusal, the points to check; a package chosen goes to its import (annex B 1.6, AR-154), a collection to its own dialog (3.4, ADR 114); the file kept while the text is not edited by hand, its encoding and the language of its content in two lists (plan III.C, C1 and C2); the photo of a whiteboard goes to its own dialog; while the file is sent the dialog is held, and a text that holds several files is refused, as in that dialog (task 13.30).

import { useMemo, useRef, useState, type DragEvent } from 'react';
import { Camera, FileText } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { api } from '../../../api/client.ts';
import { messageOf } from '../../../shared/i18n/errorMessage.ts';
import { Button } from '../../../shared/ui/Button.tsx';
import { Dialog } from '../../../shared/ui/Dialog.tsx';
import { Field } from '../../../shared/ui/Field.tsx';
import { ImportPackageDialog } from '../package/ImportPackageDialog.tsx';
import { CaptureDialog } from './CaptureDialog.tsx';
import { CollectionDialog } from './CollectionDialog.tsx';
import { isCollection, OPENED_BYTES_MAX, type Refusal } from './collection.ts';
import { EncodingField } from './EncodingField.tsx';
import { OPENED_FILES, ZIP_SIGNATURE } from './fileConversion.ts';
import { faultsOf, type FileFault } from './fileFaults.ts';
import { LanguageField } from './LanguageField.tsx';
import { Created, openMap, type Opened } from './PmapCreated.tsx';
import { PROJECT_CODE, headerOf, holdsSeveralFiles, sentContent } from './pmapText.ts';
import { useCodeTyping } from './useCodeTyping.ts';
import { documentOf, encodingOffered, languageView, offeredLanguages, useOpenSource, withLanguage } from './useOpenSource.ts';
import { usePmapCode } from './usePmapCode.ts';
import { useSending } from './useSending.ts';

/**
 * The text of the dialog and the file kept while it is not edited by hand (plan III.C, C1 and C2): a table becomes a .pmap
 * before anything is sent (plan 3.1, L5), in the encoding and the language of the lists; a refused table empties the text
 * and names its file, so that « Ouvrir » never sends a file opened before; a file chosen empties it at once, while it is read
 * (r1). Each text is given to `follow` with its refusal.
 */
function usePmapText(given: string | undefined, raciLetters: string | undefined, follow: (text: string, refusal: string | null, file: boolean) => void) {
  const [content, setContent] = useState(given ?? '');
  const [fileName, setFileName] = useState<string | null>(null);
  const [packaged, setPackaged] = useState<File | null>(null);
  // The language the dialog wrote in the text, which may change, unlike a language the file declares.
  const [written, setWritten] = useState<string | null>(null);
  // The text and that language set at once, which a change of language reads before the next render (r1).
  const latest = useRef<{ text: string; written: string | null }>({ text: given ?? '', written: null });
  const shown = (text: string, file: string | null, ours: string | null, refusal: string | null = null) => {
    latest.current = { text, written: ours };
    setContent(text);
    setFileName(file);
    setWritten(ours);
    follow(text, refusal, file !== null);
  };
  // A package chosen or dropped here is not shown as text: its own import takes it (AR-154).
  const source = useOpenSource({ raciLetters }, (read) => {
    if (read.kept === null && read.text.startsWith(ZIP_SIGNATURE)) setPackaged(read.file);
    else shown(read.text, read.file.name, read.text === '' ? null : read.kept?.language ?? null, read.refusal);
  });
  const document = useMemo(() => documentOf(content), [content]);
  return {
    content, fileName, packaged, source, language: languageView(source.kept, document, written),
    read: (file: File) => {
      shown('', file.name, null);
      source.read(file);
    },
    edit: (text: string) => {
      source.forget();
      shown(text, null, latest.current.written);
    },
    // Once the file is forgotten, a language chosen is written alone in the text.
    chooseLanguage: (language: string) => {
      const text = source.chooseLanguage(language) ? null : withLanguage(latest.current.text, language);
      if (text !== null) shown(text, null, language);
    },
  };
}

/** The state of the dialog: the text and its file, the code and name proposed or typed, the refusal, the result, the package chosen instead of a .pmap. */
function usePmapForm(given: string | undefined, originMapId: string | undefined, raciLetters: string | undefined) {
  const { t } = useTranslation();
  const [name, setName] = useState(() => (given === undefined ? '' : headerOf(given).name));
  const { code, proposed, read, type: typeCode } = usePmapCode(given, name);
  // The code and the name follow the content until the person changes them (B-1.6-09).
  const [nameTyped, setNameTyped] = useState(false);
  const [error, setError] = useState<{ message: string; faults: FileFault[] } | null>(null);
  const { sending, send } = useSending();
  const [opened, setOpened] = useState<Opened | null>(null);
  // A collection whose envelope the host refused, back in the text to correct: read again by « Ouvrir », not at each key typed.
  const [held, setHeld] = useState(false);
  const text = usePmapText(given, raciLetters, (content, refusal, file) => {
    setError(refusal === null ? null : { message: refusal, faults: [] });
    if (file) setHeld(false);
    const header = headerOf(content);
    read(header);
    if (!nameTyped) setName(header.name);
  });
  const { content } = text;

  const readFile = (file: File | undefined) => {
    if (file === undefined) return;
    // Beyond what the host reads, a file is said too large before it is read whole in the page.
    if (file.size > OPENED_BYTES_MAX) setError({ message: t('files.open_too_large', { max: OPENED_BYTES_MAX / (1024 * 1024) }), faults: [] });
    else text.read(file);
  };

  const submit = async () => {
    setError(null);
    await send(() => api.post('/api/projects/import-pmap', { body: { content: sentContent(content), code, name: name.trim(), ...(originMapId === undefined ? {} : { origin_map_id: originMapId }) } }), (result) => {
      if (result.uncertainties.length > 0 || result.remote_locations > 0) setOpened(result);
      else openMap(result);
    }, (failure) => {
      setError({ message: messageOf(failure), faults: faultsOf(failure) });
    });
  };

  const typeName = (value: string) => {
    setName(value);
    setNameTyped(true);
  };
  const back = (refusal: Refusal) => { setHeld(true); setError({ message: refusal.message, faults: [...refusal.faults] }); };
  const collection = useMemo(() => isCollection(content), [content]);
  // Of several files pasted the first alone would be sent: none is, and the dialog says to paste one.
  const several = useMemo(() => holdsSeveralFiles(content), [content]);
  const ready = !sending && !several && content.trim() !== '' && (collection || (PROJECT_CODE.test(code) && name.trim() !== ''));
  const confirm = () => {
    if (collection) setHeld(false);
    else void submit();
  };
  return { ...text, code, proposed, name, error: several ? { message: t('capture.fault.multiple_files'), faults: [] } : error, opened, collection, held, sending, ready, readFile, confirm, back, typeCode, typeName };
}

/**
 * The dialog, empty, or filled with the text of a proposal of the assistant (spec 3.0 section 3.2): its code and name to
 * confirm; a proposal made on a map names it, whose steps carry their sheets and translations into the project (ADR 082).
 * Opened from a map, it knows the letters of RACI of the installation, which a table may give (`ACI` otherwise). While the
 * file is sent, nothing in the dialog changes and it is not left: a file chosen or dropped then would not be the project
 * made, and a dialog closed then would let the map open unasked.
 */
export function OpenPmapDialog({ onClose, onCreated, content: given, originMapId, raciLetters }: { onClose: () => void; onCreated?: () => void; content?: string; originMapId?: string; raciLetters?: string }) {
  const { t } = useTranslation();
  const { content, fileName, code, proposed, name, error, opened, packaged, collection, held, sending, ready, source, language, edit, chooseLanguage, readFile, confirm, back, typeCode, typeName } = usePmapForm(given, originMapId, raciLetters);
  const chooser = useRef<HTMLInputElement>(null);
  const [capture, setCapture] = useState(false);
  const typing = useCodeTyping(code, typeCode);
  const drop = (event: DragEvent<HTMLTextAreaElement>) => {
    event.preventDefault();
    if (!sending) readFile(event.dataTransfer.files[0]);
  };
  // A sending under way is not left, by the button, the cross or Escape: its end is told here.
  const close = () => {
    if (!sending) onClose();
  };

  if (opened !== null) return <Created opened={opened} />;
  // The photo of a whiteboard has its own dialog: the prompt to copy, the answer read before anything is sent (task 13.30).
  if (capture) return <CaptureDialog onClose={onClose} />;
  // A package chosen or dropped here is not shown as text: its own import takes it, with its check (AR-154).
  if (packaged !== null) return <ImportPackageDialog chosen={packaged} onClose={onClose} />;
  // A collection chosen, dropped or pasted lists its processes, one project to each (ADR 114); a refused envelope comes back here.
  if (collection && !held) return <CollectionDialog content={content} onClose={onClose} onCreated={onCreated} onBack={back} />;
  const footer = (
    <>
      <Button testId="open-pmap-cancel" variant="secondary" disabled={sending} onClick={close}>{t('app.cancel')}</Button>
      <Button testId="open-pmap-confirm" variant="primary" disabled={!ready} onClick={confirm}>{t('files.open_button')}</Button>
    </>
  );
  return (
    <Dialog title={t('files.open_title')} testId="open-pmap" onClose={close} footer={footer} wide>
      <p className="muted">{t('files.open_help')}</p>
      <div className="file-choice">
        <Button testId="open-pmap-choose" icon={FileText} variant="secondary" disabled={sending} onClick={() => chooser.current?.click()}>{t('files.choose')}</Button>
        <input ref={chooser} type="file" accept={OPENED_FILES} hidden disabled={sending} aria-label={t('files.choose')} data-testid="open-pmap-file"
          onChange={(event) => {
            // Emptied once read: the same file chosen again, corrected, is read again.
            const input = event.target;
            readFile(input.files?.[0]);
            input.value = '';
          }} />
        {fileName !== null && <span className="file-name">{fileName}</span>}
        {given === undefined && <Button testId="open-pmap-capture" icon={Camera} variant="secondary" disabled={sending} onClick={() => { setCapture(true); }}>{t('capture.entry')}</Button>}
      </div>
      <Field label={t('files.or_paste')} testId="open-pmap-content">
        {(control) => <textarea {...control} className="field-control file-content" rows={10} spellCheck={false} value={content} placeholder={t('files.area')} disabled={sending}
          onChange={(event) => { edit(event.target.value); }} onDragOver={(event) => { event.preventDefault(); }} onDrop={drop} />}
      </Field>
      {(encodingOffered(source.kept) || (!collection && language !== null)) && (
        <div className="form-row">
          <EncodingField kept={source.kept} testId="open-pmap-encoding" disabled={sending} onChoose={source.chooseEncoding} />
          {!collection && <LanguageField view={language} offered={offeredLanguages(source.configured)} testId="open-pmap-language" disabled={sending} onChoose={chooseLanguage} />}
        </div>
      )}
      {!collection && (
        <div className="form-row">
          <Field label={t('project.code')} testId="open-pmap-code" hint={typing.line ?? (proposed ? t('project.code_proposed') : t('project.code_help'))}>
            {(control) => <input {...control} {...typing.input} disabled={sending} />}
          </Field>
          <Field label={t('files.name')} testId="open-pmap-name">
            {(control) => <input {...control} value={name} maxLength={200} disabled={sending} onChange={(event) => { typeName(event.target.value); }} />}
          </Field>
        </div>
      )}
      {error !== null && (
        <div className="message-error" role="alert" data-testid="open-pmap-error">
          <p>{error.message}</p>
          {error.faults.length > 0 && (
            <ul className="file-faults">{error.faults.map((fault, index) => <li key={index}>{fault.path !== '' && <code>{fault.path}</code>} {fault.message}</li>)}</ul>
          )}
        </div>
      )}
    </Dialog>
  );
}
