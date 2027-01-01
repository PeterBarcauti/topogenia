// PresenterStage.tsx
// The stage of a presentation (ADR 097, IV.J, P-regles2): a layer over the screen of the map, put in full screen by the gesture that opened it, with its own map read only, « Before and after » mode on target states (contrat-api-D.md), cited business rules inset (`PresenterRules`), its title, its caption, its counters and its bar, the document of the step shown on demand (3.7, lot A), its voice (the online ones as the classification of the project allows, F-137, using the live project's `project_id` and `role` on both sides); the editor under it left as it was, its view kept.

import { useRef } from 'react';
import { ReactFlowProvider } from '@xyflow/react';
import { useTranslation } from 'react-i18next';
import { useStore } from 'zustand';
import type { Schema } from '../../../api/client.ts';
import { useEditor } from '../state/EditorContext.tsx';
import { PresenterAlert } from './PresenterAlert.tsx';
import { PresenterBar } from './PresenterBar.tsx';
import { PresenterBeforeAfter } from './PresenterBeforeAfter.tsx';
import { PresenterCaption, PresenterCounters } from './PresenterCaption.tsx';
import { PresenterComment } from './PresenterComment.tsx';
import { PresenterDocument } from './PresenterDocument.tsx';
import { usePresenterComments } from './comments.ts';
import { useOnlineVoicesAllowed } from './onlineVoices.ts';
import { PresenterFlow } from './PresenterFlow.tsx';
import { PresenterRules } from './PresenterRules.tsx';
import { PresenterTitle } from './PresenterTitle.tsx';
import { PresenterUnread } from './PresenterUnread.tsx';
import { useBeforeAfter, useBeforeAfterAutoAdvance } from './useBeforeAfter.ts';
import { useReducedMotion } from './usePresenterCamera.ts';
import { usePresentation } from './usePresentation.ts';
import { usePresenterVoice } from './usePresenterVoice.ts';
import { useStageFocus } from './usePresenterFocus.ts';
import { stageFieldKey, useFullscreen, useIdle, usePresenterClock, usePresenterKeys, voicePanelOpen } from './usePresenterStage.ts';

/** The stage of the map presented: the map of the editor, `rootId`, or a detail of it, whose project is the same (F-120). */
function PresenterStage({
  map,
  rootId,
  rootProjectId,
  rootRole,
}: {
  map: Schema<'MapView'>;
  rootId: string;
  rootProjectId: string;
  rootRole: string;
}) {
  const { t } = useTranslation();
  const editor = useEditor();
  const beforeAfter = useBeforeAfter(editor, rootProjectId);
  const shownMap = beforeAfter.active && beforeAfter.mapView !== null ? beforeAfter.mapView : map;
  usePresenterComments(editor, shownMap.id, beforeAfter.active);
  const presentation = usePresentation(shownMap, beforeAfter);
  useBeforeAfterAutoAdvance(editor, beforeAfter, presentation.durations);
  const root = useRef<HTMLDivElement>(null);
  const screen = useStore(editor.presenter, (state) => state.screen);
  const still = useReducedMotion();
  const fullscreen = useFullscreen(editor, root);
  usePresenterClock(editor, presentation);
  // Read once for the presentation, on the map of the editor: a detail dived into is of the same project, and its voice does not change on the way.
  const allowed = useOnlineVoicesAllowed(editor, rootId);
  const voice = usePresenterVoice(editor, presentation, allowed, rootProjectId, rootRole);
  const focus = useStageFocus(root);
  usePresenterKeys({ editor, presentation, fullscreen, voice, focus, root });
  const { idle, moved } = useIdle(editor);
  // The question and the settings of the voice stand in the bar: it stays shown while one of them is open (R6-01).
  const asked = useStore(editor.presenter, voicePanelOpen);
  return (
    <div ref={root} className={['presenter', idle && !asked && 'is-idle', still && 'is-still', focus.keyed && 'is-keyed'].filter(Boolean).join(' ')} role="dialog" aria-modal="true"
      aria-label={t('presenter.stage')} tabIndex={-1} data-testid="presenter" onMouseMove={moved} onPointerDownCapture={focus.pointed}
      onKeyDown={(event) => {
        stageFieldKey(editor, focus, event);
      }}>
      {!beforeAfter.absentMap && (
        <ReactFlowProvider>
          <PresenterFlow editor={editor} presentation={presentation} still={still} />
        </ReactFlowProvider>
      )}
      <PresenterTitle presentation={presentation} />
      {!beforeAfter.absentMap && <PresenterCounters editor={editor} presentation={presentation} />}
      <PresenterBeforeAfter editor={editor} presentation={presentation} beforeAfter={beforeAfter} rootProjectId={rootProjectId} rootRole={rootRole} />
      {!beforeAfter.absentMap && <PresenterRules editor={editor} presentation={presentation} rootProjectId={rootProjectId} />}
      {!beforeAfter.absentMap && <PresenterCaption editor={editor} presentation={presentation} silent={voice.silent} readers={voice.settled ? voice.readers : null} />}
      <PresenterComment editor={editor} presentation={presentation} keyed={focus.keyed} />
      <PresenterBar editor={editor} presentation={presentation} fullscreen={fullscreen} voice={voice} />
      <PresenterDocument editor={editor} presentation={presentation} />
      {screen !== 'map' && <div className={screen === 'black' ? 'presenter-blank presenter-blank--black' : 'presenter-blank presenter-blank--white'} data-testid="presenter-blank" />}
      {!beforeAfter.absentMap && <PresenterUnread editor={editor} presentation={presentation} voice={voice} />}
      <PresenterAlert editor={editor} />
    </div>
  );
}

/** The stage while a presentation is on, nothing else: the map of the editor, or the detail it dived into (F-120). */
export function PresenterHost({ map }: { map: Schema<'MapView'> }) {
  const editor = useEditor();
  const active = useStore(editor.presenter, (state) => state.active);
  const detail = useStore(editor.presenter, (state) => state.map);
  return active ? <PresenterStage map={detail ?? map} rootId={map.id} rootProjectId={map.project_id} rootRole={map.rights.role} /> : null;
}
