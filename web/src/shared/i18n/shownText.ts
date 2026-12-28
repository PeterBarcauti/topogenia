// shownText.ts
// A text entered in a language, as it shows in another one: its translation, or itself with the mark of its language for lack of one, never empty (3.6, lot 13, task 13.25).

/** A text as it shows: what is read, the language it is written in, whether it stands for a translation that lacks, whether that translation is to review. */
export interface ShownText {
  readonly text: string;
  readonly language: string | null | undefined;
  readonly fallback: boolean;
  readonly stale: boolean;
}

/** Whether a text written in a language is shown in another one; a language not known changes nothing. */
export function isShownElsewhere(source: string | null | undefined, shown: string | null | undefined): shown is string {
  const [own, wanted] = [source, shown].map((language) => language?.trim().toLowerCase() ?? '');
  return own !== '' && wanted !== '' && own !== wanted;
}

/** The text shown in a language: as it was entered in its own one, else its translation, else as it was entered, marked. */
export function shownText(text: string, source: string | null | undefined, translation: string | { readonly text: string; readonly stale: boolean } | null | undefined,
  shown: string | null | undefined): ShownText {
  if (!isShownElsewhere(source, shown)) return { text, language: source, fallback: false, stale: false };
  if (translation == null) return { text, language: source, fallback: true, stale: false };
  return typeof translation === 'string'
    ? { text: translation, language: shown, fallback: false, stale: false }
    : { text: translation.text, language: shown, fallback: false, stale: translation.stale };
}
