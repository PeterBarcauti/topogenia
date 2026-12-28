// RulesDock.tsx
// The rule set on the map (lot 4, 2.1 to 2.4): its panel in the dock of the right, for every member, in the language the maps are shown in, a step chosen leading to its sheet on this map or to its map; the dialogs of the load and of the removal over the map for the facilitator, on the rules read again as they open, the panel then showing the rules the host read after the write.

import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { Schema } from '../../../api/client.ts';
import { listed } from '../../../shared/i18n/assembly.ts';
import { useKeyLayer } from '../../../shared/keyboard/KeyboardContext.tsx';
import { useDock } from '../../../shared/ui/dock.ts';
import { LoadRulesDialog } from '../../rules/LoadRulesDialog.tsx';
import type { RulesReply, RuleStep } from '../../rules/model/rulesTypes.ts';
import { RemoveRulesConfirm } from '../../rules/RemoveRulesConfirm.tsx';
import { RulesPanel } from '../../rules/RulesPanel.tsx';
import { openRulesPanel } from '../../rules/rulesStore.ts';
import { useFreshRules, useRules } from '../../rules/useRules.ts';
import { closePlan } from '../plan/usePlan.ts';
import { planStore } from '../plan/planStore.ts';
import { focusTheMap } from '../search/SearchPanel.tsx';
import { searchStore } from '../search/searchStore.ts';
import { closeSearch } from '../search/useSearch.ts';
import { useEditor, useMapLanguage } from '../state/EditorContext.tsx';
import type { MapEditor } from '../state/editor.ts';
import { useLeadTo } from './useLeadTo.ts';

type MapView = Schema<'MapView'>;

/**
 * Opens the panel of the rule set from the button of the header, unfolded: as the search does, it closes the plan, the
 * sheet, the remainder and the assistant (one panel at a time, `watchSidePanel`); a sheet, the search, the plan or the
 * assistant opened later covers it, and it comes back as they close.
 */
export function showRules(editor: MapEditor, projectId: string): void {
  if (planStore.getState().open) closePlan();
  if (searchStore.getState().open) closeSearch();
  if (editor.store.getState().openSheet !== null) editor.store.setState({ openSheet: null });
  if (editor.floating.getState().floating?.kind === 'remainder') editor.floating.getState().close();
  editor.assistant.getState().setOpen(false);
  editor.dock.getState().fold('rules', false);
  openRulesPanel(projectId);
}

/**
 * Escape while the panel of the rules is unfolded, wherever the focus is out of a field, as for the sheet and the remainder
 * (audit I-09, R2-2): a rule unfolded folds first, its row focused (`RulesList`), then the panel closes.
 */
function escapeRules(close: () => void): boolean {
  const panel = document.querySelector('[data-testid="rules-panel"]');
  if (panel === null) return false;
  const unfolded = panel.querySelector<HTMLButtonElement>('.rule-row.is-open .rule-row-button');
  if (unfolded === null) close();
  else {
    unfolded.click();
    unfolded.focus();
  }
  return true;
}

/** The panel: a step of this map opens its sheet, a step of another map leads to that map, which chooses it on arrival. */
export function RulesDock({ map }: { map: MapView }) {
  const editor = useEditor();
  const leadTo = useLeadTo(map);
  const { view, error } = useRules(map.project_id, useMapLanguage());
  const folded = useDock()?.folded === true;
  const open = (kind: 'rules-load' | 'rules-remove') => {
    editor.floating.getState().open({ kind });
  };
  const onStep = (step: RuleStep) => {
    if (step.map_id === map.id) editor.store.setState({ openSheet: step.step_id });
    else leadTo({ mapId: step.map_id, stepId: step.step_id, laneId: null });
  };
  const close = () => {
    focusTheMap(editor);
    openRulesPanel(null);
  };
  // Escape out of a field: the layer of the panels, folded to its strip it leaves Escape to the map; the search field, its own.
  useKeyLayer('panel', (event, chord) => event.type === 'keydown' && chord === 'Escape' && escapeRules(close), !folded);
  return (
    <RulesPanel view={view} error={error} canLoad={map.rights.structure} onStep={onStep} onClose={close} onEscape={() => { escapeRules(close); }}
      onLoad={() => { open('rules-load'); }} onRemove={() => { open('rules-remove'); }} />
  );
}

/**
 * The notification of a write (the rule set loaded with its counts, or removed), then the panel open on the rules read again;
 * revealed, it shows over the panel open, as the button of the header opens it (audit I-08), else it lies under it.
 */
function useWritten(projectId: string, onClose: () => void, reveal = false) {
  const { t } = useTranslation();
  const editor = useEditor();
  return (reply: RulesReply, loaded: boolean) => {
    const { added, modified, removed } = reply.change;
    const counts = listed([t('rules.added', { count: added }), t('rules.modified', { count: modified }), t('rules.removed', { count: removed })], t);
    // The counts are no sentence of their own: the language writes the whole notice (task 2.22).
    editor.notify(loaded ? t('rules.loaded_counts', { loaded: t('rules.loaded'), counts }) : t('rules.removed_done'), 'success');
    if (reveal) showRules(editor, projectId);
    else openRulesPanel(projectId);
    onClose();
  };
}

/** A reading refused as the dialog opens is said in a notification, and the dialog is not shown. */
function useRefused(error: string | null, onClose: () => void) {
  const editor = useEditor();
  useEffect(() => {
    if (error === null) return;
    editor.notify(error, 'error');
    onClose();
  }, [editor, error, onClose]);
}

/** The dialog of the load, once the rule set is read again: the version it sends is the one of that reading; from the File menu, the panel revealed. */
export function RulesLoadFloating({ projectId, reveal, onClose }: { projectId: string; reveal: boolean; onClose: () => void }) {
  const { view, error, preview, load, reread } = useFreshRules(projectId, useMapLanguage());
  const written = useWritten(projectId, onClose, reveal);
  useRefused(error, onClose);
  if (view === null || error !== null) return null;
  return <LoadRulesDialog version={view.project_version} preview={preview} load={load} reread={reread} onLoaded={(reply) => { written(reply, true); }} onClose={onClose} />;
}

/** The question before the removal, once the rule set is read again: the count of the numbers cited is the one of the moment. */
export function RulesRemoveFloating({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const { view, error, remove, reread } = useFreshRules(projectId, useMapLanguage());
  const written = useWritten(projectId, onClose);
  useRefused(error, onClose);
  if (view === null || error !== null) return null;
  return <RemoveRulesConfirm view={view} remove={remove} reread={reread} onRemoved={(reply) => { written(reply, false); }} onClose={onClose} />;
}
