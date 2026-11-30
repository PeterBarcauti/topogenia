// videoDialogHooks.ts
// What the dialog of the presentation video reads (ADR 131, lot 13): the codec the browser offers for the resolution, and the estimated duration computed only when the settings change (never in a render loop or during encoding), with the voice ticked made again once its sentences are said, and how far the voice is.

import { useEffect, useMemo, useState } from 'react';
import type { useTranslation } from 'react-i18next';
import type { Schema } from '../../../api/client.ts';
import { messageOf } from '../../../shared/i18n/errorMessage.ts';
import type { CommentLine } from '../presenter/model/script.ts';
import { useEditor } from '../state/EditorContext.tsx';
import type { MapEditor } from '../state/editor.ts';
import { selectVideoCodec, type EncoderProbeEnvironment } from './videoCodecs.ts';
import { loadMapComments, prepareVideoTimeline, type VideoRuntimeDeps } from './videoExporter.ts';
import { createSpeechCache, voiceMsOf } from './videoSpeech.ts';
import {
  VideoDurationExceededError,
  VideoEncodingError,
  VideoUnsupportedError,
  type VideoCodecSelection,
  type VideoExportSettings,
  type VideoResolutionId,
} from './videoTypes.ts';
import { soundsOf, type VideoVoice } from './videoVoice.ts';

interface ProbeResult {
  readonly resolution: VideoResolutionId;
  readonly probeEnv: EncoderProbeEnvironment | undefined;
  readonly selection: VideoCodecSelection | null;
}

export function useCodecProbe(resolution: VideoResolutionId, probeEnv?: EncoderProbeEnvironment): { checking: boolean; selection: VideoCodecSelection | null } {
  const [resolved, setResolved] = useState<ProbeResult | null>(null);
  useEffect(() => {
    let live = true;
    selectVideoCodec(resolution, probeEnv).then((selection) => {
      if (live) setResolved({ resolution, probeEnv, selection });
    }, () => {
      if (live) setResolved({ resolution, probeEnv, selection: null });
    });
    return () => {
      live = false;
    };
  }, [resolution, probeEnv]);
  const current = resolved !== null && resolved.resolution === resolution && resolved.probeEnv === probeEnv;
  return { checking: !current, selection: current ? resolved.selection : null };
}

/**
 * How far the voice of the estimate is: not asked, its sentences being asked, all said, one not obtained (or the estimate
 * failed unexpectedly), or the video with the voice over the ceiling; in the last two the video will be silent, the
 * export open all the same.
 */
export type VoiceEstimate = 'off' | 'preparing' | 'ready' | 'failed' | 'too_long';

export interface DurationEstimate {
  readonly estimatedMs: number | null;
  readonly withinLimit: boolean;
  readonly voice: VoiceEstimate;
}

interface EstimateAsked {
  readonly editor: MapEditor;
  readonly map: Schema<'MapView'>;
  readonly settings: VideoExportSettings;
  readonly comments: Readonly<Record<string, readonly CommentLine[]>>;
  readonly voice: VideoVoice | null;
  readonly deps: VideoRuntimeDeps;
  readonly signal: AbortSignal;
}

/** The duration of the silent video, then, with the voice ticked, the one of the video timed on its sentences said; each given as soon as known. */
async function estimateNow(asked: EstimateAsked, give: (estimate: DurationEstimate) => void): Promise<void> {
  const { editor, map, settings, comments, voice, signal } = asked;
  const stopped = (): boolean => signal.aborted;
  const silent = await prepareVideoTimeline(editor, map, settings, comments);
  if (stopped()) return;
  const speaking = voice !== null && silent.withinLimit;
  give({ estimatedMs: silent.totalDurationMs, withinLimit: silent.withinLimit, voice: speaking ? 'preparing' : 'off' });
  if (!speaking) return;
  const sounds = await soundsOf(silent, map.id, voice, asked.deps, signal);
  if (stopped()) return;
  if (sounds === null) {
    give({ estimatedMs: silent.totalDurationMs, withinLimit: silent.withinLimit, voice: 'failed' });
    return;
  }
  const voiced = await prepareVideoTimeline(editor, map, settings, comments, voiceMsOf(sounds));
  if (stopped()) return;
  // Over the ceiling with the voice, the video is the silent one (rule 3 of the lot 13): its duration, and the export open.
  give(voiced.withinLimit
    ? { estimatedMs: voiced.totalDurationMs, withinLimit: true, voice: 'ready' }
    : { estimatedMs: silent.totalDurationMs, withinLimit: silent.withinLimit, voice: 'too_long' });
}

