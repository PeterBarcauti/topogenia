// VideoExportDialog.tsx
// Modal dialog for exporting the presentation as a subtitled video (ADR 131, S-4.1-08, lot 13): memoized estimated duration computed only when settings change (never in a render loop or during encoding), 30-minute ceiling, localized speed options, the box « With the voice » in desktop mode for a voice of the computer (unticked at first, the estimate made again once the sentences are said, how far they are shown meanwhile, the silent video said by a notice), the notes of the map hidden on option (3.6, lot 13), accessible progress status, direct `.dialog-foot` button spacing, focus preserved inside the dialog on start, translated export errors, and instant cancellation.

import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Schema } from '../../../api/client.ts';
import { Button } from '../../../shared/ui/Button.tsx';
import { Dialog } from '../../../shared/ui/Dialog.tsx';
import { Field } from '../../../shared/ui/Field.tsx';
import { EXPORT_TOAST_KEY } from '../../../shared/ui/toasts.ts';
import { SPEEDS } from '../presenter/model/player.ts';
import { ExportNoteOptions, useNotesBox } from '../panels/ExportNoteOptions.tsx';
import { useEditor } from '../state/EditorContext.tsx';
import { hostVideoVoices } from './nemoVoices.ts';
import { useCodecProbe, useDialogVoice, useEstimatedDuration, videoFailureMessage } from './videoDialogHooks.ts';
import { exportPresentationVideo, saveVideoExportFiles, type VideoRuntimeDeps } from './videoExporter.ts';
import { formatVideoDuration } from './videoTimeline.ts';
import {
  VIDEO_MAX_DURATION_MS,
  type VideoExportSettings,
  type VideoProgress,
  type VideoResolutionId,
  type VideoVoiceFallback,
} from './videoTypes.ts';
import { VideoVoiceField } from './VideoVoiceField.tsx';

export interface VideoExportDialogProps {
  readonly map: Schema<'MapView'>;
  readonly onClose: () => void;
  readonly deps?: VideoRuntimeDeps;
}

const RESOLUTIONS: readonly VideoResolutionId[] = ['1080p', '720p'];

/** The notice of a video asked with the voice and silent all the same (lot 13). */
const VOICE_NOTICES: Readonly<Record<VideoVoiceFallback, string>> = { failed: 'video.voice.failed', too_long: 'video.voice.too_long' };

interface FormFieldsProps {
  readonly resolution: VideoResolutionId;
  readonly speed: number;
  readonly stepMessages: boolean;
  readonly flowMessages: boolean;
  readonly running: boolean;
  readonly onResolution: (value: VideoResolutionId) => void;
  readonly onSpeed: (value: number) => void;
  readonly onStepMessages: (value: boolean) => void;
  readonly onFlowMessages: (value: boolean) => void;
}

function VideoExportFormFields(props: FormFieldsProps) {
  const { t, i18n } = useTranslation();
  const { resolution, speed, stepMessages, flowMessages, running, onResolution, onSpeed, onStepMessages, onFlowMessages } = props;
  const formatSpeed = (value: number) => `×${new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 }).format(value)}`;
  return (
    <>
      <Field label={t('video.resolution')} testId="export-video-resolution">
        {(control) => (
          <select {...control} value={resolution} disabled={running} onChange={(event) => { onResolution(event.target.value as VideoResolutionId); }}>
            {RESOLUTIONS.map((id) => <option key={id} value={id}>{t(`video.resolution_${id}`)}</option>)}
          </select>
        )}
      </Field>
      <Field label={t('video.speed')} testId="export-video-speed">
        {(control) => (
          <select {...control} value={String(speed)} disabled={running} onChange={(event) => { onSpeed(Number(event.target.value)); }}>
            {SPEEDS.map((val) => <option key={val} value={String(val)}>{formatSpeed(val)}</option>)}
          </select>
        )}
      </Field>
      <label className="check">
        <input type="checkbox" checked={stepMessages} disabled={running} data-testid="export-video-step-messages"
          onChange={(event) => { onStepMessages(event.target.checked); }} />
        <span>{t('video.step_messages')}</span>
      </label>
      <label className="check">
        <input type="checkbox" checked={flowMessages} disabled={running} data-testid="export-video-flow-messages"
          onChange={(event) => { onFlowMessages(event.target.checked); }} />
        <span>{t('video.flow_messages')}</span>
      </label>
    </>
  );
}

/**
 * What the box tells before the export: the steps not translated into the language shown, when there are some and the
 * video is asked with the voice, in desktop mode (3.6, lot 13, task 13.29: the video may play another voice or stay
 * silent on their sentences; the export stays open; a video without voice has nothing of it to tell), and the
 * estimated duration.
 */
function VideoForecast({ untranslatedSteps, estimatedMs }: { untranslatedSteps: number; estimatedMs: number | null }) {
  const { t } = useTranslation();
  return (
    <>
      {untranslatedSteps > 0 && <p className="field-hint" data-testid="export-video-untranslated">{t('video.untranslated', { count: untranslatedSteps })}</p>}
      {estimatedMs !== null && <p className="dialog-note" data-testid="export-video-estimate">{t('video.estimated_duration', { duration: formatVideoDuration(estimatedMs) })}</p>}
    </>
  );
}

