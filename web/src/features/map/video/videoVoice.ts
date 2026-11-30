// videoVoice.ts
// The voice of an export of the presentation video (lot 13, V3): the sentences said by the voice of Windows chosen, the scenes timed again on them, the sound track encoded for the container; anything that fails on the way (a sentence not obtained, no encoder of sound, a video with the voice over the ceiling; the assembler that refuses the track, `videoExporter.ts`) gives the silent video and its notice, never a failed export.

import { encodeSoundTrack, placementsOf, selectSoundCodec, trackFramesOf, type EncodedSoundTrack, type SoundRuntimeDeps } from './videoSound.ts';
import { createSpeechCache, decodeSound, hostSpeech, obtainSounds, voiceMsOf, type SoundDecoder, type SpeechCache, type SpeechSource, type SpokenSound } from './videoSpeech.ts';
import type { VideoTimeline } from './videoTimeline.ts';
import type { VideoContainer, VideoVoiceFallback } from './videoTypes.ts';

/** The voice asked for a video: the name of the voice of the computer chosen for the presentation, and the sentences already obtained. */
export interface VideoVoice {
  readonly name: string;
  readonly cache?: SpeechCache;
}

/** What the voice of the video is asked of and made with: the host and the browser, fakes in the tests. */
export interface VoiceRuntimeDeps extends SoundRuntimeDeps {
  readonly speech?: SpeechSource;
  readonly decodeSound?: SoundDecoder;
}

export interface VoicedInput {
  readonly mapId: string;
  readonly voice: VideoVoice;
  /** The timeline of the silent video, which gives the sentences. */
  readonly silent: VideoTimeline;
  /** The timeline made again with the time of each sentence said. */
  readonly retime: (voiceMs: ReadonlyMap<string, number>) => Promise<VideoTimeline>;
  readonly container: VideoContainer;
  readonly deps: VoiceRuntimeDeps;
  readonly signal: AbortSignal;
}

/** The video with its voice, or the silent one and why. */
export type VoicedVideo =
  | { readonly timeline: VideoTimeline; readonly track: EncodedSoundTrack }
  | { readonly timeline: VideoTimeline; readonly track: null; readonly notice: VideoVoiceFallback };

/**
 * The sound of each sentence of a silent timeline said by the voice asked, at its speed (the estimate of the dialog,
 * the export): by the host and the decoding of the browser, fakes in the tests; null when one is not obtained.
 */
export function soundsOf(silent: VideoTimeline, mapId: string, voice: VideoVoice, deps: VoiceRuntimeDeps, signal: AbortSignal): Promise<ReadonlyMap<string, SpokenSound> | null> {
  return obtainSounds({
    mapId, voice: voice.name, speed: silent.speed, t: silent.t, lines: silent.scenes.flatMap((plan) => plan.lines),
    speech: deps.speech ?? hostSpeech, decode: deps.decodeSound ?? decodeSound, cache: voice.cache ?? createSpeechCache(), signal,
  });
}

const silentVideo = (input: VoicedInput, notice: VideoVoiceFallback): VoicedVideo => ({ timeline: input.silent, track: null, notice });

async function voiceOf(input: VoicedInput): Promise<VoicedVideo> {
  const { deps, signal } = input;
  const codec = await selectSoundCodec(input.container, deps.audioProbe);
  if (codec === null) return silentVideo(input, 'failed');
  const sounds = await soundsOf(input.silent, input.mapId, input.voice, deps, signal);
  if (sounds === null) return silentVideo(input, 'failed');
  const timeline = await input.retime(voiceMsOf(sounds));
  if (!timeline.withinLimit) return silentVideo(input, 'too_long');
  const track = await encodeSoundTrack({ placements: placementsOf(timeline, sounds), totalFrames: trackFramesOf(timeline), codec, decode: deps.decodeSound ?? decodeSound, deps, signal });
  return { timeline, track };
}

/**
 * The video with the voice asked: its timeline on the sentences said and its sound track; else the silent video and its
 * notice, also when anything on the way of the voice fails unexpectedly (lot 14, K4). A cancellation is thrown.
 */
export async function voicedVideo(input: VoicedInput): Promise<VoicedVideo> {
  try {
    return await voiceOf(input);
  } catch (failure) {
    if (input.signal.aborted) throw failure;
    return silentVideo(input, 'failed');
  }
}
