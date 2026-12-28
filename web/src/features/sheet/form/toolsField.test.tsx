// toolsField.test.tsx
// The field of the tools of a sheet (F-256; decision 152, point 9): a tool placed and typed again, whatever its case, is never written twice and keeps its pill, the field remembering whether what is typed is written; during a conversion nothing is written and the typing is passed at its end, cut at the separators an input method types; while a conversion is open, Backspace and Enter are its own whatever key the browser gives, leaving the field writes nothing of it and its tool is placed once at its end, the blur before or after it (a click in the page, the window left), one blur kept however many come, dropped by the focus back or by a new conversion begun, nothing placed of a conversion emptied, never if the field goes away first; a conversion the browser drops with no end, then the focus back, leaves the field to the keys typed after it (1.10 r2), and a conversion of one character emptied right after it, its compositionupdate first (Blink), stays open until its end, Enter placing nothing (1.10 r2 bis); a paste cut at every comma; a new tool behaves as in 3.5. Japanese, Chinese and Korean compositions simulated.

import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { KeyboardProvider } from '../../../shared/keyboard/KeyboardContext.tsx';
import { citedTools } from '../model/draft.ts';
import { ToolsField } from './ToolsField.tsx';

/** The field as a sheet holds it, each text written kept in its order. */
function Held({ start, writes }: { start: string; writes: string[] }) {
  const [value, setValue] = useState(start);
  return <ToolsField value={value} suggestions={[]} onChange={(text) => { writes.push(text); setValue(text); }} />;
}

const input = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Outils' });
const pills = () => [...screen.getByTestId('sheet-tools-field').querySelectorAll('.tool-pill')].map((pill) => pill.textContent);

/** The texts written that cite one tool twice, whatever its case. */
const twice = (writes: readonly string[]): string[] => writes.filter((text) => {
  const tools = citedTools(text).map((tool) => tool.toLowerCase());
  return new Set(tools).size < tools.length;
});

/** The value the browser writes in the field without telling React: a composition that ends before its last input. */
const written = (field: HTMLInputElement, text: string) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, text);
};

type Ending = 'input-then-end' | 'end-then-input';

/**
 * A composition typed in the field: its start, one input for each state of the text composed, then its end, the last
 * input before it (Chromium, Firefox) or after it (WebKit). Gives, at each input, what the field shows, its pills and
 * the number of texts written.
 */
function compose(states: readonly string[], ending: Ending, writes: readonly string[]): [string, (string | null)[], number][] {
  const field = input();
  const last = states.at(-1) ?? '';
  const seen: [string, (string | null)[], number][] = [];
  fireEvent.compositionStart(field);
  for (const state of ending === 'input-then-end' ? states : states.slice(0, -1)) {
    fireEvent.change(field, { target: { value: state } });
    seen.push([field.value, pills(), writes.length]);
  }
  if (ending === 'end-then-input') written(field, last);
  fireEvent.compositionEnd(field, { data: last });
  if (ending === 'end-then-input') fireEvent.change(field, { target: { value: last } });
  return seen;
}

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

