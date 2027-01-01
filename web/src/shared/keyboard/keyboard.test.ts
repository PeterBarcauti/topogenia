// keyboard.test.ts
// The one keyboard manager: chords, the layers in their order of priority, the global chords, the capture before the canvas, the watchers of the keys (S-3.5-02, annex B 2.5); the guard of the keys an input method takes, played on the four suites a browser sends (decision 152); a field held ready, the Space bar of the map in it (decision 135, points 5, 9 and 10; decision 152, point 10).

import { chordOf, createKeyboard, isInputField, type KeyHandler } from './keyboard.ts';

/** A key pressed (or released) on an element of the page, dispatched as the window would. */
function press(key: string, options: KeyboardEventInit & { on?: Element; type?: 'keydown' | 'keyup' } = {}): KeyboardEvent {
  const { on = document.body, type = 'keydown', ...init } = options;
  const event = new KeyboardEvent(type, { key, bubbles: true, cancelable: true, ...init });
  on.dispatchEvent(event);
  return event;
}

const using = (result: boolean) => vi.fn<KeyHandler>(() => result);

let detach: () => void = () => undefined;
afterEach(() => {
  detach();
  document.body.innerHTML = '';
});

function attached() {
  const keyboard = createKeyboard();
  detach = keyboard.attach(window);
  return keyboard;
}

describe('chords', () => {
  it('write the modifiers in a fixed order and a letter in capitals', () => {
    expect(chordOf({ key: 'z', ctrlKey: true, metaKey: false, altKey: false, shiftKey: true })).toBe('Ctrl+Shift+Z');
    expect(chordOf({ key: 'F2', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false })).toBe('F2');
    expect(chordOf({ key: 'k', ctrlKey: false, metaKey: false, altKey: true, shiftKey: false })).toBe('Alt+K');
    expect(chordOf({ key: ' ', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false })).toBe('Space');
    expect(chordOf({ key: 'Esc', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false })).toBe('Escape');
  });

  it('take metaKey as Ctrl, for a Mac (B-2.5-35)', () => {
    expect(chordOf({ key: 's', ctrlKey: false, metaKey: true, altKey: false, shiftKey: false })).toBe('Ctrl+S');
  });

  it('are none for a modifier pressed alone', () => {
    for (const key of ['Control', 'Shift', 'Alt', 'Meta'])
      expect(chordOf({ key, ctrlKey: key === 'Control', metaKey: false, altKey: false, shiftKey: key === 'Shift' })).toBeNull();
  });
});

describe('the input fields (B-2.5-02)', () => {
  it('are the text fields, areas, lists and editable content', () => {
    const editable = document.createElement('div');
    editable.setAttribute('contenteditable', 'true');
    for (const tag of ['input', 'textarea', 'select']) expect(isInputField(document.createElement(tag))).toBe(true);
    const inside = editable.appendChild(document.createElement('span'));
    expect([isInputField(editable), isInputField(inside)]).toEqual([true, true]);
    expect(isInputField(document.createElement('button'))).toBe(false);
    expect(isInputField(null)).toBe(false);
  });
});

describe('a panel that holds the key (3.7, lot A)', () => {
  it('a panel that holds the target of a key is asked before the panels opened after it; elsewhere the last one opened is asked first', () => {
    const keyboard = attached();
    const inside = document.body.appendChild(document.createElement('button'));
    const asked: string[] = [];
    keyboard.add('panel', () => asked.push('window') > 0, (target) => target === inside);
    keyboard.add('panel', () => asked.push('later') > 0);
    press('Escape', { on: inside });
    press('Escape');
    expect(asked).toEqual(['window', 'later']);
  });
});

