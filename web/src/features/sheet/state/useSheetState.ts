// useSheetState.ts
// The state of the sheet panel of one step: the sheet read, the draft and the mode, the queue of its saving, the validation, the clarification, the person responsible, the writes of the documents one at a time, the mark of a typing lost and the tab of a marked step (annex B 4, ADR 144).

import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { api, type Schema } from '../../../api/client.ts';
import { messageOf } from '../../../shared/i18n/errorMessage.ts';
import { trackWrites } from '../../../shared/state/pendingWrites.ts';
import { rulesCitedChanged } from '../../rules/rulesStore.ts';
import { boundOutOfOrder, draftOf, EMPTY_DRAFT, onlyFreeText, summaryOf, bodyOf, inOrderDraft, type SheetDraft } from '../model/draft.ts';
import { withIdentifiers } from '../model/procedure.ts';
import { hasRuleFaults, isRulesRefusal, savableRuleIds } from '../model/ruleIds.ts';
import { NO_RIGHT, type SheetPanelProps, type SheetValue } from '../SheetContext.tsx';
import { isMarked } from '../../map/state/sheetMarks.ts';
import { createAutoSave, type AutoSave, type AutoSaveListener } from './autoSave.ts';

type SheetView = Schema<'SheetView'>;

/** « Formulaire » or « Écrire librement » (B-4-17). */
export type SheetMode = 'form' | 'free';

/**
 * The queue of the saving of a step, made once for the panel: what is left leaves when the panel closes or the step
 * changes (B-4-45), the reply of that last send told with what it left unsaved (ADR 144 point 5), and the browser asks
 * before the tab closes while something typed is not on the host (B-4-46).
 */
function useAutoSave(stepId: string, listener: AutoSaveListener, onClosed: (unsaved: boolean) => void): AutoSave {
  const [save] = useState(() => createAutoSave({
    save: (body, version) => api.put('/api/steps/{id}/sheet', { path: { id: stepId }, body, version }),
    read: () => api.get('/api/steps/{id}/sheet', { path: { id: stepId } }),
  }, null));
  useEffect(() => {
    save.listen(listener);
  });
  useEffect(() => () => void save.flush().then(() => {
    onClosed(save.unsaved());
  }), [save, onClosed]);
  // The command « Quit » of the desktop mode sends what waits before the host stops (spec 5.2).
  useEffect(() => trackWrites(save), [save]);
  useEffect(() => {
    const leave = (event: BeforeUnloadEvent) => {
      if (!save.unsaved()) return;
      void save.flush();
      event.preventDefault();
    };
    window.addEventListener('beforeunload', leave);
    return () => {
      window.removeEventListener('beforeunload', leave);
    };
  }, [save]);
  return save;
}

/** A reading of the sheet refused: what the host said, and the way to ask again. */
export interface SheetFailure {
  readonly message: string;
  readonly retry: () => void;
}

/** Reads the sheet once: the typing starts from it, the free text alone opens its mode (B-4-19). Refused, it says why until it is read again. */
function useLoading(props: SheetPanelProps, apply: (view: SheetView) => void, start: (draft: SheetDraft, mode: SheetMode) => void): SheetFailure | null {
  const { step, notify } = props;
  const [attempt, setAttempt] = useState(0);
  const [refused, setRefused] = useState<string | null>(null);
  const latest = useRef({ apply, start, notify });
  useEffect(() => {
    latest.current = { apply, start, notify };
  });
  useEffect(() => {
    let alive = true;
    api.get('/api/steps/{id}/sheet', { path: { id: step.id } }).then((read) => {
      if (!alive) return;
      latest.current.apply(read);
      latest.current.start(draftOf(read.content), onlyFreeText(read.content) ? 'free' : 'form');
    }, (failure: unknown) => {
      if (!alive) return;
      latest.current.notify(messageOf(failure), 'error');
      setRefused(messageOf(failure));
    });
    return () => {
      alive = false;
    };
  }, [step.id, attempt]);
  return refused === null ? null : {
    message: refused,
    retry: () => {
      setRefused(null);
      setAttempt((count) => count + 1);
    },
  };
}