describe('a tool placed and typed again (F-256)', () => {
  it('a placed tool typed again whatever its case, then Backspace, keeps its pill and no sending carries it twice', async () => {
    const user = userEvent.setup();
    for (const word of ['Excel', 'excel']) {
      const writes: string[] = [];
      const { unmount } = render(<Held start="Excel" writes={writes} />);
      await user.type(input(), word);
      expect([word, pills(), input().value, writes.at(-1)]).toEqual([word, ['Excel'], word, 'Excel']);
      await user.keyboard('{Backspace}');
      const rest = word.slice(0, -1);
      expect([word, pills(), input().value, writes.at(-1)]).toEqual([word, ['Excel'], rest, `Excel, ${rest}`]);
      expect([word, twice(writes)]).toEqual([word, []]);
      unmount();
    }
  });

  it('Enter or a comma instead of Backspace leave the tool alone', async () => {
    const user = userEvent.setup();
    for (const [word, end] of [['Excel', '{Enter}'], ['excel', '{Enter}'], ['Excel', ','], ['excel', ',']] as const) {
      const writes: string[] = [];
      const { unmount } = render(<Held start="Excel" writes={writes} />);
      await user.type(input(), `${word}${end}`);
      expect([word, end, pills(), input().value, writes.at(-1), twice(writes)]).toEqual([word, end, ['Excel'], '', 'Excel', []]);
      unmount();
    }
  });

  it('a typing that completes a placed tool writes the field without it', async () => {
    const user = userEvent.setup();
    const writes: string[] = [];
    render(<Held start="Excel" writes={writes} />);
    await user.type(input(), 'Exce');
    expect([writes.at(-1), pills()]).toEqual(['Excel, Exce', ['Excel']]);
    await user.type(input(), 'l');
    expect([writes.at(-1), pills(), input().value, twice(writes)]).toEqual(['Excel', ['Excel'], 'Excel', []]);
  });

  it('the cross of a pill while that tool is typed again writes the field and the typing stays', async () => {
    const user = userEvent.setup();
    const writes: string[] = [];
    render(<Held start="Excel, Visio" writes={writes} />);
    await user.type(input(), 'excel');
    expect([writes.at(-1), pills()]).toEqual(['Excel, Visio', ['Excel', 'Visio']]);
    // The cross reached while the field keeps the focus: no leaving settles the typing first.
    fireEvent.click(screen.getByRole('button', { name: 'Retirer Excel' }));
    expect([writes.at(-1), pills(), input().value]).toEqual(['Visio, excel', ['Visio'], 'excel']);
    fireEvent.keyDown(input(), { key: 'Enter' });
    expect([writes.at(-1), pills(), input().value, twice(writes)]).toEqual(['Visio, excel', ['Visio', 'excel'], '', []]);
  });
});

describe('the field of the tools during a conversion (decision 152, point 9)', () => {
  const RUNS: readonly { family: string; states: readonly string[]; tools: readonly string[] }[] = [
    // Japanese: the comma of the keyboard composed as it is typed (a setting of the input method), then the conversion.
    {
      family: 'Japanese, comma',
      states: ['ｗ', 'わ', 'わー', 'わーｄ', 'わーど', 'わーど,', 'わーど,え', 'わーど,えｋ', 'わーど,えく', 'わーど,えくせ', 'わーど,えくせる', 'ワード,エクセル'],
      tools: ['ワード', 'エクセル'],
    },
    // Japanese: the ideographic comma.
    { family: 'Japanese, ideographic comma', states: ['わ', 'わー', 'わーど', 'わーど、', 'わーど、え', 'わーど、えく', 'わーど、えくせる', 'ワード、エクセル'], tools: ['ワード', 'エクセル'] },
    // Chinese: pinyin, then the characters, and the full width comma.
    { family: 'Chinese', states: ['w', 'wen', 'wendang', '文档', '文档，', '文档，b', '文档，biao', '文档，biaoge', '文档，表格'], tools: ['文档', '表格'] },
    // Korean: hangul syllables, without candidate window.
    { family: 'Korean', states: ['ㅇ', '에', '엑', '엑ㅅ', '엑세', '엑셀'], tools: ['엑셀'] },
  ];

  it('during a conversion the field writes nothing and passes the typing at its end', () => {
    for (const { family, states, tools } of RUNS) {
      for (const ending of ['input-then-end', 'end-then-input'] as const) {
        const writes: string[] = [];
        const { unmount } = render(<Held start="" writes={writes} />);
        const shown = ending === 'input-then-end' ? states : states.slice(0, -1);
        // Shown as it is composed, written nowhere, and no pill made of a part of it.
        expect([family, ending, compose(states, ending, writes)]).toEqual([family, ending, shown.map((state) => [state, [], 0])]);
        // Passed once at its end, cut at its comma, each tool once.
        expect([family, ending, writes]).toEqual([family, ending, [tools.join(', ')]]);
        fireEvent.keyDown(input(), { key: 'Enter' });
        expect([family, ending, pills(), input().value, twice(writes)]).toEqual([family, ending, tools, '', []]);
        unmount();
      }
    }
  });
});

/** The legacy key code of an event, declared alone as keyboard.ts reads it (decision 152, point 2): the DOM types mark it deprecated. */
interface LegacyKeyCode {
  readonly keyCode: number;
}

const legacy = (keyCode: number): LegacyKeyCode => ({ keyCode });

/** A key pressed or released in the field as a browser gives it, its legacy code included: the guard of the page hears it first, on the window. */
const key = (type: 'keydown' | 'keyup', init: KeyboardEventInit) => {
  fireEvent(input(), new KeyboardEvent(type, { bubbles: true, cancelable: true, ...init }));
};

