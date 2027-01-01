// localVoices.ts
// The local voices of the product in a presentation (3.6, lot 12): the voices the host reads with on the computer, without the browser and without the network, listed by the host in desktop mode; a sentence is asked of the host as a WAV file and played by the page, the next one asked ahead.

import { useEffect, useState } from 'react';
import { api } from '../../../api/client.ts';
import { ApiError } from '../../../api/errors.ts';
import type { MapEditor } from '../state/editor.ts';
import type { ReaderVoice } from './model/voice.ts';

/** The local voices the host can read with: the host, a fake in the tests. */
export type LocalVoiceSource = (signal: AbortSignal) => Promise<readonly ReaderVoice[]>;

/** The route of the host: each voice by the name the route of a sentence knows it by, and its language. */
export const hostLocalVoices: LocalVoiceSource = async (signal) =>
  (await api.get('/api/speech/voices', { signal })).map((voice) => ({ name: voice.name, lang: voice.language, localService: true, host: true }));

const NONE: readonly ReaderVoice[] = [];

/** The answer of the host by editor: the presentation and the dialog of its video ask it once between them; an answer that failed or gave no voice is asked again. */
const asked = new WeakMap<MapEditor, Promise<readonly ReaderVoice[]>>();

function localVoicesOf(editor: MapEditor): Promise<readonly ReaderVoice[]> {
  const known = asked.get(editor);
  if (known !== undefined) return known;
  const pending = editor.localVoices(new AbortController().signal);
  asked.set(editor, pending);
  // An answer that failed is asked again, and so is an empty one: a voice refused for a moment (its engine checked by an antivirus at its first start) is offered at the next opening.
  pending.then((found) => found.length === 0, () => true).then((again) => {
    if (again && asked.get(editor) === pending) asked.delete(editor);
  }, () => undefined);
  return pending;
}

/**
 * The local voices of the product, read once in desktop mode, and whether they are known: the host answered, or could
 * not be read, or the mode is the server one, which has none. Until they are known no voice reads, so that a voice of
 * the browser never starts a sentence a local voice of the product takes over a moment later.
 */
export function useLocalVoicesKnown(editor: MapEditor): { readonly voices: readonly ReaderVoice[]; readonly known: boolean } {
  const [voices, setVoices] = useState<readonly ReaderVoice[] | null>(null);
  useEffect(() => {
    if (!editor.desktop) return undefined;
    let live = true;
    localVoicesOf(editor).then((found) => {
      if (live) setVoices(found);
    }, () => {
      if (live) setVoices(NONE);
    });
    return () => {
      live = false;
    };
  }, [editor]);
  return editor.desktop ? { voices: voices ?? NONE, known: voices !== null } : { voices: NONE, known: true };
}

/** The local voices of the product alone, none until they are known. */
export const useLocalVoices = (editor: MapEditor): readonly ReaderVoice[] => useLocalVoicesKnown(editor).voices;

/** What the host is asked to say: the sentence as the voice says it, the name of the voice, the speed. */
export interface SentenceAsked {
  readonly text: string;
  readonly voice: string;
  readonly rate: number;
}

/** Where a sentence is said: the host, a fake in the tests. Gives the WAV; a refusal, no answer or a cancellation is thrown. */
export type SentenceSource = (mapId: string, asked: SentenceAsked, signal: AbortSignal) => Promise<ArrayBuffer>;

/**
 * The bound the host gives a text to be made (`SpeechGate` of the host, the same rule): 30 seconds for the shortest, 45
 * milliseconds more for each character, never beyond 120 seconds. A long text is computed for longer than a sentence.
 * The rule of the voices of the presentation: the voices of the video alone (VOICEVOX Nemo) have a longer one on the
 * host, and the export of the video holds no clock of its own (`obtainSounds`), the bound of the host deciding.
 */
const HOST_BOUND_MS = 30000;
const HOST_MS_A_CHARACTER = 45;
const HOST_CEILING_MS = 120000;

