// NoteDialog.tsx
// A workshop note read whole next to its card, its text edited there, or a new one written (3.6, lot 13, task 13.26): a refusal keeps the form open over what was typed; the commands of the note are those of its menu.

import { useId, useState, type KeyboardEvent, type SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { Schema } from '../../../api/client.ts';
import { menuItemsOf } from '../../../shared/commands/commands.ts';
import { facts } from '../../../shared/i18n/assembly.ts';
import { formatDate } from '../../../shared/i18n/formatDate.ts';
import { useUnsavedForm } from '../../../shared/state/useUnsavedForm.ts';
import { Button } from '../../../shared/ui/Button.tsx';
import { Dialog } from '../../../shared/ui/Dialog.tsx';
import type { Point } from '../model/geometry/grid.ts';
import { anchorName } from '../model/noteTexts.ts';
import { anchorOf, NOTE_MAX, notesOf, type MapNote, type NoteAnchor } from '../model/notes.ts';
import { createNote, editNote } from '../state/actions/notes.ts';
import { contextOf } from '../state/commands/context.ts';
import { MAP_COMMANDS, NOTE_MENU } from '../state/commands/mapCommands.ts';
import { runMapCommand, useEditor, useMapLanguage } from '../state/EditorContext.tsx';
import { NoteText } from './NoteText.tsx';
import { ReviewBadge } from './ReviewBadge.tsx';

type MapView = Schema<'MapView'>;

interface NoteFormProps {
  readonly title: string;
  readonly subject: string;
  readonly initial: string;
  /** The text the host holds now, shown when it changed under the form (a refusal for a version overtaken). */
  readonly saved: string;
  readonly at?: Point | undefined;
  /** Sends the text; gives the words of its refusal, null once it is written. */
  readonly send: (text: string) => Promise<string | null>;
  readonly onClose: () => void;
}

/** The text of a note typed: Ctrl+Enter writes it, the count says what is left, and the host alone refuses. */
function NoteForm({ title, subject, initial, saved, at, send, onClose }: NoteFormProps) {
  const { t, i18n } = useTranslation();
  const formId = useId();
  const [text, setText] = useState(initial);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  useUnsavedForm(text !== initial);
  const empty = text.trim() === '';
  const write = async () => {
    if (empty || sending) return;
    setSending(true);
    setRefusal(null);
    const refused = await send(text);
    setSending(false);
    if (refused === null) onClose();
    else setRefusal(refused);
  };
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    void write();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)) return;
    event.preventDefault();
    void write();
  };
  const footer = (
    <>
      <Button testId="note-form-cancel" variant="secondary" onClick={onClose}>{t('app.cancel')}</Button>
      <Button testId="note-form-save" variant="primary" type="submit" form={formId} disabled={empty || sending}>{t('notes.save')}</Button>
    </>
  );
  const number = new Intl.NumberFormat(i18n.language);
  return (
    <Dialog title={title} testId="note-form" onClose={onClose} footer={footer} at={at}>
      <form id={formId} className="note-form" onSubmit={submit}>
        <p className="muted"><bdi>{subject}</bdi></p>
        {refusal !== null && <p className="field-error" role="alert" data-testid="note-form-refusal">{refusal}</p>}
        {refusal !== null && saved !== initial && (
          <div className="note-saved" data-testid="note-form-saved">
            <span className="field-label">{t('notes.saved_meanwhile')}</span>
            <p dir="auto">{saved}</p>
          </div>
        )}
        <textarea className="field-control" rows={5} dir="auto" value={text} aria-label={t('notes.text')} aria-describedby={`${formId}-count`} aria-invalid={text.length > NOTE_MAX}
          title={t('notes.save_keys')} data-autofocus data-testid="note-form-text" onChange={(event) => { setText(event.target.value); }} onKeyDown={onKeyDown} />
        <span id={`${formId}-count`} className={text.length > NOTE_MAX ? 'field-error' : 'field-hint'} data-testid="note-form-count">
          {t('notes.length', { count: text.length, shown: number.format(text.length), max: number.format(NOTE_MAX) })}
        </span>
      </form>
    </Dialog>
  );
}

/** The commands of the note, those of its menu, one button each. */
function NoteActions({ note, at }: { readonly note: MapNote; readonly at: Point | undefined }) {
  const { t } = useTranslation();
  const editor = useEditor();
  const target = { kind: 'note', noteId: note.id, ...(at === undefined ? {} : { at }) } as const;
  const context = contextOf(editor, target);
  const items = context === null ? [] : menuItemsOf(MAP_COMMANDS, NOTE_MENU, context);
  if (items.length === 0) return null;
  return (
    <div className="note-actions" role="group" aria-label={t('menu.note')}>
      {items.map((item) => (
        <Button key={item.id} testId={`note-dialog-${item.id}`} icon={item.icon} disabled={item.disabled} variant={item.danger === true ? 'danger' : 'secondary'} title={item.title === undefined ? undefined : t(item.title)}
          onClick={() => { runMapCommand(editor, item.id, target); }}>
          {t(item.label, item.labelValues)}
        </Button>
      ))}
    </div>
  );
}

interface NoteDialogProps {
  readonly map: MapView;
  readonly noteId: string;
  readonly editing: boolean;
  readonly at?: Point | undefined;
  readonly onClose: () => void;
}

/** A note read whole, with what its reader may do of it; edited, its text stays in the form even when the note goes meanwhile. */
export function NoteDialog({ map, noteId, editing, at, onClose }: NoteDialogProps) {
  const { t, i18n } = useTranslation();
  const editor = useEditor();
  const language = useMapLanguage();
  const now = notesOf(map).find((candidate) => candidate.id === noteId);
  const [held, setHeld] = useState(now);
  if (now !== undefined && now !== held) setHeld(now);
  const [initial] = useState(now?.text ?? '');
  // Read, a note gone closes its dialog; edited, what was typed stays, and the refusal says why it is not written.
  const note = now ?? (editing ? held : undefined);
  if (note === undefined) return null;
  const subject = anchorName(map, anchorOf(note), language, t);
  if (editing)
    return (
      <NoteForm title={t('notes.edit_title')} subject={subject} initial={initial} saved={note.text} at={at} onClose={onClose}
        send={(text) => (text === initial ? Promise.resolve(null) : editNote(editor, noteId, text))} />
    );
  return (
    <Dialog title={t('notes.title')} testId="note" onClose={onClose} at={at} onPressOutside={onClose}>
      <p className="muted"><bdi>{facts([subject, formatDate(note.created_at, i18n.language)], t)}</bdi></p>
      <p className="note-body" data-testid="note-body"><NoteText note={note} className="note-body-text" />{note.needs_review && <ReviewBadge testId="note-body-review" />}</p>
      <NoteActions note={note} at={at} />
    </Dialog>
  );
}

/** A new note on an object of the map, written then hung at its usual place. */
export function NewNoteDialog({ map, anchor, at, onClose }: { readonly map: MapView; readonly anchor: NoteAnchor; readonly at?: Point | undefined; readonly onClose: () => void }) {
  const { t } = useTranslation();
  const editor = useEditor();
  const language = useMapLanguage();
  return <NoteForm title={t('notes.new_title')} subject={anchorName(map, anchor, language, t)} initial="" saved="" at={at} onClose={onClose} send={(text) => createNote(editor, anchor, text)} />;
}