/** The field in the page, under the keyboard manager that listens to the window as the application does. */
const guarded = (start: string, writes: string[]) => render(<KeyboardProvider><Held start={start} writes={writes} /></KeyboardProvider>);

/** A conversion begun after what the field shows: its start, then one input for each state composed. */
const opened = (states: readonly string[], before = '') => {
  fireEvent.compositionStart(input());
  for (const state of states) fireEvent.change(input(), { target: { value: `${before}${state}` } });
};

/** The field takes the focus of its page, as a click in it gives. */
const focusIn = () => {
  act(() => {
    input().focus();
  });
};

/** The focus goes elsewhere in the page: the field loses it. */
const leaveInPage = () => {
  act(() => {
    input().blur();
  });
};

describe('the gestures while a conversion is open: Backspace (decision 152, point 9; 1.10 r1)', () => {
  it('Backspace while a conversion is open keeps the pill before it, whatever key the browser gives; the next Backspace removes it as in 3.5', () => {
    // Windows sends « Process » 229 while it composes; a browser may name the key, isComposing true; or give it as it is.
    const presses = [
      ['Process 229', { key: 'Process', code: 'Backspace', isComposing: true, ...legacy(229) }],
      ['Backspace composing', { key: 'Backspace', code: 'Backspace', isComposing: true, ...legacy(8) }],
      ['Backspace as it is', { key: 'Backspace', code: 'Backspace', ...legacy(8) }],
    ] as const;
    for (const [browser, press] of presses) {
      const writes: string[] = [];
      const { unmount } = guarded('Excel', writes);
      focusIn();
      opened(['わ']);
      key('keydown', press);
      expect([browser, pills(), input().value, writes]).toEqual([browser, ['Excel'], 'わ', []]);
      // The conversion emptied by that key ends empty; the key comes up under its name.
      fireEvent.change(input(), { target: { value: '' } });
      fireEvent.compositionEnd(input(), { data: '' });
      key('keyup', { key: 'Backspace', code: 'Backspace', ...legacy(8) });
      expect([browser, pills(), input().value, [...new Set(writes)]]).toEqual([browser, ['Excel'], '', ['Excel']]);
      key('keydown', { key: 'Backspace', code: 'Backspace', ...legacy(8) });
      expect([browser, pills(), writes.at(-1)]).toEqual([browser, [], '']);
      unmount();
    }
  });
});

describe('the gestures while a conversion is open: leaving the field (decision 152, point 9; 1.10 r1)', () => {
  it('a conversion open when the field is left writes nothing of it; at its end, before or after the blur, the tool confirmed is placed once; never if the field goes away first', () => {
    // A click elsewhere in the page: compositionend, then the blur (Chromium); the window left: the blur, the field keeping
    // the focus of its page, then compositionend with no input (Chromium); a blur, then compositionend and a last input;
    // the field taken away with no move of the focus: no blur, no compositionend.
    const orders = ['end then blur', 'window: blur then end', 'blur then end then input', 'taken away, no end', 'window, then taken away'] as const;
    for (const before of ['', 'MS']) {
      for (const order of orders) {
        const writes: string[] = [];
        const { unmount } = guarded('Excel', writes);
        const tool = `${before}ワード`;
        // What was confirmed before the conversion: written in the field, as any typing.
        const held = before === '' ? 'Excel' : `Excel, ${before}`;
        focusIn();
        if (before !== '') fireEvent.change(input(), { target: { value: before } });
        opened(['わ', 'わー', 'わーど', 'ワード'], before);
        if (order === 'window, then taken away') {
          fireEvent.blur(input());
          // Left before its end: no pill placed, not even of what was confirmed before it.
          expect([before, order, pills()]).toEqual([before, order, ['Excel']]);
        }
        if (order === 'taken away, no end' || order === 'window, then taken away') {
          // Never confirmed: nothing of it written; what was confirmed before it stays written, as without a conversion.
          unmount();
          expect([before, order, writes.at(-1) ?? 'Excel']).toEqual([before, order, held]);
          continue;
        }
        if (order === 'end then blur') fireEvent.compositionEnd(input(), { data: 'ワード' });
        if (order === 'window: blur then end') fireEvent.blur(input());
        if (order === 'blur then end then input') leaveInPage();
        if (order !== 'end then blur') {
          // Left before its end: nothing of the conversion written, no pill made of it.
          expect([before, order, pills(), writes.at(-1) ?? 'Excel']).toEqual([before, order, ['Excel'], held]);
          if (order === 'blur then end then input') written(input(), tool);
          fireEvent.compositionEnd(input(), { data: 'ワード' });
          if (order === 'blur then end then input') fireEvent.change(input(), { target: { value: tool } });
        } else {
          leaveInPage();
        }
        expect([before, order, pills(), input().value, writes.at(-1), twice(writes)]).toEqual([before, order, ['Excel', tool], '', `Excel, ${tool}`, []]);
        // The field taken back: what is typed is passed at each change again, and cut at its comma.
        fireEvent.change(input(), { target: { value: 'Visio,' } });
        expect([before, order, pills()]).toEqual([before, order, ['Excel', tool, 'Visio']]);
        unmount();
      }
    }
  });
});