/**
 * The writes of the documents in their order, and whether one is asked and not answered: a queue `pendingWrites` follows,
 * told at each write asked and answered (ADR 115).
 */
function createDocumentQueue() {
  let pending = 0;
  let queue: Promise<unknown> = Promise.resolve();
  const listeners = new Set<() => void>();
  const changed = () => {
    for (const listener of [...listeners]) listener();
  };
  return {
    unsaved: () => pending > 0,
    flush: () => queue.then(() => undefined),
    subscribe(listener: () => void) {
      const own = () => {
        listener();
      };
      listeners.add(own);
      return () => {
        listeners.delete(own);
      };
    },
    add<T>(write: () => Promise<T>): Promise<T> {
      pending += 1;
      changed();
      const next = queue.then(write).finally(() => {
        pending -= 1;
        changed();
      });
      queue = next;
      return next;
    },
  };
}

/**
 * The writes of the documents, one at a time (B-4-63): each leaves once the one before is answered (audit 3.1 V3, U1),
 * its sheet applied, the map read again; a refusal said, where it is asked or in a notification. Busy while one is asked and not answered; followed with the
 * saving of the sheet, so that « Quit » and the action plan read again wait for them (ADR 112 point 5).
 */
function useDocumentWrites(props: SheetPanelProps, apply: (view: SheetView) => void) {
  const [asked, setAsked] = useState(0);
  const [writes] = useState(createDocumentQueue);
  useEffect(() => trackWrites(writes), [writes]);
  const run = (call: () => Promise<SheetView>, refused?: (message: string) => void): Promise<boolean> => {
    setAsked((count) => count + 1);
    return writes.add(async () => {
      try {
        apply(await call());
        props.onMapChanged();
        return true;
      } catch (failure) {
        if (refused === undefined) props.notify(messageOf(failure), 'error');
        else refused(messageOf(failure));
        return false;
      } finally {
        setAsked((count) => count - 1);
      }
    });
  };
  return { busy: asked > 0, run };
}

/**
 * The mark of the step (ADR 144 point 5): set when the panel closed gets the reply of its last send with its typing still
 * unsaved, never by a failure told while it is open; dropped by a successful send of the sheet, never by a reading after
 * a conflict, or by the closing with nothing to save of a panel that showed the editable form once at least, as told by
 * the panel after its render: a sheet only read, or read only beside the view in BPMN 2.0, keeps it.
 */
function useMark(latest: RefObject<SheetPanelProps>) {
  const shown = useRef(false);
  const formShown = useCallback(() => {
    shown.current = true;
  }, []);
  const saved = useCallback(() => {
    latest.current.marks?.getState().drop(latest.current.step.id);
  }, [latest]);
  const closed = useCallback((unsaved: boolean) => {
    const { marks, step } = latest.current;
    if (unsaved) marks?.getState().mark(step.id);
    else if (shown.current) marks?.getState().drop(step.id);
  }, [latest]);
  return { formShown, saved, closed };
}

/**
 * The tab the sheet opens on, read with the sheet, never changed after under the eyes of the person: on the way to a pain
 * point (F-118), the form, where the field is, whatever the sheet holds, the free text alone showing neither the inputs nor
 * the field (R4-01); a marked step, its free text, where the notes are (ADR 144 point 5); else the free text alone opens
 * its mode (B-4-19). The other tab stays one click away.
 */
function openingMode(props: SheetPanelProps, opened: SheetMode): SheetMode {
  if ((props.painFocus ?? null) !== null) return 'form';
  return isMarked(props.marks, props.step.id) ? 'free' : opened;
}

export interface SheetState {
  readonly value: SheetValue | null;
  /** The reading refused, null while the sheet is read or once it is. */
  readonly failure: SheetFailure | null;
  readonly mode: SheetMode;
  readonly setMode: (mode: SheetMode) => void;
  /** The editable form is shown: told by the panel after its render, read as it closes (ADR 144 point 5). */
  readonly formShown: () => void;
}

