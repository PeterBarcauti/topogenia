// useSentenceAloud.ts
// The sentence shown by a presentation said aloud by the voice that reads (ADR 097, F-119; 3.6, lot 12): by the speech of the browser for one of its voices, by the host and the player of the page for a local voice of the product, the next sentence asked ahead; the clock held until the sentence is said, and freed when a voice hangs.

import { useEffect, useMemo, type Dispatch, type SetStateAction } from 'react';
import { useStore } from 'zustand';
import type { MapEditor } from '../state/editor.ts';
import { createSentenceReading, makingWithin, type SentenceReading } from './localVoices.ts';
import { SPEEDS } from './model/player.ts';
import { lineAt } from './model/timing.ts';
import { readerAmong, type ReaderVoice, type ReadersByLanguage } from './model/voice.ts';
import { chainFrom, chainSlot, sayOnward, type ChainSlot } from './sentenceChain.ts';
import type { Presentation } from './usePresentation.ts';

/** The speech of the browser, null where it has none (a test, an old browser). */
export const speech = (): SpeechSynthesis | null => ('speechSynthesis' in window ? window.speechSynthesis : null);

/** A sentence that never says it ended (a voice that hangs) frees the clock after this long, or more for a long one. */
const LONGEST_SILENCE_MS = 8000;
const MS_A_CHARACTER = 200;

/** The local voices of the product not known after this long, the clock held for them is freed. */
const VOICES_WAIT_MS = 5000;

/** A local voice of the product that could not say this many sentences in a row is put aside for the session. */
const FAILURES_ASIDE = 2;

/** How long a sentence may take to be said at a speed: a slow speed lengthens it. */
const spokenWithin = (text: string, rate: number): number => Math.max(LONGEST_SILENCE_MS, (text.length * MS_A_CHARACTER) / Math.min(1, rate));

/** The speed of the voice: the speed shown, within those of the presentation. */
const rateOf = (speed: number): number => Math.min(SPEEDS[SPEEDS.length - 1] ?? 1, Math.max(SPEEDS[0] ?? 1, speed));

interface ProductSentence {
  readonly reading: SentenceReading;
  readonly voice: string;
  readonly rate: number;
  readonly said: string;
  readonly next: string | undefined;
  /** The clock held (true) or freed (false). */
  readonly hold: (held: boolean) => void;
  /** The voice said the sentence (false) or could not (true). */
  readonly told: (failed: boolean) => void;
}

/**
 * A sentence said by a local voice of the product: made by the host and played by the page, the clock held until it is
 * said, the next sentence asked ahead. Gives what cuts it, telling nothing after.
 */
function sayByProduct({ reading, voice, rate, said, next, hold, told }: ProductSentence): (() => void) | undefined {
  const text = said.trim();
  if (text === '') {
    hold(false);
    return undefined;
  }
  let live = true;
  let cut: () => void = () => undefined;
  let guard: ReturnType<typeof setTimeout> | undefined;
  const free = () => {
    if (!live) return;
    live = false;
    clearTimeout(guard);
    hold(false);
  };
  const ahead = next?.trim() ?? '';
  // Asked once more when the host refuses it: the sentence is never lost to one refusal. Refused twice, the voice is put aside
  // (two failures in a row) and the voice that then reads says the sentence.
  const ask = (left: number) => {
    // A sentence that hangs is cut before the clock is freed: it is never heard over the next one. The host is left the
    // whole of its bound for this text, which grows with its length, then the sentence the time to be said (3.6, lot 12).
    guard = setTimeout(() => {
      cut();
      free();
    }, makingWithin(text) + spokenWithin(text, rate));
    cut = reading.say({ text, voice, rate }, (refused) => {
      clearTimeout(guard);
      if (!live) return;
      told(refused);
      if (refused && left > 0) ask(left - 1);
      else free();
    }, ahead === '' ? undefined : { text: ahead, voice, rate });
  };
  hold(true);
  ask(1);
  return () => {
    live = false;
    clearTimeout(guard);
    cut();
  };
}

/** A voice of the browser that has not begun to speak after this long says nothing (an online voice out of reach): it is cut. */
const BROWSER_START_MS = 6000;

/**
 * A sentence said by a voice of the browser, found again by its name and where it speaks; the clock held until it is
 * said, and freed when the voice hangs. `told(failed)`: the voice said the sentence, or said nothing (it never began,
 * or the browser refused it). Gives what frees nothing more after.
 */
