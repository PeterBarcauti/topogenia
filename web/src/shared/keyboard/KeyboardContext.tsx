// KeyboardContext.tsx
// The keyboard manager given to the components: attached to the window once, and the hooks that register on its layers or watch its keys.

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { createKeyboard, type KeyHandler, type KeyLayer, type KeyWatcher, type Keyboard, type PasteHandler } from './keyboard.ts';

const KeyboardContext = createContext<Keyboard | null>(null);

/** Gives a keyboard manager to the application and listens to the window while it is shown. */
export function KeyboardProvider({ keyboard, children }: { keyboard?: Keyboard; children: ReactNode }) {
  const [manager] = useState(() => keyboard ?? createKeyboard());
  useEffect(() => manager.attach(window), [manager]);
  return <KeyboardContext.Provider value={manager}>{children}</KeyboardContext.Provider>;
}

export function useKeyboard(): Keyboard {
  const keyboard = useContext(KeyboardContext);
  if (keyboard === null) throw new Error('useKeyboard outside KeyboardProvider.');
  return keyboard;
}

/**
 * Registers a handler on a layer while the component is shown and `active` holds; the handler read is always the last
 * one rendered, so it sees the state of the moment. `holds` tells the keys typed in what the component shows, which it
 * then answers before the handlers registered after it (`Keyboard.add`).
 */
export function useKeyLayer(layer: KeyLayer, handler: KeyHandler, active = true, holds?: (target: EventTarget | null) => boolean): void {
  const keyboard = useKeyboard();
  const latest = useRef(handler);
  const held = useRef(holds);
  useEffect(() => {
    latest.current = handler;
    held.current = holds;
  });
  useEffect(() => (active ? keyboard.add(layer, (event, chord) => latest.current(event, chord), (target) => held.current?.(target) === true) : undefined), [keyboard, layer, active]);
}

/** Watches every key of the window while the component is shown (`Keyboard.watch`); the watcher read is always the last one rendered. */
export function useKeyWatch(watcher: KeyWatcher): void {
  const keyboard = useKeyboard();
  const latest = useRef(watcher);
  useEffect(() => {
    latest.current = watcher;
  });
  useEffect(() => keyboard.watch((event) => {
    latest.current(event);
  }), [keyboard]);
}

/** Answers the pastes of the clipboard of the system while the component is shown (`Keyboard.addPaste`); the handler read is always the last one rendered. */
export function usePaste(handler: PasteHandler): void {
  const keyboard = useKeyboard();
  const latest = useRef(handler);
  useEffect(() => {
    latest.current = handler;
  });
  useEffect(() => keyboard.addPaste((event) => latest.current(event)), [keyboard]);
}

/** A chord heard everywhere while the component is shown (Ctrl+S, B-2.5-05). */
export function useGlobalShortcut(chord: string, run: () => void): void {
  const keyboard = useKeyboard();
  const latest = useRef(run);
  useEffect(() => {
    latest.current = run;
  });
  useEffect(() => keyboard.addGlobal(chord, () => {
    latest.current();
  }), [keyboard, chord]);
}
