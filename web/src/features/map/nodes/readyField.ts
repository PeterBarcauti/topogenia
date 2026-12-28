// readyField.ts
// The rules of the name field held ready under the setting « Conversion input » (decision 135, points 4, 5 and 8): the step it is held in, the step to hold it in, where the focus leaves it free, its help for a screen reader, the offer of the setting, and the name a field compares its text with when it is left.

import { sentences } from '../../../shared/i18n/assembly.ts';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { DOUBLE_CLICK_MS } from '../model/geometry/constants.ts';
import { stepTyped } from '../state/actions/rename.ts';
import type { MapEditor } from '../state/editor.ts';
import type { MapState } from '../state/mapStore.ts';

/**
 * A press on the step held ready puts its field aside for this time, so that the second click names the step as without
 * the setting (useCanvasEvents.ts, RENAME_DELAY_MS): the time of a double click, and a margin (decision 135, point 5).
 */
export const SECOND_CLICK_MS = DOUBLE_CLICK_MS + 150;

/** The step whose name field is held ready, null when none: a name begun from nothing, an empty seed, still being typed. */
export function readyStep(state: MapState): string | null {
  const { editing, editingSeed } = state;
  return editingSeed !== null && editingSeed.text === '' && editing === editingSeed.stepId ? editing : null;
}

/**
 * The step to hold the field ready in now (decision 135, point 5): the setting on; one step chosen alone, without a flow;
 * the right to name it, as for the direct typing (the structure, or a translation under way); the map in its normal mode,
 * out of the tool Link.
 */
export function wantedStep(editor: MapEditor): string | null {
  if (!editor.preferences.getState().imeTyping) return null;
  const { map, mode, selection, translating } = editor.store.getState();
  const stepId = selection.steps.length === 1 && selection.flows.length === 0 ? selection.steps[0] : undefined;
  if (map === null || !(map.rights.structure || translating) || mode !== 'normal' || stepId === undefined) return null;
  return map.steps.some((step) => step.id === stepId) ? stepId : null;
}

/** The controls that keep the focus they hold, on the canvas as elsewhere: a button, a link, a menu entry, a field. */
const CONTROLS = 'button, a[href], [role="button"], [role="menuitem"], input, textarea, select, [contenteditable]';

/** Whether an element is in a control, which keeps its focus and its presses: the « + » of a step among them. */
const inControl = (element: Element): boolean => element.closest(CONTROLS) !== null;

/**
 * The step a press on the canvas puts the field aside in (decision 135, point 5): the step whose field is held ready,
 * pressed out of its controls; null otherwise. One of its « + » keeps its press: the field stays, the step does not take
 * the focus, and the click adds the step.
 */
export function pressedStep(target: Element, held: string | null): HTMLElement | null {
  const node = target.closest<HTMLElement>('.react-flow__node');
  return node !== null && node.getAttribute('data-id') === held && !inControl(target) ? node : null;
}

/**
 * Whether the focus leaves the field of the step free to take it: nowhere, on the background of the canvas, or on that
 * step itself. A panel, a dialog, a menu, a control, another step or a flow keep it: the field never takes it back.
 */
export function focusFree(stepId: string): boolean {
  const active = document.activeElement;
  if (active === null || active === document.body) return true;
  if (active.closest('.map-canvas') === null || inControl(active)) return false;
  const item = active.closest('.react-flow__node, .react-flow__edge');
  return item === null || item.getAttribute('data-id') === stepId;
}

/** What a screen reader says of the field held ready, after its name: the help of the keys of a step, then what a letter does now. */
export const readyHelp = (): string => sentences([i18next.t('map.step_keys_help'), i18next.t('map.ime_typing_ready')], i18next.t);

/**
 * The offer of the setting, once (decision 135, point 4): the name was opened by a letter and a composition begins at
 * once. Its witness is set when the notification is shown, whether the person turns the setting on or not, and never
 * set back; its button turns the setting on. Kept by the browser, never by the host.
 */
export function offerOnce(editor: MapEditor): void {
  const preferences = editor.preferences.getState();
  if (preferences.imeTyping || preferences.imeTypingOffered) return;
  preferences.set('imeTypingOffered', true);
  editor.notify(i18next.t('map.ime_typing_offer'), 'info', {
    label: i18next.t('map.ime_typing_on'),
    run: () => {
      editor.preferences.getState().set('imeTyping', true);
    },
  });
}

/**
 * The name a field compares its text with when it is left (decision 135, point 8): for a name begun from a letter or
 * from nothing, the name of its step as it is typed in the language shown; else the text the field opened with.
 */
export function savedName(editor: MapEditor, begun: boolean, initial: string): string {
  if (!begun) return initial;
  const { map, editingSeed } = editor.store.getState();
  const step = map?.steps.find((one) => one.id === editingSeed?.stepId);
  return step === undefined ? '' : stepTyped(editor, step);
}
