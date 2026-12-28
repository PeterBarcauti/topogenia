// videoSpeech.ts
// The sentences of the presentation video said aloud (lot 13, V3): each one asked of the host in WAV by the voice of Windows chosen for the presentation (`POST /api/maps/{id}/speech`, nothing leaves the computer), at the speed of the export, decoded to know its length, kept for the export once obtained, how far they are told after each one (3.6, lot 13, task 13.29); one sentence of the voice of the language shown not obtained and the video is silent; each sentence said by the voice of the language it is really written in, a sentence without such a voice not said, and one the voice of another language cannot say shown in silence alone, the rest of the video keeping its voice (3.6, lot 13, task 13.29).

import { api } from '../../../api/client.ts';
import { SPEEDS } from '../presenter/model/player.ts';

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

/** The route of the host, by the client of the contract: its guards (anti-CSRF header, language, refusals normalised) apply, and the WAV is read as a file. */
export const hostSpeech: SpeechSource = async (mapId, request, signal) =>
  (await api.post('/api/maps/{id}/speech', { path: { id: mapId }, body: request, signal })).arrayBuffer();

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

/** What sets apart, in the key of a sound, the language of a sentence from its text: a sign of private use, never in a text. */
const KEY_MARK = String.fromCodePoint(0xe001);

/**
 * What the sound of a sentence of the video is kept by (3.6, lot 13, task 13.29): its text as shown when it is written
 * in the language shown; its language with it when it is really written in another one, so that the same words in two
 * languages are two sounds; a key no sound ever has for a sentence of no single language (`null`), which is never said.
 */
export function soundKeyOf(line: string, language: string | null, shown: string): string {
  if (language === null) return `${KEY_MARK}${line}`;
  return language.toLowerCase() === shown.toLowerCase() ? line : `${language.toLowerCase()}${KEY_MARK}${line}`;
}

/** A sentence of the video to say: the key its sound is kept by, its text as the voice says it, the voice that says it. */
export interface SentenceToSay {
  readonly key: string;
  readonly text: string;
  readonly voice: string;
  /**
   * Said by the voice of another language than the one shown (a text not translated): when that voice cannot say it,
   * this sentence alone has no sound and is shown in silence, the video keeps its voice.
   */
  readonly aside?: boolean;
}

/**
 * How far the sentences of a video are (3.6, lot 13, task 13.29): those settled among those a voice is asked. A sentence
 * no voice says, one with nothing to say and one said twice are not counted; a sentence left without sound because the
 * voice of another language cannot speak is settled all the same.
 */
export interface SoundProgress {
  readonly done: number;
  readonly total: number;
}

export interface SoundsAsked {
  readonly mapId: string;
  readonly speed: number;
  /** The sentences of the video that a voice says, in their order, each with its voice; a sentence twice is asked once. */
  readonly sentences: readonly SentenceToSay[];
  readonly speech: SpeechSource;
  readonly decode: SoundDecoder;
  readonly cache: SpeechCache;
  readonly signal: AbortSignal;
  /** Told once before the first sentence, then after each sentence settled: the box of the dialog shows it. */
  readonly onProgress?: (progress: SoundProgress) => void;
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

/** The sentences a voice is really asked, in their order: those with something to say, each key once. */
function sentencesOnce(sentences: readonly SentenceToSay[]): SentenceToSay[] {
  const keys = new Set<string>();
  return sentences.filter((sentence) => {
    if (sentence.text.trim() === '' || keys.has(sentence.key)) return false;
    keys.add(sentence.key);
    return true;
  });
}

/**
 * The sound of each sentence, by its key, asked one after the other of its own voice; a sentence with nothing to say (its
 * text blank) has none. Null as soon as one of the voice of the language shown is not obtained (refused, voice not
 * installed, no answer, not decoded): the video is then silent. A sentence of the voice of another language (`aside`)
 * not obtained has no sound, alone: it is shown in silence for its time to be read, and that voice, which the host
 * cannot make speak, is asked nothing more. A cancellation of the export is thrown as it is. How far the sentences are
 * is told to `onProgress`, never once one of the voice of the language shown is not obtained.
 */
export async function obtainSounds(asked: SoundsAsked): Promise<ReadonlyMap<string, SpokenSound> | null> {
  const rate = speechRate(asked.speed);
  const sounds = new Map<string, SpokenSound>();
  const mute = new Set<string>();
  const toSay = sentencesOnce(asked.sentences);
  const tell = (done: number): void => { asked.onProgress?.({ done, total: toSay.length }); };
  tell(0);
  for (const [index, sentence] of toSay.entries()) {
    if (!mute.has(sentence.voice)) {
      try {
        sounds.set(sentence.key, await soundOf(asked, { text: sentence.text.trim(), voice: sentence.voice, rate }));
      } catch (failure) {
        if (asked.signal.aborted) throw failure;
        if (sentence.aside !== true) return null;
        mute.add(sentence.voice);
      }
    }
    tell(index + 1);
  }
  return sounds;
}

/** The time each sentence takes said, in milliseconds, by the key of its sound (`soundKeyOf`): what the scenes of the video are timed on. */
export function voiceMsOf(sounds: ReadonlyMap<string, SpokenSound>): ReadonlyMap<string, number> {
  return new Map([...sounds].map(([line, sound]) => [line, (sound.frames * 1000) / VOICE_SAMPLE_RATE]));
}
