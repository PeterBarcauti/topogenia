// readyField.test.tsx
// The setting « Conversion input » on the map (decision 135, points 4 to 10): the name field held ready in the step chosen alone, what it keeps and what it leaves to the map, the second click, the Hand, the blank compositions, the paste, its reading by a screen reader, the offer of the setting; Japanese, Chinese and Korean compositions simulated.

import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Schema } from '../../../api/client.ts';
import { i18next } from '../../../shared/i18n/i18n.ts';
import type { ToastAction } from '../../../shared/ui/toasts.ts';
import { memoryComments, memoryStorage, memoryVoices, renderMapScreen, sourceOf } from '../../../test/editor.tsx';
import { callsTo, fakeApi } from '../../../test/fakeApi.ts';
import { MAP_ID, PROJECT_ID, replyOf, sampleMap } from '../../../test/maps.ts';
import { sheetViewOf } from '../../../test/sheets.ts';
import { RENAME_DELAY_MS } from '../canvas/useCanvasEvents.ts';
import { DOUBLE_CLICK_MS } from '../model/geometry/constants.ts';
import { clipboard, setClipboard } from '../state/clipboard.ts';
import { createMapEditor } from '../state/editor.ts';
import { SECOND_CLICK_MS } from './readyField.ts';

beforeEach(async () => {
  await i18next.changeLanguage('fr');
  setClipboard(null);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** The setting on, as the browser keeps it (decision 135, point 2). */
const ON = { 'app.imeTyping': '1' };

/** A notification of the editor, with the button it offers. */
interface Note {
  readonly text: string;
  readonly kind: string | undefined;
  readonly action: ToastAction | undefined;
}

/** A map shown in an editor the test holds, its preferences in memory and its notifications kept with their button. */
async function show(map: Schema<'MapView'> = sampleMap(), values: Record<string, string> = ON) {
  const notes: Note[] = [];
  const storage = memoryStorage(values);
  const editor = createMapEditor({ source: sourceOf(map), storage, notify: (text, kind, action) => notes.push({ text, kind, action }),
    navigate: () => undefined, comments: memoryComments().source, onlineVoices: () => Promise.resolve(true), voices: memoryVoices().source });
  const { container } = renderMapScreen({ mapId: MAP_ID, editor });
  const canvas = await within(container).findByTestId('map-canvas');
  return { editor, canvas, notes, storage };
}

type Editor = Awaited<ReturnType<typeof show>>['editor'];

const node = (canvas: HTMLElement, id: string) => canvas.querySelector(`.react-flow__node[data-id="${id}"]`) as HTMLElement;

const wait = (ms: number) =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });

/** The turn after a change: the field held ready follows the state once the focus has landed. */
const settle = () => wait(20);

/** Chooses the steps given, by the state of the editor, and lets the field follow. */
async function choose(editor: Editor, ...steps: string[]) {
  act(() => {
    editor.store.setState({ selection: { steps, flows: [] } });
  });
  await settle();
}

/** The name field held ready, if any. */
const ready = () => document.querySelector<HTMLTextAreaElement>('textarea[data-ready="true"]');

/** The name field of a step, held ready or not. */
const field = () => screen.getByTestId<HTMLTextAreaElement>('step-label-input');

/** The step whose field is held ready. */
const readyIn = () => ready()?.closest('.react-flow__node')?.getAttribute('data-id') ?? null;

/** A press of a pointer on a step, which takes the focus as the browser gives it, then its release on the spot. */
function pointer(target: HTMLElement, pointerType = 'mouse') {
  fireEvent.pointerDown(target, { button: 0, pointerId: 1, pointerType, clientX: 100, clientY: 100 });
  act(() => {
    target.focus();
  });
  fireEvent.pointerUp(target, { button: 0, pointerId: 1, pointerType, clientX: 100, clientY: 100 });
}

/** The legacy key code a browser gives a key its input method takes (UI Events), read by keyboard.ts alone. */
const TAKEN = { keyCode: 229 } as const;

