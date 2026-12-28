// noteRights.test.tsx
// What each role does of a workshop note (3.6, lot 13, grid of task 13.26, essay 2): a facilitator everything, a contributor their own notes, nothing of those of another, a reader only reads; the deletion always confirmed and said final for who cannot take it back; the undo of a contributor never moves.

import { act, fireEvent, screen, within } from '@testing-library/react';
import { processLanguage } from '../../../shared/state/processLanguage.ts';
import { showEditor, showEditorWith } from '../../../test/editor.tsx';
import { callsTo, fakeApi, type FakeReply } from '../../../test/fakeApi.ts';
import { MAP_ID, PROJECT_ID, replyOf } from '../../../test/maps.ts';
import { flowNoteOf, headerNoteOf, imageOf, MAP_RIGHTS, NOTE_RIGHTS, noteOf, notedMap, notesInFrench } from '../../../test/workshopNotes.ts';

type Role = keyof typeof MAP_RIGHTS;

const NOTES = `/api/maps/${MAP_ID}/notes`;
const card = (id: string) => document.querySelector<HTMLElement>(`[data-note-id="${id}"]`) as HTMLElement;
const node = (canvas: HTMLElement, id: string) => canvas.querySelector(`.react-flow__node[data-id="${id}"]`) as HTMLElement;
const actionsOf = () => screen.queryAllByTestId(/^note-dialog-/).map((button) => button.dataset.testid?.slice('note-dialog-'.length));
const menuIds = (testId: string) => within(screen.getByTestId(testId)).getAllByRole('menuitem').map((item) => item.textContent);

beforeEach(notesInFrench);

afterEach(() => {
  vi.unstubAllGlobals();
  processLanguage.setState({ chosen: {} });
});

describe('the gestures offered for a note, role by role', () => {
  const EVERYTHING = ['note.edit', 'note.translate', 'note.check', 'note.file', 'note.reanchor', 'note.earlier', 'note.later', 'note.delete'];
  const OWN = ['note.edit', 'note.check', 'note.delete'];
  it.each<[string, Role, keyof typeof NOTE_RIGHTS, string[]]>([
    ['a facilitator: everything', 'facilitator', 'facilitator', EVERYTHING],
    ['a contributor on their own note: its text, its mark, its deletion', 'contributor', 'own', OWN],
    ['a contributor on the note of another: nothing', 'contributor', 'none', []],
    ['a reader: nothing', 'reader', 'none', []],
  ])('%s', async (_, role, rights, ids) => {
    fakeApi({});
    const permissions = NOTE_RIGHTS[rights];
    await showEditorWith({ languages: ['fr', 'en'] }, notedMap([noteOf('n1', { needs_review: true, permissions }), noteOf('n2', { sort_order: 1, permissions })], { rights: MAP_RIGHTS[role] }));
    fireEvent.click(card('n1'));
    // The text is read by everyone, whatever they may do of it.
    expect(screen.getByTestId('note-body')).toHaveTextContent('Remarque n1');
    expect(actionsOf()).toEqual(ids);
    fireEvent.click(screen.getByTestId('note-close'));
    fireEvent.contextMenu(card('n1'));
    expect(screen.queryByTestId('menu-note') !== null).toBe(ids.length > 0);
  });

  it.each<[Role, boolean]>([['facilitator', true], ['contributor', true], ['reader', false]])('« Ajouter une note » for a %s: %s, by the key as by the menus', async (role, offered) => {
    fakeApi({});
    const { canvas } = await showEditor(notedMap([], { rights: MAP_RIGHTS[role] }));
    fireEvent.contextMenu(node(canvas, 's2'));
    expect(within(screen.getByTestId('menu-step')).queryByText('Ajouter une note…') !== null).toBe(offered);
    fireEvent.keyDown(screen.getByTestId('menu-step'), { key: 'Escape' });
    fireEvent.keyDown(canvas, { key: 'n', altKey: true });
    expect(screen.queryByTestId('note-form') !== null).toBe(offered);
  });

  it('a contributor gets the menu of a flow for its note alone; a reader gets none', async () => {
    fakeApi({});
    const flow = (canvas: HTMLElement) => canvas.querySelector('.react-flow__edge[data-id="f1"]') as HTMLElement;
    const { canvas } = await showEditor(notedMap([], { rights: MAP_RIGHTS.contributor }));
    fireEvent.contextMenu(flow(canvas));
    expect(menuIds('menu-flow')).toEqual([expect.stringContaining('Ajouter une note…')]);
    fireEvent.click(within(screen.getByTestId('menu-flow')).getByRole('menuitem', { name: new RegExp('Ajouter une note') }));
    expect(within(screen.getByTestId('note-form')).getByText(/^Flèche VIS-E001/)).toBeInTheDocument();
  });

  it('« Ranger dans la fiche » only for a note of a step that has a sheet: not on a start, a flow nor the map', async () => {
    fakeApi({});
    await showEditor(notedMap([noteOf('n1'), noteOf('n2', { step_id: 's1' }), flowNoteOf('n3', 'f1'), headerNoteOf('n4')]));
    const offered = ['n1', 'n2', 'n3', 'n4'].map((id) => {
      fireEvent.click(card(id));
      const shown = actionsOf().includes('note.file');
      fireEvent.click(screen.getByTestId('note-close'));
      return shown;
    });
    expect(offered).toEqual([true, false, false, false]);
  });

  it('a map shown in another language than its own: a note is read, and translated by its facilitator, never written', async () => {
    fakeApi({});
    await showEditorWith({ languages: ['fr', 'en'] }, notedMap([noteOf('n1', { text: 'À revoir', translations: { en: 'To discuss' } })]));
    act(() => { processLanguage.setState({ chosen: { [PROJECT_ID]: 'en' } }); });
    expect(card('n1')).toHaveTextContent('To discuss');
    fireEvent.click(card('n1'));
    expect(actionsOf()).toEqual(['note.translate']);
  });
});

