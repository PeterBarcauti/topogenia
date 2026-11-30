// ComparisonHost.tsx
// The view of the comparison of two states over the screen of the map (ADR 130): opened by its store, its head, « Before » on the left and « After » on the right read only, the same designation of map on both sides (down into a detailed step and up again by a stack of numbers), busy while it compares and closable all the while; Escape or « Close » gives the focus back to the button of the File menu.

import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { useStore } from 'zustand';
import type { Schema } from '../../../api/client.ts';
import { useKeyLayer } from '../../../shared/keyboard/KeyboardContext.tsx';
import { Button } from '../../../shared/ui/Button.tsx';
import { tabbablesOf, trapTab } from '../../../shared/ui/Dialog.tsx';
import { useEditor } from '../../map/state/EditorContext.tsx';
import { listMilestones, type MapRef, type MilestoneView, type StateComparisonView, type StateMapView } from '../api/milestonesApi.ts';
import { comparisonView, type ComparisonRequest } from '../comparisonView.ts';
import { absentMapOf, type ChangeLine } from '../model/differences.ts';
import { sideTitle } from '../model/gap.ts';
import { useComparison, useStateMap, useWaiting, type Loading } from '../model/useComparison.ts';
import { targetOf, type ShowTarget } from './ChangeList.tsx';
import { ComparisonHeader, inOrder } from './ComparisonHeader.tsx';
import { ComparisonPanel } from './ComparisonPanel.tsx';
import { ComparisonSide } from './ComparisonSide.tsx';

/** The button of the File menu in the head of the application, which the focus goes back to (cadrage 2.3). */
const FILE_BUTTON = '[data-testid="header-file"]';

/** A map gone down into: the number of its detailed step, and the maps above it as each side showed them (to say a map absent there). */
interface Level {
  readonly step: number;
  readonly above: { readonly before: Schema<'MapView'> | null; readonly after: Schema<'MapView'> | null };
}

const viewOf = (reading: Loading<StateMapView>): Schema<'MapView'> | null => (reading.state === 'ready' ? reading.value.view : null);

/** The milestones of the project, for the lists of the head; a list that cannot be read leaves the states already chosen. */
function useMilestones(projectId: string): readonly MilestoneView[] | null {
  const [milestones, setMilestones] = useState<readonly MilestoneView[] | null>(null);
  useEffect(() => {
    const abort = new AbortController();
    listMilestones(projectId, abort.signal).then((list) => { setMilestones(list.milestones); }, () => undefined);
    return () => { abort.abort(); };
  }, [projectId]);
  return milestones;
}

/** The head of the application, which the view covers as the presentation does (cross audit of the interactions, I-01). */
const HEAD = '[data-testid="app-header"]';

/**
 * The screen of the map and the head of the application inactive while the view is open (`inert`): nothing there takes
 * the focus, the pointer or a context menu (Shift+F10), and a reader of the screen does not read it; the shortcuts of the
 * map are silenced by the modal layer. What floated over the map is closed, and a context menu asked on it all the same
 * never reaches its handlers: their menus and the File menu of the head offer writes. Once closed, the focus goes back to
 * the button of the File menu, active again.
 */
function useInertBelow(view: RefObject<HTMLElement | null>): void {
  const editor = useEditor();
  useEffect(() => {
    editor.floating.getState().close();
    const own = view.current;
    const screen = own?.parentElement ?? null;
    const head = document.querySelector(HEAD);
    const below = [...(screen?.children ?? []), ...(head === null ? [] : [head])].filter((element) => element !== own && !element.hasAttribute('inert'));
    for (const element of below) element.setAttribute('inert', '');
    const silence = (event: Event) => {
      if (!(event.target instanceof Element) || !below.some((element) => element.contains(event.target as Element))) return;
      event.preventDefault();
      event.stopPropagation();
    };
    screen?.addEventListener('contextmenu', silence, true);
    return () => {
      screen?.removeEventListener('contextmenu', silence, true);
      for (const element of below) element.removeAttribute('inert');
      if (document.activeElement === null || document.activeElement === document.body) document.querySelector<HTMLElement>(FILE_BUTTON)?.focus();
    };
  }, [view, editor]);
}

