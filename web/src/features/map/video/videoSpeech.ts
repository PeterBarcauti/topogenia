// videoSpeech.ts
// The sentences of the presentation video said aloud (lot 13, V3): each one asked of the host in WAV by the voice of Windows chosen for the presentation (`POST /api/maps/{id}/speech`, nothing leaves the computer), at the speed of the export, decoded to know its length, kept for the export once obtained; one sentence not obtained and the video is silent.

import { ApiError, INVALID_REPLY } from '../../../api/errors.ts';
import { send } from '../../../api/request.ts';
import type { Translate } from '../../../shared/i18n/i18n.ts';
import { SPEEDS } from '../presenter/model/player.ts';
import { spokenOf } from '../presenter/model/voice.ts';

/** The rate of the sound of the video: the decoding brings every sentence to it, Opus and AAC both take it. */
export const VOICE_SAMPLE_RATE = 48_000;

/** What the host is asked to say: the sentence as the voice says it, the name of the voice of the browser, the speed. */
export interface SpeechRequest {
  readonly text: string;
  readonly voice: string;
  readonly rate: number;
}

/** Where a sentence is said: the host, a fake in the tests. Gives the WAV; a refusal, no answer or a cancellation is thrown. */
export type SpeechSource = (mapId: string, request: SpeechRequest, signal: AbortSignal) => Promise<ArrayBuffer>;

/**
 * The route of the host, called by hand until the contract generated knows it (lot 13, V1 gives it; to be replaced at
 * the merge by `api.post`): sent by the client of the API with its guards (anti-CSRF header, language, refusals
 * normalised), at the relative address of the route. The client reads the WAV as a file once the contract lists the
 * route (`EXCHANGES`); before that its reply is refused here, and the video is silent.
 */
export const hostSpeech: SpeechSource = async (mapId, request, signal) => {
  const reply = await send('post', '/api/maps/{id}/speech', { path: { id: mapId }, body: request, signal });
  if (!(reply instanceof Blob)) throw new ApiError(0, INVALID_REPLY, '');
  return reply.arrayBuffer();
};

/** Decodes a WAV into its samples at {@link VOICE_SAMPLE_RATE}, one channel: the browser, a fake in the tests. It may consume the bytes it is given. */
export type SoundDecoder = (wav: ArrayBuffer) => Promise<Float32Array>;

/** The decoding of the browser (`decodeAudioData`), brought to the rate of the video, the channels mixed into one. */
export const decodeSound: SoundDecoder = async (wav) => {
  const decoded = await new OfflineAudioContext(1, 1, VOICE_SAMPLE_RATE).decodeAudioData(wav);
  if (decoded.numberOfChannels === 1) return decoded.getChannelData(0);
  const mixed = new Float32Array(decoded.length);
  for (let channel = 0; channel < decoded.numberOfChannels; channel++) {
    decoded.getChannelData(channel).forEach((sample, index) => {
      mixed[index] = (mixed[index] ?? 0) + sample / decoded.numberOfChannels;
    });
  }
  return mixed;
};

/** A sentence said: its WAV as the host gave it, decoded again when the track is made, and its length in samples at {@link VOICE_SAMPLE_RATE}. */
export interface SpokenSound {
  readonly wav: ArrayBuffer;
  readonly frames: number;
}

/** The sentences obtained, by voice, speed and text: the dialog asks them for its estimate, the export takes them again without asking twice. */
export type SpeechCache = Map<string, Promise<SpokenSound>>;

export const createSpeechCache = (): SpeechCache => new Map();

/** The speed of the voice: the speed of the export, within those of the presentation, as the presentation says it. */
export const speechRate = (speed: number): number => Math.min(SPEEDS[SPEEDS.length - 1] ?? 1, Math.max(SPEEDS[0] ?? 1, speed));

export interface SoundsAsked {
  readonly mapId: string;
  readonly voice: string;
  readonly speed: number;
  readonly t: Translate;
  /** The sentences of the video as they are shown, in their order; a sentence twice is asked once. */
  readonly lines: readonly string[];
  readonly speech: SpeechSource;
  readonly decode: SoundDecoder;
  readonly cache: SpeechCache;
  readonly signal: AbortSignal;
}

const isAbort = (failure: unknown): boolean => failure instanceof DOMException && failure.name === 'AbortError';

/**
 * The sound of one sentence, from the cache or asked now. Asked by another (the estimate of the dialog) and cancelled
 * by it, it is asked again for this one; any other failure is thrown, and leaves the cache so that a later export asks
 * again.
 */
async function soundOf(asked: SoundsAsked, request: SpeechRequest): Promise<SpokenSound> {
  const key = `${request.voice}\n${String(request.rate)}\n${request.text}`;
  const aborted = (): boolean => asked.signal.aborted;
  for (;;) {
    if (aborted()) throw new DOMException('The voice of the video was cancelled.', 'AbortError');
    const cached = asked.cache.get(key);
    const pending = cached ?? asked.speech(asked.mapId, request, asked.signal)
      .then(async (wav) => ({ wav, frames: (await asked.decode(wav.slice(0))).length }));
    if (cached === undefined) {
      asked.cache.set(key, pending);
      pending.catch(() => {
        if (asked.cache.get(key) === pending) asked.cache.delete(key);
      });
    }
    try {
      return await pending;
    } catch (failure) {
      if (cached === undefined || !isAbort(failure) || aborted()) throw failure;
    }
  }
}

/**
 * The sound of each sentence, by the sentence as shown, asked one after the other; a sentence with nothing to say (its
 * text blank) has none. Null as soon as one is not obtained (refused, voice not installed, no answer, not decoded): the
 * video is then silent. A cancellation of the export is thrown as it is.
 */
export async function obtainSounds(asked: SoundsAsked): Promise<ReadonlyMap<string, SpokenSound> | null> {
  const rate = speechRate(asked.speed);
  const sounds = new Map<string, SpokenSound>();
  try {
    for (const line of new Set(asked.lines)) {
      const text = spokenOf(line, asked.t).trim();
      if (text !== '') sounds.set(line, await soundOf(asked, { text, voice: asked.voice, rate }));
    }
  } catch (failure) {
    if (asked.signal.aborted) throw failure;
    return null;
  }
  return sounds;
}

/** The time each sentence takes said, in milliseconds, by the sentence as shown: what the scenes of the video are timed on. */
export function voiceMsOf(sounds: ReadonlyMap<string, SpokenSound>): ReadonlyMap<string, number> {
  return new Map([...sounds].map(([line, sound]) => [line, (sound.frames * 1000) / VOICE_SAMPLE_RATE]));
}