describe('the keys of a note on a map shown in another language than its own (N-04)', () => {
  it.each<[Role, keyof typeof NOTE_RIGHTS]>([['facilitator', 'facilitator'], ['contributor', 'own']])('open nothing to write for a %s, as its menu', async (role, rights) => {
    const sent = fakeApi({});
    await showEditorWith({ languages: ['fr', 'en'] }, notedMap([noteOf('n1', { text: 'À revoir', translations: { en: 'To discuss' }, permissions: NOTE_RIGHTS[rights] })], { rights: MAP_RIGHTS[role] }));
    act(() => { processLanguage.setState({ chosen: { [PROJECT_ID]: 'en' } }); });
    const opened = ['F2', 'Delete', 'Backspace'].map((key) => {
      act(() => { card('n1').focus(); });
      fireEvent.keyDown(card('n1'), { key });
      const shown = [screen.queryByTestId('note-form') !== null, screen.queryByTestId('note-delete') !== null];
      const close = screen.queryByTestId('note-delete-cancel') ?? screen.queryByTestId('note-form-cancel');
      if (close !== null) fireEvent.click(close);
      return [key, ...shown];
    });
    expect(opened).toEqual([['F2', false, false], ['Delete', false, false], ['Backspace', false, false]]);
    expect(sent).toEqual([]);
    // In its own language the same keys write again.
    act(() => { processLanguage.setState({ chosen: { [PROJECT_ID]: 'fr' } }); });
    act(() => { card('n1').focus(); });
    fireEvent.keyDown(card('n1'), { key: 'F2' });
    expect(screen.getByTestId('note-form-text')).toHaveValue('À revoir');
  });
});

