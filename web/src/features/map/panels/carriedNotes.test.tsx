// carriedNotes.test.tsx
// How many workshop notes a deletion takes away, said by each question asked before it (3.6, lot 13, cadrage Q10): a step or a flow that bears notes, a lane with its steps, a detailed step and the maps under it; without a note, nothing is asked more than before.

import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { Schema } from '../../../api/client.ts';
import { showEditor } from '../../../test/editor.tsx';
import { fakeApi } from '../../../test/fakeApi.ts';
import { MAP_ID, replyOf } from '../../../test/maps.ts';
import { flowNoteOf, headerNoteOf, noteOf, notedMap, notesInFrench } from '../../../test/workshopNotes.ts';

const DELETION = `POST /api/maps/${MAP_ID}/delete-selection`;
const node = (canvas: HTMLElement, id: string) => canvas.querySelector(`.react-flow__node[data-id="${id}"]`) as HTMLElement;
const pressDelete = (canvas: HTMLElement, id: string) => {
  fireEvent.click(node(canvas, id));
  fireEvent.keyDown(canvas, { key: 'Delete' });
};
const told = () => screen.queryByTestId('deletion-notes')?.textContent ?? null;
/** The step s2 detailed in the map m2. */
const detailed = (map: Schema<'MapView'>): Schema<'MapView'> => ({ ...map, steps: map.steps.map((step) => (step.id === 's2' ? { ...step, sub_map_id: 'm2', sub_map_empty: false } : step)) });

beforeEach(notesInFrench);

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('a selection deleted', () => {
  it('a step that bears notes, with those of its flows, asks first and says how many; then it is sent once', async () => {
    const map = notedMap([noteOf('n1'), noteOf('n2', { sort_order: 1 }), flowNoteOf('n3', 'f1'), headerNoteOf('h1')]);
    const sent = fakeApi({ [DELETION]: { json: replyOf(notedMap([headerNoteOf('h1')])) } });
    const { canvas } = await showEditor(map);
    pressDelete(canvas, 's2');
    const question = screen.getByTestId('selection-delete');
    expect([told(), within(question).queryByText(/étapes détaillées/), sent.length]).toEqual(['La suppression emporte 3 notes.', null, 0]);
    fireEvent.click(screen.getByTestId('selection-delete-confirm'));
    await waitFor(() => { expect(sent).toHaveLength(1); });
  });

  it('without a note it goes at once, as before', async () => {
    const sent = fakeApi({ [DELETION]: { json: replyOf(notedMap([])) } });
    const { canvas } = await showEditor(notedMap([noteOf('n1'), headerNoteOf('h1')]));
    pressDelete(canvas, 's4');
    await waitFor(() => { expect(sent).toHaveLength(1); });
    expect(screen.queryByTestId('selection-delete')).toBeNull();
  });
});

describe('a lane and a detailed step', () => {
  it('a lane deleted with its steps takes their notes; moving the steps keeps them, and the sentence says it', async () => {
    fakeApi({});
    const map = notedMap([noteOf('n1')]);
    const { editor } = await showEditor(map);
    editor.floating.getState().open({ kind: 'lane-delete', laneId: map.steps.find((step) => step.id === 's2')?.lane_id ?? '' });
    await screen.findByTestId('lane-dialog');
    expect(told()).toBe('Supprimer les étapes emporte 1 note ; les déplacer la garde.');
  });

  it('a detailed step counts the notes of the maps under it, down to the last', async () => {
    fakeApi({});
    const under = detailed(notedMap([noteOf('u1'), headerNoteOf('u2')], { id: 'm2' }));
    const last = notedMap([headerNoteOf('l1')], { id: 'm3' });
    const { canvas, editor } = await showEditor(detailed(notedMap([noteOf('n1')])), { ...under, steps: under.steps.map((step) => (step.id === 's2' ? { ...step, sub_map_id: 'm3' } : step)) }, last);
    pressDelete(canvas, 's2');
    expect(screen.getByTestId('macro-dialog')).toBeInTheDocument();
    // What is known at once, then the whole count.
    expect(told()).toBe('La suppression emporte 1 note. D’autres peuvent être dans les cartes détaillées.');
    await waitFor(() => { expect(told()).toBe('La suppression emporte 4 notes.'); });
    act(() => { editor.floating.getState().close(); });
  });

  it('the deletion of a detail alone names its step as the map shows it, whatever language it was written in', async () => {
    fakeApi({});
    const map = detailed(notedMap([]));
    const written = map.steps.map((step) => (step.id === 's2' ? { ...step, label: 'Check', source_language: 'en', translations: { fr: 'Vérifier' } } : step));
    const { canvas, editor } = await showEditor({ ...map, steps: written }, notedMap([], { id: 'm2' }));
    expect(node(canvas, 's2')).toHaveTextContent('Vérifier');
    act(() => { editor.floating.getState().open({ kind: 'detail-delete', stepId: 's2' }); });
    expect(screen.getByTestId('detail-delete')).toHaveTextContent('La carte détaillée de « Vérifier » et toutes ses étapes seront supprimées.');
    act(() => { editor.floating.getState().close(); });
  });

  it('a map met again under itself is read once: the count ends whatever the host answers', async () => {
    fakeApi({});
    const loop = detailed(notedMap([noteOf('u1')], { id: 'm2' }));
    const { canvas } = await showEditor(detailed(notedMap([])), loop);
    pressDelete(canvas, 's2');
    await waitFor(() => { expect(told()).toBe('La suppression emporte 1 note.'); });
  });

  it('a detailed map that cannot be read is said: its notes would go too', async () => {
    fakeApi({});
    const { canvas, editor } = await showEditor(detailed(notedMap([])));
    vi.spyOn(editor, 'read').mockRejectedValue(new Error('unread'));
    pressDelete(canvas, 's2');
    await waitFor(() => { expect(told()).toBe('Les notes des cartes détaillées, impossibles à compter, partiraient aussi.'); });
  });

  it('the detail alone deleted keeps the notes of its step', async () => {
    fakeApi({});
    const { editor } = await showEditor(detailed(notedMap([noteOf('n1')])), notedMap([noteOf('u1'), headerNoteOf('u2')], { id: 'm2' }));
    editor.floating.getState().open({ kind: 'detail-delete', stepId: 's2' });
    await screen.findByTestId('detail-delete');
    await waitFor(() => { expect(told()).toBe('La suppression emporte 2 notes.'); });
  });
});
