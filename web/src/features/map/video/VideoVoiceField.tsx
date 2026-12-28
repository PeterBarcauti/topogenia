// VideoVoiceField.tsx
// The box « With the voice » of the export of the presentation video (lot 13, V3), shown in desktop mode only: offered when the voice the presentation reads with is a voice of the computer (a voice of Windows), unticked at first, a short line naming that voice; while its sentences are asked (with how many are settled among those a voice says, as a count and a bar, 3.6, lot 13, task 13.29), when one cannot be obtained, and when the voice would take the video over 30 minutes (silent then, the export open), a line says so. With the optional pack VOICEVOX Nemo and a text in Japanese (3.6, lot 12, A3), a list offers its voices beside the voice of the presentation, the one chosen kept.

import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useStore } from 'zustand';
import type { Schema } from '../../../api/client.ts';
import { aside, labelled } from '../../../shared/i18n/assembly.ts';
import { useLocalVoices } from '../presenter/localVoices.ts';
import { useEditor } from '../state/EditorContext.tsx';
import { useNemoVoices, type VideoVoiceSource } from './nemoVoices.ts';
import { VideoNemoChoice } from './VideoNemoChoice.tsx';
import { VIDEO_MAX_DURATION_MS } from './videoTypes.ts';
import type { VoiceEstimate } from './videoDialogHooks.ts';
import type { SoundProgress } from './videoSpeech.ts';
import { useOtherVideoVoices, useVideoVoice } from './useVideoVoice.ts';

export interface VideoVoiceFieldProps {
  readonly map: Schema<'MapView'>;
  readonly checked: boolean;
  readonly running: boolean;
  readonly state: VoiceEstimate;
  /** How far the sentences of the voice are while they are asked (3.6, lot 13, task 13.29): null while not known. */
  readonly progress: SoundProgress | null;
  readonly onChecked: (checked: boolean) => void;
  /**
   * The voice the box reads with, told to the dialog, and whether it is a voice of the video alone, whose credits end the
   * video: null while the box is not offered; with the voices of the computer for the other languages the map is written
   * in (3.6, lot 13, task 13.29), which read the texts left in them.
   */
  readonly onVoice: (name: string | null, credited: boolean, others?: Readonly<Record<string, string>>) => void;
  /** Where the voices of the video alone are asked (3.6, lot 12, A3): the host, a fake in the tests. */
  readonly videoVoices: VideoVoiceSource;
}

/**
 * The line of a voice being prepared (3.6, lot 13, task 13.29): the count of the sentences settled among those a voice
 * says, and its bar, as soon as they are known and there is one at least; the short line without number until then. The
 * count is read in the polite region the line stands in, as the progress of the export is; no time left is told, none
 * is known. The line is one same paragraph from the short text to the count: its text alone changes.
 */
function VoicePreparing({ progress }: { progress: SoundProgress | null }) {
  const { t } = useTranslation();
  const counted = progress !== null && progress.total > 0 ? progress : null;
  return (
    <>
      {counted !== null && <progress aria-label={t('video.voice.preparing')} data-testid="export-video-voice-progress" value={counted.done} max={counted.total} />}
      <p className="field-hint" data-testid="export-video-voice-preparing">
        {counted === null ? t('video.voice.preparing') : t('video.voice.preparing_progress', { done: counted.done, total: counted.total })}
      </p>
    </>
  );
}

export function VideoVoiceField({ map, checked, running, state, progress, onChecked, onVoice, videoVoices }: VideoVoiceFieldProps) {
  const { t } = useTranslation();
  const editor = useEditor();
  const name = useVideoVoice(editor, map);
  // A local voice of the product is said under the name of the product, read on the computer (3.6, lot 12).
  const ofProduct = useLocalVoices(editor).some((one) => one.name === name);
  // The voices of the video alone (3.6, lot 12, A3): the one kept if it is still offered, else the voice of the presentation.
  const nemo = useNemoVoices(editor, videoVoices);
  const kept = useStore(editor.preferences, (prefs) => prefs.videoVoiceName);
  const chosen = nemo.some((one) => one.name === kept) ? kept : name ?? nemo[0]?.name ?? null;
  const credited = chosen !== null && chosen !== name;
  const others = useOtherVideoVoices(editor, map);
  useEffect(() => {
    onVoice(chosen, credited, others);
  }, [chosen, credited, others, onVoice]);
  if (chosen === null) return null;
  const choose = (picked: string) => { editor.preferences.getState().setVideoVoiceName(picked === name ? null : picked); };
  return (
    <>
      <label className="check">
        <input type="checkbox" checked={checked} disabled={running} data-testid="export-video-voice"
          onChange={(event) => { onChecked(event.target.checked); }} />
        <span>{t('video.voice.label')}</span>
      </label>
      {nemo.length > 0
        ? <VideoNemoChoice presentation={name} presentationLabel={ofProduct ? aside(t('app.name'), t('presenter.voice.local'), t) : (name ?? '')} voices={nemo} chosen={chosen}
            credited={credited} running={running} onChosen={choose} />
        : <p className="field-hint" data-testid="export-video-voice-hint">{ofProduct ? labelled(t('presenter.voice.label'), aside(t('app.name'), t('presenter.voice.local'), t), t) : t('video.voice.hint', { name })}</p>}
      <div aria-live="polite">
        {checked && state === 'preparing' && <VoicePreparing progress={progress} />}
        {checked && state === 'failed' && <p className="field-hint" data-testid="export-video-voice-failed">{t('video.voice.failed')}</p>}
        {checked && state === 'too_long' && (
          <p className="field-hint" data-testid="export-video-voice-too-long">{t('video.voice.too_long', { max: Math.round(VIDEO_MAX_DURATION_MS / 60_000) })}</p>
        )}
      </div>
    </>
  );
}
