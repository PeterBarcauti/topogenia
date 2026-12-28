// readyFieldEdges.test.tsx
// The edges of the setting « Conversion input » on the map (reprise 1.7 r1 and r1 bis): its help in the tooltip and the description of its button, its five Japanese forms written out, the « + » of a step whose field is held ready and Tab towards them, F2 in a translated view, Ctrl+V and Shift+Insert, a touch out of the map, the field held ready in a translated view, the keys of the field once a character is typed, Ctrl+Z, a press held, the step dragged by the mouse; Japanese and Chinese texts.

import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Schema } from '../../../api/client.ts';
import { i18next, showLanguage } from '../../../shared/i18n/i18n.ts';
import { chooseProcessLanguage, processLanguage } from '../../../shared/state/processLanguage.ts';
import { memoryStorage, renderMapScreen, sourceOf } from '../../../test/editor.tsx';
import { callsTo, fakeApi } from '../../../test/fakeApi.ts';
import { MAP_ID, PROJECT_ID, replyOf, sampleMap, staircaseMap } from '../../../test/maps.ts';
import { clipboard, setClipboard } from '../state/clipboard.ts';
import { createMapEditor } from '../state/editor.ts';
import { SECOND_CLICK_MS } from './readyField.ts';

beforeEach(async () => {
  await i18next.changeLanguage('fr');
  setClipboard(null);
  processLanguage.setState({ chosen: {} });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  processLanguage.setState({ chosen: {} });
});

/** The setting on, as the browser keeps it (decision 135, point 2). */
const ON = { 'app.imeTyping': '1' };

interface Shown {
  readonly map?: Schema<'MapView'>;
  readonly values?: Record<string, string>;
  /** The language the map is shown in: null for its own; English, a translation under way for who may change the map. */
  readonly language?: 'en' | null;
}

