// keyboardPaste.test.ts
// The paste of the clipboard of the system heard by the one keyboard manager (3.7, lot A, cadrage R10): handed to what answers it out of the input fields, the field held ready excepted, never under a modal element.

import { createKeyboard } from './keyboard.ts';

describe('the paste of the clipboard of the system (3.7, lot A, cadrage R10)', () => {
  const pasteOn = (target: EventTarget) => {
    const event = new Event('paste', { bubbles: true, cancelable: true });
    target.dispatchEvent(event);
    return event.defaultPrevented;
  };
  const scene = () => {
    const keyboard = createKeyboard();
    const detach = keyboard.attach(window);
    const field = document.createElement('input');
    const button = document.createElement('button');
    document.body.append(field, button);
    return { keyboard, field, button, end: () => { detach(); field.remove(); button.remove(); } };
  };

  it('a paste out of a field is handed to what answers it, the last one registered first; used, the browser pastes nothing, and nobody below hears it', () => {
    const { keyboard, button, end } = scene();
    const heard: string[] = [];
    const below = vi.fn();
    button.addEventListener('paste', below);
    keyboard.addPaste(() => { heard.push('first'); return true; });
    const remove = keyboard.addPaste(() => { heard.push('last'); return false; });
    expect([pasteOn(button), heard, below.mock.calls.length]).toEqual([true, ['last', 'first'], 0]);
    remove();
    expect([pasteOn(button), heard]).toEqual([true, ['last', 'first', 'first']]);
    end();
    // Detached, the window is not listened to any more.
    expect([pasteOn(document.body), heard.length]).toEqual([false, 3]);
  });

  it('a paste nobody uses is left to the browser and to the page', () => {
    const { keyboard, button, end } = scene();
    const below = vi.fn();
    button.addEventListener('paste', below);
    keyboard.addPaste(() => false);
    expect([pasteOn(button), below.mock.calls.length]).toEqual([false, 1]);
    end();
  });

  it('a paste in an input field is the field’s own; in the name field held ready, which stands for its step, it is the map’s', () => {
    const { keyboard, field, end } = scene();
    const answer = vi.fn(() => true);
    keyboard.addPaste(answer);
    expect([pasteOn(field), answer.mock.calls.length]).toEqual([false, 0]);
    field.dataset.ready = 'true';
    expect([pasteOn(field), answer.mock.calls.length]).toEqual([true, 1]);
    end();
  });

  it('under a modal element no paste is heard', () => {
    const { keyboard, button, end } = scene();
    const answer = vi.fn(() => true);
    keyboard.addPaste(answer);
    const close = keyboard.add('modal', () => false);
    expect([pasteOn(button), answer.mock.calls.length]).toEqual([false, 0]);
    close();
    expect(pasteOn(button)).toBe(true);
    end();
  });
});