describe('a contributor writes their notes', () => {
  /** The history of the contributor before and after: the host gives no operation for a note of theirs. */
  const quiet = (notes: Parameters<typeof notedMap>[0]): FakeReply => ({ json: replyOf(notedMap(notes, { rights: MAP_RIGHTS.contributor }), { operation_id: null, history: { undo: [], redo: [] } }) });
  const mine = noteOf('n1', { permissions: NOTE_RIGHTS.own });
  const shown = () => showEditor(notedMap([mine], { rights: MAP_RIGHTS.contributor }));

  it('created from the menu of a step with the mouse, changed, deleted: nothing enters what Ctrl+Z takes back', async () => {
    const sent = fakeApi({
      [`POST ${NOTES}`]: quiet([mine, noteOf('n2', { text: 'Ma remarque', sort_order: 1, permissions: NOTE_RIGHTS.own })]),
      'PATCH /api/notes/n1': quiet([{ ...mine, text: 'Reformulée', version: 2 }]), 'DELETE /api/notes/n1': quiet([]),
    });
    const { canvas, editor } = await shown();
    const history = () => editor.store.getState().history;
    const before = history();
    fireEvent.contextMenu(node(canvas, 's3'));
    fireEvent.click(within(screen.getByTestId('menu-step')).getByRole('menuitem', { name: new RegExp('Ajouter une note') }));
    fireEvent.change(screen.getByTestId('note-form-text'), { target: { value: 'Ma remarque' } });
    fireEvent.click(screen.getByTestId('note-form-save'));
    await vi.waitFor(() => { expect(card('n2')).not.toBeNull(); });
    fireEvent.click(card('n1'));
    fireEvent.click(screen.getByTestId('note-dialog-note.edit'));
    fireEvent.change(screen.getByTestId('note-form-text'), { target: { value: 'Reformulée' } });
    fireEvent.click(screen.getByTestId('note-form-save'));
    await vi.waitFor(() => { expect(card('n1')).toHaveTextContent('Reformulée'); });
    act(() => { card('n1').focus(); });
    fireEvent.keyDown(card('n1'), { key: 'Delete' });
    expect(screen.getByTestId('note-delete-effect')).toHaveTextContent('La suppression est définitive.');
    expect(callsTo(sent, 'DELETE', '/api/notes/n1')).toEqual([]);
    fireEvent.click(screen.getByTestId('note-delete-confirm'));
    await vi.waitFor(() => { expect(card('n1')).toBeNull(); });
    expect([before, history()]).toEqual([{ undo: [], redo: [] }, { undo: [], redo: [] }]);
    fireEvent.keyDown(canvas, { key: 'z', ctrlKey: true });
    expect(sent.map((call) => `${call.method} ${call.path}`)).toEqual([`POST ${NOTES}`, 'PATCH /api/notes/n1', 'DELETE /api/notes/n1']);
    expect(sent[0]?.body).toMatchObject({ step_id: 's3', flow_id: null, text: 'Ma remarque' });
    expect(sent.slice(1).map((call) => call.body)).toEqual([{ text: 'Reformulée' }, undefined]);
  });

  it('neither dragged nor pushed: the place of a note is the facilitator’s', async () => {
    const sent = fakeApi({});
    await shown();
    const before = card('n1').style.transform;
    fireEvent.pointerDown(card('n1'), { button: 0, clientX: 400, clientY: 300 });
    fireEvent.pointerMove(card('n1'), { clientX: 460, clientY: 360 });
    fireEvent.pointerUp(card('n1'), { clientX: 460, clientY: 360 });
    act(() => { card('n1').focus(); });
    fireEvent.keyDown(card('n1'), { key: 'ArrowRight' });
    fireEvent.keyUp(card('n1'), { key: 'ArrowRight' });
    expect([card('n1').style.transform, sent]).toEqual([before, []]);
  });

  it.each([[403, 'ACCES_REFUSE'], [404, 'INTROUVABLE']])('refused by a %i, the form says it and keeps the text', async (status, code) => {
    fakeApi({ 'PATCH /api/notes/n1': { refused: status, code, message: 'Refus de l’hôte.' } });
    await shown();
    fireEvent.click(card('n1'));
    fireEvent.click(screen.getByTestId('note-dialog-note.edit'));
    fireEvent.change(screen.getByTestId('note-form-text'), { target: { value: 'Autre' } });
    fireEvent.click(screen.getByTestId('note-form-save'));
    expect(await screen.findByTestId('note-form-refusal')).toHaveTextContent('Refus de l’hôte.');
    expect([screen.getByTestId<HTMLTextAreaElement>('note-form-text').value, screen.getByTestId<HTMLButtonElement>('note-form-save').disabled]).toEqual(['Autre', false]);
  });

  it('sees the marks and the images, lifts and joins none', async () => {
    fakeApi({});
    const map = notedMap([headerNoteOf('h1', { needs_review: true, permissions: NOTE_RIGHTS.none }), flowNoteOf('n2', 'f1', { permissions: NOTE_RIGHTS.none })], { rights: MAP_RIGHTS.contributor, attachments: [imageOf('i1')] });
    const { canvas } = await showEditor({ ...map, steps: map.steps.map((step) => ({ ...step, needs_review: step.id === 's1' })) });
    expect(screen.getByTestId('note-strip-marks')).toHaveTextContent('2 éléments à vérifier');
    expect(screen.queryByTestId('note-strip-check-all')).toBeNull();
    fireEvent.contextMenu(node(canvas, 's1'));
    expect(within(screen.getByTestId('menu-step')).queryByText('Marquer comme vérifié')).toBeNull();
    fireEvent.keyDown(screen.getByTestId('menu-step'), { key: 'Escape' });
    fireEvent.click(screen.getByTestId('note-strip-images'));
    expect([screen.getAllByTestId('attachment').length, screen.queryByTestId('attachment-replace'), screen.queryByTestId('attachment-remove'), screen.queryByTestId('attachments-join-photo')]).toEqual([1, null, null, null]);
  });
});