/** A map shown in an editor the test holds, its preferences in memory, the texts of its notifications kept. */
async function show({ map = sampleMap(), values = ON, language = null }: Shown = {}) {
  if (language !== null) chooseProcessLanguage(PROJECT_ID, language);
  const notes: string[] = [];
  const editor = createMapEditor({ source: sourceOf(map), storage: memoryStorage(values), languages: ['fr', 'en', 'pt'], notify: (text) => notes.push(text) });
  const { container } = renderMapScreen({ mapId: MAP_ID, editor });
  const canvas = await within(container).findByTestId('map-canvas');
  return { editor, canvas, notes };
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

/** The name field held ready, if any; the name field of a step, held ready or not; the step whose field is held ready. */
const ready = () => document.querySelector<HTMLTextAreaElement>('textarea[data-ready="true"]');
const field = () => screen.getByTestId<HTMLTextAreaElement>('step-label-input');
const readyIn = () => ready()?.closest('.react-flow__node')?.getAttribute('data-id') ?? null;

/** A press of the main button of a pointer. */
const PRESS = { button: 0, pointerId: 1, clientX: 100, clientY: 100 } as const;

/** A composition typed in the field, from its start to its end, its last state kept. */
function compose(state: string) {
  fireEvent.compositionStart(field());
  fireEvent.change(field(), { target: { value: state } });
  fireEvent.compositionEnd(field(), { data: state });
}

/** The time a test of the canvas may take: drawn again at each change of the state, the canvas is slow under jsdom. */
const SLOW = 60_000;

/** The five Japanese forms decided for the setting (reprise 1.7 r1, section 1), written out: a fragment that parts from them fails the test. */
const DECIDED_JA = {
  'ribbon.ime_typing': 'IME による入力',
  'ribbon.ime_typing_help': '「IME による入力」をオンにすると、選択したステップで文字を入力したときに、変換を使って名前の入力が始まります。この設定は、OS の IME のオン／オフを切り替えません。',
  'map.ime_typing_offer': '入力に変換を使用しています。「IME による入力」をオンにすると、選択したステップの名前を最初の文字から入力できます。',
  'map.ime_typing_on': 'オンにする',
  'map.ime_typing_ready': '文字キーを押すと、変換を使って名前を入力し始めます。',
} as const;

describe('the help of the setting in the tooltip of its button (reprise 1.7 r1, section 2)', { timeout: SLOW }, () => {
  const button = () => screen.getByTestId('ribbon-ime-typing');
  const codes = () => screen.getByTestId('ribbon-codes');
  /**
   * The tooltip, the accessible name and the description of the button of the setting, then the tooltip and the description
   * of a button without help. The description is read in its attribute: the library of the tests under jsdom does not compute
   * `aria-description` yet, which the browsers give before the tooltip.
   */
  const read = () => [button().title, screen.getByRole('button', { name: button().getAttribute('aria-label') ?? '' }) === button(),
    button().getAttribute('aria-label'), button().getAttribute('aria-description'), codes().title, codes().getAttribute('aria-description')];

  it('the tooltip of the button of the setting gives its name, then the sentence of its help, in every language; a screen reader hears its name alone, then the sentence alone; a button without help keeps its name alone', async () => {
    await show();
    const expected = () => [`${i18next.t('ribbon.ime_typing')}\n${i18next.t('ribbon.ime_typing_help')}`, true, i18next.t('ribbon.ime_typing'), i18next.t('ribbon.ime_typing_help'), i18next.t('ribbon.codes'), null];
    expect(read()).toEqual(expected());
    // The Japanese read as the page reads it, its file loaded first: a bare change of language would show the French.
    await act(async () => {
      await showLanguage('ja');
    });
    expect([i18next.t('ribbon.ime_typing'), ...read()]).toEqual([DECIDED_JA['ribbon.ime_typing'], ...expected()]);
  });

  it('the Japanese of the setting is the five forms decided, written out, and the button shows them', async () => {
    await show();
    await act(async () => {
      await showLanguage('ja');
    });
    const keys = Object.keys(DECIDED_JA) as (keyof typeof DECIDED_JA)[];
    expect(Object.fromEntries(keys.map((key) => [key, i18next.t(key)]))).toEqual(DECIDED_JA);
    const { 'ribbon.ime_typing': name, 'ribbon.ime_typing_help': help } = DECIDED_JA;
    expect(read().slice(0, 4)).toEqual([`${name}\n${help}`, true, name, help]);
  });
});

describe('the four « + » of a step whose field is held ready (reprise 1.7 r1, section 3, point 1)', { timeout: SLOW }, () => {
  const plus = (canvas: HTMLElement, id = 's2') => [...node(canvas, id).querySelectorAll<HTMLElement>('.quick-add')].map((button) => button.dataset.testid);

  it('a step offers its « + » after and before it always, below unless its lane is the last, above unless it is the first; each one stays while its field is held ready, and a press then a click on it adds the step there', async () => {
    // Two lanes: s2 in the first offers three « + », s4 in the last three others.
    const two = await show();
    for (const [id, offered] of [['s2', ['after', 'before', 'below']], ['s4', ['after', 'before', 'above']]] as const) {
      await choose(two.editor, id);
      expect([readyIn(), plus(two.canvas, id)]).toEqual([id, offered.map((position) => `quick-add-${position}`)]);
    }
    cleanup();
    // Three lanes: c2 in the middle one offers the four; each is pressed, then clicked, from the field held ready.
    const sent = fakeApi({ 'POST /api/steps/c2/insert': { json: replyOf(staircaseMap()) } });
    const three = await show({ map: staircaseMap() });
    const positions = ['after', 'before', 'below', 'above'] as const;
    for (const [index, position] of positions.entries()) {
      await choose(three.editor, 'c2');
      expect([position, readyIn(), plus(three.canvas, 'c2')]).toEqual([position, 'c2', positions.map((shown) => `quick-add-${shown}`)]);
      const button = within(node(three.canvas, 'c2')).getByTestId(`quick-add-${position}`);
      fireEvent.pointerDown(button, { ...PRESS, pointerType: 'mouse' });
      expect([position, readyIn(), document.activeElement === node(three.canvas, 'c2')]).toEqual([position, 'c2', false]);
      fireEvent.pointerUp(button, { ...PRESS, pointerType: 'mouse' });
      fireEvent.click(button);
      await vi.waitFor(() => {
        expect(callsTo(sent, 'POST', '/api/steps/c2/insert')).toHaveLength(index + 1);
      });
    }
    expect(callsTo(sent, 'POST', '/api/steps/c2/insert').map((call) => call.body)).toEqual(positions.map((position) => ({ position, label: i18next.t('map.new_step'), type: 'task' })));
  });

  it('the « + » of the step stay while its field is held ready and nothing is typed, and go once a text is typed or a composition opens', async () => {
    const { editor, canvas } = await show();
    const offered = plus(canvas);
    await choose(editor, 's2');
    expect([readyIn(), offered, plus(canvas)]).toEqual(['s2', ['quick-add-after', 'quick-add-before', 'quick-add-below'], offered]);
    await userEvent.keyboard('P');
    expect([field().dataset.ready, plus(canvas)]).toEqual([undefined, []]);
    await userEvent.keyboard('{Escape}');
    await settle();
    expect([readyIn(), plus(canvas)]).toEqual(['s2', offered]);
    // A composition open counts as a text typed (decision 135, point 5): Japanese, then Chinese.
    for (const state of ['か', '改']) {
      fireEvent.compositionStart(field());
      fireEvent.change(field(), { target: { value: state } });
      expect([state, plus(canvas)]).toEqual([state, []]);
      fireEvent.compositionEnd(field(), { data: state });
      await userEvent.keyboard('{Escape}');
      await settle();
      expect([state, readyIn(), plus(canvas)]).toEqual([state, 's2', offered]);
    }
  });

  it('a press on a « + » is not taken by the field held ready: the step does not take the focus, and the click adds the new step after it', async () => {
    const sent = fakeApi({ 'POST /api/steps/s2/insert': { json: replyOf(sampleMap()) } });
    const { editor, canvas } = await show();
    await choose(editor, 's2');
    const after = within(node(canvas, 's2')).getByTestId('quick-add-after');
    fireEvent.pointerDown(after, { ...PRESS, pointerType: 'mouse' });
    expect([readyIn(), document.activeElement === node(canvas, 's2')]).toEqual(['s2', false]);
    fireEvent.pointerUp(after, { ...PRESS, pointerType: 'mouse' });
    fireEvent.click(after);
    await vi.waitFor(() => {
      expect(callsTo(sent, 'POST', '/api/steps/s2/insert').map((call) => call.body)).toEqual([{ position: 'after', label: i18next.t('map.new_step'), type: 'task' }]);
    });
  });
});

describe('Tab towards the « + » of a step (reprise 1.7 r1 bis, point 6)', { timeout: SLOW }, () => {
  it('Tab from the field held ready goes to the first « + » of its step, then on, as Tab from the step focused does with the setting off', async () => {
    /** The elements Tab reaches in turn from the step s2 chosen: its field held ready with the setting on, the step focused with it off. */
    const route = async (values: Record<string, string>) => {
      const { editor, canvas } = await show({ values });
      await choose(editor, 's2');
      act(() => {
        if (values !== ON) node(canvas, 's2').focus();
      });
      const from = [readyIn(), document.activeElement === (values === ON ? ready() : node(canvas, 's2'))];
      const reached: (string | null)[] = [];
      for (let press = 0; press < 4; press += 1) {
        await userEvent.tab();
        await settle();
        const active = document.activeElement as HTMLElement | null;
        reached.push(active?.dataset.testid ?? active?.getAttribute('data-id') ?? active?.tagName ?? null);
      }
      cleanup();
      return { from, reached };
    };
    const off = await route({});
    const on = await route(ON);
    expect([off.from, on.from, off.reached.slice(0, 3), on.reached]).toEqual([[null, true], ['s2', true], ['quick-add-after', 'quick-add-before', 'quick-add-below'], off.reached]);
  });
});

describe('F2 in a translated view (reprise 1.7 r1, section 3, point 2)', { timeout: SLOW }, () => {
  it('F2 opens the translation of the step chosen for who may translate it, the setting off, its whole text chosen; a reader stays without effect', async () => {
    const { editor, canvas } = await show({ values: {}, language: 'en' });
    const f2 = async (id: string) => {
      act(() => {
        editor.store.setState({ selection: { steps: [id], flows: [] } });
        node(canvas, id).focus();
      });
      await userEvent.keyboard('{F2}');
    };
    await f2('s2');
    const { translating, editing } = editor.store.getState();
    expect([translating, editing, field().value, field().selectionStart, field().selectionEnd]).toEqual([true, 's2', 'Check the request', 0, 17]);
    await userEvent.keyboard('{Escape}');
    // A step not translated yet: its field opens empty, its name of origin shown in it.
    await f2('s3');
    expect([editor.store.getState().editing, field().value, field().placeholder]).toEqual(['s3', '', 'Conforme ?']);
    await userEvent.keyboard('{Escape}');
    cleanup();
    const reader = await show({ map: sampleMap({ rights: { structure: false, role: 'reader' } }), values: {}, language: 'en' });
    act(() => {
      reader.editor.store.setState({ selection: { steps: ['s2'], flows: [] } });
      node(reader.canvas, 's2').focus();
    });
    await userEvent.keyboard('{F2}');
    expect([reader.editor.store.getState().translating, reader.editor.store.getState().editing]).toEqual([false, null]);
  });
});

describe('the edges found by the auditor (reprise 1.7 r1, section 4)', { timeout: SLOW }, () => {
  it('Ctrl+V or Shift+Insert in the field held ready pastes no text of the system into the name, in a translated view as in the language of origin', async () => {
    // Shift+Insert is no key of the map (only Ctrl+V pastes steps): the browser alone would paste the text of the system.
    const keys = [{ key: 'v', code: 'KeyV', ctrlKey: true }, { key: 'Insert', code: 'Insert', shiftKey: true }] as const;
    for (const language of ['en', null] as const) {
      for (const keyOf of keys) {
        const sent = fakeApi({});
        const { editor } = await show({ language });
        await choose(editor, 's2');
        // The browser pastes the text of the system unless the key or the paste is refused: Japanese, then Chinese.
        for (const text of ['請求書', '发票']) {
          fireEvent.keyDown(field(), keyOf);
          await userEvent.paste(text);
        }
        const written = [callsTo(sent, 'POST', `/api/maps/${MAP_ID}/paste`), callsTo(sent, 'PATCH', '/api/steps/s2'), callsTo(sent, 'PUT', '/api/steps/s2/translations')];
        expect([language, keyOf.key, editor.store.getState().translating, readyIn(), field().value, written])
          .toEqual([language, keyOf.key, language !== null, 's2', '', [[], [], []]]);
        cleanup();
        processLanguage.setState({ chosen: {} });
      }
    }
  });

  it('a touch or a pen press out of the map, on an element without focus, takes the field held ready away until the next mouse press', async () => {
    const { editor, canvas } = await show();
    for (const pointerType of ['touch', 'pen']) {
      await choose(editor);
      await choose(editor, 's2');
      expect([pointerType, readyIn()]).toEqual([pointerType, 's2']);
      const outside = screen.getByTestId('ribbon-group-display');
      fireEvent.pointerDown(outside, { ...PRESS, pointerType });
      fireEvent.pointerUp(outside, { ...PRESS, pointerType });
      await settle();
      expect([pointerType, ready(), document.activeElement]).toEqual([pointerType, null, document.body]);
      // The next press of the mouse, on the step: its field is held ready again.
      fireEvent.pointerDown(node(canvas, 's2'), { ...PRESS, pointerType: 'mouse' });
      act(() => {
        node(canvas, 's2').focus();
      });
      fireEvent.pointerUp(node(canvas, 's2'), { ...PRESS, pointerType: 'mouse' });
      await settle();
      expect([pointerType, readyIn()]).toEqual([pointerType, 's2']);
    }
  });
});

describe('the field held ready in a translated view (reprise 1.7 r1, section 5)', { timeout: SLOW }, () => {
  it('in a translated view, the field held ready shows the translation of its step, or its mark when it has none, writes nothing when left, and a letter begins the translation', async () => {
    const sent = fakeApi({ 'PUT /api/steps/s2/translations': { json: replyOf(sampleMap()) }, 'PATCH /api/steps/s2': { json: replyOf(sampleMap()) } });
    const { editor, canvas } = await show({ language: 'en' });
    const label = () => within(node(canvas, readyIn() ?? '')).getByTestId('step-label');
    await choose(editor, 's2');
    expect([editor.store.getState().translating, readyIn(), label().textContent, label().classList.contains('untranslated')]).toEqual([true, 's2', 'Check the request', false]);
    await choose(editor, 's3');
    expect([readyIn(), label().textContent, label().classList.contains('untranslated')]).toEqual(['s3', 'Conforme ?', true]);
    await choose(editor);
    expect([ready(), sent]).toEqual([null, []]);
    await choose(editor, 's2');
    await userEvent.keyboard('Verify{Enter}');
    await vi.waitFor(() => {
      expect(callsTo(sent, 'PUT', '/api/steps/s2/translations').map((call) => call.body)).toEqual([{ translations: { en: 'Verify' } }]);
    });
    expect(callsTo(sent, 'PATCH', '/api/steps/s2')).toEqual([]);
  });
});

describe('the keys of the field once a character is typed, and Ctrl+Z (reprise 1.7 r1, section 5)', { timeout: SLOW }, () => {
  it('once a character is typed or a composition ended, Ctrl+A, Ctrl+C and Ctrl+V are the field’s: its text, never the steps of the map', async () => {
    const sent = fakeApi({});
    const { editor, notes } = await show();
    await choose(editor, 's2');
    for (const typed of ['P', 'かいぜん', '改善']) {
      await settle();
      expect([typed, readyIn()]).toEqual([typed, 's2']);
      if (typed.length === 1) await userEvent.keyboard(typed);
      else compose(typed);
      // A key whose default action is not refused is the field's: the browser chooses, copies or pastes its text.
      const kept = ['a', 'c', 'v'].map((key) => fireEvent.keyDown(field(), { key, code: `Key${key.toUpperCase()}`, ctrlKey: true }));
      expect([typed, kept, field().value, editor.store.getState().selection.steps, clipboard.getState().content, notes, sent])
        .toEqual([typed, [true, true, true], typed, ['s2'], null, [], []]);
      await userEvent.keyboard('{Escape}');
    }
  });

  it('Ctrl+Z from the field held ready undoes the last change of the map, and the field stays held ready, empty', async () => {
    const sent = fakeApi({ [`POST /api/maps/${MAP_ID}/undo`]: { json: replyOf(sampleMap()) } });
    const { editor } = await show();
    act(() => {
      editor.store.setState({ history: { undo: [{ operation_id: 'o1', kind: 'deplacer', at: '2026-10-28T08:00:00Z' }], redo: [] } });
    });
    await choose(editor, 's2');
    expect(readyIn()).toBe('s2');
    await userEvent.keyboard('{Control>}z{/Control}');
    await vi.waitFor(() => {
      expect(callsTo(sent, 'POST', `/api/maps/${MAP_ID}/undo`)).toHaveLength(1);
    });
    await settle();
    expect([readyIn(), field().value]).toEqual(['s2', '']);
  });
});

/** A mouse event of the drag of React Flow (d3), with the window of the event that jsdom will not take at construction. */
function mouse(target: EventTarget, type: string, clientX: number, clientY: number): void {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === 'mouseup' ? 0 : 1, clientX, clientY });
  Object.defineProperty(event, 'view', { value: window });
  target.dispatchEvent(event);
}

