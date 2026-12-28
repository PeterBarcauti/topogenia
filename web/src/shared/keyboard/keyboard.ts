// keyboard.ts
// The one keyboard manager of the interface: a single listener, its layers of priority and its watchers, without React (spec 3.5, annex B 2.5); the one guard of the keys an input method takes, after the watchers and before everything else (decision 152); the name field held ready, which leaves the map what types no text, and its Space bar (decision 135, points 5 and 9; decision 152, point 10).

/**
 * The layers below the input field, in their order of priority (S-3.5-02): a modal floating element takes every key, a
 * non-modal panel leaves the canvas its shortcuts (B-2.5-04). The input field comes first and needs no registration:
 * a key typed in a field is the field's own (B-2.5-02).
 */
export type KeyLayer = 'modal' | 'panel' | 'canvas';

/** Answers a key pressed or released; true when the key was used, which stops it there (no default action, no further handler). */
export type KeyHandler = (event: KeyboardEvent, chord: string) => boolean;

/** Sees a key pressed or released, and does nothing to it. */
export type KeyWatcher = (event: KeyboardEvent) => void;

const MODIFIERS = ['Control', 'Shift', 'Alt', 'Meta', 'AltGraph', 'CapsLock'];

/**
 * The keys of the input method and of composition that UI Events lists, with those it sets apart for Korean and for
 * Japanese keyboards, taken whole (decision 152, point 7): they drive the input method and are no shortcut. Process,
 * a key the input method takes, is the guard's; Dead, a character on its way, is typed in French.
 */
const INPUT_METHOD_KEYS = [
  'AllCandidates', 'Alphanumeric', 'CodeInput', 'Compose', 'Convert', 'FinalMode', 'GroupFirst', 'GroupLast', 'GroupNext', 'GroupPrevious',
  'ModeChange', 'NextCandidate', 'NonConvert', 'PreviousCandidate', 'SingleCandidate',
  'HangulMode', 'HanjaMode', 'JunjaMode',
  'Eisu', 'Hankaku', 'Hiragana', 'HiraganaKatakana', 'KanaMode', 'KanjiMode', 'Katakana', 'Romaji', 'Zenkaku', 'ZenkakuHankaku',
];

/** The keys that make no chord: a modifier pressed alone, a key of the input method. */
const WITHOUT_CHORD = new Set([...MODIFIERS, ...INPUT_METHOD_KEYS]);

const KEY_NAMES: Readonly<Record<string, string>> = { ' ': 'Space', Esc: 'Escape', Del: 'Delete', Left: 'ArrowLeft', Right: 'ArrowRight', Up: 'ArrowUp', Down: 'ArrowDown' };

/**
 * The chord of a key event (`Ctrl+Shift+Z`, `F2`, `ArrowLeft`, `Space`): modifiers in a fixed order, a letter in upper
 * case; `metaKey` counts as Ctrl so that the shortcuts work on a Mac (B-2.5-35). Null for a modifier pressed alone, and
 * for a key of the input method or of composition (decision 152, point 7).
 */
export function chordOf(event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>): string | null {
  if (WITHOUT_CHORD.has(event.key) || event.key === '' || event.key === 'Unidentified') return null;
  const key = KEY_NAMES[event.key] ?? (event.key.length === 1 ? event.key.toUpperCase() : event.key);
  const parts: string[] = [];
  if (event.ctrlKey || event.metaKey) parts.push('Ctrl');
  if (event.altKey) parts.push('Alt');
  if (event.shiftKey) parts.push('Shift');
  parts.push(key);
  return parts.join('+');
}

/** Whether the focus is in a field that takes the keys: text, area, list, editable content (B-2.5-02). */
export function isInputField(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.closest('[contenteditable="true"], [contenteditable=""], [contenteditable="plaintext-only"]') !== null;
}

