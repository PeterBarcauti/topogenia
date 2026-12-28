// noteFound.test.tsx
// A workshop note found by the search and asked by a click (3.6, lot 13): on this map, on another one, from the view in BPMN 2.0, the notes hidden or not, the person sees it: the notes shown again, the note marked among the others and brought into view, the keyboard left where it was; a note gone since the search shows nothing by force.

import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import type { Schema } from '../../../api/client.ts';
import { memoryStorage, renderMapScreen, showEditorWith, sourceOf } from '../../../test/editor.tsx';
import { fakeApi } from '../../../test/fakeApi.ts';
import { FLOW_SIZE } from '../../../test/flowDom.ts';
import { crowdedMap } from '../../../test/mapNotes.ts';
import { MAP_ID, PROJECT_ID, sampleMap } from '../../../test/maps.ts';
import { flowNoteOf, headerNoteOf, MAP_RIGHTS, noteOf, notedMap, notesInFrench } from '../../../test/workshopNotes.ts';
import { bpmnView } from '../bpmn/bpmnState.ts';
import { layoutMap } from '../model/mapLayout.ts';
import { placedNotes } from '../model/notes.ts';
import { focusOnArrival, takeArrival } from '../state/arrival.ts';
import { createMapEditor, type MapEditor } from '../state/editor.ts';
import { EMPTY_SEARCH, searchStore } from './searchStore.ts';
import { closeSearch } from './useSearch.ts';

type Hit = Schema<'SearchHitView'>;
type MapView = Schema<'MapView'>;

const OTHER_MAP = '0190a1b2-0000-7000-8000-00000000a002';
const named = (text: string): Schema<'NamedText'> => ({ text, source_language: 'fr', translations: {} });
const hit = (kind: Hit['kind'], extra: Partial<Hit>): Hit => ({
  kind, step_id: null, lane_id: null, text: 'Relance', language: 'fr', start: 0, length: 7, marks: [{ start: 0, length: 7 }], ...extra,
});
/** The rows of the search: the note of the header, the one of the step s2, the one of the flow f1, the step s3; then two notes of another map. */
const ROW = { header: 0, step: 1, flow: 2, plain: 3, otherHeader: 4, otherStep: 5 } as const;
const found: Schema<'ProjectSearchView'> = {
  total: 6,
  maps: [
    { map_id: MAP_ID, depth: 1, name: named('Visites'), hits: [
      hit('note', { note_id: 'h1' }), hit('note', { note_id: 'n1', step_id: 's2' }), hit('note', { note_id: 'n2', flow_id: 'f1' }), hit('step', { step_id: 's3' }),
    ] },
    { map_id: OTHER_MAP, depth: 2, name: named('Détail'), hits: [hit('note', { note_id: 'h1' }), hit('note', { note_id: 'n1', step_id: 's2' })] },
  ],
};
const NOTES = [headerNoteOf('h1'), noteOf('n1'), flowNoteOf('n2', 'f1')];

const scrolled: string[] = [];

beforeEach(async () => {
  await notesInFrench();
  scrolled.length = 0;
  // jsdom lays nothing out and has no such method: what is asked into view is kept.
  Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, writable: true, value(this: Element) { scrolled.push(this.querySelector('[data-note-id]')?.getAttribute('data-note-id') ?? '?'); } });
});