function sayByBrowser(synth: SpeechSynthesis | null, mark: { readonly name: string; readonly local: boolean }, rate: number, said: string,
  hold: (held: boolean) => void, told: (failed: boolean) => void): (() => void) | undefined {
  const by = synth?.getVoices().find((candidate) => candidate.name === mark.name && candidate.localService === mark.local) ?? null;
  if (synth === null || by === null) {
    hold(false);
    return undefined;
  }
  let live = true;
  let begun = false;
  const timers: ReturnType<typeof setTimeout>[] = [];
  const done = (failed: boolean) => {
    if (!live) return;
    live = false;
    for (const timer of timers) clearTimeout(timer);
    told(failed);
    hold(false);
  };
  const utterance = new SpeechSynthesisUtterance(said);
  utterance.voice = by;
  utterance.lang = by.lang;
  utterance.rate = rate;
  utterance.onstart = () => {
    begun = true;
  };
  utterance.onend = () => {
    done(false);
  };
  // Cut by the page (another sentence, the voice turned off) is no failure of the voice.
  utterance.onerror = (event) => {
    done(event.error !== 'canceled' && event.error !== 'interrupted');
  };
  // A voice that never begins is cut and told as failed; one that hangs is cut before the clock is freed: it is never heard over the next sentence.
  timers.push(setTimeout(() => {
    if (!live || begun) return;
    synth.cancel();
    done(true);
  }, BROWSER_START_MS));
  timers.push(setTimeout(() => {
    if (live) synth.cancel();
    done(false);
  }, spokenWithin(said, rate)));
  hold(true);
  synth.speak(utterance);
  return () => {
    live = false;
    for (const timer of timers) clearTimeout(timer);
  };
}

/**
 * True when the sentence being said in one go goes on under the subtitle now shown: it showed it itself (`moment`), and the same
 * voice still reads at the same speed (`key`, null when nothing is read now). Otherwise the sentence, if any, is cut.
 */
function takenUp(chain: ChainSlot, key: string | null, moment: string): boolean {
  const one = chain.held();
  if (one === null) return false;
  if (key !== null && one.key === key && one.expected === moment) {
    one.expected = null;
    return true;
  }
  one.cut();
  chain.hold(null);
  return false;
}

/** The subtitle shown is left: the sentence said in one go is cut, unless it has itself shown the next one. */
function letGo(chain: ChainSlot): void {
  const one = chain.held();
  if (one === null || one.expected !== null) return;
  one.cut();
  chain.hold(null);
}

/** What leaves the subtitle shown, for a reading that may be a sentence said in one go. */
const leaving = (chain: ChainSlot) => (): void => {
  letGo(chain);
};

/** What is shown now and what a voice says of it: the moment (scene and subtitle), the words, the voice that reads them, what is asked ahead. */
function useShown(editor: MapEditor, presentation: Presentation, readers: ReadersByLanguage<ReaderVoice>) {
  const moment = useStore(editor.presenter, (state) => {
    const lines = presentation.scripts[state.player.scene]?.lines ?? [];
    return `${String(state.player.scene)} ${String(lineAt(lines, state.player.elapsed))}`;
  });
  // The effect hangs on what is said and by whom, never on the objects of a render: the stage drawn again (a move of the mouse, the voices
  // told again by the browser, as new objects in Chromium) cut the sentence and said it again from its start (essai J2).
  const [scene, line] = moment.split(' ').map(Number) as [number, number];
  const shown = presentation.scripts[scene]?.segments[line];
  // Said in the words of its own language, by the voice of the language it is really written in.
  const said = shown?.spoken;
  const continued = shown?.continued === true;
  const voice = readerAmong(readers, shown === undefined ? presentation.language : shown.actualLanguage);
  // What follows the sentence shown, asked ahead of a local voice of the product: the next sentence of the scene, else the
  // first of the next scene; only when the same voice reads it.
  const host = voice?.host === true;
  // A local voice of the product says a sentence cut into several subtitles in one go (3.7): what it says from the subtitle shown, and
  // the characters each subtitle says, by which the next ones are shown. What follows is then what comes after the whole sentence.
  const onward = host ? shown?.onward : undefined;
  const { last, counts } = chainFrom(presentation.scripts[scene]?.segments ?? [], line);
  const shares = onward === undefined ? '' : String(counts);
  // A long sentence is cut into several subtitles: once the voice has said one of them, the clock goes on to the next at once (3.7). The
  // subtitles of the scene as a text, never the objects of a render: a stage drawn again is not a reason to say the sentence again.
  const shownLines = JSON.stringify(presentation.scripts[scene]?.lines ?? []);
  const following = presentation.scripts[scene]?.segments[(onward === undefined ? line : last) + 1] ?? presentation.scripts[scene + 1]?.segments[0];
  const sameVoice = following !== undefined && voice !== null && readerAmong(readers, following.actualLanguage)?.name === voice.name;
  const next = sameVoice ? (host ? following.onward : undefined) ?? following.spoken : undefined;
  const name = voice?.name ?? null;
  // Found again by its name and where it speaks: an online voice that would bear the name of one of the computer is never taken for it.
  const local = voice?.localService ?? true;
  return { moment, scene, line, said, continued, onward, shares, shownLines, next, host, name, local };
}

