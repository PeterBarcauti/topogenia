// useComposition.test.tsx
// A field follows the composition of an input method by its events (decision 152, point 8): the values while it is open shown and written nowhere, the value at its end passed once whatever the order of the last input and of compositionend; a field left while a composition is open is left only once it ends, with the value it confirmed, the focus gone elsewhere in the page or kept on it (the window left), one blur kept however many come, dropped by the focus back or by a new composition begun; a composition the browser drops with no end, then the focus back, leaves the field to the keys typed after it (1.10 r2), while a composition of one character emptied right after the focus back, its compositionupdate first, stays one until its end (1.10 r2 bis); Japanese, Chinese and Korean compositions simulated, French and English typing unchanged, the dead key included.

import { act, fireEvent, render, screen } from '@testing-library/react';
import { useEffect, useState } from 'react';
import { useComposition } from './useComposition.ts';

/** What the field heard: `typed value` out of a composition or at its end, `composing value` while one is open, `left value` when it is left, with the last value typed it holds. */
let heard: string[] = [];

/** Asks the hook of the field shown whether a composition is open. */
let probe: (() => boolean) | null = null;

/** A field that writes what is typed out of a composition and only shows what is composed. */
function Field() {
  const [value, setValue] = useState('');
  // The last value typed, apart from what is shown: what leaving the field reads.
  const [kept, setKept] = useState('');
  const composition = useComposition<HTMLInputElement>({
    typed: (text) => {
      heard.push(`typed ${text}`);
      setValue(text);
      setKept(text);
    },
    composing: (text) => {
      heard.push(`composing ${text}`);
      setValue(text);
    },
    left: () => {
      heard.push(`left ${kept}`);
    },
  });
  useEffect(() => {
    probe = composition.open;
  });
  return (
    <input data-testid="field" value={value} onChange={composition.onChange}
      onCompositionStart={composition.onCompositionStart} onCompositionUpdate={composition.onCompositionUpdate} onCompositionEnd={composition.onCompositionEnd}
      onBlur={composition.onBlur} onFocus={composition.onFocus} />
  );
}

const field = (): HTMLInputElement => screen.getByTestId<HTMLInputElement>('field');

/** Whether a composition is open in the field, as the hook says. */
const open = (): boolean => probe?.() ?? false;

/** The value the browser writes in the field, without telling React: a composition that ends before its last input. */
const written = (text: string) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field(), text);
};

/**
 * A composition typed in the field: its start, one input for each state of the text composed, then its end. `ending`:
 * `input-then-end` sends the last input before compositionend (Chromium, Firefox); `end-then-input` sends compositionend
 * with the text already in the field, then the last input (WebKit).
 */
function compose(states: readonly string[], ending: 'input-then-end' | 'end-then-input'): boolean[] {
  const seen: boolean[] = [];
  fireEvent.compositionStart(field());
  seen.push(open());
  const last = states.at(-1) ?? '';
  for (const state of ending === 'input-then-end' ? states : states.slice(0, -1)) fireEvent.change(field(), { target: { value: state } });
  if (ending === 'input-then-end') {
    fireEvent.compositionEnd(field(), { data: last });
  } else {
    written(last);
    fireEvent.compositionEnd(field(), { data: last });
    fireEvent.change(field(), { target: { value: last } });
  }
  seen.push(open());
  return seen;
}

beforeEach(() => {
  heard = [];
  probe = null;
});