export function VideoExportDialog({ map, onClose, deps }: VideoExportDialogProps) {
  const { t } = useTranslation();
  const editor = useEditor();
  const initialPrefs = editor.preferences.getState();
  const initialPresenter = editor.presenter.getState();
  const [fromStepId] = useState<string | null>(initialPresenter.from);
  const [resolution, setResolution] = useState<VideoResolutionId>('1080p');
  const [speed, setSpeed] = useState<number>(initialPresenter.player.speed);
  const [stepMessages, setStepMessages] = useState<boolean>(initialPrefs.presenterStepMessages);
  const [flowMessages, setFlowMessages] = useState<boolean>(initialPrefs.presenterFlowMessages);
  const { voice, withVoice, setWithVoice, setVoiceName } = useDialogVoice();
  const notes = useNotesBox(); // out of the settings the duration is estimated from: a note takes no time and is not said
  const [activeAbort, setActiveAbort] = useState<AbortController | null>(null);
  const [progress, setProgress] = useState<VideoProgress | null>(null);
  const [error, setError] = useState<string | null>(null);

  const running = activeAbort !== null;
  const settings = useMemo<VideoExportSettings>(() => ({ resolution, speed, stepMessages, flowMessages, fromStepId }), [resolution, speed, stepMessages, flowMessages, fromStepId]);
  const { checking, selection } = useCodecProbe(resolution, deps?.probeEnv);
  const { estimatedMs, withinLimit, voice: voiceState, voiceProgress, untranslatedSteps } = useEstimatedDuration(map, settings, running, voice, deps);
  const unsupported = !checking && selection === null;
  const canStart = !running && !checking && selection !== null && map.steps.length > 0 && withinLimit && estimatedMs !== null && voiceState !== 'preparing';
  const maxMinutes = Math.round(VIDEO_MAX_DURATION_MS / 60_000);

  useEffect(() => () => { activeAbort?.abort(); }, [activeAbort]);
  useEffect(() => { if (running) document.querySelector<HTMLButtonElement>('[data-testid="export-video-cancel"]')?.focus(); }, [running]);

  const handleClose = () => { activeAbort?.abort(); onClose(); };

  const handleStart = () => {
    if (!canStart) return;
    const controller = new AbortController();
    setError(null);
    setActiveAbort(controller);
    setProgress({ phase: 'preparing', completedFrames: 0, totalFrames: 1, sceneIndex: 0, sceneCount: 1 });
    exportPresentationVideo({ editor, map, settings: { ...settings, ...notes.asked }, signal: controller.signal, deps, onProgress: setProgress, ...(voice === null ? {} : { voice }) }).then((files) => {
      if (controller.signal.aborted) return;
      saveVideoExportFiles(files);
      editor.notify(t('export.done'), 'success', undefined, EXPORT_TOAST_KEY);
      if (files.voiceNotice !== undefined) editor.notify(t(VOICE_NOTICES[files.voiceNotice], { max: maxMinutes }), 'info');
      setActiveAbort(null);
      onClose();
    }, (failure: unknown) => {
      setActiveAbort(null);
      setProgress(null);
      if (failure instanceof DOMException && failure.name === 'AbortError') return;
      setError(videoFailureMessage(failure, maxMinutes, t));
    });
  };

  const percent = progress === null ? 0 : Math.min(100, Math.round((progress.completedFrames / Math.max(1, progress.totalFrames)) * 100));
  const footer = (
    <>
      <Button testId="export-video-cancel" variant="secondary" onClick={handleClose}>{t('app.cancel')}</Button>
      {!running && <Button testId="export-video-confirm" variant="primary" disabled={!canStart} onClick={handleStart}>{t('video.export_button')}</Button>}
    </>
  );

  return (
    <Dialog title={t('video.title')} testId="export-video" onClose={handleClose} footer={footer}>
      <p className="muted">{t('video.help')}</p>
      {unsupported && <p className="message-error" role="alert" data-testid="export-video-unsupported">{t('video.unsupported')}</p>}
      {selection?.fallbackNotice === true && <p className="field-hint" data-testid="export-video-webm">{t('video.webm_fallback')}</p>}
      <VideoExportFormFields resolution={resolution} speed={speed} stepMessages={stepMessages} flowMessages={flowMessages}
        running={running} onResolution={setResolution} onSpeed={setSpeed} onStepMessages={setStepMessages} onFlowMessages={setFlowMessages} />
      <ExportNoteOptions map={map} box={notes} disabled={running} />
      {editor.desktop && <VideoVoiceField map={map} checked={withVoice} running={running} state={voiceState} progress={voiceProgress} onChecked={setWithVoice} onVoice={setVoiceName}
        videoVoices={deps?.videoVoices ?? hostVideoVoices} />}
      <VideoForecast untranslatedSteps={editor.desktop && withVoice ? untranslatedSteps : 0} estimatedMs={estimatedMs} />
      {!withinLimit && <p className="message-error" role="alert" data-testid="export-video-too-long">{t('video.too_long', { max: maxMinutes })}</p>}
      {running && progress !== null && (
        <div data-testid="export-video-progress">
          <progress aria-label={t('video.title')} value={progress.completedFrames} max={Math.max(1, progress.totalFrames)} />
          <p className="field-hint" role="status" aria-live="polite">{t('video.progress', { percent, current: progress.completedFrames, total: progress.totalFrames })}</p>
        </div>
      )}
      {error !== null && <p className="message-error" role="alert" data-testid="export-video-error">{error}</p>}
    </Dialog>
  );
}
