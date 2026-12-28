// PanelTranslationRun.tsx
// The translation of the whole project by batches in the panel of the assistant (lot 13, cadrage 6.1), that of the project of the map shown, the same on every map of it: a text that failed opens its step, its sheet with it; the process shown in the language translated at the end, read again with the last batch written; the same translation started again resumes where it stopped, without asking again what it saved.

import { useStore } from 'zustand';
import type { Schema } from '../../../api/client.ts';
import { chooseProcessLanguage } from '../../../shared/state/processLanguage.ts';
import { useEditor, useMapState } from '../../map/state/EditorContext.tsx';
import { TranslationRun } from '../../translations/TranslationRun.tsx';
import type { BatchFault } from '../../translations/translationRun.ts';
import { translationRunOf } from '../../translations/translationRuns.ts';
import { retryTranslation } from '../../translations/translationStart.ts';

type AssistantObject = Schema<'AssistantReplyView'>['objects'][number];

/** The types of the texts of a sheet: their step is opened with its sheet, as a pain point a reply names (F-56). A note is drawn on the map: its step alone. */
const SHEET_TEXTS = new Set(['sheet', 'operation', 'pain_point']);

/** The account closed with its button: the focus goes on at the field of the panel, or at the button that closes it when the field cannot be used. */
function goOnInPanel(card: HTMLElement | null): void {
  const panel = card?.closest('.assistant-panel');
  (panel?.querySelector<HTMLElement>('.composer-field:not(:disabled)') ?? panel?.querySelector<HTMLElement>('.side-panel-head .icon-button:last-child'))?.focus();
}

export function PanelTranslationRun({ reveal }: { reveal: (objects: readonly AssistantObject[]) => void }) {
  const editor = useEditor();
  // For the facilitator of the project alone, the only one who may translate it (its account names what it wrote); the right read with the map, which a language shown locked does not change. The right lost, the map stops the run (MapScreen).
  const projectId = useMapState((state) => (state.map?.rights.role === 'facilitator' ? state.map.project_id : null));
  const sheets = useMapState((state) => state.map?.languages.sheets);
  const failedSince = useStore(editor.assistant, (state) => state.statusError !== null);
  if (projectId === null) return null;
  const run = translationRunOf(projectId);
  const open = (fault: BatchFault) => {
    if (fault.step_id === null || fault.map_id === null) return;
    reveal([{ code: fault.context, kind: SHEET_TEXTS.has(fault.type) ? 'pain_point' : 'step', map_id: fault.map_id, id: fault.step_id, label: fault.context }]);
  };
  const show = (language: string) => {
    const map = editor.store.getState().map;
    if (map === null) return;
    chooseProcessLanguage(map.project_id, language);
    editor.store.getState().show({ language, origin: map.languages.origin, locked: true });
    // The batch under way at a stop is written by the host after the page left the stream.
    void editor.reload();
  };
  return (
    <TranslationRun run={run} sheets={sheets} onOpen={open} onShow={show} onResume={() => void run.getState().resume()}
      onRetry={() => void retryTranslation(editor.assistant, projectId)} failedSince={failedSince} onClosed={goOnInPanel} />
  );
}