/**
 * The focus gone out of the view (the close button of a toast, over it and not inert, takes it to the page): Tab brings
 * it back to the first control of the view, Shift+Tab to the last (cross audit, I-10). Inside the view, `keysOf` keeps it.
 */
function pullBack(view: HTMLElement | null, shift: boolean): boolean {
  if (view === null || view.contains(document.activeElement)) return false;
  const items = tabbablesOf(view);
  const target = shift ? items.at(-1) : items[0];
  (target ?? view).focus();
  return true;
}

/**
 * Tab and Shift+Tab kept in the view as in a dialog; Escape closes it from wherever the focus is in it, a list of a side
 * included, which keeps the keyboard from the layers (keyboard.ts).
 */
const keysOf = (close: () => void) => (event: KeyboardEvent<HTMLDivElement>) => {
  if (event.key === 'Tab') trapTab(event);
  else if (event.key === 'Escape') {
    event.stopPropagation();
    close();
  }
};

/** The title of a side: by the reply of the comparison, else by the map of that side, else its word alone. */
function titleOf(side: 'before' | 'after', comparison: Loading<StateComparisonView>, map: Loading<StateMapView>, language: string, t: (key: string, options?: Record<string, unknown>) => string): string {
  const shown = comparison.state === 'ready' ? comparison.value[side] : map.state === 'ready' ? map.value.state : null;
  const word = t(`comparison.${side}`);
  return shown === null ? word : t('comparison.side_title', { side: word, name: sideTitle(shown, language, t) });
}

/** The name of the milestone of a side by the reply of the comparison, null meanwhile or for the current state. */
const nameOf = (comparison: Loading<StateComparisonView>, side: 'before' | 'after'): string | null =>
  (comparison.state === 'ready' ? comparison.value[side].milestone?.name ?? null : null);

/**
 * The comparison of the pair of states asked; a new pair is shown on the root map, in the same view, so that the list
 * that chose it keeps the focus (cross review, defect 3).
 */