describe('the gestures while a conversion is open: a blur kept (decision 152, point 9; 1.10 r1)', () => {
  it('two blurs before the end of a conversion place its tool once', () => {
    // What was confirmed before it, if anything: a leaving that one of the blurs would add would place it.
    for (const before of ['', 'MS']) {
      const writes: string[] = [];
      const { unmount } = guarded('Excel', writes);
      focusIn();
      if (before !== '') fireEvent.change(input(), { target: { value: before } });
      opened(['わ', 'わーど', 'ワード'], before);
      fireEvent.blur(input());
      fireEvent.blur(input());
      expect([before, pills()]).toEqual([before, ['Excel']]);
      fireEvent.compositionEnd(input(), { data: 'ワード' });
      const tool = `${before}ワード`;
      expect([before, pills(), input().value, writes.at(-1), twice(writes)]).toEqual([before, ['Excel', tool], '', `Excel, ${tool}`, []]);
      unmount();
    }
  });

  it('a blur kept, then a new conversion begun with no end of the first: the field is in use again, its tool placed only by the real leaving', () => {
    const writes: string[] = [];
    guarded('Excel', writes);
    focusIn();
    opened(['わ']);
    fireEvent.blur(input());
    // A conversion begins only in the field that has the caret: the blur kept falls, as by the focus back.
    opened(['わー', 'わーど', 'ワード']);
    fireEvent.compositionEnd(input(), { data: 'ワード' });
    expect([pills(), input().value, writes.at(-1)]).toEqual([['Excel'], 'ワード', 'Excel, ワード']);
    leaveInPage();
    expect([pills(), input().value, twice(writes)]).toEqual([['Excel', 'ワード'], '', []]);
  });

  it('the focus back before the end of a conversion drops the blur kept: its tool stays typed, placed by the real leaving', () => {
    const writes: string[] = [];
    guarded('Excel', writes);
    focusIn();
    opened(['わ', 'わーど', 'ワード']);
    // The window left, then back, the conversion still open.
    fireEvent.blur(input());
    fireEvent.focus(input());
    fireEvent.compositionEnd(input(), { data: 'ワード' });
    expect([pills(), input().value, writes.at(-1)]).toEqual([['Excel'], 'ワード', 'Excel, ワード']);
    leaveInPage();
    expect([pills(), input().value, twice(writes)]).toEqual([['Excel', 'ワード'], '', []]);
  });

  it('a conversion emptied after a blur kept places nothing', () => {
    const writes: string[] = [];
    guarded('Excel', writes);
    focusIn();
    opened(['わ']);
    fireEvent.blur(input());
    // Escape, or Backspace, empties the conversion, which ends empty.
    fireEvent.change(input(), { target: { value: '' } });
    fireEvent.compositionEnd(input(), { data: '' });
    expect([pills(), input().value, [...new Set(writes)]]).toEqual([['Excel'], '', ['Excel']]);
  });
});

/** An input of the nature given, as a browser sends it with the value it leaves in the field; an empty nature, as jsdom and older engines give. */
const inputOf = (value: string, inputType: string) => {
  fireEvent.input(input(), { target: { value }, inputType });
};

/** The window left and back while a conversion is open: a blur kept, then the focus again. */
const leftAndBack = () => {
  fireEvent.blur(input());
  fireEvent.focus(input());
};

