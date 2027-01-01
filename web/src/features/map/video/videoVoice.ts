// videoVoice.ts
// The voice of an export of the presentation video (lot 13, V3): the sentences said by the voice of Windows chosen, each one by the voice of the language it is really written in and never by the voice of another language (3.6, lot 13, task 13.29: a text left in the language it was entered in is said by the voice of that language when the computer has one, else shown in silence), the scenes timed again on them, the sound track encoded for the container; anything that fails on the way (a sentence not obtained, no encoder of sound, a video with the voice over the ceiling; the assembler that refuses the track, `videoExporter.ts`) gives the silent video and its notice, never a failed export.

import type { VideoVoiceSource } from './nemoVoices.ts';
import { encodeSoundTrack, placementsOf, selectSoundCodec, trackFramesOf, type EncodedSoundTrack, type SoundRuntimeDeps } from './videoSound.ts';
import {
  createSpeechCache, decodeSound, hostSpeech, obtainSounds, soundKeyOf, voiceMsOf, type SentenceToSay, type SoundDecoder, type SoundProgress, type SpeechCache, type SpeechSource, type SpokenSound,
} from './videoSpeech.ts';
import { saidBefore } from '../presenter/sentenceChain.ts';
import type { VideoTimeline } from './videoTimeline.ts';
import type { VideoContainer, VideoVoiceFallback } from './videoTypes.ts';

/** The voice asked for a video: the name of the voice of the computer chosen for the presentation, and the sentences already obtained. */
export interface VideoVoice {
  readonly name: string;
  readonly cache?: SpeechCache;
  /** A voice of the video alone (VOICEVOX Nemo, 3.6, lot 12, A3): its credits end the video when it speaks. */
  readonly credited?: boolean;
  /**
   * The voices of the computer that read the other languages the map is written in, by language (3.6, lot 13, task
   * 13.29): a sentence left in one of them is said by its voice, never by `name`; without one it is shown in silence.
   */
  readonly others?: Readonly<Record<string, string>>;
}

const sameLanguage = (one: string, other: string): boolean => one.toLowerCase() === other.toLowerCase();

/** The voice that says a sentence really written in a language: the one asked for the language shown, the one of another language, none. */
function voiceIn(voice: VideoVoice, language: string | null, shown: string): string | null {
  if (language === null) return null;
  if (sameLanguage(language, shown)) return voice.name;
  return Object.entries(voice.others ?? {}).find(([of]) => sameLanguage(of, language))?.[1] ?? null;
}

/**
 * The sentences of a timeline that a voice says, each with its voice and the key of its sound; those no voice says are left out.
 * A sentence cut into several subtitles is said in one go (3.7): its first subtitle bears the sound of the whole, kept by the key of
 * the whole sentence, so that two sentences that start alike never share a sound; the next ones bear none.
 */
export function sentencesToSay(timeline: VideoTimeline, voice: VideoVoice): SentenceToSay[] {
  return timeline.scenes.flatMap((plan) => plan.segments.flatMap((segment, index): SentenceToSay[] => {
    const by = voiceIn(voice, segment.actualLanguage, timeline.language);
    if (by === null || saidBefore(plan.segments, index)) return [];
    const aside = segment.actualLanguage !== null && !sameLanguage(segment.actualLanguage, timeline.language);
    return [{ key: soundKeyOf(segment.onward ?? segment.text, segment.actualLanguage, timeline.language), text: segment.onward ?? segment.spoken, voice: by, ...(aside ? { aside } : {}) }];
  }));
}

/**
 * Whether the voice asked for the language shown is heard in a video (3.6, lot 12, A3; task 13.29): one sentence at
 * least written in that language has a sound. The credits of a voice of the video alone hang on it: there as soon as
 * it spoke once, whatever the other sentences, said by another voice or shown in silence; none when it never spoke.
 */
export function mainVoiceSpoke(timeline: VideoTimeline, sounds: ReadonlyMap<string, SpokenSound>): boolean {
  return timeline.scenes.some((plan) => plan.segments.some((segment, index) =>
    !saidBefore(plan.segments, index) && segment.actualLanguage !== null && sameLanguage(segment.actualLanguage, timeline.language) && (sounds.get(segment.onward ?? segment.text)?.frames ?? 0) > 0));
}

/** What the voice of the video is asked of and made with: the host and the browser, fakes in the tests. */
export interface VoiceRuntimeDeps extends SoundRuntimeDeps {
  readonly speech?: SpeechSource;
  readonly decodeSound?: SoundDecoder;
  /** Where the voices of the video alone are asked (3.6, lot 12, A3): the host by default. */
  readonly videoVoices?: VideoVoiceSource;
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
  /** `credited`: a voice of the video alone spoke in it once at least, its credits end the video. */
  | { readonly timeline: VideoTimeline; readonly track: EncodedSoundTrack; readonly credited: boolean }
  | { readonly timeline: VideoTimeline; readonly track: null; readonly notice: VideoVoiceFallback };

/**
 * The sound of each sentence of a silent timeline said by the voice asked, at its speed (the estimate of the dialog,
 * the export): by the host and the decoding of the browser, fakes in the tests; null when one is not obtained. How far
 * the sentences are is told to `onProgress` (3.6, lot 13, task 13.29), which the dialog shows.
 */
export function soundsOf(
  silent: VideoTimeline, mapId: string, voice: VideoVoice, deps: VoiceRuntimeDeps, signal: AbortSignal, onProgress?: (progress: SoundProgress) => void,
): Promise<ReadonlyMap<string, SpokenSound> | null> {
  return obtainSounds({
    mapId, speed: silent.speed, sentences: sentencesToSay(silent, voice),
    speech: deps.speech ?? hostSpeech, decode: deps.decodeSound ?? decodeSound, cache: voice.cache ?? createSpeechCache(), signal,
    ...(onProgress === undefined ? {} : { onProgress }),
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
  return { timeline, track, credited: input.voice.credited === true && mainVoiceSpoke(timeline, sounds) };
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