afterEach(() => {
  act(() => {
    closeSearch();
    searchStore.setState({ ...EMPTY_SEARCH });
    bpmnView.setState({ open: false });
  });
  takeArrival(MAP_ID);
  takeArrival(OTHER_MAP);
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const field = () => screen.getByTestId<HTMLInputElement>('search-field');
const rows = () => within(screen.getByTestId('search-panel')).queryAllByTestId(/^search-hit-/);
const press = (row: number) => { fireEvent.click(rows()[row] as HTMLElement); };
/** The notes marked as the one sought, by their identifier. */
const marked = () => screen.queryAllByTestId('note-card').filter((card) => card.getAttribute('aria-current') === 'true').map((card) => card.getAttribute('data-note-id'));
const drawn = () => screen.queryAllByTestId('note-card').length;
const chosen = (editor: MapEditor) => editor.store.getState().selection;
const NOTHING = { steps: [], flows: [] };

async function ask(): Promise<void> {
  fireEvent.keyDown(document.body, { key: 'f', ctrlKey: true });
  fireEvent.change(field(), { target: { value: 'relance' } });
  await vi.waitFor(() => { expect(rows().length).toBeGreaterThan(0); });
}

/** The map shown with its notes, hidden or not, the search answered. */
async function searched(map: MapView = notedMap(NOTES), hidden = false, reply = found) {
  const sent = fakeApi({ [`POST /api/projects/${PROJECT_ID}/search`]: { json: reply } });
  const storage = memoryStorage(hidden ? { 'app.hideNotes': '1' } : {});
  const shown = await showEditorWith({ storage }, map);
  await ask();
  return { ...shown, sent, storage };
}

describe('a note found on the map open', () => {
  it('a note of the whole map is marked and scrolled into sight in the strip, the step chosen before given up', async () => {
    const { editor, opened, sent } = await searched();
    press(ROW.plain);
    expect([marked(), chosen(editor)]).toEqual([[], { steps: ['s3'], flows: [] }]);
    press(ROW.header);
    expect([marked(), scrolled, chosen(editor), opened]).toEqual([['h1'], ['h1'], NOTHING, []]);
    // Scrolled away since and asked again, it comes back; nothing more is asked of the host.
    press(ROW.header);
    expect(scrolled).toEqual(['h1', 'h1']);
    expect(sent).toHaveLength(1);
  });

  it.each([['of the whole map', ROW.header, 'h1', NOTHING], ['of a step', ROW.step, 'n1', { steps: ['s2'], flows: [] }], ['of a flow', ROW.flow, 'n2', { steps: [], flows: ['f1'] }]] as const)(
    'the notes hidden, one %s: they show again, the one sought marked', async (_, row, id, selection) => {
      const { editor, storage } = await searched(notedMap(NOTES), true);
      expect(drawn()).toBe(0);
      press(row);
      expect([editor.preferences.getState().hideNotes, storage.written.get('app.hideNotes'), drawn(), marked(), chosen(editor)]).toEqual([false, '0', 3, [id], selection]);
    });

  it('a reader sees it too: the search gave it, nothing is added to what a reader reads', async () => {
    await searched(notedMap(NOTES, { rights: MAP_RIGHTS.reader }), true);
    press(ROW.step);
    expect([drawn(), marked()]).toEqual([3, ['n1']]);
  });

  it('walked by Enter, the focus stays in the field and one note at a time is marked; the search closed, none is', async () => {
    await searched();
    field().focus();
    const seen: (string | null)[][] = [];
    for (let turn = 0; turn < 4; turn += 1) {
      fireEvent.keyDown(field(), { key: 'Enter' });
      expect(field()).toHaveFocus();
      seen.push(marked());
    }
    expect(seen).toEqual([['h1'], ['n1'], ['n2'], []]);
    fireEvent.keyDown(field(), { key: 'Enter', shiftKey: true });
    expect(marked()).toEqual(['n2']);
    fireEvent.click(screen.getByTestId('search-close'));
    expect(marked()).toEqual([]);
  });

  it('deleted since the search: its step is chosen as before, the notes hidden stay so', async () => {
    const { editor } = await searched(notedMap([headerNoteOf('h2')]), true);
    press(ROW.step);
    press(ROW.header);
    expect([editor.preferences.getState().hideNotes, chosen(editor), drawn()]).toEqual([true, { steps: ['s2'], flows: [] }, 0]);
  });

  it('hung elsewhere since the search: the step chosen is the one that bears it now', async () => {
    const { editor } = await searched(notedMap([noteOf('n1', { step_id: 's4' })]));
    press(ROW.step);
    expect([marked(), chosen(editor)]).toEqual([['n1'], { steps: ['s4'], flows: [] }]);
  });
});

describe('a note found far from the start of a large map', () => {
  // Moved by hand to the left of its step: the step at the centre would leave it out of the window.
  const far = { ...crowdedMap(0), notes: [noteOf('n1', { step_id: 's57', offset_x: -600, offset_y: 0 })] };
  const one: Schema<'ProjectSearchView'> = { total: 1, maps: [{ map_id: MAP_ID, depth: 1, name: named('Visites'), hits: [hit('note', { note_id: 'n1', step_id: 's57' })] }] };
  const transform = () => document.querySelector<HTMLElement>('.react-flow__viewport')?.style.transform ?? '';
  const wait = (milliseconds: number) => act(() => new Promise((resolve) => { setTimeout(resolve, milliseconds); }));

  /** The note whole in the window, once the canvas has moved to it. */
  const inWindow = async () => {
    const box = placedNotes(far, layoutMap(far, 'fr', (text) => text.length * 6))[0]?.box ?? { x: 0, y: 0, width: 0, height: 0 };
    await vi.waitFor(() => {
      const [x = 0, y = 0, zoom = 1] = /translate\((-?[\d.]+)px, ?(-?[\d.]+)px\) scale\(([\d.]+)\)/.exec(transform())?.slice(1).map(Number) ?? [];
      const [left, top] = [box.x * zoom + x, box.y * zoom + y];
      expect([left >= 0, top >= 0, left + box.width * zoom <= FLOW_SIZE.width, top + box.height * zoom <= FLOW_SIZE.height]).toEqual([true, true, true, true]);
    }, { timeout: 5_000 });
  };

  it('comes into the window on the map open', async () => {
    await searched(far, true, one);
    press(0);
    await inWindow();
  });

  it('comes into the window on arrival from another map', async () => {
    fakeApi({});
    focusOnArrival({ mapId: MAP_ID, stepId: 's57', laneId: null, flowId: null, noteId: 'n1' });
    await showEditorWith({}, far);
    await inWindow();
  });

  it('so do the steps, on arrival and on the map open: the canvas goes to the end of its move, never left near its start', async () => {
    fakeApi({});
    const map = crowdedMap(0);
    const { x, width } = layoutMap(map, 'fr', (text) => text.length * 6).steps.find((figure) => figure.step.id === 's57')?.box ?? { x: 0, width: 0 };
    /** Whether the step is whole in the window, once the canvas is still; no `act` round the wait, so that the drawings between two places are those of a browser. */
    const shown = async () => {
      await new Promise((resolve) => { setTimeout(resolve, 600); });
      const [left = 0, , zoom = 1] = /translate\((-?[\d.]+)px, ?(-?[\d.]+)px\) scale\(([\d.]+)\)/.exec(transform())?.slice(1).map(Number) ?? [];
      return left + x * zoom >= 0 && left + (x + width) * zoom <= FLOW_SIZE.width;
    };
    focusOnArrival({ mapId: MAP_ID, stepId: 's57', laneId: null });
    const { editor } = await showEditorWith({}, map);
    const seen = [await shown()];
    for (const step of ['s0', 's57']) {
      editor.canvas.reveal([step]);
      seen.push(await shown());
    }
    expect(seen).toEqual([true, false, true]);
  });

  it('a turn by the view in BPMN 2.0 never brings the canvas back to it: the person has gone elsewhere since', async () => {
    fakeApi({ [`POST /api/projects/${PROJECT_ID}/search`]: { json: one }, [`GET /api/maps/${MAP_ID}/pmap`]: { refused: 500, code: 'ERREUR_INTERNE' } });
    await showEditorWith({}, far);
    const start = transform();
    await ask();
    press(0);
    await inWindow();
    await wait(300);
    fireEvent.click(screen.getByTestId('map-back-to-start'));
    expect(transform()).toBe(start);
    act(() => { bpmnView.setState({ open: true }); });
    await screen.findByTestId('bpmn-view');
    act(() => { bpmnView.setState({ open: false }); });
    await screen.findByTestId('map-canvas');
    await wait(400);
    expect([transform(), marked()]).toEqual([start, ['n1']]);
  });
});

describe('a note found away from the canvas', () => {
  it.each([['of the whole map', ROW.otherHeader, 'h1', NOTHING], ['of a step', ROW.otherStep, 'n1', { steps: ['s2'], flows: [] }]] as const)(
    'on another map, one %s: marked on arrival, the notes hidden shown again', async (_, row, id, selection) => {
      const { opened } = await searched(notedMap(NOTES), true);
      press(row);
      expect(opened).toEqual([`/maps/${OTHER_MAP}`]);
      cleanup();
      const detail = await showEditorWith({ storage: memoryStorage({ 'app.hideNotes': '1' }) }, sampleMap({ id: OTHER_MAP, notes: NOTES }));
      expect([detail.editor.preferences.getState().hideNotes, marked(), chosen(detail.editor)]).toEqual([false, [id], selection]);
    });

  it('from the view in BPMN 2.0: the canvas comes back with the note of the whole map marked', async () => {
    fakeApi({ [`POST /api/projects/${PROJECT_ID}/search`]: { json: found }, [`GET /api/maps/${MAP_ID}/pmap`]: { refused: 500, code: 'ERREUR_INTERNE' } });
    act(() => { bpmnView.setState({ open: true }); });
    const editor = createMapEditor({ source: sourceOf(notedMap(NOTES)), storage: memoryStorage({ 'app.hideNotes': '1' }), navigate: vi.fn() });
    renderMapScreen({ mapId: MAP_ID, editor });
    await screen.findByTestId('bpmn-view');
    await ask();
    press(ROW.header);
    await screen.findByTestId('map-canvas');
    await vi.waitFor(() => { expect(marked()).toEqual(['h1']); });
    expect(editor.preferences.getState().hideNotes).toBe(false);
  });
});