describe('a conversion the browser drops with no end (decision 152, point 9; 1.10 r2, MAJ-1)', () => {
  it('a blur with no end, then the focus back: a key typed out of any conversion is typed, and Enter, Backspace and leaving the field act again', () => {
    // Japanese and Chinese: the text of the conversion left in the field as it was shown, a Latin letter typed after it.
    for (const [family, states] of [['Japanese', ['わ']], ['Chinese', ['w', 'wen']]] as const) {
      const writes: string[] = [];
      const { unmount } = guarded('Excel', writes);
      focusIn();
      opened(states);
      // No compositionend ever: an input method that drops its conversion.
      leftAndBack();
      const tool = `${states.at(-1) ?? ''}a`;
      key('keydown', { key: 'a', code: 'KeyA', ...legacy(65) });
      inputOf(tool, 'insertText');
      key('keyup', { key: 'a', code: 'KeyA', ...legacy(65) });
      expect([family, pills(), input().value, writes.at(-1)]).toEqual([family, ['Excel'], tool, `Excel, ${tool}`]);
      key('keydown', { key: 'Enter', code: 'Enter', ...legacy(13) });
      expect([family, pills(), input().value, twice(writes)]).toEqual([family, ['Excel', tool], '', []]);
      key('keydown', { key: 'Backspace', code: 'Backspace', ...legacy(8) });
      expect([family, pills(), writes.at(-1)]).toEqual([family, ['Excel'], 'Excel']);
      inputOf('Visio', 'insertText');
      leaveInPage();
      expect([family, pills(), input().value, writes.at(-1)]).toEqual([family, ['Excel', 'Visio'], '', 'Excel, Visio']);
      unmount();
    }
  });

  it('after the focus back, a conversion that goes on is still one, its input of composition or of no nature: nothing written, its tool typed at its end, placed by the real leaving', () => {
    // Blink and Gecko give the first nature alone, WebKit the four; jsdom and older engines no nature.
    for (const nature of ['insertCompositionText', 'deleteCompositionText', 'insertFromComposition', 'deleteByComposition', '']) {
      const writes: string[] = [];
      const { unmount } = guarded('Excel', writes);
      focusIn();
      opened(['わ']);
      leftAndBack();
      inputOf('わーど', nature);
      expect([nature, pills(), input().value, writes]).toEqual([nature, ['Excel'], 'わーど', []]);
      fireEvent.compositionEnd(input(), { data: 'わーど' });
      expect([nature, pills(), input().value, writes.at(-1)]).toEqual([nature, ['Excel'], 'わーど', 'Excel, わーど']);
      leaveInPage();
      expect([nature, pills(), input().value]).toEqual([nature, ['Excel', 'わーど'], '']);
      unmount();
    }
  });

  it('a conversion emptied gives deleteContentBackward before its end in Blink: never armed, or once an input of composition came after the focus back, it closes nothing', () => {
    for (const back of [false, true]) {
      const writes: string[] = [];
      const { unmount } = guarded('Excel', writes);
      focusIn();
      opened(['わ']);
      if (back) {
        leftAndBack();
        inputOf('わー', 'insertCompositionText');
      }
      inputOf('', 'deleteContentBackward');
      // Still open: a Backspace given as it is stays the conversion's own.
      key('keydown', { key: 'Backspace', code: 'Backspace', ...legacy(8) });
      expect([back, pills(), input().value, writes]).toEqual([back, ['Excel'], '', []]);
      fireEvent.compositionEnd(input(), { data: '' });
      key('keydown', { key: 'Backspace', code: 'Backspace', ...legacy(8) });
      expect([back, pills(), writes.at(-1)]).toEqual([back, [], '']);
      unmount();
    }
  });
});

// Limit 2 of the remedy: right after the focus back, Blink empties a conversion of one character by compositionupdate,
// deleteContentBackward, then compositionend. compositionupdate drops the check (MIN-r2-1); an erasing with no
// compositionupdate before it is out of any conversion, as a Backspace after a conversion dropped with no end.
describe('an Enter between the erasing of one character and the end, after the focus back (decision 152, point 9; 1.10 r2 bis)', () => {
  it('after compositionupdate (Blink), the conversion is open and Enter places nothing; with no compositionupdate, Enter as it is places what was confirmed before, once; marked, the guard of the page stops it', () => {
    const presses = [['as it is', { key: 'Enter', ...legacy(13) }], ['composing', { key: 'Enter', isComposing: true, ...legacy(13) }], ['Process 229', { key: 'Process', ...legacy(229) }]] as const;
    for (const update of [true, false]) {
      for (const before of ['', 'MS']) {
        for (const [browser, press] of presses) {
          const writes: string[] = [];
          const { unmount } = guarded('Excel', writes);
          focusIn();
          if (before !== '') fireEvent.change(input(), { target: { value: before } });
          opened(['わ'], before);
          leftAndBack();
          if (update) fireEvent.compositionUpdate(input(), { data: '' });
          inputOf(before, 'deleteContentBackward');
          key('keydown', { code: 'Enter', ...press });
          const between = [pills(), input().value];
          fireEvent.compositionEnd(input(), { data: '' });
          key('keyup', { key: 'Enter', code: 'Enter', ...legacy(13) });
          const acts = !update && browser === 'as it is';
          const placed = acts && before !== '' ? ['Excel', before] : ['Excel'];
          const left = acts ? '' : before;
          expect([update, before, browser, between, pills(), input().value, twice(writes)]).toEqual([update, before, browser, [placed, left], placed, left, []]);
          unmount();
        }
      }
    }
  });
});

