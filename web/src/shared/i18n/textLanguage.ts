// textLanguage.ts
// The language a text declares on screen: its own, only when it differs from the language of the page, so that a screen in one language keeps the markup it had; the language a name is written in.

import { createElement, Fragment, type ReactElement, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * The language a text declares: its own when it differs from the page's, none when it is the same (compared without
 * regard to case), empty or unknown. Nothing is guessed from the shape of a code.
 */
export function textLanguage(language: string | null | undefined, page: string): string | undefined {
  const own = language?.trim() ?? '';
  return own === '' || own.toLowerCase() === page.trim().toLowerCase() ? undefined : own;
}

/**
 * The language a name is written in when it is shown in a language (ADR 083, `localizedName`): that language when the
 * name was entered in it or translated into it, else the language it was entered in.
 */
export function nameLanguage(shown: string, source: string | null | undefined, translations: Readonly<Record<string, string>> | undefined): string | null | undefined {
  return shown === source || translations?.[shown] !== undefined ? shown : source;
}

/** The function that gives the language a text declares, against the page the interface is shown in. */
export function useTextLanguage(): (language: string | null | undefined) => string | undefined {
  const { i18n } = useTranslation();
  return (language) => textLanguage(language, i18n.language);
}

/** A text in the middle of other text: wrapped in an element that declares its language only when there is one to declare. */
export function Tagged({ language, children }: { language: string | undefined; children?: ReactNode }): ReactElement {
  return language === undefined ? createElement(Fragment, null, children) : createElement('span', { lang: language }, children);
}