/** The time the host may keep its gate closed after a reading given up, while its engine stops. */
const HOST_GATE_MS = 10000;

/** The bound of the host for a text, in milliseconds. */
export const hostBoundOf = (text: string): number => Math.min(HOST_CEILING_MS, HOST_BOUND_MS + text.length * HOST_MS_A_CHARACTER);

/**
 * How long the page waits for the host to make a text before it gives the sentence up: the bound of the host and the
 * time of its gate, so that the host answers or refuses before the clock of the presentation is freed.
 */
export const makingWithin = (text: string): number => hostBoundOf(text) + HOST_GATE_MS;

/** The answer of the host that waited its whole bound behind another reading (another window presents): no failure of the voice. */
const BUSY_STATUS = 429;

/**
 * Asks again while the host answers that it is busy with another reading, until it answers or the demand is given up:
 * a wait is no failure of the voice, and never puts it aside. The host has waited its whole bound before each such
 * answer: asking again at once is no loop that spins.
 */
export async function whileBusy(ask: () => Promise<ArrayBuffer>, signal: AbortSignal): Promise<ArrayBuffer> {
  for (;;) {
    try {
      return await ask();
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== BUSY_STATUS || signal.aborted) throw error;
    }
  }
}

export const hostSentence: SentenceSource = (mapId, asked, signal) =>
  whileBusy(async () => (await api.post('/api/maps/{id}/speech', { path: { id: mapId }, body: asked, signal })).arrayBuffer(), signal);

/** A sound being played: `stop` cuts it, `ended` when it is over, by itself only. */
export interface PlayingSound {
  readonly stop: () => void;
}

/** Plays a WAV and tells when it ended or failed, and when it starts, how many seconds it lasts: the browser, a fake in the tests. */
export type SoundPlayer = (wav: ArrayBuffer, ended: (failed: boolean) => void, started?: (seconds: number) => void) => PlayingSound;

/** The one audio context of the page, made at the first sound: a browser bounds how many a page may open. */
let context: AudioContext | null = null;

/**
 * The player of the browser: the WAV decoded and played by the Web Audio of the page. Never an audio element on a blob
 * address: the content security policy of the product allows no media but its own files (`default-src 'self'`), and
 * such an element stays silent (3.6, lot 12, found at the first trial by ear).
 */
export const browserPlayer: SoundPlayer = (wav, ended, started) => {
  let over = false;
  let source: AudioBufferSourceNode | null = null;
  const finish = (failed: boolean, tell: boolean) => {
    if (over) return;
    over = true;
    if (source !== null) {
      source.onended = null;
      try {
        source.stop();
      } catch {
        // Not started yet, or ended already: nothing plays.
      }
      source.disconnect();
    }
    if (tell) ended(failed);
  };
  const play = async () => {
    context ??= new AudioContext();
    const audio = context;
    // A page that has not been touched yet holds its context suspended; the presentation is started by a key or a click.
    if (audio.state === 'suspended') await audio.resume();
    const sound = await audio.decodeAudioData(wav);
    if (over) return;
    source = audio.createBufferSource();
    source.buffer = sound;
    source.connect(audio.destination);
    source.onended = () => {
      finish(false, true);
    };
    source.start();
    started?.(sound.duration);
  };
  play().catch(() => {
    finish(true, true);
  });
  return {
    stop: () => {
      finish(false, false);
    },
  };
};

/** The sentences kept: the last ones asked, so that a sentence said again (a step back, a pause) is not made twice. */
const KEPT_SENTENCES = 12;

/**
 * The reading of the sentences of one presentation by a local voice: one sentence at a time, the next one asked ahead
 * while the current one is said. The host makes one sentence at a time: when a sentence is said, what is still being
 * made for any other is given up; a sentence cut before the host answered is given up too. Everything is cancelled
 * when the reading is closed.
 */
