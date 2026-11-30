// VideoVoiceField.tsx
// The box « With the voice » of the export of the presentation video (lot 13, V3), shown in desktop mode only: offered when the voice the presentation reads with is a voice of the computer (a voice of Windows), unticked at first, a short line naming that voice; while its sentences are asked, when one cannot be obtained, and when the voice would take the video over 30 minutes (silent then, the export open), a line says so.

import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { Schema } from '../../../api/client.ts';
import { useEditor } from '../state/EditorContext.tsx';
import { VIDEO_MAX_DURATION_MS } from './videoTypes.ts';
import type { VoiceEstimate } from './videoDialogHooks.ts';
import { useVideoVoice } from './useVideoVoice.ts';

export interface VideoVoiceFieldProps {
  readonly map: Schema<'MapView'>;
  readonly checked: boolean;
  readonly running: boolean;
  readonly state: VoiceEstimate;
  readonly onChecked: (checked: boolean) => void;
  /** The voice of the computer the box reads with, told to the dialog: null while the box is not offered. */
  readonly onVoice: (name: string | null) => void;
}

export function VideoVoiceField({ map, checked, running, state, onChecked, onVoice }: VideoVoiceFieldProps) {
  const { t } = useTranslation();
  const editor = useEditor();
  const name = useVideoVoice(editor, map);
  useEffect(() => {
    onVoice(name);
  }, [name, onVoice]);
  if (name === null) return null;
  return (
    <>
      <label className="check">
        <input type="checkbox" checked={checked} disabled={running} data-testid="export-video-voice"
          onChange={(event) => { onChecked(event.target.checked); }} />
        <span>{t('video.voice.label')}</span>
      </label>
      <p className="field-hint" data-testid="export-video-voice-hint">{t('video.voice.hint', { name })}</p>
      <div aria-live="polite">
        {checked && state === 'preparing' && <p className="field-hint" data-testid="export-video-voice-preparing">{t('video.voice.preparing')}</p>}
        {checked && state === 'failed' && <p className="field-hint" data-testid="export-video-voice-failed">{t('video.voice.failed')}</p>}
        {checked && state === 'too_long' && (
          <p className="field-hint" data-testid="export-video-voice-too-long">{t('video.voice.too_long', { max: Math.round(VIDEO_MAX_DURATION_MS / 60_000) })}</p>
        )}
      </div>
    </>
  );
}
