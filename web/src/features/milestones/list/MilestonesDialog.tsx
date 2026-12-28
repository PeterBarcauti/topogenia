// MilestonesDialog.tsx
// The milestones of the project (contract D, lot 6 A3): the usage of the bounds, a line by milestone (its name, the origin badge, its date and author, its weight, its note), compared with the current state by every member; set, renamed and deleted by a facilitator, the origin never deleted; opened as a new project by an administrator.

import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api, type Schema } from '../../../api/client.ts';
import { isApiError } from '../../../api/errors.ts';
import { messageOf } from '../../../shared/i18n/errorMessage.ts';
import { Button } from '../../../shared/ui/Button.tsx';
import { Dialog } from '../../../shared/ui/Dialog.tsx';
import { sizeOf } from '../../assistant/panel/attachments.ts';
import { snapshotDate } from '../../map/model/snapshots.ts';
import { projectOf } from '../../map/state/actions/files.ts';
import { CURRENT_STATE, deleteMilestone, listMilestones, renameMilestone, setMilestone, type MilestoneView, type MilestonesView } from '../api/milestonesApi.ts';
import { comparisonView } from '../comparisonView.ts';
import { cancelOnEscape, MilestoneForm, useFocusOnLeave } from './MilestoneForm.tsx';
import { OpenMilestoneDialog } from './OpenMilestoneDialog.tsx';
import { factSeparator } from '../../../shared/i18n/assembly.ts';

type MapView = Schema<'MapView'>;
type Action = 'rename' | 'delete' | 'open';

/** A refusal said at the head of the list; a version conflict offers to read the list again. */
type ListFault = { readonly message: string; readonly reload: boolean };

/** What the person may do on the line of a milestone: write as a facilitator, open as a new project as an administrator. */
interface Rights {
  readonly facilitator: boolean;
  readonly admin: boolean;
}

/** The names of the members of the project by their user, read once; a failure leaves every author « someone ». */
function useMemberNames(projectId: string): ReadonlyMap<string, string> {
  const [names, setNames] = useState<ReadonlyMap<string, string>>(new Map());
  useEffect(() => {
    let alive = true;
    api.get('/api/projects/{id}', { path: { id: projectId } }).then((project) => {
      if (alive) setNames(new Map(project.members.map((member) => [member.user_id.toLowerCase(), member.display_name])));
    }, () => undefined);
    return () => {
      alive = false;
    };
  }, [projectId]);
  return names;
}

/**
 * A weight given by the host, which gives it to the facilitator and the administrator only (contract D section 8): a
 * number, or null or not written for the other roles. The type is written wider than the contract of today so that the
 * reading holds when the contract says null (R6).
 */
function weightOf(bytes: number | null | undefined): number | null {
  return bytes ?? null;
}

/** A size as a person reads it, in kilobytes or megabytes. */
function useSizeText(): (bytes: number) => string {
  const { t, i18n } = useTranslation();
  return (bytes) => {
    const shown = sizeOf(bytes, i18n.language);
    return t(`milestones.${shown.unit}`, { size: shown.size });
  };
}

interface LineProps {
  readonly milestone: MilestoneView;
  readonly author: string;
  readonly rights: Rights;
  readonly onAct: (action: Action) => void;
  readonly onCompare: () => void;
}