/** What a press on the name of a step reaches, as the browser finds it under the pointer: the field, then the name shown, when they take the pointer; else the step. */
const under = (step: HTMLElement): HTMLElement =>
  [step.querySelector<HTMLElement>('textarea'), step.querySelector<HTMLElement>('[data-testid="step-label"]')]
    .find((element): element is HTMLElement => element !== null && element.style.pointerEvents !== 'none') ?? step;

describe('the presses of the mouse on the step whose field is held ready (reprise 1.7 r1, section 5)', { timeout: SLOW }, () => {
  it('a press held on the step without release past the time of the second click keeps the field aside; it comes back after the release', async () => {
    const { editor, canvas } = await show();
    await choose(editor, 's2');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const advance = (ms: number) => {
      act(() => {
        vi.advanceTimersByTime(ms);
      });
    };
    fireEvent.pointerDown(node(canvas, 's2'), { ...PRESS, pointerType: 'mouse' });
    act(() => {
      node(canvas, 's2').focus();
    });
    advance(SECOND_CLICK_MS * 3);
    // The choice given again during the press, as a press of React Flow does: the field still keeps aside.
    act(() => {
      editor.store.setState({ selection: { steps: ['s2'], flows: [] } });
    });
    advance(1);
    expect([ready(), editor.store.getState().editing, document.activeElement === node(canvas, 's2')]).toEqual([null, null, true]);
    fireEvent.pointerUp(node(canvas, 's2'), { ...PRESS, pointerType: 'mouse' });
    advance(1);
    expect(readyIn()).toBe('s2');
  });

  it('the step whose field is held ready is dragged by the mouse to another cell, as without the setting, and no name is written', async () => {
    const sent = fakeApi({ [`POST /api/maps/${MAP_ID}/move`]: { json: replyOf(sampleMap()) } });
    const { editor, canvas } = await show();
    await choose(editor, 's2');
    expect(readyIn()).toBe('s2');
    const step = node(canvas, 's2');
    // The pointer is pressed where the name stands; React Flow starts the drag at the first move past its threshold.
    fireEvent.pointerDown(under(step), { ...PRESS, pointerType: 'mouse', clientX: 500, clientY: 70 });
    await act(async () => {
      mouse(under(step), 'mousedown', 500, 70);
      mouse(window, 'mousemove', 502, 70);
      mouse(window, 'mousemove', 962, 190);
      await Promise.resolve();
    });
    await act(async () => {
      mouse(window, 'mouseup', 962, 190);
      await Promise.resolve();
    });
    fireEvent.pointerUp(document.body, { ...PRESS, pointerType: 'mouse', clientX: 962, clientY: 190 });
    await vi.waitFor(() => {
      expect(callsTo(sent, 'POST', `/api/maps/${MAP_ID}/move`).map((call) => call.body)).toEqual([{ steps: [{ id: 's2', lane_id: 'l2', column: 3, row: 0 }] }]);
    });
    expect([callsTo(sent, 'PATCH', '/api/steps/s2'), callsTo(sent, 'PUT', '/api/steps/s2/translations')]).toEqual([[], []]);
  });
});