/** A composition typed after what the field holds: its start, one input for each state, then its end. */
function compose(input: HTMLTextAreaElement, states: readonly string[]) {
  const held = input.value;
  fireEvent.compositionStart(input);
  for (const state of states) fireEvent.change(input, { target: { value: `${held}${state}` } });
  fireEvent.compositionEnd(input, { data: states.at(-1) ?? '' });
}

/** Compositions state by state: the Japanese method measured (report ime-reel of lot 0, line 70), Chinese and a Korean syllable simulated. */
const KANA = ['ｋ', 'か', 'かい', 'かいｚ', 'かいぜ', 'かいぜん'];
const CHINESE = ['g', 'ga', 'gai', 'gais', 'gaish', 'gaisha', 'gaishan', '改善'];
const HANGUL = ['ㅎ', '하', '한'];

/** The time a test of the canvas may take: drawn again at each change of the state, the canvas is slow under jsdom. */
const SLOW = 60_000;

/** The clock of the timers and of the date simulated, for the times of the field held ready to be read exactly. */
const simulate = () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
};

const advance = (ms: number) => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};

const SHEET_ROUTES = { 'GET /api/steps/s2/sheet': { json: sheetViewOf() }, [`GET /api/projects/${PROJECT_ID}`]: { json: { members: [], sharing_group_label: null } } };

describe('the name field held ready (decision 135, point 5)', { timeout: SLOW }, () => {
  it('the name field is held ready in a step chosen alone, the setting on, the focus nowhere, on the pane or on that step', async () => {
    const { editor, canvas } = await show();
    await choose(editor, 's2');
    expect([readyIn(), ready()?.value, document.activeElement === ready()]).toEqual(['s2', '', true]);
    expect(within(node(canvas, 's2')).getByTestId('step-label')).toHaveTextContent('Vérifier la demande');
    // Out of sight and out of the reach of the pointer: the step is still dragged (point 7).
    expect([ready()?.classList.contains('nodrag'), ready()?.style.pointerEvents, ready()?.style.opacity]).toEqual([false, 'none', '0']);
    await choose(editor);
    expect(ready()).toBeNull();
    canvas.tabIndex = -1;
    act(() => {
      canvas.focus();
    });
    await choose(editor, 's2');
    expect(readyIn()).toBe('s2');
    await choose(editor);
    act(() => {
      node(canvas, 's3').focus();
    });
    await choose(editor, 's3');
    expect(readyIn()).toBe('s3');
    // Several steps, a step and a flow, the tool Link, the setting off: no field held ready.
    await choose(editor, 's2', 's3');
    expect(ready()).toBeNull();
    for (const change of [{ selection: { steps: ['s2'], flows: ['f1'] } }, { selection: { steps: ['s2'], flows: [] }, mode: 'link' as const }]) {
      act(() => {
        editor.store.setState(change);
      });
      await settle();
      expect(ready()).toBeNull();
    }
    act(() => {
      editor.store.setState({ mode: 'normal' });
      editor.preferences.getState().set('imeTyping', false);
    });
    await settle();
    expect(ready()).toBeNull();
  });

  it('is held for who may name the step only', async () => {
    const { editor } = await show(sampleMap({ rights: { structure: false, role: 'reader' } }));
    await choose(editor, 's2');
    expect([ready(), editor.store.getState().editing]).toEqual([null, null]);
    // The same map, the right to name its steps given: the field is held ready.
    act(() => {
      editor.store.setState({ map: sampleMap() });
    });
    await settle();
    expect(readyIn()).toBe('s2');
  });

});