function MilestoneLine({ milestone, author, rights, onAct, onCompare }: LineProps) {
  const { t, i18n } = useTranslation();
  const size = useSizeText();
  const origin = milestone.kind === 'origin';
  const id = milestone.id;
  const weight = weightOf(milestone.content_bytes);
  return (
    <>
      <span className="snapshot-head">
        <span className="snapshot-label">{milestone.name}</span>
        {origin && <span className="tag" data-testid={`milestone-origin-${id}`}>{t('milestones.origin')}</span>}
        <span className="snapshot-date" data-testid={`milestone-by-${id}`}>
          {t('milestones.by', { date: snapshotDate(milestone.created_at, i18n.language), name: author })}{weight !== null && `${factSeparator(t)}${size(weight)}`}
        </span>
      </span>
      {milestone.note !== null && <p className="muted" data-testid={`milestone-note-${id}`}>{milestone.note}</p>}
      <div className="form-actions">
        <Button testId={`milestone-compare-${id}`} onClick={onCompare} aria-label={t(origin ? 'milestones.before_after_named' : 'milestones.compare_named', { name: milestone.name })}>
          {t(origin ? 'milestones.before_after' : 'milestones.compare')}
        </Button>
        {rights.facilitator && (
          <Button testId={`milestone-rename-${id}`} onClick={() => { onAct('rename'); }} aria-label={t('milestones.rename_named', { name: milestone.name })}>
            {t('milestones.rename')}
          </Button>
        )}
        {/* The origin of a target state is never offered to the deletion (contract D 4.10). */}
        {rights.facilitator && !origin && (
          <Button testId={`milestone-delete-${id}`} onClick={() => { onAct('delete'); }}>{t('milestones.delete', { name: milestone.name })}</Button>
        )}
        {rights.admin && (
          <Button testId={`milestone-open-${id}`} onClick={() => { onAct('open'); }} aria-label={t('milestones.open_named', { name: milestone.name })}>
            {t('milestones.open')}
          </Button>
        )}
      </div>
    </>
  );
}

/** The question before a deletion, in the dialog: the data file does not shrink at once; asked with the focus on Cancel, Escape gives it up alone. */
function DeleteQuestion({ milestone, onConfirm, onCancel }: { milestone: MilestoneView; onConfirm: () => void; onCancel: () => void }) {
  const { t } = useTranslation();
  useFocusOnLeave(`milestone-delete-${milestone.id}`);
  return (
    <div role="group" aria-label={t('milestones.delete', { name: milestone.name })} data-testid={`milestone-delete-question-${milestone.id}`}
      onKeyDown={(event) => { cancelOnEscape(event, onCancel); }}>
      <p>{t('milestones.delete_confirm', { name: milestone.name })}</p>
      <div className="form-actions">
        <Button testId={`milestone-delete-confirm-${milestone.id}`} variant="danger" onClick={onConfirm}>{t('milestones.delete_button')}</Button>
        <Button testId={`milestone-delete-cancel-${milestone.id}`} variant="secondary" autoFocus onClick={onCancel}>{t('app.cancel')}</Button>
      </div>
    </div>
  );
}

/** A refusal that concerns the list rather than the form: the milestone changed, or went away (the list is then read again). */
const listRefusal = (failure: unknown): boolean => isApiError(failure, 'CONFLIT_VERSION') || isApiError(failure, 'INTROUVABLE');

/** The list of the milestones of a project, read at the opening and again on demand; every write replaces it by its reply (contract D 2). */
function useMilestoneList(projectId: string) {
  const [list, setList] = useState<MilestonesView | null>(null);
  const [fault, setFault] = useState<ListFault | null>(null);
  const [reading, setReading] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    listMilestones(projectId, abort.signal).then(setList, (failure: unknown) => {
      if (!abort.signal.aborted) setFault({ message: messageOf(failure), reload: true });
    });
    return () => {
      abort.abort();
    };
  }, [projectId, reading]);
  const reload = () => {
    setFault(null);
    setReading((count) => count + 1);
  };
  /** Sends a write: its reply is the list; a refusal of the list is said at its head, any other is thrown to the form. */
  const write = async (sent: Promise<MilestonesView>): Promise<boolean> => {
    setFault(null);
    try {
      setList(await sent);
      return true;
    } catch (failure) {
      if (!listRefusal(failure)) throw failure;
      setFault({ message: messageOf(failure), reload: isApiError(failure, 'CONFLIT_VERSION') });
      if (isApiError(failure, 'INTROUVABLE')) setReading((count) => count + 1);
      return false;
    }
  };
  return { list, fault, setFault, reload, write };
}