describe('the layers (S-3.5-02, B-2.5-01 to B-2.5-04)', () => {
  it('one listener on the window hands a key to the canvas, which stops it there', () => {
    const keyboard = attached();
    const canvas = using(true);
    keyboard.add('canvas', canvas);
    const event = press('Delete');
    expect(canvas).toHaveBeenCalledWith(event, 'Delete');
    expect(event.defaultPrevented).toBe(true);
  });

  it('a key typed in an input field reaches no layer (B-2.5-02)', () => {
    const keyboard = attached();
    const canvas = using(true);
    keyboard.add('canvas', canvas);
    const field = document.body.appendChild(document.createElement('input'));
    const event = press('Delete', { on: field });
    expect(canvas).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });

  it('a modal element takes every key: the panel and the canvas hear nothing (B-2.5-03)', () => {
    const keyboard = attached();
    const [panel, canvas, modal] = [using(true), using(true), using(false)];
    keyboard.add('canvas', canvas);
    keyboard.add('panel', panel);
    const close = keyboard.add('modal', modal);
    const event = press('z', { ctrlKey: true });
    expect(modal).toHaveBeenCalledTimes(1);
    expect(panel).not.toHaveBeenCalled();
    expect(canvas).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
    close();
    press('z', { ctrlKey: true });
    expect(panel).toHaveBeenCalledTimes(1);
  });

  it('only the last modal element opened is asked', () => {
    const keyboard = attached();
    const [below, above] = [using(true), using(true)];
    keyboard.add('modal', below);
    keyboard.add('modal', above);
    press('Escape');
    expect(above).toHaveBeenCalledTimes(1);
    expect(below).not.toHaveBeenCalled();
  });

  it('says whether a modal element holds the keys, a panel or the canvas not counting (audit I-02)', () => {
    const keyboard = attached();
    const removePanel = keyboard.add('panel', using(true));
    keyboard.add('canvas', using(true));
    expect(keyboard.modalOpen()).toBe(false);
    const removeModal = keyboard.add('modal', using(true));
    expect(keyboard.modalOpen()).toBe(true);
    removeModal();
    removePanel();
    expect(keyboard.modalOpen()).toBe(false);
  });

  it('a non-modal panel leaves the canvas its shortcuts, and is asked first (B-2.5-04)', () => {
    const keyboard = attached();
    const order: string[] = [];
    const heard = (name: string, used: boolean): KeyHandler => () => {
      order.push(name);
      return used;
    };
    keyboard.add('canvas', heard('canvas', true));
    keyboard.add('panel', heard('panel', false));
    press('a', { ctrlKey: true });
    expect(order).toEqual(['panel', 'canvas']);
    keyboard.add('panel', heard('panel used', true));
    press('a', { ctrlKey: true });
    expect(order).toEqual(['panel', 'canvas', 'panel used']);
  });

});

describe('the listener on the window (B-2.5-01, B-2.5-21)', () => {
  it('a key no layer uses keeps its default action', () => {
    const keyboard = attached();
    keyboard.add('canvas', using(false));
    expect(press('p', { ctrlKey: true }).defaultPrevented).toBe(false);
  });

  it('listens in the capture phase: a key used never reaches the listeners of the canvas (B-2.5-21)', () => {
    const keyboard = attached();
    keyboard.add('canvas', (_, chord) => chord === 'ArrowLeft');
    const flow = document.body.appendChild(document.createElement('div'));
    const below = vi.fn();
    flow.addEventListener('keydown', below);
    press('ArrowLeft', { on: flow });
    press('ArrowUp', { on: flow });
    expect(below.mock.calls.map(([event]) => (event as KeyboardEvent).key)).toEqual(['ArrowUp']);
  });

  it('hands the released keys too (Space held for the hand, B-2.5-17), and stops listening once detached', () => {
    const keyboard = createKeyboard();
    const stop = keyboard.attach(window);
    const canvas = using(true);
    keyboard.add('canvas', canvas);
    press(' ', { type: 'keyup' });
    expect(canvas.mock.calls[0]?.[0].type).toBe('keyup');
    stop();
    press(' ');
    expect(canvas).toHaveBeenCalledTimes(1);
  });
});

describe('the global chords (B-2.5-05)', () => {
  it('are heard in an input field and under a modal element, without the default action of the browser', () => {
    const keyboard = attached();
    const save = vi.fn();
    keyboard.addGlobal('Ctrl+S', save);
    keyboard.add('modal', using(true));
    const field = document.body.appendChild(document.createElement('textarea'));
    const inField = press('s', { ctrlKey: true, on: field });
    const onPage = press('s', { metaKey: true });
    expect(save).toHaveBeenCalledTimes(2);
    expect([inField.defaultPrevented, onPage.defaultPrevented]).toEqual([true, true]);
  });

  it('run once per key pressed, not when it is released, and no more once removed', () => {
    const keyboard = attached();
    const save = vi.fn();
    const remove = keyboard.addGlobal('Ctrl+S', save);
    press('s', { ctrlKey: true, type: 'keyup' });
    expect(save).not.toHaveBeenCalled();
    remove();
    expect(press('s', { ctrlKey: true }).defaultPrevented).toBe(false);
    expect(save).not.toHaveBeenCalled();
  });
});

