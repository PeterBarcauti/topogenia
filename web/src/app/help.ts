// help.ts
// The help of the application: the user manual written for the screen, pages of their own served beside the interface (public/aide, made from the manual), in the language of the help key of the interface (`locale.help` of its language file, ADR 149): the default language at the root of the help, another key in its folder, English for a language without a file; opened in a new tab by the button of the header or F1.

import { DEFAULT_LANGUAGE } from '../shared/i18n/i18n.ts';
import { languageValue } from '../shared/i18n/languageData.ts';

/** The address of the help in the default language, French, the one the manual is written in, under the base of the interface. */
export const HELP_URL_FR = `${import.meta.env.BASE_URL}aide/index.html`;

/** The address of the help in English, written entire: the fallback of a language without a file (ADR 134, point 5). */
export const HELP_URL_EN = `${import.meta.env.BASE_URL}aide/en/index.html`;

/** The address of the help of a help key: the help of the default language at the root, another key in its folder; no key, the English help. */
export function helpAddress(key: string | null): string {
  if (key === null) return HELP_URL_EN;
  return key === DEFAULT_LANGUAGE ? HELP_URL_FR : `${import.meta.env.BASE_URL}aide/${key}/index.html`;
}

/** The help to open for a language of the interface: the one of its help key, read in the extract by its short code (« fr-CA » reads « fr »). */
export function helpUrl(language: string): string {
  return helpAddress(languageValue(language, 'locale.help'));
}

/** Opens the help of a language of the interface in a new tab, without giving it the window of the application. */
export function openHelp(language: string): void {
  window.open(helpUrl(language), '_blank', 'noopener');
}

/** What hears F1 pressed where the help does not open (the full screen of a presentation). */
const held = new Set<() => void>();

/** Says that the help was asked for and held back: whoever shows the full screen can tell why nothing opened (F-290). */
export function holdHelp(): void {
  for (const listener of [...held]) listener();
}

/** Hears every F1 held back by {@link holdHelp}. Gives the end of it. */
export function onHelpHeld(listener: () => void): () => void {
  held.add(listener);
  return () => {
    held.delete(listener);
  };
}
