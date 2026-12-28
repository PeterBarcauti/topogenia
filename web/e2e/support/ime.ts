// ime.ts
// The input methods played to a real browser through the DevTools protocol: the keys as each family of systems sends them during a conversion, the text being converted, its confirmation and its cancellation; the Space bar a Chinese method chooses with and the one a field held ready receives; the dead key of a French keyboard.

import type { CDPSession } from '@playwright/test';

/**
 * What a browser sends for a key the input method takes, by family:
 * - `windows`: Chrome, Edge and Firefox under Windows. The system gives the key as VK_PROCESSKEY: `key` is "Process",
 *   `keyCode` 229, `isComposing` true once the conversion has begun.
 * - `windows-measured`: Windows as measured on the real input method (Microsoft IME, Edge; report `ime-reel`, lines 51-66).
 *   A taken key goes down as "Process" 229 and comes up twice, "Process" 229 then its real name, at the same `code`. The Enter
 *   that confirms comes up as "Process" 229 alone. The Escape that gives up comes up as "Process" 229 then "Escape" 27, both
 *   outside the conversion. The Escape after the Space bar leaves the conversion open, the text going back to its reading.
 * - `others`: Chrome and Firefox under macOS and Linux. The key keeps its name ("Enter", "Escape"), `keyCode` is 229,
 *   `isComposing` is true.
 * - `safari`: Safari ends the conversion first, then sends the key under its name with `keyCode` 229 and `isComposing` false.
 */
export const FAMILIES = ['windows', 'windows-measured', 'others', 'safari'] as const;
export type Family = (typeof FAMILIES)[number];

/** The families of Windows: the key is "Process" and the first conversion key is never kept as a Latin letter. */
export const WINDOWS_FAMILIES: readonly Family[] = ['windows', 'windows-measured'];
const isWindows = (family: Family): boolean => WINDOWS_FAMILIES.includes(family);

type KeyName = 'a' | 'Enter' | 'Escape' | 'Space' | 'F9';

const VIRTUAL = { Enter: 13, Escape: 27, Space: 32, F9: 120 } as const;
const FULL_WIDTH_OFFSET = 0xFEE0;

const keyOf = (family: Family, name: KeyName): string => (isWindows(family) ? 'Process' : name === 'Space' ? ' ' : name);

/** A key going down while the input method holds it: never a character of its own (`rawKeyDown`), as the browser does. */
async function heldKeyDown(cdp: CDPSession, family: Family, name: KeyName, code: string = name): Promise<void> {
  await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: keyOf(family, name), code, windowsVirtualKeyCode: 229, nativeVirtualKeyCode: 229 });
}

async function keyUp(cdp: CDPSession, name: KeyName, code: string, virtual: number): Promise<void> {
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: name === 'Space' ? ' ' : name, code, windowsVirtualKeyCode: virtual, nativeVirtualKeyCode: virtual });
}

/**
 * A key coming up (report `ime-reel`, lines 55 and 56 for the letters and the Space bar, 57 for the Enter that confirms,
 * 58 for the Escape that gives up). The measured family sends two releases, "Process" 229 then the real name, at the same `code`; the
 * Enter that confirms is the exception, released as "Process" 229 alone (`named` false). The other families send one.
 */
async function released(cdp: CDPSession, family: Family, name: KeyName, code: string, virtual: number, named = true): Promise<void> {
  if (family === 'windows-measured') {
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Process', code, windowsVirtualKeyCode: 229, nativeVirtualKeyCode: 229 });
    if (!named) return;
  }
  await keyUp(cdp, name, code, virtual);
}

async function setComposition(cdp: CDPSession, text: string): Promise<void> {
  await cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
}

/**
 * Types a word as the input method shows it: one key for each state of the text being converted (`states`, for
 * "かくにん": ｋ, か, かｋ, かく...), then the Space bar that proposes the kanji (`converted`). The text stays under
 * conversion: nothing is confirmed yet.
 */
