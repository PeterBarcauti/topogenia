// NoteQuestions.tsx
// The questions about a workshop note (3.6, lot 13, task 13.26): its deletion always confirmed, saying whether Ctrl+Z brings it back, and the object it hangs on, chosen in a list, the way without a mouse.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Schema } from '../../../api/client.ts';
import { Button } from '../../../shared/ui/Button.tsx';
import { Confirm } from '../../../shared/ui/Confirm.tsx';
import { Dialog } from '../../../shared/ui/Dialog.tsx';
import { Field } from '../../../shared/ui/Field.tsx';
import { anchorName } from '../model/noteTexts.ts';
import { anchorOf, notesOf, type NoteAnchor } from '../model/notes.ts';
import { reanchorNote, removeNote } from '../state/actions/notes.ts';
import { useEditor, useMapLanguage } from '../state/EditorContext.tsx';
import { NoteText } from './NoteText.tsx';

interface QuestionProps {
  readonly map: Schema<'MapView'>;
  readonly noteId: string;
  readonly onClose: () => void;
}

/** A write asked by a dialog that closes once it is done, and says its refusal otherwise. */
function useAnswer(onClose: () => void) {
  const [refusal, setRefusal] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const answer = async (write: () => Promise<string | null>) => {
    setSending(true);
    setRefusal(null);
    const refused = await write();
    setSending(false);
    if (refused === null) onClose();
    else setRefusal(refused);
  };
  return { refusal, sending, answer };
}

/** The deletion of a note: Ctrl+Z brings back the one a facilitator deletes, nothing the one a contributor deletes (cadrage 2.7). */
export function NoteDeleteDialog({ map, noteId, onClose }: QuestionProps) {
  const { t } = useTranslation();
  const editor = useEditor();
  const { refusal, sending, answer } = useAnswer(onClose);
  const note = notesOf(map).find((candidate) => candidate.id === noteId);
  if (note === undefined && refusal === null) return null;
  return (
    <Confirm title={t('notes.delete_title')} testId="note-delete" danger confirmLabel={t('notes.delete')} ready={!sending && note !== undefined} onCancel={onClose}
      onConfirm={() => void answer(() => removeNote(editor, noteId))}>
      {note !== undefined && <p className="note-body"><NoteText note={note} className="note-card-text" /></p>}
      <p className="dialog-note" data-testid="note-delete-effect">{t(map.rights.structure ? 'deletion.undoable' : 'notes.delete_final')}</p>
      {refusal !== null && <p className="message-error" role="alert">{refusal}</p>}
    </Confirm>
  );
}

const valueOf = ({ kind, id }: NoteAnchor): string => `${kind}:${id}`;

/** « Hang on… »: the whole map, a step or a flow, the one of now chosen at first. */
export function NoteReanchorDialog({ map, noteId, onClose }: QuestionProps) {
  const { t } = useTranslation();
  const editor = useEditor();
  const language = useMapLanguage();
  const { refusal, sending, answer } = useAnswer(onClose);
  const note = notesOf(map).find((candidate) => candidate.id === noteId);
  const now = note === undefined ? '' : valueOf(anchorOf(note));
  const [chosen, setChosen] = useState(now);
  if (note === undefined && refusal === null) return null;
  const whole: NoteAnchor = { kind: 'map', id: map.id };
  const steps = map.steps.map((step): NoteAnchor => ({ kind: 'step', id: step.id }));
  const flows = map.flows.map((flow): NoteAnchor => ({ kind: 'flow', id: flow.id }));
  const aimed = [whole, ...steps, ...flows].find((anchor) => valueOf(anchor) === chosen);
  const option = (anchor: NoteAnchor) => <option key={valueOf(anchor)} value={valueOf(anchor)}>{anchorName(map, anchor, language, t)}</option>;
  const footer = (
    <>
      <Button testId="note-reanchor-cancel" variant="secondary" onClick={onClose}>{t('app.cancel')}</Button>
      <Button testId="note-reanchor-confirm" variant="primary" disabled={sending || aimed === undefined || chosen === now}
        onClick={() => { if (aimed !== undefined) void answer(() => reanchorNote(editor, noteId, aimed)); }}>{t('notes.reanchor_confirm')}</Button>
    </>
  );
  return (
    <Dialog title={t('notes.reanchor_title')} testId="note-reanchor" onClose={onClose} footer={footer}>
      <Field label={t('notes.reanchor_to')} testId="note-reanchor-to" {...(refusal === null ? {} : { error: refusal })}>
        {(control) => (
          <select {...control} value={chosen} onChange={(event) => { setChosen(event.target.value); }}>
            {option(whole)}
            <optgroup label={t('notes.steps')}>{steps.map(option)}</optgroup>
            {flows.length > 0 && <optgroup label={t('notes.flows')}>{flows.map(option)}</optgroup>}
          </select>
        )}
      </Field>
    </Dialog>
  );
}
