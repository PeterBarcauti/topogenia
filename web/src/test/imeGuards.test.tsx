// imeGuards.test.tsx
// The keys that validate or close what is typed, taken by an input method and then pressed for themselves (decision 152): on the form of a note, the manual translations, the command bar and the search, a key of a composition changes nothing and sends nothing; the same key, on the same surface, then does its work. Without the second half a wrong key would pass for a guard.

import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { EMPTY_SEARCH, searchStore } from '../features/map/search/searchStore.ts';
import { closeSearch } from '../features/map/search/useSearch.ts';
import { ManualTranslationsDialog } from '../features/translations/ManualTranslationsDialog.tsx';
import { i18next } from '../shared/i18n/i18n.ts';
import { KeyboardProvider } from '../shared/keyboard/KeyboardContext.tsx';
import { settleTexts, showEditor } from './editor.tsx';
import { fakeApi } from './fakeApi.ts';
import { MAP_ID, PROJECT_ID, replyOf, sampleMap } from './maps.ts';
import { noteOf, notedMap } from './workshopNotes.ts';

/** A key as the browser gives it when no input method takes it. */
interface Chord {
  readonly key: string;
  readonly code: string;
  readonly ctrlKey?: boolean;
}

const ENTER: Chord = { key: 'Enter', code: 'Enter' };
const ESCAPE: Chord = { key: 'Escape', code: 'Escape' };

/** A surface open with its text typed: the field that hears the key, what the surface shows and sent, and what it is once the key did its work. */
interface Typed {
  readonly field: HTMLElement;
  readonly state: () => unknown;
  readonly after: unknown;
}

/** The two signs of a key the input method takes, on a browser or another (decision 152). */
const TAKEN = [['isComposing', { isComposing: true }], ['keyCode 229', { keyCode: 229 }]] as const;

const valueOf = (testId: string): string | null => screen.queryByTestId<HTMLInputElement | HTMLTextAreaElement>(testId)?.value ?? null;
const type = (testId: string, value: string): HTMLElement => {
  const field = screen.getByTestId(testId);
  fireEvent.change(field, { target: { value } });
  return field;
};

/** Ctrl+Enter writes the note of the map and closes its form. */
async function noteForm(): Promise<Typed> {
  const sent = fakeApi({ [`POST /api/maps/${MAP_ID}/notes`]: { json: replyOf(notedMap([noteOf('n1', { text: '確認' })])) } });
  const { canvas } = await showEditor(notedMap([]));
  fireEvent.keyDown(canvas, { key: 'n', altKey: true });
  return {
    field: type('note-form-text', '確認'),
    state: () => ({ text: valueOf('note-form-text'), sent: sent.map((call) => (call.body as { text: string }).text) }),
    after: { text: null, sent: ['確認'] },
  };
}

/** Escape closes the dialog of the translations typed by hand, whose text is not saved yet. */
function manualTranslations(): Promise<Typed> {
  const closed = vi.fn();
  const saved = vi.fn(() => Promise.resolve(true));
  const named = { name: 'Vérifier la demande', sourceLanguage: 'fr', translations: {}, max: 150 };
  render(<KeyboardProvider><ManualTranslationsDialog named={named} languages={['fr', 'ja']} onSave={saved} onClose={closed} /></KeyboardProvider>);
  return Promise.resolve({
    field: type('manual-translations-ja', '依頼を確認'),
    state: () => ({ text: valueOf('manual-translations-ja'), saved: saved.mock.calls.length, closed: closed.mock.calls.length }),
    after: { text: '依頼を確認', saved: 0, closed: 1 },
  });
}

/** Enter sends the flows typed by the codes of their steps and closes the bar; Escape closes it and sends nothing. */
const commandBar = (after: unknown) => async (): Promise<Typed> => {
  const sent = fakeApi({ [`POST /api/maps/${MAP_ID}/command`]: { json: replyOf(sampleMap(), { ids: ['f9'] }) } });
  const { canvas } = await showEditor(sampleMap());
  fireEvent.keyDown(canvas, { key: 'k', ctrlKey: true });
  return {
    field: type('command-bar-input', 'E1 > E2'),
    state: () => ({ text: valueOf('command-bar-input'), sent: sent.map((call) => call.body) }),
    after,
  };
};

/** Enter goes to the next result; Escape closes the panel. */
const search = (after: unknown) => async (): Promise<Typed> => {
  const hit = { kind: 'step', step_id: 's2', lane_id: null, text: 'Vérifier la demande', language: 'fr', start: 12, length: 7, marks: [{ start: 12, length: 7 }] };
  const map = { map_id: MAP_ID, depth: 1, name: { text: 'Visites', source_language: 'fr', translations: {} }, hits: [hit] };
  fakeApi({ [`POST /api/projects/${PROJECT_ID}/search`]: { json: { total: 1, maps: [map] } } });
  const { canvas, editor } = await showEditor(sampleMap());
  fireEvent.keyDown(canvas, { key: 'f', ctrlKey: true });
  const field = type('search-field', 'demande');
  await vi.waitFor(() => { expect(within(screen.getByTestId('search-panel')).getAllByTestId(/^search-hit-/)).toHaveLength(1); });
  return {
    field,
    state: () => ({ text: valueOf('search-field'), chosen: editor.store.getState().selection.steps }),
    after,
  };
};

const SURFACES: readonly (readonly [string, Chord, () => Promise<Typed>])[] = [
  ['the form of a note, Ctrl+Enter', { ...ENTER, ctrlKey: true }, noteForm],
  ['the manual translations, Escape', ESCAPE, manualTranslations],
  ['the command bar, Enter', ENTER, commandBar({ text: null, sent: [{ text: 'E1 > E2' }] })],
  ['the command bar, Escape', ESCAPE, commandBar({ text: null, sent: [] })],
  ['the search, Enter', ENTER, search({ text: 'demande', chosen: ['s2'] })],
  ['the search, Escape', ESCAPE, search({ text: null, chosen: [] })],
];

const CASES = SURFACES.flatMap(([name, chord, open]) => TAKEN.map(([sign, taken]) => ({ name, chord, open, sign, taken })));

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  act(() => {
    closeSearch();
    searchStore.setState({ ...EMPTY_SEARCH });
  });
  vi.unstubAllGlobals();
});

describe('a key that validates or closes, taken by an input method (decision 152, M-26-1)', () => {
  it.each(CASES)('$name ($sign): nothing moves during the composition; released, then pressed for itself, it acts', async ({ chord, open, taken }) => {
    const { field, state, after } = await open();
    const typed = state();
    expect(typed).not.toEqual(after);

    // A write leaves in a later turn of the page: what was sent is read once the page has settled.
    fireEvent.keyDown(field, { ...chord, ...taken });
    await settleTexts();
    expect(state()).toEqual(typed);

    fireEvent.keyUp(field, chord);
    fireEvent.keyDown(field, chord);
    await vi.waitFor(() => { expect(state()).toEqual(after); });
  });
});
