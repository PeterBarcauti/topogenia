// useReadyField.ts
// Holds the name field ready in the step chosen alone while the setting « Conversion input » is on (decision 135, point 5): it comes when the step is chosen and the focus is free, goes when the choice changes and nothing was typed, steps aside during a press on its step; the name the step shows meanwhile, and the text of the field while it is held ready (points 5 and 9).

import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ownName } from '../../../shared/i18n/languageNames.ts';
import { isWrittenIn } from '../../../shared/i18n/localizedName.ts';
import { nameLanguage, useTextLanguage } from '../../../shared/i18n/textLanguage.ts';
import { useKeyboard } from '../../../shared/keyboard/KeyboardContext.tsx';
import { useComposition, type Composition } from '../../../shared/keyboard/useComposition.ts';
import { stepLabel } from '../model/mapLayout.ts';
import { useMapLanguage, useMapState } from '../state/EditorContext.tsx';
import type { MapEditor } from '../state/editor.ts';
import { focusFree, pressedStep, readyStep, SECOND_CLICK_MS, wantedStep } from './readyField.ts';

/** Nothing typed in the field held ready, or no name field drawn in a step. */
function untouched(): boolean {
  const field = document.querySelector('.react-flow__node-step textarea');
  return field === null || field.getAttribute('data-ready') === 'true';
}

/** What a step held ready shows in place of its field: its name in the language shown, as the step draws it. */
export interface ReadyLabel {
  readonly text: string;
  readonly className: string;
  readonly lang: string | undefined;
  readonly title: string | undefined;
}

/**
 * The name the step shows while its field is held ready (StepNode.tsx, `StepLabel`): in the language shown, marked to
 * translate when it is not written in it, declaring its language. Null when the field is not held ready.
 */
export function useReadyLabel(held: boolean): ReadyLabel | null {
  const { t } = useTranslation();
  const language = useMapLanguage();
  const shown = useMapState((state) => state.shown?.language ?? null);
  const step = useMapState((state) => (held ? state.map?.steps.find((one) => one.id === state.editingSeed?.stepId) : undefined));
  const declare = useTextLanguage();
  if (step === undefined) return null;
  const untranslated = !isWrittenIn({ name: step.label, source_language: step.source_language, name_translations: step.translations }, language);
  return {
    text: stepLabel(step, language),
    className: untranslated && shown !== null ? 'step-label untranslated' : 'step-label',
    lang: declare(nameLanguage(language, step.source_language, step.translations)),
    title: untranslated && shown !== null ? t('process_language.untranslated', { language: ownName(shown) }) : undefined,
  };
}

/** The text of a name field, and whether it is held ready. */
export interface ReadyText {
  readonly text: string;
  readonly ready: boolean;
  /** Asked for the whole name while held ready (F2): the field chooses it. */
  readonly chooseAll: boolean;
  readonly composition: Composition<HTMLTextAreaElement>;
}

/**
 * The text of a name field (decision 135, points 5 and 9). Begun from nothing, the field is held ready until a text is
 * typed or a composition of anything but blanks opens: a composition open counts as a text typed. Then it is the field
 * of always. A blank the Space bar lays while it is held ready is cleared, composed or not. F2 while held ready asks for
 * the whole name: the field opened again from it gives it, chosen.
 */
export function useReadyText(initial: string, begun: boolean): ReadyText {
  const [text, setText] = useState(initial);
  const asked = begun && initial === '';
  const [ready, setReady] = useState(asked);
  const [chooseAll, setChooseAll] = useState(false);
  if (ready && !asked) {
    setReady(false);
    setText(initial);
    setChooseAll(true);
  }
  const composition = useComposition<HTMLTextAreaElement>({
    typed: (value) => {
      if (ready && value.trim() === '') {
        setText('');
        return;
      }
      setReady(false);
      setText(value);
    },
    composing: (value) => {
      if (value.trim() !== '') setReady(false);
      setText(value);
    },
  });
  return { text, ready, chooseAll, composition };
}

