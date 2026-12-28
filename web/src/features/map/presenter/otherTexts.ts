// otherTexts.ts
// The texts of the languages a map is written in beside the one it is shown in (3.6, lot 13, task 13.29): read once, so that a sentence whose texts of the map fell back on the language they were entered in is worded whole in that language for the voice of that language, what is shown staying in the language shown; a language without texts of its own has none, the texts of the default language never taken for its own; and whether the texts a story is made of are really those of the language shown, so that no voice of that language reads the texts of another one that stand in for them.

import { useEffect, useMemo, useState } from 'react';
import { i18next, loadLanguage, type Translate } from '../../../shared/i18n/i18n.ts';

/** The texts of another language than the one shown, by its code; none when they could not be read. */
export type OtherTexts = (language: string) => Translate | undefined;

const NONE: OtherTexts = () => undefined;

/** The code of a language as the files of texts are named: in lower case, whatever the case it was entered in. */
const codeOf = (language: string): string => language.trim().toLowerCase();

/** The texts of a language, read first; none for a language without a file of texts, or one that cannot be read. */
async function textsOf(language: string): Promise<Translate | undefined> {
  const code = codeOf(language);
  try {
    await loadLanguage(code);
  } catch {
    return undefined;
  }
  return i18next.hasResourceBundle(code, 'translation') ? i18next.getFixedT(code) : undefined;
}

/**
 * Whether texts are really those of a language: made for it (i18next names on its fixed texts the language they were
 * asked for), and that language has texts of its own, the default ones not standing in for them. False while the texts
 * of the interface stand in for those of the language shown, not read yet, and for a language without a file of texts.
 * Texts that name no language (a fake of a test) are taken as given.
 */
export function textsAre(t: Translate, language: string): boolean {
  const made: unknown = (t as { readonly lng?: unknown }).lng;
  if (typeof made !== 'string') return true;
  return codeOf(made) === codeOf(language) && i18next.hasResourceBundle(made, 'translation');
}

/** The texts of several languages, each read once, found again by its code whatever its case. */
export async function otherTextsOf(languages: readonly string[]): Promise<OtherTexts> {
  if (languages.length === 0) return NONE;
  const read = new Map(await Promise.all(languages.map(async (language) => [codeOf(language), await textsOf(language)] as const)));
  return (language) => read.get(codeOf(language));
}

/** The texts of the other languages of a map, and whether they were read (or there are none to read). */
export interface OtherTextsRead {
  readonly texts: OtherTexts;
  readonly ready: boolean;
}

/**
 * The texts of the languages given, once read; none until then, and `ready` false: a sentence left in one of them is
 * shown as ever, and the voice waits for them a moment before it starts (`useTextsAwaited`).
 */
export function useOtherTexts(languages: readonly string[]): OtherTextsRead {
  const key = languages.join('\n');
  const [read, setRead] = useState<{ readonly key: string; readonly texts: OtherTexts } | null>(null);
  useEffect(() => {
    if (key === '') return undefined;
    let live = true;
    otherTextsOf(key.split('\n')).then((texts) => {
      if (live) setRead({ key, texts });
    }, () => undefined);
    return () => {
      live = false;
    };
  }, [key]);
  const mine = read !== null && read.key === key;
  return useMemo(() => ({ texts: mine ? read.texts : NONE, ready: mine || key === '' }), [mine, read, key]);
}

/** Texts not read after this long are waited for no more: the voice starts with what it has, a sentence it cannot say shown in silence. */
const TEXTS_WAIT_MS = 5000;

/**
 * True while the texts of a story are awaited (`pending`), for a moment at most: texts that never come (a file that
 * cannot be read) do not hold the voice for ever. `key` names what is awaited: the wait starts again when it changes.
 */
export function useTextsAwaited(pending: boolean, key: string): boolean {
  const [gaveUp, setGaveUp] = useState<string | null>(null);
  useEffect(() => {
    if (!pending) return undefined;
    const timer = setTimeout(() => {
      setGaveUp(key);
    }, TEXTS_WAIT_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [pending, key]);
  return pending && gaveUp !== key;
}