export function useSheetState(props: SheetPanelProps): SheetState {
  const { t } = useTranslation();
  const [view, setView] = useState<SheetView | null>(null);
  const [draft, setDraft] = useState<SheetDraft>(EMPTY_DRAFT);
  const [mode, setMode] = useState<SheetMode>('form');
  const [rulesRefusal, setRulesRefusal] = useState<string | null>(null);
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });
  // The sheet received before it is drawn: the version of a write that waited for another one (audit 3.1 V3, U1).
  const received = useRef<SheetView | null>(null);
  const show = useCallback((next: SheetView) => {
    const before = received.current;
    received.current = next;
    // The rules cited changed on the host: the rule set of the project shown is read again (cross review 1, defect 1).
    const projectId = latest.current.rules?.projectId;
    if (before !== null && projectId !== undefined && !sameRules(before.content.rule_ids, next.content.rule_ids)) rulesCitedChanged(projectId);
    setView(next);
    // A line typed and saved takes the identifier the host gave its operation: the next send keeps it (3.6, lot 13, 13.25).
    if (next.is_draft) {
      setDraft((current) => {
        const procedure = withIdentifiers(current.procedure, next.content.procedure);
        return procedure === current.procedure ? current : { ...current, procedure };
      });
    }
    latest.current.onSummary(summaryOf(next));
  }, []);
  const mark = useMark(latest);
  const save = useAutoSave(props.step.id, {
    onView: show,
    onFailure: (failure) => {
      if (isRulesRefusal(failure)) setRulesRefusal(messageOf(failure));
      latest.current.notify(messageOf(failure), 'error');
    },
    onSaved: mark.saved,
  }, mark.closed);
  const apply = useCallback((next: SheetView) => {
    show(next);
    save.know(next);
  }, [show, save]);
  const failure = useLoading(props, apply, (read, opened) => {
    setDraft(read);
    setMode(openingMode(latest.current, opened));
  });
  const documents = useDocumentWrites(props, apply);
  const nameOf = (userId: string) => props.project === null ? '…'
    : props.project.members.find((member) => member.user_id === userId)?.display_name ?? t('sheet.former_member');
  const edit = (next: SheetDraft) => {
    setDraft(next);
    if (next.rules !== draft.rules) setRulesRefusal(null);
    // A fault the host would refuse with the whole sheet holds nothing, so that nothing typed elsewhere is lost, the closing
    // included (audit 3.1 V3, U2; lot 4, cross review 2, R2-1, R2-9, S6): with a fault of the rules cited, the sheet leaves
    // with the list shown less its faulty numbers alone; with a bound of the duration out of order (ADR 095, M5 point 1),
    // with every duration typed in order, the faulty bound alone left out (second reading, B); what does not leave is said.
    const body = bodyOf(boundOutOfOrder(next) !== null ? inOrderDraft(next, (received.current ?? view)?.content) : next);
    save.change(hasRuleFaults(next.rules) ? { ...body, rules: savableRuleIds(next.rules) } : body);
  };
  // The sheet read only (the view in BPMN 2.0, ADR 106): what is drawn in it reads its rights from the sheet, so the sheet
  // given to them has none, no translation of it is corrected and no document of it reports a pain point; the writes of the
  // panel keep the sheet as read (audit of the copy 64, P1-03).
  const readOnly = props.readOnly === true;
  const value: SheetValue | null = view === null ? null : {
    props: readOnly ? { ...props, onReport: undefined } : props, view: readOnly ? { ...view, permissions: NO_RIGHT, can_translate: false, can_translate_tools: false } : view,
    draft, edit, apply, save, runDocument: documents.run, documentBusy: documents.busy, received: () => received.current ?? view, nameOf, rulesRefusal,
  };
  return { value, failure, mode, setMode, formShown: mark.formShown };
}

/** The same numbers cited, whatever their order. */
function sameRules(before: readonly string[] | undefined, after: readonly string[] | undefined): boolean {
  const sorted = (ids: readonly string[] | undefined) => [...(ids ?? [])].sort().join('\n');
  return sorted(before) === sorted(after);
}