/**
 * Holds the name field ready in the step chosen alone while the setting is on (decision 135, point 5): it comes when the
 * step is chosen and the focus is free, goes when the choice changes and nothing was typed, and steps aside during a
 * press on its step, so that the step is dragged and the second click names it as without the setting. After a press of
 * a finger or a pen, no field is held ready until the next press of the mouse: it would call the touch keyboard. Left
 * by Shift+Tab for its own step, the field does not come back while the step keeps the focus: no trap for the keyboard.
 */
export function useReadyField(editor: MapEditor): void {
  const keyboard = useKeyboard();
  useEffect(() => {
    let pressed = false;
    let touched = false;
    let pausedUntil = 0;
    let declined: string | null = null;
    // The last key pressed was Shift+Tab: the focus that lands now was moved back by the person.
    let backwards = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let soon: ReturnType<typeof setTimeout> | undefined;
    const close = () => {
      editor.store.setState({ editing: null, editingSeed: null });
    };
    const sync = () => {
      const state = editor.store.getState();
      const ready = readyStep(state);
      const wanted = wantedStep(editor);
      if (declined !== wanted) declined = null;
      if (ready !== null) {
        if ((ready !== wanted || touched) && untouched()) close();
        return;
      }
      // A field held ready closed another way (Escape, the map read again): its empty seed goes with it.
      if (state.editingSeed?.text === '' && state.editing !== state.editingSeed.stepId) editor.store.setState({ editingSeed: null });
      if (wanted === null || wanted === declined || pressed || touched || Date.now() < pausedUntil || state.editing !== null || keyboard.modalOpen() || !focusFree(wanted)) return;
      editor.store.setState({ editing: wanted, editingSeed: { stepId: wanted, text: '' } });
    };
    // After the turn: a field left by Tab is blurred before the focus lands; read where it landed, not the body between.
    const later = () => {
      clearTimeout(soon);
      soon = setTimeout(sync, 0);
    };
    const down = (event: PointerEvent) => {
      touched = event.pointerType === 'touch' || event.pointerType === 'pen';
      // A touch takes the field held ready away at once, wherever it lands: out of the map, on what takes no focus too.
      if (touched) later();
      declined = null;
      backwards = false;
      if (!(event.target instanceof Element) || event.target.closest('.map-canvas') === null) return;
      pressed = true;
      const node = pressedStep(event.target, readyStep(editor.store.getState()));
      if (node === null) return;
      pausedUntil = Date.now() + SECOND_CLICK_MS;
      // The step takes the focus, as a click gives it without the setting: the second click names it (useCanvasEvents.ts, focusedOn).
      node.focus({ preventScroll: true });
      close();
    };
    const up = () => {
      if (!pressed) return;
      pressed = false;
      clearTimeout(timer);
      timer = setTimeout(sync, Math.max(0, pausedUntil - Date.now()));
    };
    const focused = (event: FocusEvent) => {
      const from = event.relatedTarget;
      const step = event.target instanceof Element ? event.target.closest('.react-flow__node') : null;
      // Shift+Tab from the field held ready to its own step: the person left the field there.
      if (backwards && from instanceof HTMLElement && from.dataset.ready === 'true' && step !== null && step.contains(from)) declined = step.getAttribute('data-id');
      else if (step?.getAttribute('data-id') !== declined) declined = null;
      later();
    };
    const watching = keyboard.watch((event) => {
      if (event.type === 'keydown') backwards = event.key === 'Tab' && event.shiftKey;
    });
    const stops = [watching, editor.store.subscribe(later), editor.preferences.subscribe(later), editor.floating.subscribe(later),
      listen('pointerdown', down, true), listen('pointerup', up, true), listen('pointercancel', up, true), listen('focusin', focused, false)];
    later();
    return () => {
      clearTimeout(timer);
      clearTimeout(soon);
      for (const stop of stops) stop();
    };
  }, [editor, keyboard]);
}

/** Listens to an event of the document, in its capture phase or not; gives what stops listening. */
function listen<Type extends keyof DocumentEventMap>(type: Type, listener: (event: DocumentEventMap[Type]) => void, capture: boolean): () => void {
  document.addEventListener(type, listener, capture);
  return () => {
    document.removeEventListener(type, listener, capture);
  };
}