export interface Keyboard {
  /** Registers a handler on a layer; the last one registered on a layer is asked first. Gives the function that removes it. */
  add(layer: KeyLayer, handler: KeyHandler): () => void;
  /** A chord heard everywhere, even in an input field or under a modal element (Ctrl+S, B-2.5-05), on the key pressed. */
  addGlobal(chord: string, run: () => void): () => void;
  /**
   * Watches every key pressed or released, wherever it is typed (a field included) and before any layer hears it: a
   * watcher sees the key and never stops it. For what must follow one key through its press and its release (Échap in
   * the stage of a presentation, ADR 097 point 11), the manager staying the one listener of the window (B-8.1-08).
   * Gives the function that stops watching.
   */
  watch(watcher: KeyWatcher): () => void;
  /** Whether a modal element holds the keys now: a dialog, a menu, the presentation, the guided tour (its handler on the modal layer). */
  modalOpen(): boolean;
  /** Hands a key event to the watchers, then to the layers; the listener of {@link Keyboard.attach} calls it. */
  dispatch(event: KeyboardEvent): void;
  /** Listens to a window in the capture phase, before any other listener (the canvas, B-2.5-21); gives the function that stops it. */
  attach(target: Window): () => void;
}

function stop(event: KeyboardEvent): void {
  event.preventDefault();
  event.stopPropagation();
}

/** The one property of a key event the guard reads beyond its DOM type, declared alone (decision 152, point 2). */
interface LegacyKey {
  readonly keyCode: number;
}

/** The legacy code a browser gives a key its input method takes (UI Events, the legacy attributes of a key event). */
const INPUT_METHOD_CODE = 229;

/**
 * Whether the input method takes the key: a composition is open, or the key carries the code 229. The DOM types mark
 * `keyCode` deprecated, and no lint rule is lifted, so it is read here alone through the type above: no other property
 * marks such a key everywhere. Safari sends it under its real name once the composition is over, isComposing false;
 * under Windows the first key of a composition goes down before it begins, and a field that writes its value again at
 * each key starts the conversion again, isComposing false (report ime-reel of lot 0, lines 63 and 124).
 */
function takenByInputMethod(event: KeyboardEvent): boolean {
  const legacy: LegacyKey = event;
  return event.isComposing || legacy.keyCode === INPUT_METHOD_CODE;
}

/**
 * The guard of the keys an input method takes (decision 152, points 2 and 3), whatever the method and the language: it
 * tells whether a key is set aside, and keeps the physical codes of the presses it set aside, until their release.
 * - A press taken is set aside, its code noted (a key without code is not).
 * - A release taken itself is set aside, the note kept; a release not taken whose code is noted is set aside, and the
 *   note falls. Under Windows a key taken comes up twice, « Process » 229 then its real name, at the same code: both go.
 * - A press not taken first forgets the note of its code, then goes its way: the Enter that confirms comes up as
 *   « Process » 229 alone, and the release of the next Enter, which saves the name, must not be set aside.
 * - A key exempted (the Space bar of the field held ready, decision 152, point 10) is never set aside, and neither its
 *   press nor its repeats are noted: its releases reach the map under any name.
 */
function createGuard() {
  const noted = new Set<string>();
  return {
    setAside(event: KeyboardEvent, exempt: boolean): boolean {
      if (exempt) {
        noted.delete(event.code);
        return false;
      }
      const taken = takenByInputMethod(event);
      if (event.type === 'keydown') {
        if (taken && event.code !== '') noted.add(event.code);
        if (!taken) noted.delete(event.code);
        return taken;
      }
      return taken || noted.delete(event.code);
    },
    /** The window lost the focus: the presses noted there are forgotten. */
    forget: (): void => {
      noted.clear();
    },
  };
}

/** Whether the target is the name field held ready (decision 135, point 5): nothing typed in it yet, marked `data-ready`. */
function heldReady(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && target.dataset.ready === 'true';
}