export async function compose(cdp: CDPSession, family: Family, states: readonly string[], converted?: string): Promise<void> {
  for (const state of states) {
    await heldKeyDown(cdp, family, 'a', 'KeyA');
    await setComposition(cdp, state);
    await released(cdp, family, 'a', 'KeyA', 65);
  }
  if (converted !== undefined) {
    await heldKeyDown(cdp, family, 'Space');
    await setComposition(cdp, converted);
    await released(cdp, family, 'Space', 'Space', VIRTUAL.Space);
  }
}

/** Enter confirms the conversion: the text becomes text of the field, and the field must stay as it was. */
export async function confirm(cdp: CDPSession, family: Family, text: string): Promise<void> {
  if (family === 'safari') {
    await cdp.send('Input.insertText', { text });
    await heldKeyDown(cdp, family, 'Enter');
  } else {
    await heldKeyDown(cdp, family, 'Enter');
    await cdp.send('Input.insertText', { text });
  }
  await released(cdp, family, 'Enter', 'Enter', VIRTUAL.Enter, family !== 'windows-measured');
}

/**
 * Escape gives the conversion up: the text being converted goes, what was confirmed before stays, and so must the field.
 * `reading` is given when the Space bar has already proposed the kanji: on the measured family of Windows (report
 * `ime-reel`, line 59) the conversion then stays open and the text goes back to its reading (the other families end it).
 */
export async function cancel(cdp: CDPSession, family: Family, reading?: string): Promise<void> {
  if (family === 'windows-measured' && reading !== undefined) {
    await heldKeyDown(cdp, family, 'Escape');
    await setComposition(cdp, reading);
    await released(cdp, family, 'Escape', 'Escape', VIRTUAL.Escape);
    return;
  }
  if (family === 'safari') {
    await cdp.send('Input.imeSetComposition', { text: '', selectionStart: 0, selectionEnd: 0 });
    await heldKeyDown(cdp, family, 'Escape');
  } else {
    await heldKeyDown(cdp, family, 'Escape');
    await cdp.send('Input.imeSetComposition', { text: '', selectionStart: 0, selectionEnd: 0 });
  }
  await released(cdp, family, 'Escape', 'Escape', VIRTUAL.Escape);
}

/**
 * F9 turns the reading under conversion into Latin letters of full width (the help of the Microsoft input method, [I1] of
 * the cadrage of lot 1, § 2.2): one more key taken, the text still under conversion.
 */
export async function fullWidthByF9(cdp: CDPSession, family: Family, text: string): Promise<void> {
  await heldKeyDown(cdp, family, 'F9');
  await setComposition(cdp, text);
  await released(cdp, family, 'F9', 'F9', VIRTUAL.F9);
}

/**
 * The Space bar chooses the first candidate and ends the conversion, as a Chinese method by pinyin does: the text becomes
 * text of the field, without Enter. The keys go as for the Enter that confirms (`confirm`), Safari ending the conversion first.
 */
export async function chosen(cdp: CDPSession, family: Family, text: string): Promise<void> {
  if (family === 'safari') {
    await cdp.send('Input.insertText', { text });
    await heldKeyDown(cdp, family, 'Space');
  } else {
    await heldKeyDown(cdp, family, 'Space');
    await cdp.send('Input.insertText', { text });
  }
  await released(cdp, family, 'Space', 'Space', VIRTUAL.Space);
}

/** The blank the input method lays for the Space bar out of a conversion: the ideographic space, written by its escape. */
const IDEOGRAPHIC_SPACE = '\u3000';

/**
 * The Space bar held in a field while the input method is on and nothing is under conversion: each press, the first and its
 * repeats, taken by the method as any key of the family, lays an ideographic space (Safari lays it before the key).
 */
