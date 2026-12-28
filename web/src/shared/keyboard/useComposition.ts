// useComposition.ts
// The composition of an input method followed in a field by its events, never by isComposing (decision 152, point 8): what is composed is shown and written nowhere, and the value at the end of the composition is passed once, whatever the order of the last input and of compositionend; a field left while a composition is open is left only once it ends, with what it confirmed, unless it takes the focus back first; a composition dropped with no end while the field was left is known, once the focus is back, by the nature of the next input, which is none of a composition (1.10 r2), unless a compositionupdate comes first (1.10 r2 bis).

import { useLayoutEffect, useRef, useState, type ChangeEvent, type CompositionEvent } from 'react';

type TextField = HTMLInputElement | HTMLTextAreaElement;

/** The natures of an input a composition gives (Input Events level 2): Blink and Gecko give the first alone, WebKit the four. */
const COMPOSITION_INPUTS: ReadonlySet<string> = new Set(['insertCompositionText', 'deleteCompositionText', 'insertFromComposition', 'deleteByComposition']);

/** The nature of the input behind a change, as the browser gives it; empty when it gives none (jsdom, older engines). */
function natureOf(event: ChangeEvent<TextField>): string {
  const native = event.nativeEvent;
  return native instanceof InputEvent ? native.inputType : '';
}

/** What a field does with what is typed in it. */
export interface CompositionHandlers {
  /** A value typed out of a composition, or the value a composition leaves at its end: the field writes it, filters it or splits it. */
  readonly typed: (value: string) => void;
  /** A value while a composition is open: the field shows it as it is, and writes nothing. */
  readonly composing: (value: string) => void;
  /** The field left: what it does then with what is typed (it settles it); never while a composition is open. */
  readonly left?: () => void;
}

/** What the field takes: its handlers of the composition, of the change, of leaving and of the focus back, and whether a composition is open now. A field that takes onBlur and onFocus takes onCompositionUpdate too. */
export interface Composition<Field extends TextField> {
  readonly open: () => boolean;
  readonly onCompositionStart: () => void;
  readonly onCompositionUpdate: () => void;
  readonly onCompositionEnd: (event: CompositionEvent<Field>) => void;
  readonly onChange: (event: ChangeEvent<Field>) => void;
  readonly onBlur: () => void;
  readonly onFocus: () => void;
}

/**
 * Follows the composition of an input method in the field that takes the handlers, for a field that writes again,
 * filters or splits what is typed: writing its value during a composition would start the conversion again at each key
 * (report ime-reel of lot 0, lines 63 and 74). While a composition is open, each value goes to `composing`; at its end,
 * the value of the field goes to `typed`, once: a browser that sends the last input after compositionend (WebKit) sends
 * the value already passed, which is not passed again. Out of a composition, each change goes to `typed`.
 *
 * Leaving the field (1.10 r1): out of a composition, the field is left at once (`left`). While one is open, nothing of
 * it is confirmed, and the blur is kept: a click elsewhere in the page ends the composition, then blurs the field; the
 * window left blurs the field, then ends the composition with no input (Chromium). At its end, its value goes to `typed`
 * and the field is left then, after the render that takes that value: the same result in both orders. One blur is
 * kept however many come; the focus back before the end drops it, and the field waits for the real leaving. A field
 * taken away with no move of the focus hears neither the blur nor the end: nothing of what it composed is given.
 *
 * A composition dropped with no end (1.10 r2): an input method may lose its composition when the field is left and never
 * send compositionend (WebKit when the selection is gone, Gecko when the native end is discarded, drivers that stop the
 * method). Two conditions together end it. The focus is back after a blur kept while it was open: only then is the
 * check armed, until the next start, update, end or input of composition, so that a composition going on after the
 * focus back waits for its end as before. And an input comes whose nature is given and is none of a composition (a key,
 * a paste, Backspace): the composition is no more, the field is out of it and the value is typed. An input with no
 * nature closes nothing; out of that check nothing changes, for Blink empties a living composition by
 * deleteContentBackward before its end, and sends compositionupdate first, which drops the check (1.10 r2 bis).
 */
export function useComposition<Field extends TextField>({ typed, composing, left }: CompositionHandlers): Composition<Field> {
  const opened = useRef(false);
  /** The value passed at the end of the last composition, until the next change. */
  const ended = useRef<string | null>(null);
  /** The field heard a blur while the composition was open, and has not taken the focus back since: one flag, not a count. */
  const leftOpen = useRef(false);
  /** The focus came back after a blur kept, the composition still open: the next input of no composition ends it. */
  const afterBlur = useRef(false);
  /** A new count each time a composition ends after a blur: the field is left once the render of that count is done. */
  const [leavings, setLeavings] = useState(0);
  const lastLeft = useRef(left);
  useLayoutEffect(() => {
    lastLeft.current = left;
  });
  useLayoutEffect(() => {
    if (leavings > 0) lastLeft.current?.();
  }, [leavings]);
  return {
    open: () => opened.current,
    onCompositionStart: () => {
      opened.current = true;
      ended.current = null;
      leftOpen.current = false;
      afterBlur.current = false;
    },
    onCompositionUpdate: () => {
      // The composition is alive: the input that follows is its own, deleteContentBackward included (Blink).
      afterBlur.current = false;
    },
    onCompositionEnd: (event) => {
      const leaving = leftOpen.current;
      opened.current = false;
      leftOpen.current = false;
      afterBlur.current = false;
      const { value } = event.currentTarget;
      ended.current = value;
      typed(value);
      if (leaving) setLeavings((count) => count + 1);
    },
    onChange: (event) => {
      const { value } = event.target;
      if (opened.current) {
        const nature = natureOf(event);
        if (!afterBlur.current || nature === '' || COMPOSITION_INPUTS.has(nature)) {
          if (COMPOSITION_INPUTS.has(nature)) afterBlur.current = false;
          composing(value);
          return;
        }
        // The composition dropped with no end, the focus back: this input is out of it.
        opened.current = false;
        afterBlur.current = false;
      }
      const passed = ended.current === value;
      ended.current = null;
      if (!passed) typed(value);
    },
    onBlur: () => {
      if (opened.current) {
        leftOpen.current = true;
        return;
      }
      left?.();
    },
    onFocus: () => {
      if (leftOpen.current) afterBlur.current = true;
      leftOpen.current = false;
    },
  };
}
