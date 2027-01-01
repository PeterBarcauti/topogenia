// ProposalPreview.tsx
// A proposal of the assistant on the map open: its preview compared with the map (the changes listed, the steps touched marked on the map), « Appliquer » in one operation undone by Ctrl+Z (comments of presentation alone are outside it, and said so), « Préciser », « Écarter »; a proposal that changes the level of steps only opens as a new project; a translation shows its texts on the map and sums them up, each to read again beside its original (spec 3.0 sections 3.1-5 to 7, 3.4, ADR 079, ADR 082, ADR 083).

import { useEffect, useRef, useState } from 'react';
import { Check, Eye, FolderPlus, Languages, Layers, MessageSquarePlus, Undo2, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { Schema } from '../../../api/client.ts';
import { listed } from '../../../shared/i18n/assembly.ts';
import { messageOf } from '../../../shared/i18n/errorMessage.ts';
import { ownName } from '../../../shared/i18n/languageNames.ts';
import { Icon } from '../../../shared/ui/Icon.tsx';
import { COMMENT_KIND, FLOW_COMMENT_KIND, isCommentKind, isShownOnMap, type ThreadContext, type TranslatedComments } from './threadContext.ts';
import type { Translation } from './assistantStore.ts';

type Preview = Schema<'ProposalPreviewView'>;

/** What the card does with its proposal on the map: nothing yet, its preview shown, applied, or put aside. */
type State = { kind: 'idle' } | { kind: 'loading' } | { kind: 'preview'; preview: Preview } | Applied | { kind: 'dismissed' } | { kind: 'failed'; message: string };

/** Applied: how many comments of presentation it wrote when it wrote nothing else, null when Ctrl+Z undoes it. */
interface Applied { kind: 'applied'; comments: number | null }

/** The lines of a preview in their order; `kept` for a step that keeps its sheet in the place of the one proposed. */
const ACTIONS = ['added', 'changed', 'removed', 'kept'] as const;

/** The word of what becomes of an object: the one of the gap of two milestones for an object unchanged. */
const actionWord = (action: (typeof ACTIONS)[number]) => (action === 'kept' ? 'comparison.gap.unchanged' : `assistant.panel.change_actions.${action}`);

/** The mark of a comment of presentation in the review of a translation, by its kind: the comment of a step, the one of a flow. */
const COMMENT_MARKS: Readonly<Record<string, string>> = {
  [COMMENT_KIND]: 'assistant.panel.translation.comment_mark',
  [FLOW_COMMENT_KIND]: 'assistant.panel.translation.flow_comment_mark',
};

/**
 * The words of the fields said elsewhere already: the roles (« RACI » in every language), and what goes with a step or a
 * flow removed, its notes and its comment of presentation.
 */
const FIELD_WORDS: Readonly<Record<string, string>> = { raci: 'comparison.field.raci', note: 'assistant.panel.change_kinds.note', ...COMMENT_MARKS };

/** The images a step left out of a new project takes with it (3.7, lot A); none said by a host of before. */
const imagesLost = (loss: { readonly code: string; readonly attachments?: number }): number => loss.attachments ?? 0;

const fieldWord = (field: string) => FIELD_WORDS[field] ?? `assistant.panel.change_fields.${field}`;

/** The comments of presentation a preview says it writes. */
const writtenComments = (preview: Preview) => (preview.translations ?? []).filter((text) => !text.kept && isCommentKind(text.kind)).length;

interface ProposalOnMapProps {
  readonly pmap: string;
  readonly context: ThreadContext;
  readonly translation?: Translation | undefined;
  /** The comments of presentation the reply translated beside its `.pmap`, those of the steps and those of the flows (ADR 099 revised, lot J10). */
  readonly comments?: TranslatedComments | undefined;
  readonly turnId: number;
}

export function ProposalOnMap({ pmap, context, translation, comments, turnId }: ProposalOnMapProps) {
  const { t } = useTranslation();
  // Applied or put aside before the panel was closed: the card shown again says so (audit 5.5).
  const [state, setState] = useState<State>(() => {
    const { outcomes, commentsSaved } = context.store.getState();
    const kept = outcomes[turnId];
    if (kept === undefined) return { kind: 'idle' };
    return kept === 'applied' ? { kind: kept, comments: commentsSaved[turnId] ?? null } : { kind: kept };
  });
  const proposals = context.proposals;
  // A card that leaves with its preview shown (the panel closed, the conversation started again) takes it off the map.
  const leave = useRef<(() => void) | null>(null);
  useEffect(() => {
    leave.current = state.kind === 'preview' ? (proposals?.unmark ?? null) : null;
  });
  useEffect(() => () => {
    leave.current?.();
  }, []);
  if (proposals === undefined || state.kind === 'dismissed') return state.kind === 'dismissed' ? <p className="proposal-note">{t('assistant.panel.dismissed')}</p> : null;
  const preview = async () => {
    setState({ kind: 'loading' });
    try {
      setState({ kind: 'preview', preview: await proposals.preview(pmap, translation, comments) });
    } catch (failure) {
      setState({ kind: 'failed', message: messageOf(failure) });
    }
  };
  const apply = async (previewed: Preview) => {
    setState({ kind: 'loading' });
    const written = await proposals.apply(pmap, previewed.structure_version, translation, comments);
    if (written === null) {
      setState({ kind: 'idle' });
      return;
    }
    const alone = written === 'beside' ? writtenComments(previewed) : 0;
    if (alone > 0) context.store.getState().keepComments(turnId, alone);
    context.store.getState().settle(turnId, 'applied');
    setState({ kind: 'applied', comments: alone > 0 ? alone : null });
  };
  // Only the preview of this card leaves the map: the one of another card stays (audit 5.5).
  const close = () => {
    if (state.kind === 'preview') proposals.unmark();
    context.store.getState().settle(turnId, 'dismissed');
    setState({ kind: 'dismissed' });
  };
  return (
    <div className="proposal-on-map" data-testid="assistant-proposal-map">
      {state.kind === 'preview' && (translation !== undefined
        ? <TranslationReview preview={state.preview} language={translation.language} />
        : state.preview.mode === 'new_project'
          ? <NewProjectOnly preview={state.preview} pmap={pmap} context={context} />
          : <ChangeList preview={state.preview} />)}
      {state.kind === 'failed' && <p className="proposal-faults" role="alert">{state.message}</p>}
      {state.kind === 'applied' ? <AppliedNote comments={state.comments} /> : (
        <div className="reply-actions">
          {state.kind !== 'preview' && (
            <button type="button" className="reply-action is-primary" data-testid="assistant-preview" disabled={state.kind === 'loading'} onClick={() => void preview()}>
              <Icon icon={Eye} size={14} />{t('assistant.panel.preview')}
            </button>
          )}
          {state.kind === 'preview' && !state.preview.empty && state.preview.mode === 'in_place' && (translation === undefined || (state.preview.translations ?? []).length > 0) && (
            <button type="button" className="reply-action is-primary" data-testid="assistant-apply" onClick={() => void apply(state.preview)}>
              <Icon icon={Check} size={14} />{t('assistant.panel.apply')}
            </button>
          )}
          {/* A translation is asked again from the dialog of the translations, not refined in words. */}
          {translation === undefined && (
            <button type="button" className="reply-action" data-testid="assistant-refine" onClick={() => { context.store.getState().choose('modify', t('assistant.panel.refine_example')); }}>
              <Icon icon={MessageSquarePlus} size={14} />{t('assistant.panel.refine')}
            </button>
          )}
          <button type="button" className="reply-action" data-testid="assistant-dismiss" onClick={close}><Icon icon={X} size={14} />{t('assistant.panel.dismiss')}</button>
        </div>
      )}
    </div>
  );
}

/** What was applied: Ctrl+Z undoes it, or comments of presentation alone, which it does not touch. */
function AppliedNote({ comments }: { comments: number | null }) {
  const { t } = useTranslation();
  return comments === null
    ? <p className="proposal-applied" data-testid="assistant-applied"><Icon icon={Undo2} size={14} />{t('assistant.panel.applied')}</p>
    : <p className="proposal-applied" data-testid="assistant-applied"><Icon icon={Check} size={14} />{t('assistant.comments.done', { n: comments })}</p>;
}

/**
 * A proposal that brings steps up a level or moves them to another map (ADR 082): no operation of the map does it in
 * place, so it opens as a new project and the map of origin stays as it is (decision of the owner of the product). The
 * card says why, which steps of the map and its levels the new project would not hold, that the steps kept carry their
 * sheets and translations, and offers the opening; a facilitator who is no administrator downloads the file.
 */
function NewProjectOnly({ preview, pmap, context }: { preview: Preview; pmap: string; context: ThreadContext }) {
  const { t } = useTranslation();
  const codes = (kind: 'raised' | 'moved') => preview.reasons.filter((reason) => reason.startsWith(`${kind}:`)).map((reason) => reason.slice(kind.length + 1));
  const raised = codes('raised');
  const moved = codes('moved');
  return (
    <div className="proposal-new-project" data-testid="assistant-new-project">
      <p className="new-project-why"><Icon icon={Layers} size={14} />{t('assistant.panel.new_project.why')}</p>
      {raised.length > 0 && <p className="new-project-codes">{t('assistant.panel.new_project.raised', { codes: raised.join(', ') })}</p>}
      {moved.length > 0 && <p className="new-project-codes">{t('assistant.panel.new_project.moved', { codes: moved.join(', ') })}</p>}
      {preview.missing.length > 0 ? (
        <>
          <p className="new-project-codes">{t('assistant.panel.new_project.missing', { count: preview.missing.length })}</p>
          <ul className="proposal-changes" data-testid="assistant-new-project-missing">
            {preview.missing.map((loss) => (
              <li key={loss.code} className="change is-removed">
                <code>{loss.code}</code>
                <span className="change-text">{loss.label}</span>
                {loss.detailed && <span className="change-fields">{t(loss.has_sheet ? 'assistant.panel.new_project.detailed_sheet' : 'assistant.panel.new_project.detailed')}</span>}
                {imagesLost(loss) > 0 && <span className="change-fields" data-testid="assistant-new-project-images">{t('assistant.panel.new_project.images', { count: imagesLost(loss) })}</span>}
              </li>
            ))}
          </ul>
        </>
      ) : <p className="new-project-codes">{t('assistant.panel.new_project.complete')}</p>}
      <p className="proposal-note">{t('assistant.panel.new_project.carried')}</p>
      {context.createProject !== undefined ? (
        <button type="button" className="reply-action is-primary" data-testid="assistant-new-project-open" onClick={() => context.createProject?.(pmap)}>
          <Icon icon={FolderPlus} size={14} />{t('assistant.panel.open_new_project')}
        </button>
      ) : <p className="proposal-note">{t('assistant.panel.new_project.ask_admin')}</p>}
    </div>
  );
}

/**
 * A translation previewed (ADR 083): the map shows its texts in place; the card says how many texts it writes, how many
 * of the sheets, the notes and the project the map does not show (3.6), how many
 * comments of presentation with them (ADR 099 revised: they are said in a presentation, not shown on the map; those of
 * the steps and those of the flows are counted together) and how many translations typed by hand stay, and lists each
 * text beside its original, to read them again, the comment of a flow marked as such beside the codes of its two steps.
 */
function TranslationReview({ preview, language }: { preview: Preview; language: string }) {
  const { t } = useTranslation();
  const texts = preview.translations ?? [];
  const name = ownName(language);
  if (texts.length === 0) return <p className="proposal-note" data-testid="assistant-translation-empty">{t('assistant.panel.translation.empty', { language: name })}</p>;
  const kept = texts.filter((text) => text.kept).length;
  const comments = texts.filter((text) => isCommentKind(text.kind)).length;
  const onMap = texts.filter(isShownOnMap).length;
  const contents = texts.length - comments - onMap;
  return (
    <div className="proposal-translation" data-testid="assistant-translation">
      {onMap > 0 && <p className="translation-summary"><Icon icon={Languages} size={14} />{t('assistant.panel.translation.summary', { count: onMap, language: name })}</p>}
      {contents > 0 && <p className="proposal-note" data-testid="assistant-translation-contents">{t('assistant.panel.translation.contents', { count: contents })}</p>}
      {comments > 0 && <p className="proposal-note" data-testid="assistant-translation-comments">{t('assistant.panel.translation.comments', { count: comments })}</p>}
      {kept > 0 && <p className="proposal-note" data-testid="assistant-translation-kept">{t('assistant.panel.translation.kept', { count: kept })}</p>}
      <details className="translation-review">
        <summary data-testid="assistant-translation-review">{t('assistant.panel.translation.review')}</summary>
        <table>
          <thead><tr><th scope="col">{t('assistant.panel.translation.original')}</th><th scope="col">{name}</th></tr></thead>
          <tbody>
            {texts.map((text) => (
              <tr key={`${text.kind}-${text.field}-${text.id}`} className={text.kept ? 'is-kept' : undefined}>
                <td><code>{text.code}</code>{COMMENT_MARKS[text.kind] !== undefined && <span className="translation-kind">{t(COMMENT_MARKS[text.kind] ?? '')}</span>} {text.original}</td>
                <td lang={language}>{text.text}{text.kept && <span className="translation-kept">{t('assistant.panel.translation.kept_mark')}</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

/** The changes, what goes with an object removed beside it, then what stays; a proposal that changes nothing says what it left as it is. */
function ChangeList({ preview }: { preview: Preview }) {
  const { t } = useTranslation();
  const nothing = preview.empty && <p className="proposal-note" data-testid="assistant-preview-empty">{t('assistant.panel.preview_empty')}</p>;
  if (preview.changes.length + preview.warnings.length === 0) return nothing;
  return (
    <>
    {nothing}
    <ul className="proposal-changes" data-testid="assistant-changes">
      {ACTIONS.flatMap((action) => preview.changes.filter((change) => change.action === action).map((change, index) => (
        <li key={`${action}-${String(index)}`} className={`change is-${action}`}>
          <span className="change-action">{t(actionWord(action))}</span>
          <span className="change-kind">{t(`assistant.panel.change_kinds.${change.kind}`)}</span>
          {change.code !== null && <code>{change.code}</code>}
          <span className="change-text">{change.text}</span>
          {change.fields.length > 0 && <span className="change-fields">{listed(change.fields.map((field) => t(fieldWord(field))), t)}</span>}
        </li>
      )))}
      {preview.warnings.map((warning) => <li key={warning} className="change is-warning">{t(`assistant.panel.warnings.${warning.split(':')[0] ?? ''}`, { code: warning.split(':')[1] ?? '' })}</li>)}
    </ul>
    </>
  );
}