export async function heldSpace(cdp: CDPSession, family: Family, presses: number): Promise<void> {
  for (let press = 0; press < presses; press++) {
    const down = { type: 'rawKeyDown', key: keyOf(family, 'Space'), code: 'Space', windowsVirtualKeyCode: 229, nativeVirtualKeyCode: 229, autoRepeat: press > 0 } as const;
    if (family === 'safari') await cdp.send('Input.insertText', { text: IDEOGRAPHIC_SPACE });
    await cdp.send('Input.dispatchKeyEvent', down);
    if (family !== 'safari') await cdp.send('Input.insertText', { text: IDEOGRAPHIC_SPACE });
  }
}

/** The Space bar held by {@link heldSpace} released, as each family releases a key taken. */
export async function releasedSpace(cdp: CDPSession, family: Family): Promise<void> {
  await released(cdp, family, 'Space', 'Space', VIRTUAL.Space);
}

/** The key ^ of a French keyboard, at the code BracketLeft (VK_OEM_6 under Windows). */
const DEAD = { key: 'Dead', code: 'BracketLeft', virtual: 221 } as const;

/**
 * The dead key ^ of a French keyboard, pressed and released (plan 3.6, lines 575-578). No input method is on: under Windows,
 * both families alike, the key goes down under the name « Dead » and nothing is typed yet; under macOS and Linux and in
 * Safari, the key opens a composition that shows the accent, its press carrying the code 229.
 */
export async function deadKey(cdp: CDPSession, family: Family): Promise<void> {
  const virtual = isWindows(family) ? DEAD.virtual : 229;
  await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: DEAD.key, code: DEAD.code, windowsVirtualKeyCode: virtual, nativeVirtualKeyCode: virtual });
  if (!isWindows(family)) await setComposition(cdp, '^');
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: DEAD.key, code: DEAD.code, windowsVirtualKeyCode: DEAD.virtual, nativeVirtualKeyCode: DEAD.virtual });
}

/**
 * The letter typed after the dead key, which gives the accented letter (`accented`, « ê » for E): under Windows a key that
 * types it; elsewhere the key ends the composition of the accent with it, Safari ending it before the key goes down.
 */
export async function accentedLetter(cdp: CDPSession, family: Family, accented: string, letter: { key: string; code: string; virtual: number }): Promise<void> {
  const up = { type: 'keyUp', key: letter.key, code: letter.code, windowsVirtualKeyCode: letter.virtual, nativeVirtualKeyCode: letter.virtual } as const;
  if (isWindows(family)) {
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: accented, code: letter.code, text: accented, unmodifiedText: accented, windowsVirtualKeyCode: letter.virtual, nativeVirtualKeyCode: letter.virtual });
    await cdp.send('Input.dispatchKeyEvent', up);
    return;
  }
  const down = { type: 'rawKeyDown', key: accented, code: letter.code, windowsVirtualKeyCode: 229, nativeVirtualKeyCode: 229 } as const;
  if (family === 'safari') await cdp.send('Input.insertText', { text: accented });
  await cdp.send('Input.dispatchKeyEvent', down);
  if (family !== 'safari') await cdp.send('Input.insertText', { text: accented });
  await cdp.send('Input.dispatchKeyEvent', up);
}

/** A syllable as typed: the consonant letters the typist presses, and the kana they make. */
export type Syllable = readonly [consonants: string, kana: string];

/** The states of a word typed in romaji, given kana by kana with its consonants: [['k', 'か'], ['k', 'く']] gives ｋ, か, かｋ, かく. */
export function statesOf(syllables: readonly Syllable[]): string[] {
  const states: string[] = [];
  let done = '';
  for (const [consonants, kana] of syllables) {
    let typed = '';
    for (const letter of consonants) {
      typed += String.fromCodePoint((letter.codePointAt(0) ?? 0) + FULL_WIDTH_OFFSET);
      states.push(done + typed);
    }
    done += kana;
    states.push(done);
  }
  return states;
}

/** A text of ASCII letters and signs as the typist leaves it with the input method on: every character in full width, spaces kept. */
export function fullWidth(text: string): string {
  let wide = '';
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    wide += code === 0x20 ? ' ' : String.fromCharCode(code + FULL_WIDTH_OFFSET);
  }
  return wide;
}
