// associatePaste.test.ts
// Ctrl+V on the map, branch by branch (3.7, lot A, cadrage C10 and R10): the key let through only with one step alone chosen by who may change the map; the image of the system clipboard taken when it comes without a text; a text, a spreadsheet or nothing pastes the steps as before; copy and cut write a text to the system clipboard, and a block whose text could not be written wins while the window keeps the hand.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { createKeyboard } from '../../../shared/keyboard/keyboard.ts';
import { editorOf } from '../../../test/editorStore.ts';
import { callsTo, fakeApi } from '../../../test/fakeApi.ts';
import { MAP_ID, replyOf, sampleMap } from '../../../test/maps.ts';
import { MAP_RIGHTS } from '../../../test/workshopNotes.ts';
import { clipboard, setClipboard, trustSystemClipboard } from '../state/clipboard.ts';
import { mapKeyHandler } from '../state/commands/mapCommands.ts';
import type { MapEditor } from '../state/editor.ts';
import { associateFiles } from './associateImage.ts';
import { mapPasteHandler } from './associatePaste.ts';

// The image linked has its own essays (associateImage.test.tsx): here, only whether Ctrl+V asks for it.
vi.mock('./associateImage.ts', async (original) => ({ ...(await original<typeof import('./associateImage.ts')>()), associateFiles: vi.fn(() => Promise.resolve()) }));

const linked = vi.mocked(associateFiles);
const png = new File(['png'], 'image.png', { type: 'image/png' });
const PASTE = `/api/maps/${MAP_ID}/paste`;

/** The keyboard of the map: its keys and what answers a paste; gives Ctrl+V pressed, and the paste the browser then sends. */
function keyboardOf(editor: MapEditor) {
  const keyboard = createKeyboard();
  keyboard.add('canvas', mapKeyHandler(editor));
  keyboard.addPaste(mapPasteHandler(editor));
  const press = (key: string) => {
    const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key, ctrlKey: true });
    keyboard.dispatch(event);
    return event.defaultPrevented;
  };
  const paste = (files: File[], text = '', target: Element | null = null) => {
    const event = new Event('paste', { bubbles: true, cancelable: true }) as ClipboardEvent;
    if (target !== null) Object.defineProperty(event, 'target', { value: target });
    Object.defineProperty(event, 'clipboardData', { value: { types: [...(text === '' ? [] : ['text/plain']), ...(files.length > 0 ? ['Files'] : [])], files, getData: (type: string) => (type === 'text/plain' ? text : '') } });
    keyboard.dispatchPaste(event);
    return event.defaultPrevented;
  };
  /** Ctrl+V as the browser plays it: the key, then its paste when the key was let through. */
  const ctrlV = (files: File[], text = '') => (press('v') ? 'key' : paste(files, text) ? 'paste' : 'left');
  return { press, paste, ctrlV };
}

const choose = (editor: MapEditor, ...steps: string[]) => {
  editor.store.setState({ selection: { steps, flows: [] } });
};
/** The clipboard of the system the browser gives, its writing as told. */
const systemClipboard = (writeText: (text: string) => Promise<void>) => {
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
};
const settle = () => new Promise((resolve) => { setTimeout(resolve, 0); });

beforeEach(async () => {
  await i18next.changeLanguage('fr');
  setClipboard(null);
  linked.mockClear();
});

afterEach(() => {
  Reflect.deleteProperty(navigator, 'clipboard');
});