describe('the focus the field held ready leaves where it is (decision 135, point 5)', { timeout: SLOW }, () => {
  it('a panel, a dialog, a menu, another step or a flow reached by the keyboard keep the focus', async () => {
    fakeApi(SHEET_ROUTES);
    const { editor, canvas } = await show();
    const kept = async (focus: () => Element | null | undefined) => {
      await choose(editor);
      const held = focus() ?? null;
      await choose(editor, 's2');
      return [ready(), held !== null && document.activeElement === held];
    };
    expect(await kept(() => {
      act(() => {
        node(canvas, 's3').focus();
      });
      return node(canvas, 's3');
    })).toEqual([null, true]);
    const flow = canvas.querySelector<SVGGElement>('.react-flow__edge[data-id="f1"]');
    expect(await kept(() => {
      act(() => {
        flow?.focus();
      });
      return flow;
    })).toEqual([null, true]);
    act(() => {
      editor.store.setState({ openSheet: 's2' });
    });
    expect(await kept(() => {
      const panel = screen.getByTestId('sheet-panel');
      act(() => {
        panel.focus();
      });
      return panel;
    })).toEqual([null, true]);
    act(() => {
      editor.store.setState({ openSheet: null });
    });
    for (const floating of [{ kind: 'menu', target: { kind: 'step', stepId: 's2' }, at: { x: 10, y: 10 } }, { kind: 'command' }] as const) {
      act(() => {
        editor.floating.getState().open(floating);
      });
      expect(await kept(() => document.activeElement)).toEqual([null, true]);
      act(() => {
        editor.floating.getState().close();
      });
    }
    // The focus left nowhere: the field is held ready, and takes it.
    await choose(editor);
    act(() => {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    });
    await choose(editor, 's2');
    expect([readyIn(), document.activeElement === ready()]).toEqual(['s2', true]);
  });

  it('Shift+Tab leaves the field held ready for its step, which keeps the focus; Tab leaves it for good', async () => {
    const { editor, canvas } = await show();
    await choose(editor, 's2');
    await userEvent.tab({ shift: true });
    await settle();
    expect([ready(), document.activeElement, editor.store.getState().editing]).toEqual([null, node(canvas, 's2'), null]);
    await choose(editor);
    await choose(editor, 's2');
    expect(readyIn()).toBe('s2');
    // Tab goes on as from the step itself, to its first « + » (reached by the keyboard, map.css), and the field does not come back.
    await userEvent.tab();
    await settle();
    expect([ready(), document.activeElement === within(node(canvas, 's2')).getByTestId('quick-add-after')]).toEqual([null, true]);
    // Past its three « + », the focus leaves the step; the field still does not come back.
    for (let press = 0; press < 3; press += 1) await userEvent.tab();
    await settle();
    expect([ready(), document.activeElement?.closest('.react-flow__node')?.getAttribute('data-id') === 's2']).toEqual([null, false]);
  });

});

describe('the presses of a pointer, the field held ready (decision 135, points 5 and 7)', { timeout: SLOW }, () => {
  it('after a touch or a pen press no field is held ready until the next mouse press', async () => {
    const { editor, canvas } = await show();
    for (const pointerType of ['touch', 'pen']) {
      act(() => {
        node(canvas, 's3').focus();
      });
      await choose(editor, 's3');
      expect(readyIn()).toBe('s3');
      pointer(node(canvas, 's3'), pointerType);
      await wait(SECOND_CLICK_MS + 50);
      await choose(editor, 's2');
      expect([pointerType, ready()]).toEqual([pointerType, null]);
      pointer(node(canvas, 's2'));
      await settle();
      expect([pointerType, readyIn()]).toEqual([pointerType, 's2']);
    }
  });

  it('the second click and Shift+click reach the step as without the setting', async () => {
    const { editor, canvas } = await show();
    await choose(editor, 's2');
    // The press: the step takes the focus and the field moves aside; the click names the step, its whole name chosen.
    simulate();
    try {
      pointer(node(canvas, 's2'));
      expect([ready(), document.activeElement]).toEqual([null, node(canvas, 's2')]);
      fireEvent.click(node(canvas, 's2'), { clientX: 100, clientY: 100 });
      advance(SECOND_CLICK_MS);
    } finally {
      vi.useRealTimers();
    }
    expect([editor.store.getState().editing, field().dataset.ready, field().value]).toEqual(['s2', undefined, 'Vérifier la demande']);
    expect([field().selectionStart, field().selectionEnd]).toEqual([0, field().value.length]);
    // The time of the press past on the clock of the page too.
    await wait(SECOND_CLICK_MS);
    await userEvent.keyboard('{Escape}');
    await settle();
    expect(readyIn()).toBe('s2');
    // Shift alone goes on to React Flow: Shift+click adds a step to the choice.
    await userEvent.keyboard('{Shift>}');
    fireEvent.click(node(canvas, 's3'));
    await userEvent.keyboard('{/Shift}');
    expect(editor.store.getState().selection.steps).toEqual(['s2', 's3']);
  });

});