describe('the gestures while a conversion is open: Enter (decision 152, point 9; 1.10 r1)', () => {
  it('Enter while a conversion is open confirms it and makes no pill, whatever key the browser gives; the next Enter places the tool', () => {
    // Windows: « Process » 229 then the end; a browser that names Enter, isComposing true; WebKit: the end, then Enter 229; Enter as it is.
    const browsers = ['Process 229', 'Enter composing', 'end then Enter 229', 'Enter as it is'] as const;
    for (const browser of browsers) {
      const writes: string[] = [];
      const { unmount } = guarded('Excel', writes);
      focusIn();
      fireEvent.change(input(), { target: { value: 'MS' } });
      opened(['わ', 'わー', 'わーど', 'ワード'], 'MS');
      if (browser === 'end then Enter 229') fireEvent.compositionEnd(input(), { data: 'ワード' });
      if (browser === 'Process 229') key('keydown', { key: 'Process', code: 'Enter', isComposing: true, ...legacy(229) });
      if (browser === 'Enter composing') key('keydown', { key: 'Enter', code: 'Enter', isComposing: true, ...legacy(13) });
      if (browser === 'Enter as it is') key('keydown', { key: 'Enter', code: 'Enter', ...legacy(13) });
      if (browser === 'end then Enter 229') key('keydown', { key: 'Enter', code: 'Enter', ...legacy(229) });
      else fireEvent.compositionEnd(input(), { data: 'ワード' });
      key('keyup', { key: 'Enter', code: 'Enter', ...legacy(13) });
      expect([browser, pills(), input().value]).toEqual([browser, ['Excel'], 'MSワード']);
      key('keydown', { key: 'Enter', code: 'Enter', ...legacy(13) });
      expect([browser, pills(), input().value, writes.at(-1), twice(writes)]).toEqual([browser, ['Excel', 'MSワード'], '', 'Excel, MSワード', []]);
      unmount();
    }
  });
});

describe('the gestures of the field: a paste (decision 152, point 9; 1.10 r1)', () => {
  it('a paste that mixes the commas cuts at each one: Excel、Word, Visio gives three tools', async () => {
    const user = userEvent.setup();
    const writes: string[] = [];
    render(<Held start="" writes={writes} />);
    await user.click(input());
    await user.paste('Excel、Word, Visio');
    // The last one stays typed as it came, its space kept, written in the field as in 3.5, until Enter or leaving the field ends it.
    expect([pills(), input().value, writes.at(-1)]).toEqual([['Excel', 'Word'], ' Visio', 'Excel, Word, Visio']);
    await user.keyboard('{Enter}');
    expect([pills(), input().value, writes.at(-1), twice(writes)]).toEqual([['Excel', 'Word', 'Visio'], '', 'Excel, Word, Visio', []]);
  });
});

describe('a new tool (3.5 unchanged)', () => {
  it('a new tool typed, erased, set by Enter, then removed by Backspace behaves as in 3.5', async () => {
    const user = userEvent.setup();
    const writes: string[] = [];
    render(<Held start="Excel" writes={writes} />);
    await user.type(input(), 'Word');
    expect([pills(), input().value]).toEqual([['Excel'], 'Word']);
    await user.keyboard('{Backspace}');
    await user.keyboard('{Enter}');
    expect([pills(), input().value]).toEqual([['Excel', 'Wor'], '']);
    await user.keyboard('{Backspace}');
    expect([pills(), input().value]).toEqual([['Excel'], '']);
    expect(writes).toEqual(['Excel, W', 'Excel, Wo', 'Excel, Wor', 'Excel, Word', 'Excel, Wor', 'Excel, Wor', 'Excel']);
  });
});