/**
 * Reads the sentence shown while the voice is on (`on`) and the presentation plays; silent otherwise. `readers`: the
 * voice that reads each language (3.6, lot 13, task 13.29), taken for the language the sentence shown is really
 * written in, not for the language shown: a sentence left in another language is said by the voice of that
 * language, and one no voice reads is not said, the clock running on its time to be read. A local voice of
 * the product that cannot say a sentence is put aside for the session (`setAside`): a voice of the computer then
 * reads, never an online one on its own, or the sentences are read on the screen. `waiting`: the voices are not known yet; the clock is held a moment
 * for them, so that the first sentence is said whole by the voice that reads.
 */
export function useSentenceAloud(editor: MapEditor, presentation: Presentation, readers: ReadersByLanguage<ReaderVoice>, on: boolean,
  setAside: Dispatch<SetStateAction<readonly string[]>>, waiting: boolean): void {
  const playing = useStore(editor.presenter, (state) => state.player.playing && state.screen === 'map');
  const speed = useStore(editor.presenter, (state) => state.player.speed);
  const { moment, scene, line, said, continued, onward, shares, shownLines, next, host, name, local } = useShown(editor, presentation, readers);
  const mapId = presentation.map.id;
  // The sentence being said in one go belongs to the reading that says it: no reference of the screen keeps it.
  const { reading, chain } = useMemo(() => ({ reading: createSentenceReading(mapId, editor.sentence, editor.player), chain: chainSlot() }), [editor, mapId]);
  useEffect(() => () => {
    reading.close();
  }, [reading]);
  useEffect(() => {
    const synth = speech();
    const presenter = editor.presenter.getState();
    const rate = rateOf(speed);
    const lines = JSON.parse(shownLines) as readonly string[];
    // A sentence said in one go has itself shown this subtitle: it goes on. Any other change cuts it.
    if (takenUp(chain, on && playing && !waiting && host ? `${name ?? ''}\n${String(rate)}` : null, moment)) return leaving(chain);
    // Only what is being said is cut: nothing is cut before a sentence that follows the end of the last one.
    if (synth !== null && (synth.speaking || synth.pending)) synth.cancel();
    if (on && playing && waiting && said !== undefined) {
      presenter.speak(true);
      const freed = setTimeout(() => {
        editor.presenter.getState().speak(false);
      }, VOICES_WAIT_MS);
      return () => {
        clearTimeout(freed);
      };
    }
    // A subtitle with nothing to say (the one before it carried the whole of a sentence worded in another language) leaves the clock run on its time to be read.
    if (!on || !playing || name === null || said === undefined || said.trim() === '') {
      presenter.speak(false);
      return undefined;
    }
    const carryOn = () => {
      if (continued) editor.presenter.getState().carryOn(lines, scene, line);
    };
    const aside = (failed: boolean) => {
      if (failed && reading.failures() >= FAILURES_ASIDE) setAside((names) => (names.includes(name) ? names : [...names, name]));
    };
    if (host && onward !== undefined && onward.trim() !== '') {
      chain.hold(sayOnward({
        editor, reading, asked: { text: onward.trim(), voice: name, rate }, ahead: next === undefined || next.trim() === '' ? undefined : { text: next.trim(), voice: name, rate },
        scene, line, counts: shares.split(',').map(Number), lines: () => lines, within: makingWithin(onward) + spokenWithin(onward, rate), told: aside,
        over: (one) => {
          if (chain.held() === one) chain.hold(null);
        },
      }));
      return leaving(chain);
    }
    if (host) {
      return sayByProduct({
        reading, voice: name, rate, said, next,
        hold: (held) => {
          editor.presenter.getState().speak(held);
        },
        told: (failed) => {
          aside(failed);
          if (!failed) carryOn();
        },
      });
    }
    return sayByBrowser(synth, { name, local }, rate, said, (held) => {
      editor.presenter.getState().speak(held);
    }, (failed) => {
      // A voice of the browser that says nothing is put aside for the session: the next voice of the computer reads, the local one of the product when there is one.
      if (failed) setAside((names) => (names.includes(name) ? names : [...names, name]));
      else carryOn();
    });
  }, [editor, moment, said, next, continued, onward, shares, on, playing, name, local, host, speed, reading, setAside, waiting, scene, line, shownLines, chain]);
  useEffect(() => () => {
    speech()?.cancel();
    chain.held()?.cut();
    chain.hold(null);
    editor.presenter.getState().speak(false);
  }, [editor, chain]);
}