describe('the time of the second click (decision 135, point 5)', { timeout: SLOW }, () => {
  it('the field moves aside for the second click during SECOND_CLICK_MS, 650 ms read on the constant', async () => {
    expect([SECOND_CLICK_MS, SECOND_CLICK_MS - DOUBLE_CLICK_MS, SECOND_CLICK_MS > RENAME_DELAY_MS]).toEqual([650, 150, true]);
    const { editor, canvas } = await show();
    await choose(editor, 's2');
    simulate();
    try {
      pointer(node(canvas, 's2'));
      advance(SECOND_CLICK_MS - 1);
      expect([ready(), editor.store.getState().editing]).toEqual([null, null]);
      advance(1);
      expect(readyIn()).toBe('s2');
    } finally {
      vi.useRealTimers();
    }
  });

});

describe('the keys of the field held ready while nothing is typed (decision 135, point 5)', { timeout: SLOW }, () => {
  it('while nothing is typed and nothing is composing, the ready field keeps a character, a taken key and a dead key, and leaves Enter, Delete, the arrows, Escape and the shortcuts to the map', async () => {
    const sent = fakeApi({ [`POST /api/maps/${MAP_ID}/move`]: { json: replyOf(sampleMap()) }, [`POST /api/maps/${MAP_ID}/deletion`]: { json: replyOf(sampleMap()) } });
    const { editor } = await show();
    await choose(editor, 's2');
    const kept = [fireEvent.keyDown(field(), { key: 'Process', code: 'KeyK', ...TAKEN }), fireEvent.keyDown(field(), { key: 'Dead', code: 'BracketLeft' })];
    expect([kept, readyIn(), field().value]).toEqual([[true, true], 's2', '']);
    await userEvent.keyboard('{Control>}k{/Control}');
    expect(editor.floating.getState().floating).toEqual({ kind: 'command' });
    act(() => {
      editor.floating.getState().close();
    });
    await settle();
    await userEvent.keyboard('{ArrowRight}');
    await vi.waitFor(() => {
      expect(callsTo(sent, 'POST', `/api/maps/${MAP_ID}/move`)).toHaveLength(1);
    });
    await settle();
    await userEvent.keyboard('{Escape}');
    await settle();
    expect([readyIn(), editor.store.getState().selection.steps]).toEqual(['s2', ['s2']]);
    await userEvent.keyboard('{Delete}');
    await vi.waitFor(() => {
      expect(callsTo(sent, 'POST', `/api/maps/${MAP_ID}/deletion`).map((call) => call.body)).toEqual([{ steps: ['s2'], flows: [], stitch: true, sub_maps: null }]);
    });
  });

  it('a character typed in the ready field begins the name, a dead key first, and Enter keeps it', async () => {
    const sent = fakeApi({ 'PATCH /api/steps/s2': { json: replyOf(sampleMap()) } });
    const { editor } = await show();
    await choose(editor, 's2');
    fireEvent.keyDown(field(), { key: 'Dead', code: 'BracketLeft' });
    fireEvent.change(field(), { target: { value: 'ê' } });
    expect([field().dataset.ready, field().value, field().classList.contains('nodrag')]).toEqual([undefined, 'ê', true]);
    await userEvent.keyboard('tre{Enter}');
    await vi.waitFor(() => {
      expect(callsTo(sent, 'PATCH', '/api/steps/s2').map((call) => call.body)).toEqual([{ label: 'être' }]);
    });
    // The name kept, the step still chosen alone: its field is held ready again, empty.
    await settle();
    expect([readyIn(), field().value]).toEqual(['s2', '']);
  });

});