describe('Ctrl+V with one step alone chosen', () => {
  it('an image without text in the clipboard of the system is linked to that step: the key is let through, the paste taken, no step pasted', async () => {
    const sent = fakeApi({});
    const { editor, notes } = await editorOf(sampleMap());
    const keys = keyboardOf(editor);
    choose(editor, 's2');
    expect(keys.ctrlV([png])).toBe('paste');
    expect(linked.mock.calls).toEqual([[editor, 's2', [png], null, true]]);
    expect([sent, notes]).toEqual([[], []]);
  });

  it.each([['a text beside the image, as a spreadsheet gives', [png], 'A1\tB1'], ['a text alone', [], 'Vérifier'], ['nothing', [], '']])('%s pastes the steps copied after the step chosen, as before', async (_case, files, text) => {
    const sent = fakeApi({ [`POST ${PASTE}`]: { json: replyOf(sampleMap(), { ids: [] }) } });
    const { editor } = await editorOf(sampleMap());
    const keys = keyboardOf(editor);
    choose(editor, 's1');
    keys.press('c');
    choose(editor, 's2');
    expect(keys.ctrlV(files, text)).toBe('paste');
    await vi.waitFor(() => { expect(callsTo(sent, 'POST', PASTE).map((call) => (call.body as { anchor: unknown }).anchor)).toEqual([{ step_id: 's2', position: 'after' }]); });
    expect(linked).not.toHaveBeenCalled();
  });

  it.each([['a panel docked beside the canvas', 'side-dock'], ['the reading window, which only reads', 'reading-window']])('typed in %s, it is not the paste of the map: nothing is linked to the step chosen behind, no step pasted', async (_where, className) => {
    const sent = fakeApi({});
    const { editor, notes } = await editorOf(sampleMap());
    const keys = keyboardOf(editor);
    const holder = document.body.appendChild(Object.assign(document.createElement('div'), { className }));
    const button = holder.appendChild(document.createElement('button'));
    choose(editor, 's1');
    keys.press('c');
    choose(editor, 's2');
    const said = notes.length;
    expect([keys.paste([png], '', button), keys.paste([], 'un texte', button)]).toEqual([false, false]);
    await settle();
    expect([linked.mock.calls, sent, notes.slice(said)]).toEqual([[], [], []]);
    holder.remove();
  });

  it('with nothing copied and no image, it says there is nothing to paste', async () => {
    const { editor, notes } = await editorOf(sampleMap());
    choose(editor, 's2');
    expect(keyboardOf(editor).ctrlV([], 'un texte')).toBe('paste');
    expect(notes).toEqual([['Rien à coller : copier ou couper d’abord des étapes.', undefined]]);
  });
});

describe('Ctrl+V otherwise pastes as before, by the key itself', () => {
  it.each([['no step chosen', []], ['two steps chosen', ['s2', 's3']]])('%s: the key pastes, and an image in the clipboard is never read', async (_case, steps) => {
    const { editor, notes } = await editorOf(sampleMap());
    const keys = keyboardOf(editor);
    choose(editor, ...steps);
    expect(keys.ctrlV([png])).toBe('key');
    // The browser sends no paste after a key taken; were one sent, the map would leave it.
    expect(keys.paste([png])).toBe(false);
    expect([linked.mock.calls, notes.map((note) => note[0])]).toEqual([[], ['Rien à coller : copier ou couper d’abord des étapes.']]);
  });

  it.each([['a contributor', MAP_RIGHTS.contributor], ['a reader', MAP_RIGHTS.reader]])('%s links no image and pastes nothing: neither the key nor the paste is taken', async (_role, rights) => {
    const sent = fakeApi({});
    const { editor, notes } = await editorOf(sampleMap({ rights }));
    choose(editor, 's2');
    expect(keyboardOf(editor).ctrlV([png])).toBe('left');
    expect([linked.mock.calls, sent, notes]).toEqual([[], [], []]);
  });
});