/**
 * The Space bar of the map in the field held ready (decision 135, point 9; decision 152, point 10): its code `Space`,
 * without Ctrl nor Alt, taken by the input method or not, a composition of blanks it opens included. It is the one key
 * taken by the input method that the guard leaves to the map, and here only: held, it gives the Hand.
 */
function readySpace(event: KeyboardEvent): boolean {
  return heldReady(event.target) && event.code === 'Space' && !(event.ctrlKey || event.metaKey || event.altKey);
}

/**
 * Whether the field held ready leaves a key to the layers of the map (decision 135, point 5). It keeps what types a text:
 * a character without Ctrl nor Alt (AltGr, which Windows gives as both, types), a dead key, and F2, which gives the
 * whole name. Every other key goes to the layers as if the step had the focus: Enter, Delete, the arrows, Escape, the
 * shortcuts. A key the input method takes never comes here: the guard set it aside before.
 */
function leftToLayers(event: KeyboardEvent): boolean {
  if (!heldReady(event.target) || event.key === 'F2' || event.key === 'Dead') return false;
  const altGr = event.ctrlKey && event.altKey && !event.metaKey;
  const plain = !(event.ctrlKey || event.metaKey || event.altKey) || altGr;
  return !(event.key.length === 1 && plain);
}

/** A keyboard manager with its own layers (one per application; each test makes its own). */
export function createKeyboard(): Keyboard {
  const layers: Record<KeyLayer, KeyHandler[]> = { modal: [], panel: [], canvas: [] };
  const globals = new Map<string, () => void>();
  const watchers: KeyWatcher[] = [];
  const guard = createGuard();

  const remove = <Listener>(list: Listener[], listener: Listener) => () => {
    const index = list.lastIndexOf(listener);
    if (index >= 0) list.splice(index, 1);
  };

  const ask = (handlers: readonly KeyHandler[], event: KeyboardEvent, chord: string): boolean =>
    [...handlers].reverse().some((handler) => handler(event, chord));

  const dispatch = (event: KeyboardEvent): void => {
    for (const watcher of [...watchers]) watcher(event);
    // A key the input method takes is its own: nothing below hears it, and the field still receives its text and its
    // composition (its default action is kept).
    const space = readySpace(event);
    if (guard.setAside(event, space)) {
      event.stopPropagation();
      return;
    }
    const ready = space || leftToLayers(event);
    // The Space bar of the field held ready is the one of the map, even under the name « Process ».
    const chord = space ? chordOf({ key: ' ', ctrlKey: false, metaKey: false, altKey: false, shiftKey: event.shiftKey }) : chordOf(event);
    if (chord === null) return;
    const global = globals.get(chord);
    if (global !== undefined) {
      if (event.type === 'keydown') {
        stop(event);
        global();
      }
      return;
    }
    if (isInputField(event.target) && !ready) return;
    const modal = layers.modal.at(-1);
    if (modal !== undefined) {
      if (modal(event, chord)) stop(event);
      return;
    }
    if (ask(layers.panel, event, chord) || ask(layers.canvas, event, chord)) stop(event);
  };

  return {
    add(layer, handler) {
      layers[layer].push(handler);
      return remove(layers[layer], handler);
    },
    addGlobal(chord, run) {
      globals.set(chord, run);
      return () => {
        if (globals.get(chord) === run) globals.delete(chord);
      };
    },
    watch(watcher) {
      watchers.push(watcher);
      return remove(watchers, watcher);
    },
    modalOpen: () => layers.modal.length > 0,
    dispatch,
    attach(target) {
      const listener = (event: KeyboardEvent) => {
        dispatch(event);
      };
      target.addEventListener('keydown', listener, true);
      target.addEventListener('keyup', listener, true);
      // The blur of the window itself, not the one of an element in it, which does not bubble.
      target.addEventListener('blur', guard.forget);
      return () => {
        target.removeEventListener('keydown', listener, true);
        target.removeEventListener('keyup', listener, true);
        target.removeEventListener('blur', guard.forget);
      };
    },
  };
}