/** The usage of the bounds: the count of the milestones and its bound, with the weights when the host gives them (R6). */
function Usage({ list }: { list: MilestonesView }) {
  const { t } = useTranslation();
  const size = useSizeText();
  const [weight, bound] = [weightOf(list.content_bytes), weightOf(list.content_bytes_max)];
  return weight === null || bound === null
    ? t('milestones.usage_count', { count: list.count, max: list.max })
    : t('milestones.usage', { count: list.count, max: list.max, size: size(weight), max_size: size(bound) });
}

export function MilestonesDialog({ map, admin, onClose }: { map: MapView; admin: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const projectId = map.project_id;
  const rights: Rights = { facilitator: admin || map.rights.role === 'facilitator', admin };
  const names = useMemberNames(projectId);
  const { list, fault, setFault, reload, write } = useMilestoneList(projectId);
  const [editing, setEditing] = useState<{ readonly id: string; readonly action: Action } | null>(null);

  /** A write sent from a line: the line shows again once it is written; refused, the form stays with what was typed (minor 9). */
  const done = async (sent: Promise<MilestonesView>) => {
    if (await write(sent)) setEditing(null);
  };
  const remove = (milestone: MilestoneView) => {
    done(deleteMilestone(projectId, milestone)).catch((failure: unknown) => {
      setEditing(null);
      setFault({ message: messageOf(failure), reload: false });
    });
  };
  const compare = (milestone: MilestoneView) => {
    comparisonView.getState().open({ projectId, before: milestone.id, after: CURRENT_STATE, mode: milestone.kind === 'origin' ? 'before_after' : 'compare' });
    onClose();
  };
  const actingOn = (milestone: MilestoneView, action: Action) => editing?.id === milestone.id && editing.action === action;

  const opened = list?.milestones.find((milestone) => actingOn(milestone, 'open'));
  if (opened !== undefined) return <OpenMilestoneDialog projectId={projectId} milestone={opened} onClose={() => { setEditing(null); }} />;
  return (
    <Dialog title={t('milestones.title', { code: projectOf(map).code })} testId="milestones" onClose={onClose} wide>
      <p className="muted">{t('milestones.help')}</p>
      {list !== null && (
        <p className="field-hint" data-testid="milestones-usage">
          <Usage list={list} />
        </p>
      )}
      {fault !== null && (
        <div className="message-error" role="alert" data-testid="milestones-error">
          {fault.message}
          {fault.reload && <Button testId="milestones-reload" onClick={reload}>{t('milestones.reload')}</Button>}
        </div>
      )}
      {list?.milestones.length === 0 && <p className="stream-none" data-testid="milestones-none">{t('milestones.none')}</p>}
      {list !== null && list.milestones.length > 0 && (
        <ul className="snapshots" data-testid="milestones-list">
          {list.milestones.map((milestone) => (
            <li key={milestone.id} className="snapshot" data-testid={`milestone-${milestone.id}`}>
              {actingOn(milestone, 'rename')
                ? <MilestoneForm testId="milestone-rename-form" action={t('milestones.save')} initial={{ name: milestone.name, note: milestone.note }}
                  returnTo={`milestone-rename-${milestone.id}`} onSend={(body) => done(renameMilestone(projectId, milestone, body))} onCancel={() => { setEditing(null); }} />
                : <MilestoneLine milestone={milestone} author={names.get(milestone.created_by.toLowerCase()) ?? t('milestones.someone')} rights={rights}
                  onCompare={() => { compare(milestone); }} onAct={(action) => { setEditing({ id: milestone.id, action }); }} />}
              {actingOn(milestone, 'delete') && <DeleteQuestion milestone={milestone} onConfirm={() => { remove(milestone); }} onCancel={() => { setEditing(null); }} />}
            </li>
          ))}
        </ul>
      )}
      {rights.facilitator && list !== null && (
        <MilestoneForm testId="milestone-set-form" action={t('milestones.set')} hint={t('milestones.set_help')}
          blocked={list.count >= list.max ? t('milestones.full') : undefined} onSend={async (body) => { await write(setMilestone(projectId, body)); }} />
      )}
    </Dialog>
  );
}