/** An estimate and what it was made for: a voice ticked whose estimate is not made yet is being prepared. */
interface MadeEstimate {
  readonly settings: VideoExportSettings | null;
  readonly voice: VideoVoice | null;
  readonly value: DurationEstimate;
}

export function useEstimatedDuration(
  map: Schema<'MapView'>,
  settings: VideoExportSettings,
  running: boolean,
  voice: VideoVoice | null,
  deps: VideoRuntimeDeps | undefined,
): DurationEstimate {
  const editor = useEditor();
  const [comments, setComments] = useState<{ mapId: string; lines: Readonly<Record<string, readonly CommentLine[]>> } | null>(null);
  const [estimate, setEstimate] = useState<MadeEstimate>({ settings: null, voice: null, value: { estimatedMs: null, withinLimit: true, voice: 'off' } });

  useEffect(() => {
    const control = new AbortController();
    loadMapComments(editor.comments, map.id, control.signal).then((loaded) => {
      if (!control.signal.aborted) setComments({ mapId: map.id, lines: loaded });
    }, () => {
      if (!control.signal.aborted) setComments({ mapId: map.id, lines: {} });
    });
    return () => {
      control.abort();
    };
  }, [editor, map.id]);

  const readyLines = comments !== null && comments.mapId === map.id ? comments.lines : null;
  useEffect(() => {
    if (running || readyLines === null) return undefined;
    const control = new AbortController();
    const give = (value: DurationEstimate) => { setEstimate({ settings, voice, value }); };
    // An estimate that fails unexpectedly is made all the same (lot 14, K4): the duration known, the voice failed, so that
    // the export stays open and makes the silent video; a cut estimate gives nothing.
    const failed = () => {
      if (!control.signal.aborted) setEstimate((made) => ({ settings, voice, value: { ...made.value, voice: voice === null ? 'off' : 'failed' } }));
    };
    estimateNow({ editor, map, settings, comments: readyLines, voice, deps: deps ?? {}, signal: control.signal }, give).catch(failed);
    return () => {
      control.abort();
    };
  }, [editor, map, settings, readyLines, running, voice, deps]);

  const made = estimate.settings === settings && estimate.voice === voice;
  return voice !== null && !made ? { ...estimate.value, voice: 'preparing' } : estimate.value;
}

export interface DialogVoice {
  /** The voice asked for the export and the estimate: null while the box is unticked or not offered. */
  readonly voice: VideoVoice | null;
  readonly withVoice: boolean;
  readonly setWithVoice: (checked: boolean) => void;
  /** Told by the box: the voice of the computer it reads with, null while it is not offered. */
  readonly setVoiceName: (name: string | null) => void;
}

/** The box « With the voice » of the dialog (lot 13): unticked at first; the voice asked keeps the sentences obtained for the estimate, which the export takes again. */
export function useDialogVoice(): DialogVoice {
  const [withVoice, setWithVoice] = useState(false);
  const [voiceName, setVoiceName] = useState<string | null>(null);
  const [sounds] = useState(createSpeechCache);
  const voice = useMemo(() => (withVoice && voiceName !== null ? { name: voiceName, cache: sounds } : null), [withVoice, voiceName, sounds]);
  return { voice, withVoice, setWithVoice, setVoiceName };
}

export function videoFailureMessage(failure: unknown, maxMinutes: number, t: ReturnType<typeof useTranslation>['t']): string {
  if (failure instanceof VideoDurationExceededError) return t('video.too_long', { max: maxMinutes });
  if (failure instanceof VideoUnsupportedError) return t('video.unsupported');
  if (failure instanceof VideoEncodingError) return t('video.failed');
  return messageOf(failure);
}