describe('copy and cut write a text to the clipboard of the system (cadrage R10)', () => {
  it.each([['c', 'copy'], ['x', 'cut']])('Ctrl+%s writes the codes of the steps, a line each: a capture older than the block leaves the clipboard', async (key, mode) => {
    const writeText = vi.fn(() => Promise.resolve());
    systemClipboard(writeText);
    const { editor } = await editorOf(sampleMap());
    choose(editor, 's2', 's3');
    keyboardOf(editor).press(key);
    await settle();
    expect(writeText.mock.calls).toEqual([['VIS-E002\nVIS-E003']]);
    expect([clipboard.getState().content?.mode, clipboard.getState().unwritten]).toEqual([mode, false]);
  });

  it('the text written, a capture made after the copy is the newer of the two: it is linked', async () => {
    systemClipboard(() => Promise.resolve());
    const { editor } = await editorOf(sampleMap());
    const keys = keyboardOf(editor);
    choose(editor, 's1');
    keys.press('c');
    await settle();
    choose(editor, 's2');
    expect(keys.ctrlV([png])).toBe('paste');
    expect(linked.mock.calls).toEqual([[editor, 's2', [png], null, true]]);
  });

  it('while the text of the copy is still on its way to the clipboard of the system, the block is the newer: Ctrl+V pastes the steps, never the older capture', async () => {
    let land: () => void = () => undefined;
    systemClipboard(() => new Promise<void>((done) => { land = done; }));
    const sent = fakeApi({ [`POST ${PASTE}`]: { json: replyOf(sampleMap(), { ids: [] }) }, [`GET /api/maps/${MAP_ID}`]: { json: { map: sampleMap() } } });
    const { editor } = await editorOf(sampleMap());
    const keys = keyboardOf(editor);
    choose(editor, 's3');
    keys.press('c');
    // The older capture still lies in the clipboard of the system: the writing has not landed.
    choose(editor, 's2');
    expect(keys.ctrlV([png])).toBe('paste');
    await vi.waitFor(() => { expect(sent.filter((call) => call.method === 'POST')).toHaveLength(1); });
    expect(linked).not.toHaveBeenCalled();
    // Once the text is written, the clipboard of the system is believed: a capture found there was made after the copy.
    land();
    await settle();
    expect(clipboard.getState().unwritten).toBe(false);
    choose(editor, 's2');
    expect(keys.ctrlV([png])).toBe('paste');
    expect(linked.mock.calls).toEqual([[editor, 's2', [png], null, true]]);
  });

  it.each([['c'], ['x']])('when the writing fails after Ctrl+%s, the block wins over an image of the clipboard while the window keeps the hand; the hand given, the clipboard is believed again', async (key) => {
    systemClipboard(() => Promise.reject(new Error('refused')));
    const sent = fakeApi({ [`POST ${PASTE}`]: { json: replyOf(sampleMap(), { ids: [] }) }, [`POST /api/maps/${MAP_ID}/transfer`]: { json: replyOf(sampleMap(), { ids: [] }) }, [`GET /api/maps/${MAP_ID}`]: { json: { map: sampleMap() } } });
    const { editor } = await editorOf(sampleMap());
    const keys = keyboardOf(editor);
    choose(editor, 's3');
    keys.press(key);
    await settle();
    expect(clipboard.getState().unwritten).toBe(true);
    choose(editor, 's2');
    expect(keys.ctrlV([png])).toBe('paste');
    await vi.waitFor(() => { expect(sent.filter((call) => call.method === 'POST')).toHaveLength(1); });
    expect(linked).not.toHaveBeenCalled();
    // A copy stays in the clipboard of the editor; a cut pasted has left it.
    if (key === 'c') {
      trustSystemClipboard();
      // The steps pasted are chosen, none here: the step is chosen again.
      choose(editor, 's2');
      expect(keys.ctrlV([png])).toBe('paste');
      expect(linked.mock.calls).toEqual([[editor, 's2', [png], null, true]]);
    }
  });
});

describe('the clipboard of the system is never read by a call on the map (cadrage R10)', () => {
  it('no module of the map nor of the keyboard manager calls its reading, which would ask the person a permission: the event `paste` alone gives what Ctrl+V pastes', () => {
    const source = join(import.meta.dirname, '../../..');
    const modules = readdirSync(source, { recursive: true, encoding: 'utf8' }).filter((name) => /^(features[\\/]map|shared[\\/]keyboard)[\\/].*\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name));
    const reading = modules.filter((name) => /clipboard\s*\.\s*read(Text)?\s*\(/.test(readFileSync(join(source, name), 'utf8')));
    expect([modules.length > 100, reading]).toEqual([true, []]);
  });
});