describe('the watchers of the keys (ADR 097, point 11)', () => {
  it('see every key pressed or released, a key typed in a field too, before any layer, and stop none', () => {
    const keyboard = attached();
    const order: string[] = [];
    keyboard.watch((event) => {
      order.push(`watched ${event.type} ${event.key}`);
    });
    keyboard.add('modal', (event) => {
      order.push(`modal ${event.type} ${event.key}`);
      return true;
    });
    const field = document.body.appendChild(document.createElement('textarea'));
    const inField = press('Escape', { on: field });
    press('Escape', { on: field, type: 'keyup' });
    press('Shift');
    press('a');
    // A key typed in a field reaches no layer, yet its watcher saw it; a modifier alone is seen too.
    expect(order).toEqual(['watched keydown Escape', 'watched keyup Escape', 'watched keydown Shift', 'watched keydown a', 'modal keydown a']);
    expect(inField.defaultPrevented).toBe(false);
  });

  it('see nothing more once they stop watching', () => {
    const keyboard = attached();
    const seen = vi.fn();
    const stop = keyboard.watch(seen);
    press('Escape');
    stop();
    press('Escape');
    expect(seen).toHaveBeenCalledTimes(1);
  });
});

/** The legacy key code of an event, declared alone as keyboard.ts reads it (decision 152, point 2): the DOM types mark it deprecated, and no lint rule is lifted. */
interface LegacyKeyCode {
  readonly keyCode: number;
}

const legacy = (keyCode: number): LegacyKeyCode => ({ keyCode });

/** The code a browser gives a key its input method takes (UI Events, the legacy key attributes). */
const TAKEN = 229;

/**
 * The four suites a browser sends for a key its input method takes (web/e2e/support/ime.ts; report ime-reel, lines
 * 51-66): `windows` presses it as « Process » 229 and releases it by its name; `windows-measured` releases it twice,
 * « Process » 229 then its name, and the Enter that confirms as « Process » 229 alone; `others` keeps its name, 229,
 * isComposing true; `safari` ends the conversion first, then sends the key by its name, 229, isComposing false.
 */
const FAMILIES = ['windows', 'windows-measured', 'others', 'safari'] as const;
type Family = (typeof FAMILIES)[number];

/** A key: its name, its physical code, and the legacy code of its release out of the input method. */
interface Key {
  readonly key: string;
  readonly code: string;
  readonly legacy: number;
}

const KEYS = {
  letter: { key: 'a', code: 'KeyA', legacy: 65 },
  enter: { key: 'Enter', code: 'Enter', legacy: 13 },
  escape: { key: 'Escape', code: 'Escape', legacy: 27 },
  space: { key: ' ', code: 'Space', legacy: 32 },
  backspace: { key: 'Backspace', code: 'Backspace', legacy: 8 },
  left: { key: 'ArrowLeft', code: 'ArrowLeft', legacy: 37 },
} as const satisfies Record<string, Key>;

/**
 * Where a key taken is typed and when: `first` goes down before the composition begins (isComposing false, report
 * ime-reel, line 63; results, lines 319-328), `ends` closes it (the Enter that confirms, the Escape that gives up).
 */
interface Moment {
  readonly on?: Element;
  readonly first?: boolean;
  readonly ends?: boolean;
}

/** The press of a key the input method takes, as the family sends it. */
function takenPress(family: Family, key: Key, { on, first = false, ends = false }: Moment = {}): KeyboardEvent {
  const windows = family === 'windows' || family === 'windows-measured';
  const composing = !first && !(family === 'safari' && ends);
  return press(windows ? 'Process' : key.key, { on, code: key.code, isComposing: composing, ...legacy(TAKEN) });
}

/** The releases of a key the input method took, as the family sends them: one, or two for the measured suite. */
function takenReleases(family: Family, key: Key, { on, ends = false }: Moment = {}): KeyboardEvent[] {
  const named = () => press(key.key, { on, type: 'keyup', code: key.code, isComposing: !ends, ...legacy(key.legacy) });
  if (family !== 'windows-measured') return [named()];
  const process = press('Process', { on, type: 'keyup', code: key.code, isComposing: !ends, ...legacy(TAKEN) });
  // The Enter that confirms comes up as « Process » 229 alone (report ime-reel, line 57).
  return key === KEYS.enter && ends ? [process] : [process, named()];
}

