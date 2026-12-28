// useCodeTyping.ts
// The one hook of the nine fields of a project code (decision 153, points 3 to 5): a conversion shows what it composes, without limit, and what it confirms is filtered once at its end; a key out of a conversion is filtered at once, as before; the limit of six letters applied after the filter, never to a text typed or confirmed; the line of the letters A to Z after a typing that brings none.

import { useState, type ChangeEvent, type CompositionEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useComposition } from '../../../shared/keyboard/useComposition.ts';
import { CODE_LETTERS_MAX, codeLetters } from './pmapText.ts';

/** What the input of a field of project code takes, and the line to show under it. */
export interface CodeTyping {
  readonly input: {
    readonly value: string;
    readonly onChange: (event: ChangeEvent<HTMLInputElement>) => void;
    readonly onCompositionStart: () => void;
    readonly onCompositionEnd: (event: CompositionEvent<HTMLInputElement>) => void;
  };
  /** « A code keeps only the letters A to Z. » from a typing that brings no letter until one brings a letter; undefined otherwise. */
  readonly line: string | undefined;
}

/** A typing read against the code shown before it: the characters of the code kept before and after it, and what it puts between. */
interface Typing {
  readonly before: number;
  readonly after: number;
  readonly added: string;
}

function typingOf(code: string, value: string): Typing {
  let before = 0;
  while (before < code.length && before < value.length && code[before] === value[before]) before += 1;
  let after = 0;
  while (after < code.length - before && after < value.length - before && code[code.length - 1 - after] === value[value.length - 1 - after]) after += 1;
  return { before, after, added: value.slice(before, value.length - after) };
}

/**
 * The code after a typing: the letters of the code the typing leaves stay, and the letters A to Z it brings fill the room
 * left up to six. A full code so takes no more letter until one is erased, as before 3.6, and the limit falls after the
 * filter, never on the text typed or confirmed (decision 153, point 4). Typed at the end of the code, the result is the
 * one of `typedCode` on the whole field.
 */
function codeAfter(code: string, { before, after, added }: Typing): string {
  const room = Math.max(0, CODE_LETTERS_MAX - before - after);
  return `${code.slice(0, before)}${codeLetters(added).slice(0, room)}${code.slice(code.length - after)}`;
}

/**
 * Follows the typing in a field of project code whose value is `code` and gives each new code to `type`. While a
 * composition is open, the field shows what is composed, written nowhere (decision 152, point 8). A composition begun in
 * the field is a typing: the code shown is given to `type`, so that a proposal waiting never replaces what is composed.
 */
export function useCodeTyping(code: string, type: (code: string) => void): CodeTyping {
  const { t } = useTranslation();
  const [composed, setComposed] = useState<string | null>(null);
  const [lettersOnly, setLettersOnly] = useState(false);
  const composition = useComposition<HTMLInputElement>({
    composing: setComposed,
    typed: (value) => {
      const typing = typingOf(code, value);
      setComposed(null);
      // Erasing is not a typing: the line stays as it was (decision 153, point 5).
      if (typing.added !== '') setLettersOnly(codeLetters(typing.added) === '');
      type(codeAfter(code, typing));
    },
  });
  return {
    input: {
      value: composed ?? code,
      onChange: composition.onChange,
      onCompositionStart: () => {
        type(code);
        composition.onCompositionStart();
      },
      onCompositionEnd: composition.onCompositionEnd,
    },
    line: lettersOnly ? t('project.code_letters') : undefined,
  };
}