describe('the keys once a text is typed, Enter and the letters (decision 135, points 5 and 6)', { timeout: SLOW }, () => {
  it('once a text is laid or a composition is open, the field keeps Backspace, Delete, the arrows, Enter and Escape ; Enter or Escape during a composition or its candidate window neither validates nor gives up the name ; Enter after the composition validates it', async () => {
    const sent = fakeApi({ 'PATCH /api/steps/s2': { json: replyOf(sampleMap()) } });
    const { editor } = await show();
    await choose(editor, 's2');
    await userEvent.keyboard('Paie{Backspace}{ArrowLeft}{Delete}');
    expect([field().value, editor.store.getState().selection.steps, sent]).toEqual(['Pa', ['s2'], []]);
    await userEvent.keyboard('{Enter}');
    await vi.waitFor(() => {
      expect(callsTo(sent, 'PATCH', '/api/steps/s2').map((call) => call.body)).toEqual([{ label: 'Pa' }]);
    });
    const written = () => callsTo(sent, 'PATCH', '/api/steps/s2').map((call) => call.body);
    for (const [states, name] of [[KANA, 'かいぜん'], [CHINESE, '改善'], [HANGUL, '한']] as const) {
      await settle();
      expect(readyIn()).toBe('s2');
      const before = written().length;
      const input = field();
      fireEvent.compositionStart(input);
      fireEvent.change(input, { target: { value: states.at(0) ?? '' } });
      // A composition open counts as a text typed: its keys are taken, none goes to the map, nothing is written.
      for (const key of ['Enter', 'Escape', 'Backspace', 'ArrowLeft', 'Delete']) fireEvent.keyDown(input, { key, code: key, isComposing: true, ...TAKEN });
      for (const state of states.slice(1)) fireEvent.change(input, { target: { value: state } });
      // The candidate window: the Enter that closes it is taken too.
      fireEvent.keyDown(input, { key: 'Process', code: 'Enter', ...TAKEN });
      fireEvent.compositionEnd(input, { data: name });
      expect([name, field().value, written().length, editor.store.getState().selection.steps]).toEqual([name, name, before, ['s2']]);
      await userEvent.keyboard('{Enter}');
      await vi.waitFor(() => {
        expect(written().slice(before)).toEqual([{ label: name }]);
      });
    }
  });

  it('Enter opens the sheet while nothing is typed, and the field is ready again once the sheet is closed', async () => {
    fakeApi(SHEET_ROUTES);
    const { editor } = await show();
    await choose(editor, 's2');
    await userEvent.keyboard('{Enter}');
    await settle();
    expect([editor.store.getState().openSheet, ready(), document.activeElement]).toEqual(['s2', null, screen.getByTestId('sheet-panel')]);
    await userEvent.keyboard('{Escape}');
    await settle();
    expect([editor.store.getState().openSheet, readyIn()]).toEqual([null, 's2']);
  });

  it('a letter alone starts the name of a step chosen alone; with none or several, v and h keep their tool in both cases', async () => {
    const { editor } = await show();
    await choose(editor, 's2');
    const tool = editor.store.getState().tool;
    expect(readyIn()).toBe('s2');
    await userEvent.keyboard('v');
    expect([editor.store.getState().editing, field().value, editor.store.getState().tool]).toEqual(['s2', 'v', tool]);
    await userEvent.keyboard('{Escape}');
    for (const steps of [[], ['s2', 's3']]) {
      await choose(editor, ...steps);
      const tools: string[] = [];
      for (const key of ['h', 'v', 'H', 'V']) {
        await userEvent.keyboard(key);
        tools.push(editor.store.getState().tool);
      }
      expect([steps, tools, editor.store.getState().editing]).toEqual([steps, ['hand', 'select', 'hand', 'select'], null]);
    }
  });
});