describe('the composition of an input method in a field (decision 152, point 8)', () => {
  it('a composition is followed from its start to its end, and the value at its end is passed once', () => {
    // Japanese (romaji, then the kanji proposed), Chinese (pinyin, then the character), Korean (one hangul syllable, no candidate window).
    const families = {
      japanese: ['ｋ', 'か', 'かｋ', 'かく', 'かくにん', '確認'],
      chinese: ['z', 'zh', 'zhong', '中'],
      korean: ['ㅎ', '하', '한'],
    };
    for (const [family, states] of Object.entries(families)) {
      for (const ending of ['input-then-end', 'end-then-input'] as const) {
        const { unmount } = render(<Field />);
        heard = [];
        const seen = compose(states, ending);
        const last = states.at(-1) ?? '';
        const shown = ending === 'input-then-end' ? states : states.slice(0, -1);
        expect([family, ending, seen, heard]).toEqual([family, ending, [true, false], [...shown.map((state) => `composing ${state}`), `typed ${last}`]]);
        expect([family, ending, field().value]).toEqual([family, ending, last]);
        unmount();
      }
    }
  });

  it('a composition given up passes the value left once, and the typing after it is passed at each change', () => {
    render(<Field />);
    fireEvent.change(field(), { target: { value: 'Note ' } });
    fireEvent.compositionStart(field());
    fireEvent.change(field(), { target: { value: 'Note か' } });
    fireEvent.change(field(), { target: { value: 'Note ' } });
    fireEvent.compositionEnd(field(), { data: '' });
    fireEvent.change(field(), { target: { value: 'Note a' } });
    expect(heard).toEqual(['typed Note ', 'composing Note か', 'composing Note ', 'typed Note ', 'typed Note a']);
  });

  it('French and English typing is passed at each change, the dead key included, with no composition seen', () => {
    render(<Field />);
    // Under Windows the dead key gives no composition: « ê » comes as one input.
    for (const value of ['f', 'fê', 'fêt', 'fête', 'fête a']) fireEvent.change(field(), { target: { value } });
    expect([heard, open()]).toEqual([['typed f', 'typed fê', 'typed fêt', 'typed fête', 'typed fête a'], false]);
    // Under macOS the dead key opens a composition of its own, ended by the letter: the value is passed once at its end.
    heard = [];
    fireEvent.compositionStart(field());
    fireEvent.change(field(), { target: { value: 'fête a ^' } });
    fireEvent.change(field(), { target: { value: 'fête a ê' } });
    fireEvent.compositionEnd(field(), { data: 'ê' });
    expect(heard).toEqual(['composing fête a ^', 'composing fête a ê', 'typed fête a ê']);
  });
});

/** The field takes the focus of its page, as a click in it gives. */
const focused = () => {
  act(() => {
    field().focus();
  });
};

/** The focus goes elsewhere in the page: the field loses it. */
const leftInPage = () => {
  act(() => {
    field().blur();
  });
};

