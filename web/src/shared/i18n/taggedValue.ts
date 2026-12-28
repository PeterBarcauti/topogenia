// taggedValue.ts
// A sentence of the interface that holds a name typed in another language: the sentence as the translation says it, the name alone wrapped in its language; or any element in the place of a value.

import { createElement, Fragment, type ReactNode } from 'react';

/** The function that says a sentence of the interface (the `t` of the interface), by its key and its values. */
type Say = (key: string, options?: Record<string, unknown>) => string;

/** A code point of the private use area, which no translation holds: it stands for the name while the sentence is cut round it. */
const NAME_MARK = '\uE000';

/**
 * The sentence `key` with `value` for its variable `variable`: the string itself when `language` is none, else the pieces
 * of the sentence with each place of the name wrapped in `<span lang>`. The words of the sentence stay in the language of
 * the interface, which the page already declares.
 */
export function taggedValue(t: Say, key: string, variable: string, value: string, language: string | undefined, options: Record<string, unknown> = {}): ReactNode {
  if (language === undefined) return t(key, { ...options, [variable]: value });
  const parts = t(key, { ...options, [variable]: NAME_MARK }).split(NAME_MARK);
  return parts.flatMap((part, index) => (index === 0 ? [part] : [createElement('span', { key: index, lang: language }, value), part]));
}

/** A sentence built round a value (by the `t` of the interface or by the assembly of two texts), the element given in each place of that value. */
export function sentenceAround(build: (value: string) => string, node: ReactNode): ReactNode {
  return build(NAME_MARK).split(NAME_MARK).flatMap((part, index) => (index === 0 ? [part] : [createElement(Fragment, { key: index }, node), part]));
}
