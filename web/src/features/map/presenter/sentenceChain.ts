// sentenceChain.ts
// A long sentence said in one go by a local voice of the product while its several subtitles are shown one after the other (3.7): one sound for the sentence, each next subtitle shown when the voice reaches it, the sound never cut by the change of subtitle it made itself.

import type { MapEditor } from '../state/editor.ts';
import type { SentenceAsked, SentenceReading } from './localVoices.ts';
import type { ScriptSegment } from './model/script.ts';
import { widthOf } from './model/subtitles.ts';
import { lineAt } from './model/timing.ts';

/**
 * A sentence being said in one go. `expected`: the moment (scene and subtitle) the sentence itself has just moved the
 * presentation to, until the reading takes it up; null otherwise. A change of subtitle that is not the expected one
 * (a move of the presenter, a pause) cuts the sentence.
 */
export interface Chain {
  readonly key: string;
  expected: string | null;
  readonly cut: () => void;
}

/** Where a reading keeps the sentence it says in one go: held by the reading, never by a reference of the screen. */
export interface ChainSlot {
  readonly held: () => Chain | null;
  readonly hold: (one: Chain | null) => void;
}

export function chainSlot(): ChainSlot {
  let one: Chain | null = null;
  return {
    held: () => one,
    hold: (next) => {
      one = next;
    },
  };
}

/** The sound of a local voice starts and ends with a short silence: the words are said between them. */
const VOICE_STARTS_S = 0.2;
const VOICE_ENDS_S = 0.45;

/**
 * When each next subtitle of a sentence is shown, in milliseconds from the start of its sound of `seconds`: by the
 * share of the characters said before it (`counts`, the characters each subtitle says), within the time the words take.
 */
export function turnsOf(seconds: number, counts: readonly number[]): number[] {
  const total = counts.reduce((sum, count) => sum + count, 0);
  const voiced = Math.max(0, seconds - VOICE_STARTS_S - VOICE_ENDS_S);
  let before = 0;
  return counts.slice(0, -1).map((count) => {
    before += count;
    return Math.round((VOICE_STARTS_S + (total === 0 ? 0 : (voiced * before) / total)) * 1000);
  });
}

/**
 * True for a subtitle whose words are said by the sound of a subtitle before it: the sentence is said in one go from its
 * first subtitle, and this one has no sound of its own.
 */
export const saidBefore = (segments: readonly ScriptSegment[], index: number): boolean => index > 0 && segments[index - 1]?.onward !== undefined;

/** The subtitles one sound says from the subtitle `line`: the last of them, and the characters each one says. */
export function chainFrom(segments: readonly ScriptSegment[], line: number): { readonly last: number; readonly counts: readonly number[] } {
  let last = line;
  while (segments[last]?.onward !== undefined && last < segments.length - 1) last += 1;
  return { last, counts: segments.slice(line, last + 1).map((segment) => widthOf(segment.spoken)) };
}

export interface OnwardSentence {
  readonly editor: MapEditor;
  readonly reading: SentenceReading;
  readonly asked: SentenceAsked;
  readonly ahead: SentenceAsked | undefined;
  readonly scene: number;
  /** The subtitle shown when the sentence starts. */
  readonly line: number;
  readonly counts: readonly number[];
  /** The subtitles of the scene, as they are when the voice reaches the next one. */
  readonly lines: () => readonly string[];
  /** How long the sentence may take to be made and said before the clock is freed. */
  readonly within: number;
  readonly told: (failed: boolean) => void;
  /** The sentence is over by itself: said, or given up. */
  readonly over: (chain: Chain) => void;
}

/**
 * Says a sentence in one go from the subtitle shown: the clock held until it is said, each next subtitle shown when the
 * voice reaches it. Asked once more when the host refuses it, as any sentence. Gives the sentence being said.
 */
export function sayOnward(sentence: OnwardSentence): Chain {
  const { editor, reading, asked, scene, line } = sentence;
  let live = true;
  let cut: () => void = () => undefined;
  let guard: ReturnType<typeof setTimeout> | undefined;
  const timers: ReturnType<typeof setTimeout>[] = [];
  const clear = () => {
    clearTimeout(guard);
    for (const timer of timers) clearTimeout(timer);
  };
  const chain: Chain = {
    key: `${asked.voice}\n${String(asked.rate)}`, expected: null,
    cut: () => {
      live = false;
      clear();
      cut();
    },
  };
  const free = () => {
    if (!live) return;
    live = false;
    clear();
    sentence.over(chain);
    editor.presenter.getState().speak(false);
  };
  // The subtitle shown is the one the voice has just finished: the clock goes to the next, which the reading takes up without cutting the sound.
  const turn = (index: number) => {
    if (!live) return;
    const shown = line + index;
    chain.expected = `${String(scene)} ${String(shown + 1)}`;
    editor.presenter.getState().carryOn(sentence.lines(), scene, shown);
    const { player } = editor.presenter.getState();
    if (player.scene !== scene || lineAt(sentence.lines(), player.elapsed) !== shown + 1) chain.expected = null;
  };
  const ask = (left: number) => {
    guard = setTimeout(() => {
      cut();
      free();
    }, sentence.within);
    cut = reading.say(asked, (refused) => {
      clearTimeout(guard);
      if (!live) return;
      sentence.told(refused);
      if (refused && left > 0) ask(left - 1);
      else free();
    }, sentence.ahead, (seconds) => {
      if (!live) return;
      for (const [index, ms] of turnsOf(seconds, sentence.counts).entries()) timers.push(setTimeout(() => {
        turn(index);
      }, ms));
    });
  };
  editor.presenter.getState().speak(true);
  ask(1);
  return chain;
}