describe('a field left while a composition is open (decision 152, point 9; 1.10 r1)', () => {
  it('left after its end, the field is left with the value it confirmed', () => {
    render(<Field />);
    focused();
    fireEvent.compositionStart(field());
    for (const value of ['か', 'かく']) fireEvent.change(field(), { target: { value } });
    fireEvent.compositionEnd(field(), { data: 'かく' });
    leftInPage();
    expect([open(), heard]).toEqual([false, ['composing か', 'composing かく', 'typed かく', 'left かく']]);
  });

  it('left before its end, the field is left once it ends, with the value it confirmed, whether the focus went elsewhere in the page or stayed on it (the window left); never if it does not end', () => {
    for (const blur of ['in the page', 'window'] as const) {
      for (const late of ['end', 'end-then-input', 'none'] as const) {
        const { unmount } = render(<Field />);
        heard = [];
        focused();
        fireEvent.compositionStart(field());
        for (const value of ['か', 'かく']) fireEvent.change(field(), { target: { value } });
        // The window left: the field hears a blur and stays the element with the focus of its page (Chromium).
        if (blur === 'window') fireEvent.blur(field());
        else leftInPage();
        // Nothing confirmed yet: nothing typed, the field not left.
        expect([blur, late, open(), heard]).toEqual([blur, late, true, ['composing か', 'composing かく']]);
        if (late === 'end-then-input') written('かく');
        if (late !== 'none') fireEvent.compositionEnd(field(), { data: 'かく' });
        if (late === 'end-then-input') fireEvent.change(field(), { target: { value: 'かく' } });
        const after = late === 'none' ? [] : ['typed かく', 'left かく'];
        expect([blur, late, open(), heard.slice(2)]).toEqual([blur, late, late === 'none', after]);
        unmount();
      }
    }
  });

  it('a second blur before its end keeps the one blur kept: the field is left once', () => {
    render(<Field />);
    focused();
    fireEvent.compositionStart(field());
    for (const value of ['か', 'かく']) fireEvent.change(field(), { target: { value } });
    fireEvent.blur(field());
    fireEvent.blur(field());
    fireEvent.compositionEnd(field(), { data: 'かく' });
    expect(heard).toEqual(['composing か', 'composing かく', 'typed かく', 'left かく']);
  });

  it('the focus back before its end drops the blur kept: the value is passed, the field left only when it is left again', () => {
    render(<Field />);
    focused();
    fireEvent.compositionStart(field());
    for (const value of ['か', 'かく']) fireEvent.change(field(), { target: { value } });
    fireEvent.blur(field());
    fireEvent.focus(field());
    fireEvent.compositionEnd(field(), { data: 'かく' });
    expect(heard).toEqual(['composing か', 'composing かく', 'typed かく']);
    leftInPage();
    expect(heard.slice(3)).toEqual(['left かく']);
  });

  it('a field left out of a composition is left at once, with what it holds', () => {
    render(<Field />);
    focused();
    fireEvent.change(field(), { target: { value: 'Note' } });
    leftInPage();
    expect(heard).toEqual(['typed Note', 'left Note']);
  });
});

describe('a blur kept, then what the browser does next (decision 152, point 9; 1.10 r2)', () => {
  it('a new composition begun with no end of the first drops the blur kept: the field is in use again, left only when it is left again', () => {
    render(<Field />);
    focused();
    fireEvent.compositionStart(field());
    fireEvent.change(field(), { target: { value: 'か' } });
    fireEvent.blur(field());
    // A composition begins only in the field that has the caret: the blur kept falls, as by the focus back.
    fireEvent.compositionStart(field());
    for (const value of ['かく', '確']) fireEvent.change(field(), { target: { value } });
    fireEvent.compositionEnd(field(), { data: '確' });
    expect([open(), heard]).toEqual([false, ['composing か', 'composing かく', 'composing 確', 'typed 確']]);
    leftInPage();
    expect(heard.slice(4)).toEqual(['left 確']);
  });

});

/** An input of the nature given, as a browser sends it with the value it leaves in the field; an empty nature, as jsdom and older engines give. */
const inputOf = (value: string, inputType: string) => {
  fireEvent.input(field(), { target: { value }, inputType });
};

/** A composition begun in the field, left with no end (a blur kept), then the focus back. */
const leftOpenThenBack = (states: readonly string[]) => {
  focused();
  fireEvent.compositionStart(field());
  for (const value of states) fireEvent.change(field(), { target: { value } });
  fireEvent.blur(field());
  fireEvent.focus(field());
};

const COMPOSITION_NATURES = ['insertCompositionText', 'deleteCompositionText', 'insertFromComposition', 'deleteByComposition'] as const;

