// useKeptFocus.ts
// The focus of the keyboard kept in a card whose buttons come, go and stop being usable as a request ends: it stays where it was when that can still be used, and goes otherwise to what the card says to go on with, never lost at the top of the page.

import { useEffect, useRef, type FocusEvent, type RefObject } from 'react';

/** What a card marks as the place to go on from, in each of its states: `data-focus`. */
const NEXT = '[data-focus]:not(:disabled)';

const usable = (element: HTMLElement): boolean => element.isConnected && !element.matches(':disabled');

export interface KeptFocus<T extends HTMLElement> {
  readonly ref: RefObject<T | null>;
  readonly onFocus: (event: FocusEvent<HTMLElement>) => void;
  readonly onBlur: (event: FocusEvent<HTMLElement>) => void;
}

/** Follows the focus in a card, and gives it back after a drawing that took it away; not while `busy`, whose buttons come back. */
export function useKeptFocus<T extends HTMLElement>(busy: boolean): KeptFocus<T> {
  const ref = useRef<T>(null);
  // The element of the card that has the focus, or had it when it was drawn away or disabled; none once the person left it.
  const last = useRef<HTMLElement | null>(null);
  // After each drawing: what takes the focus away is a button gone or disabled by it.
  useEffect(() => {
    const element = last.current;
    if (element === null || busy) return;
    const active = document.activeElement;
    if (active !== null && active !== document.body && active !== element) return;
    if (usable(element)) {
      if (active !== element) element.focus();
      return;
    }
    ref.current?.querySelector<HTMLElement>(NEXT)?.focus();
  });
  return {
    ref,
    onFocus: (event) => { last.current = event.target; },
    onBlur: (event) => {
      // A window left keeps its focused element, and a button disabled under the focus is no leaving of the person.
      if (document.activeElement !== event.target && usable(event.target)) last.current = null;
    },
  };
}