/** A key the input method takes, pressed then released. */
const taken = (family: Family, key: Key, moment: Moment = {}): KeyboardEvent[] => [takenPress(family, key, moment), ...takenReleases(family, key, moment)];

/** A key typed without any input method: pressed then released, its legacy code its own. */
const plain = (key: string, init: KeyboardEventInit & { on?: Element; legacyCode: number }): KeyboardEvent[] => {
  const { legacyCode, ...rest } = init;
  return [press(key, { ...rest, ...legacy(legacyCode) }), press(key, { ...rest, type: 'keyup', ...legacy(legacyCode) })];
};

/** A handler of a layer that writes what it hears, `who type chord`, and uses nothing. */
const recorder = (heard: string[], who: string): KeyHandler => (event, chord) => {
  heard.push(`${who} ${event.type} ${chord}`);
  return false;
};

/**
 * A keyboard of its own (the one of the family before detached), a field with its own handlers, the canvas and Ctrl+S
 * global, each writing what it hears.
 */
function scene() {
  detach();
  document.body.innerHTML = '';
  const keyboard = attached();
  const heard: string[] = [];
  const field = document.body.appendChild(document.createElement('textarea'));
  const hear = (event: KeyboardEvent) => {
    heard.push(`field ${event.type} ${event.key}`);
  };
  field.addEventListener('keydown', hear);
  field.addEventListener('keyup', hear);
  keyboard.add('canvas', recorder(heard, 'canvas'));
  keyboard.addGlobal('Ctrl+S', () => heard.push('global Ctrl+S'));
  return { keyboard, heard, field };
}

describe('the guard of the keys an input method takes, and of their releases (decision 152, point 2)', () => {
  it('a key taken by an input method reaches neither a field, nor a dialog, nor a layer, and keeps its default action', () => {
    for (const family of FAMILIES) {
      const { keyboard, heard, field } = scene();
      keyboard.addGlobal('Enter', () => heard.push('global Enter'));
      const close = keyboard.add('modal', recorder(heard, 'dialog'));
      const played = [
        ...taken(family, KEYS.letter, { on: field, first: true }),
        ...taken(family, KEYS.letter, { on: field }),
        ...taken(family, KEYS.enter, { on: field, ends: true }),
        ...taken(family, KEYS.escape, { ends: true }),
      ];
      close();
      keyboard.add('panel', recorder(heard, 'panel'));
      played.push(...taken(family, KEYS.letter, { first: true }), ...taken(family, KEYS.escape, { ends: true }));
      expect([family, heard]).toEqual([family, []]);
      expect([family, played.filter((event) => event.defaultPrevented)]).toEqual([family, []]);
    }
  });

  it('both releases of a taken press are set aside, under Process and under its real name, by its physical code', () => {
    for (const family of FAMILIES) {
      const { heard, field } = scene();
      taken(family, KEYS.letter, { on: field, first: true });
      taken(family, KEYS.letter, { on: field });
      // The Escape that gives up: its releases come out of the conversion, the one under its name set aside by its code alone.
      const escape = takenPress(family, KEYS.escape, { on: field, ends: true });
      const named = takenReleases(family, KEYS.escape, { on: field, ends: true }).at(-1);
      expect([escape.key, named?.key, named?.isComposing]).toEqual([family.startsWith('windows') ? 'Process' : 'Escape', 'Escape', false]);
      // Another key released is heard, and so is a release of Escape once its note has fallen.
      press('b', { on: field, type: 'keyup', code: 'KeyB', ...legacy(66) });
      press('Escape', { on: field, type: 'keyup', code: 'Escape', ...legacy(KEYS.escape.legacy) });
      expect([family, heard]).toEqual([family, ['field keyup b', 'field keyup Escape']]);
    }
  });

  it('after an Enter that confirms a conversion, the next Enter reaches its handlers at press and at release', () => {
    for (const family of FAMILIES) {
      const { heard, field } = scene();
      taken(family, KEYS.letter, { on: field, first: true });
      taken(family, KEYS.letter, { on: field });
      taken(family, KEYS.enter, { on: field, ends: true });
      plain('Enter', { on: field, code: 'Enter', legacyCode: KEYS.enter.legacy });
      // The name saved, the step still chosen: Enter opens its sheet, at press and at release.
      plain('Enter', { code: 'Enter', legacyCode: KEYS.enter.legacy });
      expect([family, heard]).toEqual([family, ['field keydown Enter', 'field keyup Enter', 'canvas keydown Enter', 'canvas keyup Enter']]);
    }
  });
});