function ComparisonScreen({ projectId, request, milestones, workdayHours }: {
  projectId: string; request: ComparisonRequest; milestones: readonly MilestoneView[] | null; workdayHours: number;
}) {
  const { t, i18n } = useTranslation();
  const root = useRef<HTMLDivElement>(null);
  const [before, after] = inOrder(request.before, request.after, milestones);
  const [levels, setLevels] = useState<readonly Level[]>([]);
  const [shown, setShown] = useState<{ readonly side: 'before' | 'after'; readonly target: ShowTarget; readonly gesture: number } | null>(null);
  const pair = `${request.before} ${request.after}`;
  const [shownPair, setShownPair] = useState(pair);
  if (shownPair !== pair) {
    setShownPair(pair);
    setLevels([]);
    setShown(null);
  }
  const level = levels.at(-1);
  const map: MapRef = { parent_step: level?.step ?? null };
  const comparison = useComparison(projectId, before, after);
  const difference = comparison.state === 'ready' ? comparison.value.difference : null;
  const absent = (side: 'before' | 'after') => absentMapOf(difference ?? { changes: [], counts: [], truncated: false, texts_not_compared: 0, before_language: '', after_language: '', is_empty: true },
    side, map, level?.above[side] ?? null);
  const beforeAbsent = absent('before');
  const afterAbsent = absent('after');
  const beforeMap = useStateMap(projectId, before, map.parent_step, beforeAbsent);
  const afterMap = useStateMap(projectId, after, map.parent_step, afterAbsent);
  const waiting = useWaiting(comparison.state === 'loading');
  const close = () => { comparisonView.getState().close(); };
  useKeyLayer('modal', (event, chord) => {
    if (chord === 'Tab' || chord === 'Shift+Tab') return event.type === 'keydown' && pullBack(root.current, chord === 'Shift+Tab');
    if (chord !== 'Escape') return false;
    if (event.type === 'keydown') close();
    return true;
  });
  useEffect(() => { root.current?.focus(); }, []);
  useInertBelow(root);
  // A line shows its element on its side; when its map is not the one shown, both sides go to it (from the root map, by its number).
  const show = (line: ChangeLine) => {
    if (line.map !== null && line.map.parent_step !== map.parent_step) {
      const step = line.map.parent_step;
      setLevels(step === null ? [] : [{ step, above: { before: null, after: null } }]);
    }
    const target = targetOf(line);
    setShown(target === null ? null : { side: line.side, target, gesture: (shown?.gesture ?? 0) + 1 });
  };
  const shownOn = (side: 'before' | 'after') => (shown?.side === side ? shown : null);
  const dive = (step: number) => { setLevels((shown) => [...shown, { step, above: { before: viewOf(beforeMap), after: viewOf(afterMap) } }]); };
  const header = (
    <ComparisonHeader mode={request.mode} before={before} after={after} milestones={milestones} names={{ before: nameOf(comparison, 'before'), after: nameOf(comparison, 'after') }}
      canGoUp={levels.length > 0}
      onChoose={(left, right) => { comparisonView.getState().choose(left, right); }} onUp={() => { setLevels((shown) => shown.slice(0, -1)); }} onClose={close} />
  );
  const failed = comparison.state === 'failed';
  return (
    <div ref={root} className="comparison" role="dialog" aria-modal="true" aria-labelledby="comparison-title" aria-busy={comparison.state === 'loading'} tabIndex={-1}
      data-testid="comparison" onKeyDown={keysOf(close)}>
      {header}
      {failed ? (
        <div className="comparison-refused" data-testid="comparison-refused">
          <p className="message-error" role="alert">{comparison.message}</p>
          <Button testId="comparison-refused-close" variant="secondary" onClick={close}>{t('comparison.close')}</Button>
        </div>
      ) : (
        <div className="comparison-body">
          <div className="comparison-sides">
            <ComparisonSide side="before" title={titleOf('before', comparison, beforeMap, i18n.language, t)} reading={beforeMap} absent={beforeAbsent}
              difference={difference} map={map} waiting={waiting} onDive={dive} shown={shownOn('before')} />
            <ComparisonSide side="after" title={titleOf('after', comparison, afterMap, i18n.language, t)} reading={afterMap} absent={afterAbsent}
              difference={difference} map={map} waiting={waiting} onDive={dive} shown={shownOn('after')} />
          </div>
          <ComparisonPanel comparison={comparison} waiting={waiting} writing={{ language: i18n.language, workdayHours, t }} onShow={show} />
        </div>
      )}
    </div>
  );
}

/**
 * The comparison while one is open on the project of the map, nothing else: a request of another project is never shown
 * over it, and leaving the screen of the map (Members, the breadcrumb, the home) closes the comparison.
 */
export function ComparisonHost({ map }: { map: Schema<'MapView'> }) {
  const request = useStore(comparisonView, (state) => state.request);
  useEffect(() => () => { comparisonView.getState().close(); }, []);
  if (request === null || request.projectId !== map.project_id) return null;
  return <ComparisonOpen projectId={map.project_id} request={request} workdayHours={map.value_stream.work_time.workday_hours} />;
}

/** The open comparison: the milestones read once, the same screen for every pair of states. */
function ComparisonOpen({ projectId, request, workdayHours }: { projectId: string; request: ComparisonRequest; workdayHours: number }) {
  const milestones = useMilestones(projectId);
  return <ComparisonScreen projectId={projectId} request={request} milestones={milestones} workdayHours={workdayHours} />;
}
