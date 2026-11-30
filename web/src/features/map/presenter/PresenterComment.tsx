// PresenterComment.tsx
// The writing of the comment of presentation of the step or flow shown (ADR 099 revised, F-141, F-175, F-198), where the subtitles stand, in the language shown: the original in the language of origin of the step, a translation in another one, its original shown above, its characters counted under it out of 500 (UX-MOY-04); Entrée keeps it, Maj+Entrée goes to the next line, Échap closes it with its text kept (essai J6 of 3.2); an empty text gives the step its own sentences back; shows a visible saving indicator while on its way (F-141), cycles through sibling flows of a multi-branch passage (F-175), and offers an explicit revert button while the typed draft differs from the kept line (F-198).

import { ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react';
import { useEffect, useId, useRef, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useStore } from 'zustand';
import { titleIn } from '../../../shared/i18n/languageNames.ts';
import { useUnsavedForm } from '../../../shared/state/useUnsavedForm.ts';
import { Icon } from '../../../shared/ui/Icon.tsx';
import { useShortcutLabel } from '../../../shared/ui/useShortcutLabel.ts';
import type { MapEditor } from '../state/editor.ts';
import { closeComment, COMMENT_MAX, escapeComment, fieldOf, lineIn, moveWritten, usePresenterComments } from './comments.ts';
import { useEscapeHeld } from './escapeKey.ts';
import { ARROW } from './model/voice.ts';
import type { Presentation } from './usePresentation.ts';

/**
 * The cursor of the field: in it when it opens, back in it once the host has answered a text it refused, wherever the
 * gesture that sent the text had taken it (a step clicked, a button of the bar), and back in it each time it is
 * recalled: a gesture that left nothing (a refusal just said, a conflict said again) had taken it too. Not while the
 * keyboard walks the controls of the stage (`keyed`): the button a key pressed keeps the focus, for the same key
 * pressed again to be the same gesture, which gives the text up; brought back in the field, that key would send the
 * text, over the text of another after a conflict.
 */
function useFieldCursor(sending: boolean, recalled: number, keyed: boolean) {
  const field = useRef<HTMLTextAreaElement>(null);
  const walked = useRef(false);
  const opened = useRef(false);
  const sent = useRef(false);
  useEffect(() => {
    walked.current = keyed;
  }, [keyed]);
  useEffect(() => {
    if (!opened.current || !walked.current) field.current?.focus();
    opened.current = true;
  }, [recalled]);
  useEffect(() => {
    if (sent.current && !sending && !walked.current) field.current?.focus();
    sent.current = sending;
  }, [sending]);
  return field;
}

/** Sibling flows lit together on the current passage, when commenting one of several (F-175). */
function siblingFlowsOf(presentation: Presentation, scene: number, flowId: string): readonly string[] {
  const shown = presentation.scenes[scene];
  if (shown?.kind !== 'passage') return [];
  const flows = presentation.tour.stops[shown.stop]?.next?.flows ?? [];
  return flows.length > 1 && flows.includes(flowId) ? flows : [];
}

function CommentHead({
  id,
  name,
  siblingsCount,
  siblingIndex,
  dirty,
  sending,
  onSwitchSibling,
  onRevert,
}: {
  id: string;
  name: string;
  siblingsCount: number;
  siblingIndex: number;
  dirty: boolean;
  sending: boolean;
  onSwitchSibling: (delta: -1 | 1) => void;
  onRevert: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="presenter-comment-head">
      <label className="presenter-comment-label" htmlFor={id}>{t('presenter.comment.label', { step: name })}</label>
      <div className="presenter-comment-tools">
        {siblingsCount > 1 && (
          <div className="presenter-comment-flows" role="group" aria-label={t('presenter.comment.flows', { current: siblingIndex + 1, total: siblingsCount })}>
            <button type="button" className="presenter-comment-action" title={t('presenter.comment.previous_flow')}
              aria-label={t('presenter.comment.previous_flow')} disabled={sending} data-testid="presenter-comment-previous-flow"
              onClick={() => { onSwitchSibling(-1); }}>
              <Icon icon={ChevronLeft} size={14} />
            </button>
            <span className="presenter-comment-flow-index" data-testid="presenter-comment-flow-index">{`${String(siblingIndex + 1)} / ${String(siblingsCount)}`}</span>
            <button type="button" className="presenter-comment-action" title={t('presenter.comment.next_flow')}
              aria-label={t('presenter.comment.next_flow')} disabled={sending} data-testid="presenter-comment-next-flow"
              onClick={() => { onSwitchSibling(1); }}>
              <Icon icon={ChevronRight} size={14} />
            </button>
          </div>
        )}
        {dirty && !sending && (
          <button type="button" className="presenter-comment-action" title={t('presenter.comment.revert')}
            aria-label={t('presenter.comment.revert')} data-testid="presenter-comment-revert" onClick={onRevert}>
            <Icon icon={RotateCcw} size={13} />
            <span>{t('presenter.comment.revert')}</span>
          </button>
        )}
        {sending && (
          <span className="presenter-comment-busy" role="status" data-testid="presenter-comment-busy">
            {t('presenter.comment.saving')}
          </span>
        )}
      </div>
    </div>
  );
}

/**
 * The field of the comment of one step, its text the line kept in the language shown. In the language of origin of the
 * step it writes the original; in another one, a translation, the original shown above it. Its text is kept by the
 * presentation, not by the field: every way out of the field keeps it first (`afterWritten`). A text left as it was is
 * not sent (R2-01); a text typed is sent with the version of the line the field showed (R2-08).
 */
function CommentField({ editor, presentation, stepId, keyed }: { editor: MapEditor; presentation: Presentation; stepId: string; keyed: boolean }) {
  const { t, i18n } = useTranslation();
  const shortcut = useShortcutLabel();
  const id = useId();
  const scene = useStore(editor.presenter, (state) => state.player.scene);
  const kept = useStore(editor.presenter, (state) => state.comments[presentation.map.id]?.[stepId]);
  const typed = useStore(editor.presenter, (state) => state.typed);
  const sending = useStore(editor.presenter, (state) => state.sending);
  const recalled = useStore(editor.presenter, (state) => state.recalled);
  const field = useFieldCursor(sending, recalled, keyed);
  // A flow is named by its two steps, and its original is in the language of origin of the step it leaves (lot J10).
  const flow = presentation.map.flows.find((candidate) => candidate.id === stepId);
  const figureOf = (targetId: string) => presentation.layout.steps.find((shown) => shown.step.id === targetId);
  const figure = figureOf(flow?.source_step_id ?? stepId);
  // A step without a label, as most gateways are, is named by its code (independent review of the lot J10).
  const named = (shown: typeof figure): string => (shown === undefined ? '' : shown.label !== '' ? shown.label : shown.step.code);
  const name = flow === undefined ? named(figure) : `${named(figure)} ${ARROW} ${named(figureOf(flow.target_step_id))}`;
  const origin = figure?.step.source_language ?? presentation.map.languages.origin;
  const original = presentation.language === origin ? undefined : lineIn(kept, origin);
  const { text, over } = fieldOf(kept, presentation.language, typed);
  const dirty = typed !== null && text !== over.text;
  const siblings = flow === undefined ? [] : siblingFlowsOf(presentation, scene, stepId);
  const siblingIndex = siblings.indexOf(stepId);
  // A text typed and not sent is a form not validated, for « Quit » (R12); back as the line shown, sent or given up, it is none.
  useUnsavedForm(dirty);
  // Read again as the field opens: a line removed then written again by another has the version of the one read at the start, and another text (R1-02).
  usePresenterComments(editor, presentation.map.id, presentation.beforeAfter?.active === true);
  useEscapeHeld();

  const switchSibling = (delta: -1 | 1) => {
    const nextId = siblings[(siblingIndex + delta + siblings.length) % siblings.length];
    if (siblings.length < 2 || siblingIndex < 0 || nextId === undefined) return;
    moveWritten(editor, presentation, () => { editor.presenter.getState().point(nextId); }, nextId);
  };
  const revert = () => {
    editor.presenter.getState().say(null);
    editor.presenter.getState().type({ text: over.text, over, refused: false, conflict: null, refusalAlert: null });
    field.current?.focus();
  };
  const keyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // A key of a text being composed (an input method) is the one of its composition: Échap there leaves the composition, not the field.
    if (event.nativeEvent.isComposing) return;
    if (event.altKey && siblings.length > 1 && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      event.preventDefault();
      if (!event.repeat) switchSibling(event.key === 'ArrowLeft' ? -1 : 1);
    } else if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      // A key held acts once: its repeats would send again a text just refused, and write over the line read again after a conflict.
      if (!event.repeat) closeComment(editor, presentation, false);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      // A key held acts once.
      if (!event.repeat) escapeComment(editor, presentation);
    }
  };

  return (
    <div className="presenter-comment" data-testid="presenter-comment-editor">
      <CommentHead id={id} name={name} siblingsCount={siblings.length} siblingIndex={siblingIndex}
        dirty={dirty} sending={sending} onSwitchSibling={switchSibling} onRevert={revert} />
      {original !== undefined && (
        <p className="presenter-comment-original" data-testid="presenter-comment-original">
          <span>{t('presenter.comment.original', { language: titleIn(origin, i18n.language) })}</span>
          <span className="presenter-comment-original-text" lang={origin}>{original.text}</span>
        </p>
      )}
      <textarea id={id} ref={field} className="presenter-comment-field" value={text} maxLength={COMMENT_MAX} rows={3} lang={presentation.language}
        placeholder={t('presenter.comment.placeholder')} readOnly={sending} aria-busy={sending} data-testid="presenter-comment-field"
        onChange={(event) => {
          editor.presenter.getState().type({ text: event.target.value, over, refused: false, conflict: typed?.conflict ?? null, refusalAlert: typed?.refusalAlert ?? null });
        }}
        onKeyDown={keyDown} />
      <p className="presenter-comment-hint" data-testid="presenter-comment-hint">
        <span data-testid="presenter-comment-language">{t('presenter.comment.language', { language: titleIn(presentation.language, i18n.language) })}</span>
        <span data-testid="presenter-comment-count">{t('presenter.comment.count', { n: text.length, max: COMMENT_MAX })}</span>
        <span>{t('presenter.comment.keys', { save: shortcut('Enter'), line: shortcut('Shift+Enter'), close: shortcut('Escape') })}</span>
      </p>
    </div>
  );
}

/** The writing of a comment while one is open, nothing else: a field of its own for each one opened, which takes the cursor. */
export function PresenterComment({ editor, presentation, keyed }: { editor: MapEditor; presentation: Presentation; keyed: boolean }) {
  const stepId = useStore(editor.presenter, (state) => state.writing);
  const opened = useStore(editor.presenter, (state) => state.fields);
  return stepId === null ? null : <CommentField key={`${String(opened)} ${stepId}`} editor={editor} presentation={presentation} stepId={stepId} keyed={keyed} />;
}