describe('the guard: the code 229, the focus of the window and the watchers (decision 152, points 2 and 4)', () => {
  it('a key flagged 229 without isComposing is stopped', () => {
    for (const family of FAMILIES) {
      const { keyboard, heard, field } = scene();
      // The first key of a composition goes down before it begins, and a field that writes its value again at each key
      // starts the conversion again (report ime-reel, line 63); Safari sends Enter once the conversion is over.
      const flagged = [takenPress(family, KEYS.letter, { on: field, first: true }), takenPress(family, KEYS.letter, { first: true })];
      if (family === 'safari') flagged.push(takenPress(family, KEYS.enter, { on: field, ends: true }));
      keyboard.add('modal', recorder(heard, 'dialog'));
      flagged.push(takenPress(family, KEYS.letter, { first: true }), takenPress(family, KEYS.escape, { first: true }));
      expect([family, flagged.every((event) => !event.isComposing)]).toEqual([family, true]);
      expect([family, heard]).toEqual([family, []]);
    }
  });

  it('the presses noted are forgotten when the window loses the focus', () => {
    for (const family of FAMILIES) {
      const { heard, field } = scene();
      const released = () => press('Escape', { on: field, type: 'keyup', code: 'Escape', ...legacy(KEYS.escape.legacy) });
      takenPress(family, KEYS.escape, { on: field, ends: true });
      // The focus moves inside the window: the note stays, and the release is set aside.
      field.dispatchEvent(new FocusEvent('blur'));
      released();
      takenPress(family, KEYS.escape, { on: field, ends: true });
      window.dispatchEvent(new FocusEvent('blur'));
      released();
      expect([family, heard]).toEqual([family, ['field keyup Escape']]);
    }
  });

  it('the watchers see every key, taken or not, before the guard', () => {
    for (const family of FAMILIES) {
      const { keyboard, heard, field } = scene();
      const watched: KeyboardEvent[] = [];
      keyboard.watch((event) => {
        watched.push(event);
      });
      const played = [
        ...taken(family, KEYS.letter, { on: field, first: true }),
        ...taken(family, KEYS.enter, { on: field, ends: true }),
        ...taken(family, KEYS.escape, { ends: true }),
        ...plain('Delete', { code: 'Delete', legacyCode: 46 }),
      ];
      expect([family, watched.map((event) => played.indexOf(event))]).toEqual([family, played.map((_, index) => index)]);
      expect([family, heard]).toEqual([family, ['canvas keydown Delete', 'canvas keyup Delete']]);
    }
  });
});

