// voice.ts
// The voice of a presentation (ADR 097, F-119): the voices of the browser for the language shown, those of the computer first, the online ones (Edge, Chrome: the text leaves for the maker of the browser) only when the person allows them; the voice that reads among them, the one picked during the session, else the one the project keeps, else the one the browser kept (lot J10); once a voice failed, a voice of the computer only unless the person picks an online one (3.6, lot 12); the sentence as the voice says it.

import type { Translate } from '../../../../shared/i18n/i18n.ts';

/** What a presentation reads of a voice of the browser (`SpeechSynthesisVoice`). */
export type VoiceOption = Pick<SpeechSynthesisVoice, 'name' | 'lang' | 'localService'>;

/**
 * A voice that reads a presentation: one of the browser, or a local voice of the product (`host`, 3.6, lot 12), read by
 * the host on the computer and played by the page. A local voice of the product is a voice of the computer: nothing leaves it.
 */
export interface ReaderVoice extends VoiceOption {
  readonly host?: boolean;
}

/**
 * The voices a presentation chooses among: the local voices of the product first, so that the one of a language is its
 * voice by default, then those of the browser in its order.
 */
export const readersOf = (product: readonly ReaderVoice[], browser: readonly ReaderVoice[]): readonly ReaderVoice[] => (product.length === 0 ? browser : [...product, ...browser]);

/** The language of a voice, its first part (`fr-FR`, `fr_CA`, `FR` give `fr`). */
const languageOf = (voice: VoiceOption): string => voice.lang.toLowerCase().split(/[-_]/)[0] ?? '';

/** The voices of a language: those of the computer, then the online ones when they are allowed, each group in the order of the browser. */
export function voicesFor<Voice extends VoiceOption>(voices: readonly Voice[], language: string, online: boolean): Voice[] {
  const spoken = voices.filter((voice) => languageOf(voice) === language.toLowerCase());
  return [...spoken.filter((voice) => voice.localService), ...(online ? spoken.filter((voice) => !voice.localService) : [])];
}

/** A voice named, and where it speaks: what a project keeps for a language, what a person picks during a session. */
export interface VoiceMark {
  readonly name: string;
  readonly local: boolean;
}

/**
 * The voice that reads among those offered (lot J10): the one picked in the settings during the session, else the one
 * the project keeps for the language shown, else the local voice of the product for that language (3.6, lot 12: it is
 * the voice by default, before a name the browser kept from an older session, which may be an online voice that says
 * nothing), else the one the browser kept by its name, else the first. A voice marked
 * is found by its name and where it speaks, among the voices offered only: an online voice the person or the
 * classification of the project does not allow is not offered, so never taken (F-137), nor one this computer has not.
 */
export function readerOf<Voice extends VoiceOption>(offered: readonly Voice[], picked: VoiceMark | null, project: VoiceMark | null, kept: string | null): Voice | null {
  const marked = (mark: VoiceMark | null) => (mark === null ? undefined : offered.find((voice) => voice.name === mark.name && voice.localService === mark.local));
  const ofProduct = offered.find((voice) => (voice as ReaderVoice).host === true);
  return marked(picked) ?? marked(project) ?? ofProduct ?? offered.find((voice) => voice.name === kept) ?? offered[0] ?? null;
}

/**
 * The voice that reads once a voice of the language shown was put aside for the session because it said nothing (3.6,
 * lot 12): a voice of the computer only, found by the same rules, else none and the sentences are read on the screen.
 * A voice that fails is never replaced on its own by an online one, whose text leaves the computer: an online voice
 * reads then only when the person picked it during the session, by a gesture of their own (F-137).
 */
export function readerOnceAside<Voice extends VoiceOption>(offered: readonly Voice[], picked: VoiceMark | null, project: VoiceMark | null, kept: string | null): Voice | null {
  const own = picked === null ? undefined : offered.find((voice) => voice.name === picked.name && voice.localService === picked.local);
  return own ?? readerOf(offered.filter((voice) => voice.localService), null, project, kept);
}

/** What the voice that reads a language is chosen with: the voices known, those put aside, what the person and the project keep. */
export interface ReadersKnown<Voice extends VoiceOption> {
  /** Every voice, those of the product first, the ones put aside included. */
  readonly whole: readonly Voice[];
  /** The names of the voices put aside for the session: they said nothing. */
  readonly aside: readonly string[];
  /** The online voices are offered: the person allows them and the classification of the project lets its texts leave (F-137). */
  readonly online: boolean;
  /** The voice picked during the session, by language. */
  readonly picked: Readonly<Record<string, VoiceMark | undefined>>;
  /** The voices the project keeps, each for a language. */
  readonly project: readonly (VoiceMark & { readonly language: string })[];
  /** The name of the voice the browser kept. */
  readonly kept: string | null;
}

/**
 * The voice that reads a text really written in a language (3.6, lot 13, task 13.29), by the rules of the language shown
 * applied to that language: a voice of that language alone, so that a text left in the language it was entered in is
 * never given to the voice of the language shown; once a voice of that language was put aside, a voice of the computer
 * only (`readerOnceAside`). Null for a text of no single language (`null`), or when no voice of its language is offered:
 * it is then shown and not said.
 */
export function readerIn<Voice extends VoiceOption>(known: ReadersKnown<Voice>, language: string | null): Voice | null {
  if (language === null) return null;
  const standing = known.whole.filter((voice) => !known.aside.includes(voice.name));
  const offered = voicesFor(standing, language, known.online);
  const failed = voicesFor(known.whole, language, known.online).some((voice) => known.aside.includes(voice.name));
  const project = known.project.find((voice) => voice.language.toLowerCase() === language.toLowerCase()) ?? null;
  const picked = Object.entries(known.picked).find(([of]) => of.toLowerCase() === language.toLowerCase())?.[1] ?? null;
  return (failed ? readerOnceAside : readerOf)(offered, picked, project, known.kept);
}

/** The voice that reads each language, by the language in lower case; null for a language no voice offered speaks. */
export type ReadersByLanguage<Voice extends VoiceOption> = Readonly<Record<string, Voice | null>>;

/** The voice that reads each of the languages given (`readerIn`), found again by `readerAmong`. */
export function readersBy<Voice extends VoiceOption>(known: ReadersKnown<Voice>, languages: readonly string[]): ReadersByLanguage<Voice> {
  return Object.fromEntries(languages.map((language) => [language.toLowerCase(), readerIn(known, language)]));
}

/** The voice that reads a text really written in a language among those found; null for a text of no single language, or of a language without a voice. */
export function readerAmong<Voice extends VoiceOption>(readers: ReadersByLanguage<Voice>, language: string | null): Voice | null {
  return language === null ? null : readers[language.toLowerCase()] ?? null;
}

/** The arrow of a handoff in the sentences (« Relais : Commercial → Comptabilité »), by its code point: no sign is written in a script. */
export const ARROW = String.fromCodePoint(0x2192);

/** A sentence as the voice says it: the arrow of a handoff said as a word of the language. */
export const spokenOf = (line: string, t: Translate): string => line.replaceAll(ARROW, t('presenter.say.arrow'));