describe('the Space bar of the field held ready (decision 135, point 9; decision 152, point 10)', { timeout: SLOW }, () => {
  it('the Space taken by the input method in the ready field is the Hand: its press, its repeats and its releases reach the map, under any name', async () => {
    const { editor } = await show();
    await choose(editor, 's2');
    const hand = () => editor.store.getState().spaceHand;
    const seen: boolean[] = [];
    fireEvent.keyDown(field(), { key: 'Process', code: 'Space', ...TAKEN });
    seen.push(hand());
    for (let repeat = 0; repeat < 2; repeat += 1) fireEvent.keyDown(field(), { key: 'Process', code: 'Space', repeat: true, isComposing: true, ...TAKEN });
    seen.push(hand());
    fireEvent.keyUp(field(), { key: 'Process', code: 'Space', isComposing: true, ...TAKEN });
    seen.push(hand());
    fireEvent.keyUp(field(), { key: ' ', code: 'Space', keyCode: 32 });
    seen.push(hand());
    expect([seen, readyIn(), field().value]).toEqual([[true, true, false, false], 's2', '']);
    // The released key comes under its name alone (Safari, the others): the Hand is given back all the same.
    fireEvent.keyDown(field(), { key: ' ', code: 'Space', ...TAKEN });
    fireEvent.keyUp(field(), { key: ' ', code: 'Space', keyCode: 32 });
    expect(hand()).toBe(false);
  });

  it('elsewhere a Space taken during a conversion is never the Hand', async () => {
    const { editor } = await show();
    await choose(editor, 's2');
    fireEvent.compositionStart(field());
    fireEvent.change(field(), { target: { value: 'か' } });
    fireEvent.keyDown(field(), { key: 'Process', code: 'Space', isComposing: true, ...TAKEN });
    expect([editor.store.getState().spaceHand, field().dataset.ready]).toEqual([false, undefined]);
    fireEvent.keyUp(field(), { key: 'Process', code: 'Space', isComposing: true, ...TAKEN });
    fireEvent.compositionEnd(field(), { data: 'か' });
    await userEvent.keyboard('{Escape}');
    await settle();
    // F2 in the field held ready gives the whole name, chosen: the field of always, where the Space taken converts.
    expect(readyIn()).toBe('s2');
    await userEvent.keyboard('{F2}');
    expect([field().dataset.ready, field().value, editor.store.getState().editingSeed]).toEqual([undefined, 'Vérifier la demande', null]);
    expect([field().selectionStart, field().selectionEnd]).toEqual([0, field().value.length]);
    fireEvent.keyDown(field(), { key: 'Process', code: 'Space', ...TAKEN });
    expect(editor.store.getState().spaceHand).toBe(false);
  });

});

describe('the blanks and the paste, the field held ready (decision 135, points 9 and 10)', { timeout: SLOW }, () => {
  it('a blank composition is cleared at its end and nothing is written', async () => {
    const sent = fakeApi({});
    const { editor } = await show();
    await choose(editor, 's2');
    for (const blank of ['　', ' ', ' ', '　　']) {
      fireEvent.compositionStart(field());
      fireEvent.change(field(), { target: { value: blank } });
      expect([JSON.stringify(blank), readyIn()]).toEqual([JSON.stringify(blank), 's2']);
      fireEvent.compositionEnd(field(), { data: blank });
      expect([JSON.stringify(blank), readyIn(), field().value]).toEqual([JSON.stringify(blank), 's2', '']);
    }
    // A blank laid out of a composition is cleared too.
    fireEvent.change(field(), { target: { value: '　' } });
    expect([readyIn(), field().value]).toEqual(['s2', '']);
    await choose(editor);
    expect([ready(), sent]).toEqual([null, []]);
  });

  it('out of a translated view, a step copied then Ctrl+V with nothing typed pastes the step on the map, and no text of the system enters the name; a system text alone pastes nothing', async () => {
    const sent = fakeApi({ [`POST /api/maps/${MAP_ID}/paste`]: { json: replyOf(sampleMap(), { ids: ['s2'] }) } });
    const { editor, notes } = await show();
    const pastes = () => callsTo(sent, 'POST', `/api/maps/${MAP_ID}/paste`);
    await choose(editor, 's2');
    // A text in the clipboard of the system and no step copied: said, and nothing enters the name.
    // With one step alone chosen the key is let through (3.7, cadrage R10): the paste of the browser is what the map answers.
    const pasted = fireEvent.keyDown(field(), { key: 'v', code: 'KeyV', ctrlKey: true });
    await userEvent.paste('請求書');
    expect([pasted, notes.map((note) => note.text), readyIn(), field().value, pastes()]).toEqual([true, [i18next.t('map.nothing_to_paste')], 's2', '', []]);
    // The step copied from its field held ready, nothing typed (decision 135, point 10), then pasted while the system holds a text.
    await userEvent.keyboard('{Control>}c{/Control}');
    await settle();
    expect([editor.store.getState().translating, readyIn(), clipboard.getState().content?.steps.map((step) => step.label)]).toEqual([false, 's2', ['Vérifier la demande']]);
    fireEvent.keyDown(field(), { key: 'v', code: 'KeyV', ctrlKey: true });
    await userEvent.paste('請求書');
    await vi.waitFor(() => {
      expect(pastes().map((call) => (call.body as { steps: { label: string }[] }).steps.map((step) => step.label))).toEqual([['Vérifier la demande']]);
    });
    expect([field().value, callsTo(sent, 'PATCH', '/api/steps/s2')]).toEqual(['', []]);
  });
});