describe('the keys of the input method, and the typing without a conversion (decision 152, point 7)', () => {
  it('the keys of the input method and of composition have no shortcut, Process and Dead excepted', () => {
    // UI Events, the values of key: the keys of the input method and of composition, then those of Korean and of Japanese keyboards.
    const methodKeys = [
      'AllCandidates', 'Alphanumeric', 'CodeInput', 'Compose', 'Convert', 'FinalMode', 'GroupFirst', 'GroupLast', 'GroupNext', 'GroupPrevious',
      'ModeChange', 'NextCandidate', 'NonConvert', 'PreviousCandidate', 'SingleCandidate',
      'HangulMode', 'HanjaMode', 'JunjaMode',
      'Eisu', 'Hankaku', 'Hiragana', 'HiraganaKatakana', 'KanaMode', 'KanjiMode', 'Katakana', 'Romaji', 'Zenkaku', 'ZenkakuHankaku',
    ];
    const bare = { ctrlKey: false, metaKey: false, altKey: false, shiftKey: false };
    expect(methodKeys.filter((key) => chordOf({ key, ...bare }) !== null || chordOf({ key, ...bare, shiftKey: true }) !== null)).toEqual([]);
    expect([chordOf({ key: 'Process', ...bare }), chordOf({ key: 'Dead', ...bare })]).toEqual(['Process', 'Dead']);
    for (const family of FAMILIES) {
      const { heard } = scene();
      // Under Windows they come by their name (report ime-reel, lines 192-196): no layer hears them.
      plain('KanjiMode', { code: 'Backquote', legacyCode: 25 });
      plain('Convert', { code: 'Convert', shiftKey: true, legacyCode: 28 });
      plain('HangulMode', { code: 'Lang1', legacyCode: 21 });
      expect([family, heard]).toEqual([family, []]);
    }
  });

  it('a dead key, Enter, Escape and the shortcuts of the map behave as before without a conversion', () => {
    for (const family of FAMILIES) {
      const { keyboard, heard, field } = scene();
      // A conversion confirmed, then one given up: they leave nothing behind.
      taken(family, KEYS.letter, { on: field, first: true });
      taken(family, KEYS.enter, { on: field, ends: true });
      taken(family, KEYS.letter, { on: field, first: true });
      taken(family, KEYS.escape, { on: field, ends: true });
      // French: « ê » by the dead key, then Enter and Escape in the field; English: a letter.
      const typed = [['Dead', 'BracketLeft', 221], ['ê', 'KeyE', 69], ['a', 'KeyA', 65], ['Enter', 'Enter', 13], ['Escape', 'Escape', 27]] as const;
      const inField = typed.flatMap(([key, code, legacyCode]) => plain(key, { on: field, code, legacyCode }));
      // The shortcuts of the map, out of a field (Ctrl+Z on a French keyboard is the key KeyW), then Escape in a dialog.
      plain('z', { code: 'KeyW', ctrlKey: true, legacyCode: 90 });
      plain('Delete', { code: 'Delete', legacyCode: 46 });
      plain(' ', { code: 'Space', legacyCode: 32 });
      plain('F2', { code: 'F2', legacyCode: 113 });
      plain('s', { code: 'KeyS', ctrlKey: true, legacyCode: 83 });
      keyboard.add('modal', recorder(heard, 'dialog'));
      plain('Escape', { code: 'Escape', legacyCode: 27 });
      expect([family, heard]).toEqual([family, [
        ...typed.flatMap(([key]) => [`field keydown ${key}`, `field keyup ${key}`]),
        'canvas keydown Ctrl+Z', 'canvas keyup Ctrl+Z', 'canvas keydown Delete', 'canvas keyup Delete', 'canvas keydown Space', 'canvas keyup Space',
        'canvas keydown F2', 'canvas keyup F2', 'global Ctrl+S', 'dialog keydown Escape', 'dialog keyup Escape',
      ]]);
      expect([family, inField.filter((event) => event.defaultPrevented)]).toEqual([family, []]);
    }
  });
});

describe('an open composition (decision 152, point 3; decision 135, point 5)', () => {
  it('an open composition keeps Backspace, the arrows, Enter and Escape, never the map', () => {
    for (const family of FAMILIES) {
      const { heard, field } = scene();
      taken(family, KEYS.letter, { on: field, first: true });
      // The Space bar converts; the Escape after it leaves the conversion open (report ime-reel, line 59), and is still taken.
      taken(family, KEYS.space, { on: field });
      for (const key of [KEYS.backspace, KEYS.left, KEYS.enter, KEYS.escape]) {
        taken(family, key, { on: field });
        taken(family, key);
      }
      expect([family, heard]).toEqual([family, []]);
    }
  });
});

/** A handler of a layer that writes what it hears, `who type chord`, and uses every key: the field behind it hears nothing more. */
const user = (heard: string[], who: string): KeyHandler => (event, chord) => {
  heard.push(`${who} ${event.type} ${chord}`);
  return true;
};

/** The scene, its field held ready (decision 135, point 5), the canvas using every key it is handed. */
function readyScene() {
  const { keyboard, heard, field } = scene();
  field.dataset.ready = 'true';
  keyboard.add('canvas', user(heard, 'canvas'));
  return { keyboard, heard, field };
}

