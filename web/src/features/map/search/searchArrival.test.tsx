// searchArrival.test.tsx
// Where each kind of result of the search leads (M-C2), on the map open and on one that is not: a table the compiler keeps whole, one line or more for every kind the host gives. A step, a lane or a flow is chosen, a result of the map opens it, and a workshop note, were it of the whole map, is seen even when the notes were hidden.

import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { memoryStorage, showEditorWith } from '../../../test/editor.tsx';
import { fakeApi } from '../../../test/fakeApi.ts';
import { MAP_ID, PROJECT_ID, sampleMap } from '../../../test/maps.ts';
import { flowNoteOf, headerNoteOf, noteOf, notesInFrench } from '../../../test/workshopNotes.ts';
import { takeArrival } from '../state/arrival.ts';
import type { MapEditor } from '../state/editor.ts';
import type { Hit, SearchKind, SearchReply } from './searchResults.ts';
import { EMPTY_SEARCH, searchStore } from './searchStore.ts';
import { closeSearch } from './useSearch.ts';

/** A map of the project that is not the one open. */
const CLOSED_MAP = '0190a1b2-0000-7000-8000-00000000a002';

/** A result of a kind: what the host says of it, what is chosen once it is pressed, the place its note is seen in. */
interface SearchCase {
  readonly of: string;
  readonly hit: Partial<Hit>;
  readonly steps?: readonly string[];
  readonly flows?: readonly string[];
  readonly seenIn?: 'note-layer' | 'note-strip';
}

/** Every text of a sheet and everything a step bears leads to that step. */
const ofStep: readonly SearchCase[] = [{ of: 'of a step', hit: { step_id: 's2' }, steps: ['s2'] }];
const ofMap: readonly SearchCase[] = [{ of: 'of the map', hit: {} }];

const CASES = {
  step: ofStep, document: ofStep, tool: ofStep, action: ofStep, purpose: ofStep, procedure: ofStep, free_text: ofStep, actor: ofStep,
  pain_point: [...ofStep, { of: 'raised on no step', hit: {} }],
  lane: [{ of: 'of the map', hit: { lane_id: 'l1' }, steps: ['s1', 's2', 's3'] }],
  flow: [{ of: 'of the map', hit: { flow_id: 'f1' }, flows: ['f1'] }],
  map: ofMap, summary: ofMap, description: ofMap,
  note: [
    { of: 'of a step', hit: { step_id: 's2', note_id: 'n1' }, steps: ['s2'], seenIn: 'note-layer' },
    { of: 'of a flow', hit: { flow_id: 'f1', note_id: 'n2' }, flows: ['f1'], seenIn: 'note-layer' },
    { of: 'of the whole map', hit: { note_id: 'h1' }, seenIn: 'note-strip' },
  ],
} satisfies Record<SearchKind, readonly SearchCase[]>;

const LINES = Object.entries(CASES).flatMap(([kind, cases]: [string, readonly SearchCase[]]) => cases.map((one) => ({ kind: kind as SearchKind, ...one, title: `${kind} ${one.of}` })));

const mapNamed = (id: string) => sampleMap({ id, notes: [headerNoteOf('h1', { map_id: id }), noteOf('n1'), flowNoteOf('n2', 'f1')] });
const HIDDEN = { 'app.hideNotes': '1' };

/** The answer of the host: this one result, on this map. */
const reply = (mapId: string, kind: SearchKind, hit: Partial<Hit>): SearchReply => ({
  total: 1,
  maps: [{
    map_id: mapId, depth: 1, name: { text: 'Visites', source_language: 'fr', translations: {} },
    hits: [{ kind, step_id: null, lane_id: null, text: 'Relance', language: 'fr', start: 0, length: 7, marks: [{ start: 0, length: 7 }], ...hit }],
  }],
});

/** The result asked for by Ctrl+F on the open map, its notes hidden, then pressed: the editor, the pages opened. */
async function pressed(mapId: string, kind: SearchKind, hit: Partial<Hit>) {
  fakeApi({ [`POST /api/projects/${PROJECT_ID}/search`]: { json: reply(mapId, kind, hit) } });
  const { editor, opened, canvas } = await showEditorWith({ storage: memoryStorage(HIDDEN) }, mapNamed(MAP_ID));
  fireEvent.keyDown(canvas, { key: 'f', ctrlKey: true });
  fireEvent.change(await screen.findByTestId('search-field'), { target: { value: 'relance' } });
  fireEvent.click(await within(screen.getByTestId('search-panel')).findByTestId('search-hit-0'));
  return { editor, opened };
}

/** What the person has before them: what is chosen, whether the notes are hidden, the note marked as the one found and the place it is drawn in. */
function before(editor: MapEditor) {
  const current = screen.queryAllByTestId('note-card').filter((card) => card.getAttribute('aria-current') === 'true');
  return {
    chosen: editor.store.getState().selection, hidden: editor.preferences.getState().hideNotes,
    notes: current.map((card) => [card.getAttribute('data-note-id'), card.closest('[data-testid="note-layer"], [data-testid="note-strip"]')?.getAttribute('data-testid')]),
  };
}

/** What a line of the table promises. */
const promised = ({ hit, steps = [], flows = [], seenIn }: SearchCase) =>
  ({ chosen: { steps: [...steps], flows: [...flows] }, hidden: seenIn === undefined, notes: seenIn === undefined ? [] : [[hit.note_id, seenIn]] });

beforeEach(async () => {
  await notesInFrench();
  // jsdom lays nothing out and has no such method.
  Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, writable: true, value: () => undefined });
});

afterEach(() => {
  act(() => {
    closeSearch();
    searchStore.setState({ ...EMPTY_SEARCH });
  });
  takeArrival(CLOSED_MAP);
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  vi.unstubAllGlobals();
});

describe('a result of the search pressed while the notes are hidden', () => {
  it.each(LINES)('$title, on the map open', async (line) => {
    const { editor, opened } = await pressed(MAP_ID, line.kind, line.hit);
    await waitFor(() => { expect(before(editor)).toEqual(promised(line)); });
    expect(opened).toEqual([]);
  });

  it.each(LINES)('$title, on a map that is not open: that map opened, the same seen on it', async (line) => {
    const { opened } = await pressed(CLOSED_MAP, line.kind, line.hit);
    expect(opened).toEqual([`/maps/${CLOSED_MAP}`]);
    cleanup();
    const { editor } = await showEditorWith({ storage: memoryStorage(HIDDEN) }, mapNamed(CLOSED_MAP));
    await waitFor(() => { expect(before(editor)).toEqual(promised(line)); });
  });
});
