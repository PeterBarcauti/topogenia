// useCanvasKeys.ts
// The keys of the canvas on the layer of the one keyboard manager: the commands of the map, the Space bar held for the Hand (on a step or a flow focused too), Enter on a step, a character typed on the step chosen alone, the name field held ready under the setting « Conversion input » (annex B 2.3, 2.5, NF08, AR-151, F-27, decision 135).

import { useStoreApi } from '@xyflow/react';
import { useEffect, useMemo, type RefObject } from 'react';
import type { KeyHandler } from '../../../shared/keyboard/keyboard.ts';
import { useKeyLayer, usePaste } from '../../../shared/keyboard/KeyboardContext.tsx';
import { noteKeyboard } from '../../../shared/ui/inputModality.ts';
import { mapPasteHandler } from '../documents/associatePaste.ts';
import type { Point } from '../model/geometry/grid.ts';
import { useReadyField } from '../nodes/useReadyField.ts';
import { activateStep } from '../state/actions/stepActivation.ts';
import { trustSystemClipboard } from '../state/clipboard.ts';
import { mapKeyHandler } from '../state/commands/mapCommands.ts';
import type { MapEditor } from '../state/editor.ts';

/** The elements that keep Space as their own key: a button, a link, a menu entry focused (accessibility). */
const OWN_SPACE = 'button, a, [role="button"], [role="menuitem"]';

/** A step or a flow focused: Space held gives the Hand, Space released without the view having moved activates it (ADR 061 point 8, F-27). */
const ACTIVATED_ON_RELEASE = '.react-flow__node, .react-flow__edge';

/** The move and the zoom of the view, as React Flow holds them. */
type View = readonly [number, number, number];

/** A Space pressed on a step or a flow focused: the element, and the view when the key went down. */
interface Pressed {
  readonly target: Element;
  readonly view: View;
}

const sameView = (one: View, other: View): boolean => one.every((value, index) => value === other[index]);

/**
 * Space held gives the Hand for the time being, released with the key (B-2.3-06, B-2.5-17), also when a step or a flow has
 * the focus (F-27, the gesture of draw.io and Figma). On these two the key is held back: released while the Hand is still
 * held and the view has not moved, it is given back to the element focused, which React Flow activates as before; held to
 * move the view, it activates nothing. A button, a link or a menu entry keeps its key.
 */
function spaceHandler(editor: MapEditor, view: () => View): KeyHandler {
  let pressed: Pressed | null = null;
  let givingBack = false;
  return (event) => {
    if (givingBack) return false;
    const held = editor.store.getState().spaceHand;
    if (event.type === 'keyup') {
      if (held) editor.store.setState({ spaceHand: false });
      const kept = pressed;
      pressed = null;
      if (held && kept !== null && kept.target === kept.target.ownerDocument.activeElement && sameView(kept.view, view())) {
        givingBack = true;
        try {
          kept.target.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true, cancelable: true }));
        } finally {
          givingBack = false;
        }
      }
      return held;
    }
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest(OWN_SPACE) != null) return false;
    if (!held) {
      editor.store.setState({ spaceHand: true });
      pressed = target?.closest(ACTIVATED_ON_RELEASE) == null ? null : { target, view: view() };
    }
    return true;
  };
}

/**
 * Enter on a step focused (NF08, S-NF-12, AR-151): it chooses the step alone, then opens its sheet, its RACI panel next
 * to it on the layer, or takes it as the source or the target of the link mode, as a click does in these two modes. The key stops there: the
 * control of the panel that takes the focus does not receive it as well (a letter of the RACI panel would be given).
 */
function enterHandler(editor: MapEditor): KeyHandler {
  return (event) => {
    const node = event.type === 'keydown' && event.target instanceof Element ? event.target.closest('.react-flow__node-step') : null;
    const stepId = node?.getAttribute('data-id');
    if (node == null || stepId == null) return false;
    // The name field held ready stands for its step (decision 135, point 6): the step takes the focus back first, so that
    // the panel opened takes it as from the step.
    if (event.target instanceof HTMLElement && event.target.dataset.ready === 'true' && node instanceof HTMLElement) node.focus({ preventScroll: true });
    const box = node.getBoundingClientRect();
    // The panel opened takes the focus: noted before it is drawn, which may come before the other listeners of the key.
    noteKeyboard();
    editor.store.setState({ selection: { steps: [stepId], flows: [] } });
    activateStep(editor, stepId, { x: box.left + box.width / 2, y: box.top + box.height / 2 });
    return true;
  };
}

/**
 * A character typed on the canvas while one step alone is chosen begins its name in place, from that character, as in a
 * spreadsheet (AR-151); V and H choose a tool only when no step alone is chosen. Ctrl and Alt keep their shortcuts; AltGr,
 * which Windows gives as Ctrl and Alt together, types (€, @).
 */
function typeHandler(editor: MapEditor): KeyHandler {
  return (event) => {
    const altGr = event.ctrlKey && event.altKey && !event.metaKey;
    if (event.type !== 'keydown' || event.key.length !== 1 || event.key === ' ' || ((event.ctrlKey || event.metaKey || event.altKey) && !altGr)) return false;
    if (!(event.target instanceof Element) || event.target.closest('.map-canvas') === null) return false;
    const { map, mode, selection, editing, translating } = editor.store.getState();
    const stepId = selection.steps.length === 1 && selection.flows.length === 0 ? selection.steps[0] : undefined;
    const typing = map !== null && (map.rights.structure || translating);
    if (map === null || !typing || mode !== 'normal' || editing !== null || stepId === undefined || !map.steps.some((step) => step.id === stepId)) return false;
    event.preventDefault();
    editor.store.setState({ editing: stepId, editingSeed: { stepId, text: event.key } });
    return true;
  };
}

/** Registers the keys of the canvas while it is shown, and holds the name field ready (decision 135); the Hand held is released when the window loses the focus (B-2.3-07). */
export function useCanvasKeys(editor: MapEditor, pointer: RefObject<Point | null>): void {
  const flow = useStoreApi();
  const space = useMemo(() => spaceHandler(editor, () => flow.getState().transform), [editor, flow]);
  const enter = useMemo(() => enterHandler(editor), [editor]);
  const type = useMemo(() => typeHandler(editor), [editor]);
  const commands = useMemo(() => mapKeyHandler(editor, () => pointer.current), [editor, pointer]);
  // Ctrl+V with one step alone chosen is answered from the paste of the browser: an image for that step, or the steps copied (3.7, cadrage R10).
  const pasted = useMemo(() => mapPasteHandler(editor, () => pointer.current), [editor, pointer]);
  usePaste(pasted);
  useKeyLayer('canvas', (event, chord) => (chord === 'Space' ? space(event, chord) : chord === 'Enter' ? enter(event, chord) : type(event, chord) || commands(event, chord)));
  useReadyField(editor);
  useEffect(() => {
    const release = () => {
      editor.store.setState({ spaceHand: false });
      // The window gives the hand: the clipboard of the system may hold something newer when it comes back.
      trustSystemClipboard();
    };
    window.addEventListener('blur', release);
    return () => {
      window.removeEventListener('blur', release);
    };
  }, [editor]);
}
