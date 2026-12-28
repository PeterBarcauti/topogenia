// emptyDetail.test.tsx
// A detailed map that holds no step yet but the notes or the images of a workshop (3.6, lot 13, finding N-03): opened by who cannot detail the step, read there and never written, and never deleted without a question.

import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { Schema } from '../../../api/client.ts';
import { processLanguage } from '../../../shared/state/processLanguage.ts';
import { showEditor, showEditorWith } from '../../../test/editor.tsx';
import { callsTo, fakeApi } from '../../../test/fakeApi.ts';
import { PROJECT_ID, replyOf } from '../../../test/maps.ts';
import { headerNoteOf, imageOf, MAP_RIGHTS, NOTE_RIGHTS, notedMap, notesInFrench } from '../../../test/workshopNotes.ts';

type MapView = Schema<'MapView'>;
type Role = keyof typeof MAP_RIGHTS;

const node = (canvas: HTMLElement, id: string) => canvas.querySelector(`.react-flow__node[data-id="${id}"]`) as HTMLElement;
/** The step s2 detailed in the map « sub », which holds no step. */
const parentOf = (role: Role = 'facilitator'): MapView => {
  const map = notedMap([], { rights: MAP_RIGHTS[role] });
  return { ...map, steps: map.steps.map((step) => (step.id === 's2' ? { ...step, sub_map_id: 'sub', sub_map_empty: true } : step)) };
};
/** The detailed map itself: no step, and what is given. */
const emptyMap = (overrides: Partial<MapView> = {}): MapView => notedMap([], { id: 'sub', parent_step_id: 's2', steps: [], flows: [], version: 7, ...overrides });
const menuOf = (canvas: HTMLElement) => {
  fireEvent.contextMenu(node(canvas, 's2'));
  return within(screen.getByTestId('menu-step'));
};
const inEnglish = () => { act(() => { processLanguage.setState({ chosen: { [PROJECT_ID]: 'en' } }); }); };

beforeEach(notesInFrench);

afterEach(() => {
  vi.unstubAllGlobals();
  processLanguage.setState({ chosen: {} });
});

describe('a detailed map without a step is opened by who cannot detail the step', () => {
  it.each<[Role]>([['reader'], ['contributor']])('a %s, by the menu and by a double click', async (role) => {
    fakeApi({});
    const { canvas, opened } = await showEditor(parentOf(role));
    fireEvent.click(menuOf(canvas).getByText('Ouvrir sa carte détaillée'));
    fireEvent.doubleClick(node(canvas, 's2'));
    expect(opened).toEqual(['/maps/sub', '/maps/sub']);
  });

  it('a facilitator who edits keeps « Détailler cette étape », which opens it, and the double click that names the step', async () => {
    fakeApi({});
    const { canvas, editor, opened } = await showEditor(parentOf());
    const menu = menuOf(canvas);
    expect([menu.queryByText('Ouvrir sa carte détaillée'), menu.queryByText('Détailler cette étape') !== null]).toEqual([null, true]);
    fireEvent.keyDown(screen.getByTestId('menu-step'), { key: 'Escape' });
    fireEvent.doubleClick(node(canvas, 's2'));
    expect([opened, editor.store.getState().editing]).toEqual([[], 's2']);
  });

  it('a facilitator who reads the map in another language opens it by the menu; the double click still translates the label', async () => {
    fakeApi({});
    const { canvas, editor, opened } = await showEditorWith({ languages: ['fr', 'en'] }, parentOf());
    inEnglish();
    fireEvent.click(menuOf(canvas).getByText('Ouvrir sa carte détaillée'));
    expect(opened).toEqual(['/maps/sub']);
    fireEvent.doubleClick(node(canvas, 's2'));
    expect([opened, editor.store.getState().editing]).toEqual([['/maps/sub'], 's2']);
  });

  it('a reader sees there its note and its image, and changes neither: the rights stay those of the map', async () => {
    const sent = fakeApi({});
    const note = headerNoteOf('h1', { map_id: 'sub', text: 'Relire avec le magasin', permissions: NOTE_RIGHTS.none });
    const { canvas } = await showEditor(emptyMap({ rights: MAP_RIGHTS.reader, notes: [note], attachments: [imageOf('mur', { map_id: 'sub' })] }));
    const card = document.querySelector<HTMLElement>('[data-note-id="h1"]') as HTMLElement;
    fireEvent.click(card);
    expect(screen.getByTestId('note-body')).toHaveTextContent('Relire avec le magasin');
    expect(screen.queryAllByTestId(/^note-dialog-/)).toEqual([]);
    fireEvent.click(screen.getByTestId('note-close'));
    act(() => { card.focus(); });
    for (const key of ['F2', 'Delete', 'Backspace']) fireEvent.keyDown(card, { key });
    fireEvent.keyDown(canvas, { key: 'n', altKey: true });
    expect([screen.queryByTestId('note-form'), screen.queryByTestId('note-delete')]).toEqual([null, null]);
    fireEvent.click(screen.getByTestId('note-strip-images'));
    expect(screen.getByTestId('attachment')).toHaveTextContent('mur.png');
    expect(['attachment-replace', 'attachment-remove', 'attachments-join-photo', 'attachments-join-diagram'].map((id) => screen.queryByTestId(id))).toEqual([null, null, null, null]);
    expect(sent.filter((call) => call.method !== 'GET')).toEqual([]);
  });
});

describe('« Supprimer le détail » on a detailed map without a step', () => {
  const HOST = { 'GET /api/maps/sub': { json: { map: emptyMap(), history: { undo: [], redo: [] } } }, 'DELETE /api/maps/sub': { json: replyOf(notedMap([])) } };
  const deletions = (sent: ReturnType<typeof fakeApi>) => callsTo(sent, 'DELETE', '/api/maps/sub');
  const remove = (canvas: HTMLElement) => { fireEvent.click(menuOf(canvas).getByText('Supprimer le détail')); };

  it.each<[string, Partial<MapView>]>([
    ['a note', { notes: [headerNoteOf('h1', { map_id: 'sub' })] }],
    ['an image', { attachments: [imageOf('mur', { map_id: 'sub' })] }],
  ])('that holds %s asks first, then goes once confirmed', async (_, held) => {
    const sent = fakeApi(HOST);
    const { canvas } = await showEditor(parentOf(), emptyMap(held));
    remove(canvas);
    expect(await screen.findByTestId('detail-delete')).toBeInTheDocument();
    expect(deletions(sent)).toEqual([]);
    fireEvent.click(screen.getByTestId('detail-delete-confirm'));
    await waitFor(() => { expect(deletions(sent).map((call) => call.headers.get('If-Match'))).toEqual(['"7"']); });
  });

  it('that cannot be read asks first: nothing goes unsaid', async () => {
    const sent = fakeApi(HOST);
    const { canvas, editor } = await showEditor(parentOf());
    vi.spyOn(editor, 'read').mockRejectedValue(new Error('unread'));
    remove(canvas);
    expect(await screen.findByTestId('detail-delete')).toBeInTheDocument();
    expect(deletions(sent)).toEqual([]);
  });

  it('that holds nothing goes at once, as before (B-2.4-18)', async () => {
    const sent = fakeApi(HOST);
    const { canvas } = await showEditor(parentOf(), emptyMap());
    remove(canvas);
    await waitFor(() => { expect(deletions(sent)).toHaveLength(1); });
    expect(screen.queryByTestId('detail-delete')).toBeNull();
  });
});