export interface SentenceReading {
  /**
   * Says a sentence; `ended(failed)` once, when it is over or could not be said. The function returned cuts it, telling
   * nothing. `ahead`, the sentence that follows, is asked once the sentence said is obtained, never before: the host makes
   * one sentence at a time and bounds each from the moment it is asked, the wait included.
   */
  readonly say: (asked: SentenceAsked, ended: (failed: boolean) => void, ahead?: SentenceAsked, started?: (seconds: number) => void) => () => void;
  /** How many sentences in a row could not be said; none once a sentence is said. */
  readonly failures: () => number;
  /** Asks a sentence ahead; a failure is kept silent and asked again when the sentence is said. */
  readonly prepare: (asked: SentenceAsked) => void;
  readonly close: () => void;
}

interface KeptSentence {
  readonly sound: Promise<ArrayBuffer>;
  readonly control: AbortController;
  obtained: boolean;
}

/** The sentences asked of the host for one map: each asked once and kept, the last ones only. */
function createSentenceStore(mapId: string, source: SentenceSource) {
  const kept = new Map<string, KeptSentence>();
  const keyOf = (asked: SentenceAsked): string => `${asked.voice}\n${String(asked.rate)}\n${asked.text}`;
  const drop = (key: string, one: KeptSentence) => {
    if (kept.get(key) === one) kept.delete(key);
  };
  const obtain = (asked: SentenceAsked): KeptSentence => {
    const key = keyOf(asked);
    const known = kept.get(key);
    if (known !== undefined) {
      kept.delete(key);
      kept.set(key, known);
      return known;
    }
    const control = new AbortController();
    const one: KeptSentence = { sound: source(mapId, asked, control.signal), control, obtained: false };
    kept.set(key, one);
    one.sound.then(() => {
      one.obtained = true;
    }, () => {
      drop(key, one);
    });
    for (const [old, other] of kept) {
      if (kept.size <= KEPT_SENTENCES) break;
      if (other.obtained) kept.delete(old);
    }
    return one;
  };
  /** The host makes one sentence at a time: what is still being made for another sentence is given up, so that the sentence said never waits behind one nobody listens to. */
  const giveUpOthers = (key: string) => {
    for (const [other, one] of kept) {
      if (other !== key && !one.obtained) {
        one.control.abort();
        kept.delete(other);
      }
    }
  };
  const close = () => {
    for (const one of kept.values()) one.control.abort();
    kept.clear();
  };
  return { kept, keyOf, drop, obtain, giveUpOthers, close };
}

export function createSentenceReading(mapId: string, source: SentenceSource, play: SoundPlayer): SentenceReading {
  const { kept, keyOf, drop, obtain, giveUpOthers, close } = createSentenceStore(mapId, source);
  let failures = 0;
  return {
    failures: () => failures,
    say(asked, told, ahead, started) {
      const ended = (failed: boolean) => {
        failures = failed ? failures + 1 : 0;
        told(failed);
      };
      let live = true;
      let playing: PlayingSound | null = null;
      const key = keyOf(asked);
      giveUpOthers(key);
      // A sentence asked ahead that the host then refused (its bound passed while it waited) is asked once more, now that it is the one said.
      const again = kept.has(key);
      let one = obtain(asked);
      const heard = (wav: ArrayBuffer) => {
        if (!live) return;
        // The bytes are copied: the player may consume them, and the sentence may be said again.
        playing = play(wav.slice(0), (failed) => {
          if (live) ended(failed);
        }, (seconds) => {
          if (live) started?.(seconds);
        });
        if (ahead !== undefined) obtain(ahead).sound.catch(() => undefined);
      };
      one.sound.then(heard, () => {
        if (!live) return;
        if (!again) {
          ended(true);
          return;
        }
        one = obtain(asked);
        one.sound.then(heard, () => {
          if (live) ended(true);
        });
      });
      return () => {
        live = false;
        playing?.stop();
        // Cut before the host answered: the making is given up, and asked again if the sentence is said later.
        if (!one.obtained) {
          one.control.abort();
          drop(key, one);
        }
      };
    },
    prepare(asked) {
      obtain(asked).sound.catch(() => undefined);
    },
    close,
  };
}
