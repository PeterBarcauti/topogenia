// SheetNotesReply.tsx
// The sheet of a step proposed from its notes, to review before it is applied (3.6, lot 6 bis, ADR 143 and 144): the step aimed at its head, its sections below (SheetNotesSections), the notes that stay and the box that removes them, what keeps « Appliquer à la fiche » inactive said in words (a sheet changed since the copy or since its reading, a typing of the sheet lost or not saved), a validated sheet that goes back to draft; applied by the route of the sheet with the version of the reply, the turn applied kept with the thread.

import { useState } from 'react';
import { Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useStore } from 'zustand';
import type { Schema } from '../../../api/client.ts';
import { Icon } from '../../../shared/ui/Icon.tsx';
import type { SheetNotesOutcome } from '../../map/state/actions/sheetNotesApply.ts';
import { createSheetMarks } from '../../map/state/sheetMarks.ts';
import type { AssistantReply } from './assistantStore.ts';
import { SheetNotesSections } from './SheetNotesSections.tsx';
import { changesNothing, outOfOrder, proposedSections, reviewOf, savedBody, type NotesReview } from './sheetNotesDraft.ts';
import type { ThreadContext } from './threadContext.ts';

type SheetNotes = Schema<'AssistantSheetNotesView'>;

/** The marks read by a card shown without a map, where none is ever set. */
const NO_MARKS = createSheetMarks();

/** The texts that say why « Appliquer à la fiche » does not apply, or warn before it: each its line, read as it comes. */
function Notices({ notes, outcome, lost, applied }: { notes: SheetNotes; outcome: SheetNotesOutcome | null; lost: boolean; applied: boolean }) {
  const { t } = useTranslation();
  return (
    <>
      {/* Only a validated sheet is said validated; one to review goes back to draft as well, with no warning. */}
      {!applied && notes.status === 'validated' && (
        <p className="field-hint field-hint--warning" data-testid="assistant-notes-back-to-draft">{t('assistant.notes.back_to_draft')}</p>
      )}
      {notes.changed_since_copy && <p className="field-error" role="alert" data-testid="assistant-notes-changed-since-copy">{t('assistant.notes.changed_since_copy')}</p>}
      {lost && !applied && <p className="field-error" role="alert" data-testid="assistant-notes-lost">{t('assistant.panel.failures.sheet_lost')}</p>}
      {outcome === 'changed' && <p className="field-error" role="alert" data-testid="assistant-notes-changed">{t('assistant.notes.changed')}</p>}
    </>
  );
}

/** The notes that stay, read with the sheet once it is validated; the box that removes them in the same save, and what it loses. */
function NotesStay({ review, onChange, disabled }: { review: NotesReview; onChange: (review: NotesReview) => void; disabled: boolean }) {
  const { t } = useTranslation();
  return (
    <>
      <p className="field-hint" data-testid="assistant-notes-stay">{t('assistant.notes.notes_stay')}</p>
      <label className="check">
        <input type="checkbox" checked={review.removeNotes} disabled={disabled} data-testid="assistant-notes-remove"
          onChange={(event) => { onChange({ ...review, removeNotes: event.target.checked }); }} />
        <span>{t('assistant.notes.remove_notes')}</span>
      </label>
      {review.removeNotes && <p className="field-hint field-hint--warning" data-testid="assistant-notes-remove-warning">{t('assistant.notes.remove_warning')}</p>}
    </>
  );
}

function Review({ notes, context, turnId }: { notes: SheetNotes; context: ThreadContext; turnId: number }) {
  const { t } = useTranslation();
  const [review, setReview] = useState<NotesReview>(() => reviewOf(notes));
  const [outcome, setOutcome] = useState<SheetNotesOutcome | null>(null);
  const [applying, setApplying] = useState(false);
  // Applied before the panel was closed: the card shown again says so, and offers nothing more (as the comments saved).
  const applied = useStore(context.store, (state) => state.outcomes[turnId] === 'applied');
  const marked = useStore(context.sheetNotes?.marks ?? NO_MARKS, (state) => state.steps.includes(notes.step_id));
  const actions = context.sheetNotes;
  const nothing = proposedSections(notes).length === 0;
  const lost = marked || outcome === 'lost';
  const frozen = applied || applying;
  const inactive = frozen || nothing || notes.changed_since_copy || lost || outcome === 'changed' || changesNothing(notes, review) || outOfOrder(notes, review);
  const apply = async () => {
    if (actions === undefined) return;
    setApplying(true);
    const done = await actions.apply({ stepId: notes.step_id, version: notes.version, body: savedBody(notes, review) });
    setApplying(false);
    setOutcome(done);
    if (done === 'applied') context.store.getState().settle(turnId, 'applied');
  };
  return (
    <div className="notes-review" data-testid="assistant-sheet-notes">
      <p className="notes-step" data-testid="assistant-notes-step">{t('assistant.notes.step', { code: notes.step_code, label: notes.step_label })}</p>
      {nothing
        ? <p className="field-hint" data-testid="assistant-notes-nothing">{t('assistant.notes.nothing')}</p>
        : <p className="field-hint">{t('assistant.notes.intro')}</p>}
      <SheetNotesSections notes={notes} review={review} onChange={setReview} disabled={frozen} />
      {!nothing && <NotesStay review={review} onChange={setReview} disabled={frozen} />}
      <Notices notes={notes} outcome={outcome} lost={lost} applied={applied} />
      {actions !== undefined && (
        <div className="reply-actions">
          {applied
            ? <p className="field-hint" role="status" data-testid="assistant-notes-applied">{t('assistant.notes.applied')}</p>
            : (
              <button type="button" className="reply-action is-primary" data-testid="assistant-notes-apply" disabled={inactive} onClick={() => void apply()}>
                <Icon icon={Check} size={14} />{t('assistant.notes.apply')}
              </button>
            )}
        </div>
      )}
      {outcome === 'unsaved' && <p className="field-error" role="alert" data-testid="assistant-notes-unsaved">{t('assistant.panel.failures.sheet_unsaved')}</p>}
    </div>
  );
}

export function SheetNotesReply({ reply, context, turnId }: { reply: AssistantReply; context: ThreadContext; turnId: number }) {
  const notes = reply.sheet_notes ?? null;
  return notes === null ? null : <Review notes={notes} context={context} turnId={turnId} />;
}