describe('a field held ready (decision 135, points 5, 9 and 10)', () => {
  it('keeps what types a text: a character without Ctrl nor Alt, AltGr included, a dead key, F2, a key the input method takes', () => {
    for (const family of FAMILIES) {
      const { heard, field } = readyScene();
      const kept = [
        ...plain('a', { on: field, code: 'KeyA', legacyCode: 65 }), ...plain('A', { on: field, code: 'KeyA', shiftKey: true, legacyCode: 65 }),
        ...plain('€', { on: field, code: 'KeyE', ctrlKey: true, altKey: true, legacyCode: 69 }), ...plain('Dead', { on: field, code: 'BracketLeft', legacyCode: 221 }),
        ...plain('F2', { on: field, code: 'F2', legacyCode: 113 }),
      ];
      const conversion = taken(family, KEYS.letter, { on: field, first: true });
      expect([family, heard]).toEqual([family, ['a', 'A', '€', 'Dead', 'F2'].flatMap((key) => [`field keydown ${key}`, `field keyup ${key}`])]);
      expect([family, [...kept, ...conversion].filter((event) => event.defaultPrevented)]).toEqual([family, []]);
    }
  });

  it('leaves the rest to the layers of the map, as if the step had the focus; Shift alone goes on to React Flow', () => {
    for (const family of FAMILIES) {
      const { heard, field } = readyScene();
      const below: string[] = [];
      const listen = (event: KeyboardEvent) => below.push(event.key);
      document.addEventListener('keydown', listen);
      onTestFinished(() => {
        document.removeEventListener('keydown', listen);
      });
      const keys = [['Enter', 'Enter', 13], ['Delete', 'Delete', 46], ['Backspace', 'Backspace', 8], ['ArrowLeft', 'ArrowLeft', 37], ['Escape', 'Escape', 27]] as const;
      for (const [key, code, legacyCode] of keys) plain(key, { on: field, code, legacyCode });
      for (const [key, code] of [['c', 'KeyC'], ['v', 'KeyV'], ['z', 'KeyW'], ['k', 'KeyK']] as const) plain(key, { on: field, code, ctrlKey: true, legacyCode: 67 });
      const shift = plain('Shift', { on: field, code: 'ShiftLeft', shiftKey: true, legacyCode: 16 });
      expect([family, heard]).toEqual([family, [
        ...['Enter', 'Delete', 'Backspace', 'ArrowLeft', 'Escape', 'Ctrl+C', 'Ctrl+V', 'Ctrl+Z', 'Ctrl+K'].flatMap((chord) => [`canvas keydown ${chord}`, `canvas keyup ${chord}`]),
        'field keydown Shift', 'field keyup Shift',
      ]]);
      expect([family, below, shift.map((event) => event.defaultPrevented)]).toEqual([family, ['Shift'], [false, false]]);
      // A text typed: the field is the one of always again, and keeps all its keys.
      delete field.dataset.ready;
      plain('Enter', { on: field, code: 'Enter', legacyCode: 13 });
      expect([family, heard.slice(-2)]).toEqual([family, ['field keydown Enter', 'field keyup Enter']]);
    }
  });

  it('the Space bar is the one of the map, taken by the input method or not: its press, its repeats and its releases, under any name, never noted', () => {
    for (const family of FAMILIES) {
      const { heard, field } = readyScene();
      const played = [takenPress(family, KEYS.space, { on: field, first: true }), takenPress(family, KEYS.space, { on: field }), takenPress(family, KEYS.space, { on: field })];
      const releases = takenReleases(family, KEYS.space, { on: field });
      expect([family, heard]).toEqual([family, [...played.map(() => 'canvas keydown Space'), ...releases.map(() => 'canvas keyup Space')]]);
      // Neither the press nor its repeats are noted: released out of the field, the key is heard all the same.
      heard.length = 0;
      takenPress(family, KEYS.space, { on: field, first: true });
      press(' ', { type: 'keyup', code: 'Space', ...legacy(KEYS.space.legacy) });
      plain(' ', { on: field, code: 'Space', legacyCode: 32 });
      expect([family, heard]).toEqual([family, ['canvas keydown Space', 'canvas keyup Space', 'canvas keydown Space', 'canvas keyup Space']]);
    }
  });

  it('the guard stays whole elsewhere: Space with Ctrl or Alt in the field held ready, Space taken in a field that is not ready', () => {
    for (const family of FAMILIES) {
      const { heard, field } = readyScene();
      press(family.startsWith('windows') ? 'Process' : ' ', { on: field, code: 'Space', ctrlKey: true, isComposing: false, ...legacy(TAKEN) });
      press(family.startsWith('windows') ? 'Process' : ' ', { on: field, code: 'Space', altKey: true, isComposing: false, ...legacy(TAKEN) });
      delete field.dataset.ready;
      taken(family, KEYS.space, { on: field, first: true });
      taken(family, KEYS.space, { first: true });
      expect([family, heard]).toEqual([family, []]);
    }
  });
});