describe('the field held ready for a screen reader (decision 135, point 5)', { timeout: SLOW }, () => {
  it('the ready field is announced as a text box with the name of the step, the help of its keys and the sentence of the conversion', async () => {
    const { editor } = await show();
    await choose(editor, 's2');
    const box = screen.getByRole('textbox', { name: 'Vérifier la demande' });
    expect([box === ready(), box.getAttribute('aria-description')]).toEqual([true, `${i18next.t('map.step_keys_help')} ${i18next.t('map.ime_typing_ready')}`]);
  });
});

describe('the offer of the setting (decision 135, point 4)', { timeout: SLOW }, () => {
  /** The name of the step s2 opened by a letter typed on it, by the direct typing. */
  async function opened(editor: Editor, canvas: HTMLElement): Promise<HTMLTextAreaElement> {
    await choose(editor, 's2');
    act(() => {
      node(canvas, 's2').focus();
    });
    await userEvent.keyboard('k');
    return field();
  }

  const offer = () => [i18next.t('map.ime_typing_offer'), 'info', i18next.t('map.ime_typing_on')];

  it('the offer is made once, when a composition begins right after the letter that opened the name, its witness set when shown', async () => {
    const { editor, canvas, notes, storage } = await show(sampleMap(), {});
    compose(await opened(editor, canvas), KANA);
    expect(notes.map((note) => [note.text, note.kind, note.action?.label])).toEqual([offer()]);
    expect([storage.written.get('app.imeTypingOffered'), editor.preferences.getState().imeTyping, field().value]).toEqual(['1', false, 'kかいぜん']);
    await userEvent.keyboard('{Escape}');
    compose(await opened(editor, canvas), KANA);
    expect(notes).toHaveLength(1);
  });

  it('the offer is never made with the setting on, nor without a composition, nor again after the toggle is turned off', async () => {
    const on = await show();
    await choose(on.editor, 's2');
    compose(field(), KANA);
    expect([field().value, on.notes]).toEqual(['かいぜん', []]);
    await userEvent.keyboard('{Escape}');
    // The setting on, no field held ready after a touch: the name opened by a letter, then a composition, makes no offer.
    pointer(node(on.canvas, 's3'), 'touch');
    await choose(on.editor, 's3');
    act(() => {
      node(on.canvas, 's3').focus();
    });
    await userEvent.keyboard('k');
    compose(field(), KANA);
    expect([ready(), field().value, on.notes]).toEqual([null, 'kかいぜん', []]);
    await userEvent.keyboard('{Escape}');
    const off = await show(sampleMap(), {});
    await opened(off.editor, off.canvas);
    await userEvent.keyboard('aku{Escape}');
    expect(off.notes).toEqual([]);
    const after = await show(sampleMap(), { 'app.imeTyping': '0', 'app.imeTypingOffered': '1' });
    compose(await opened(after.editor, after.canvas), KANA);
    expect(after.notes).toEqual([]);
  });

  it('the button of the offer turns the toggle on', async () => {
    const { editor, canvas, notes, storage } = await show(sampleMap(), {});
    compose(await opened(editor, canvas), KANA);
    expect(screen.getByTestId('ribbon-ime-typing')).toHaveAttribute('aria-pressed', 'false');
    act(() => {
      notes[0]?.action?.run();
    });
    expect([editor.preferences.getState().imeTyping, storage.written.get('app.imeTyping'), field().value]).toEqual([true, '1', 'kかいぜん']);
    expect(screen.getByTestId('ribbon-ime-typing')).toHaveAttribute('aria-pressed', 'true');
  });
});
