// TextShown.tsx
// A text typed by a person, in the language it shows in and apart from the direction of the page (3.6, lot 13, task 13.25): alone, or followed by the mark of its language when it stands for a translation that lacks.

import type { ShownText } from '../i18n/shownText.ts';
import { useTextLanguage } from '../i18n/textLanguage.ts';
import { OriginMark } from './OriginMark.tsx';

/** The text alone, whatever is written beside it. */
export function TextShown({ shown }: { shown: ShownText }) {
  const language = useTextLanguage()(shown.language);
  return language === undefined ? <bdi>{shown.text}</bdi> : <span lang={language}><bdi>{shown.text}</bdi></span>;
}

/** The mark of the language of a text shown for lack of a translation, nothing otherwise. */
export function LackMark({ shown }: { shown: ShownText }) {
  return shown.fallback && shown.language != null ? <OriginMark language={shown.language} /> : null;
}