describe('a composition dropped with no end, known by the nature of the next input (decision 152, point 8; 1.10 r2, MAJ-1)', () => {
  it('a blur with no end, then the focus back: the next input of no composition (a key, a paste, Backspace) is typed, and the field is left again', () => {
    // Japanese and Chinese: the text of the composition left in the field as it was shown, then typed after, pasted, or erased.
    const runs = [['Japanese', ['か'], 'insertText', 'かa'], ['Chinese', ['z', 'zh'], 'insertText', 'zha'], ['Japanese', ['か'], 'insertFromPaste', 'かVisio'], ['Japanese', ['か'], 'deleteContentBackward', '']] as const;
    for (const [family, states, nature, text] of runs) {
      const { unmount } = render(<Field />);
      heard = [];
      // The window left and back: a blur, the focus again, and no compositionend ever (an input method that drops its composition).
      leftOpenThenBack(states);
      inputOf(text, nature);
      expect([family, nature, open(), heard.slice(states.length)]).toEqual([family, nature, false, [`typed ${text}`]]);
      leftInPage();
      expect([family, nature, heard.slice(states.length + 1)]).toEqual([family, nature, [`left ${text}`]]);
      unmount();
    }
  });

  it('after the focus back, a composition that goes on is still one, whatever nature of composition its input has: its end leaves the field waiting for the real leaving', () => {
    // Blink and Gecko give the first nature alone, WebKit the four.
    for (const nature of COMPOSITION_NATURES) {
      const { unmount } = render(<Field />);
      heard = [];
      leftOpenThenBack(['か']);
      inputOf('かく', nature);
      expect([nature, open(), heard.slice(1)]).toEqual([nature, true, ['composing かく']]);
      fireEvent.compositionEnd(field(), { data: 'かく' });
      expect([nature, open(), heard.slice(2)]).toEqual([nature, false, ['typed かく']]);
      leftInPage();
      expect([nature, heard.slice(3)]).toEqual([nature, ['left かく']]);
      unmount();
    }
  });

  it('after the focus back, an input with no nature (jsdom, older engines) closes nothing', () => {
    render(<Field />);
    leftOpenThenBack(['か']);
    fireEvent.change(field(), { target: { value: 'かく' } });
    inputOf('かくに', '');
    expect([open(), heard.slice(1)]).toEqual([true, ['composing かく', 'composing かくに']]);
    fireEvent.compositionEnd(field(), { data: 'かくに' });
    expect([open(), heard.slice(3)]).toEqual([false, ['typed かくに']]);
  });

  it('Blink empties a composition by an input deleteContentBackward before its end: never after the focus back unasked, nor once an input of composition came, does it close it', () => {
    // Never armed: no blur; armed then dropped: the focus back after a blur kept, then an input of composition.
    for (const back of [false, true]) {
      const { unmount } = render(<Field />);
      heard = [];
      focused();
      fireEvent.compositionStart(field());
      fireEvent.change(field(), { target: { value: 'か' } });
      if (back) {
        fireEvent.blur(field());
        fireEvent.focus(field());
        inputOf('かく', 'insertCompositionText');
      }
      inputOf('', 'deleteContentBackward');
      expect([back, open(), heard.at(-1)]).toEqual([back, true, 'composing ']);
      fireEvent.compositionEnd(field(), { data: '' });
      expect([back, open(), heard.at(-1)]).toEqual([back, false, 'typed ']);
      unmount();
    }
  });
});

describe('a composition of one character emptied right after the focus back, as Blink does it (decision 152, point 8; 1.10 r2 bis, MIN-r2-1)', () => {
  it('compositionupdate, then deleteContentBackward, then compositionend: the composition stays open until its end, which alone passes the value, once', () => {
    // Japanese and Chinese: one character composed, the field left and back, then the composition emptied by Backspace.
    for (const [family, state] of [['Japanese', 'か'], ['Chinese', 'w']] as const) {
      const { unmount } = render(<Field />);
      heard = [];
      leftOpenThenBack([state]);
      fireEvent.compositionUpdate(field(), { data: '' });
      inputOf('', 'deleteContentBackward');
      expect([family, open(), heard.slice(1)]).toEqual([family, true, ['composing ']]);
      fireEvent.compositionEnd(field(), { data: '' });
      expect([family, open(), heard.slice(1)]).toEqual([family, false, ['composing ', 'typed ']]);
      leftInPage();
      expect([family, heard.slice(3)]).toEqual([family, ['left ']]);
      unmount();
    }
  });
});
