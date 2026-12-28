// facilitatorNotes.test.tsx
// The whole life of a workshop note under the hand of a facilitator (3.6, lot 13, grid of task 13.26, essay 1): written from the keyboard, read, changed, moved, hung elsewhere, ranked, filed into the sheet, taken back by Ctrl+Z, deleted, hidden, translated; no colour to choose, no mark to set; no mark lifted on a note hidden.

import { act, fireEvent, screen, within } from '@testing-library/react';
import type { Schema } from '../../../api/client.ts';
import { memoryStorage, openSheetOf, settleTexts, showEditor, showEditorWith } from '../../../test/editor.tsx';
import { callsTo, fakeApi, type FakeReply } from '../../../test/fakeApi.ts';
import { MAP_ID, PROJECT_ID, replyOf } from '../../../test/maps.ts';
import { contentOf, memberOf, OTHER_ID, sheetViewOf } from '../../../test/sheets.ts';
import { flowNoteOf, headerNoteOf, noteOf, notedMap, notesInFrench } from '../../../test/workshopNotes.ts';
import { layoutMap } from '../model/mapLayout.ts';
import { leftToReview } from '../model/reviewMarks.ts';
import { liftAllMarks } from '../state/actions/reviewMarks.ts';
import { runMapCommand } from '../state/EditorContext.tsx';
import { keptInCapture } from '../export/capture.ts';
import type { Point } from '../model/geometry/grid.ts';

type MapView = Schema<'MapView'>;

const NOTES = `/api/maps/${MAP_ID}/notes`;
const done = (map: MapView, overrides = {}): FakeReply => ({ json: replyOf(map, overrides) });
const card = (id: string) => document.querySelector<HTMLElement>(`[data-note-id="${id}"]`) as HTMLElement;
const node = (canvas: HTMLElement, id: string) => canvas.querySelector(`.react-flow__node[data-id="${id}"]`) as HTMLElement;
const typed = (text: string) => { fireEvent.change(screen.getByTestId('note-form-text'), { target: { value: text } }); };
const boxOf = (map: MapView, stepId: string) => {
  const box = layoutMap(map, 'fr', (text) => text.length * 6).steps.find((figure) => figure.step.id === stepId)?.box;
  if (box === undefined) throw new Error(`No step ${stepId}`);
  return box;
};
/** The place of a card in the drawing, read on its transform. */
const placeOf = (element: HTMLElement): Point => {
  const [, x, y] = /translate\((-?[\d.]+)px, ?(-?[\d.]+)px\)/.exec(element.style.transform) ?? [];
  return { x: Number(x), y: Number(y) };
};

/** A card taken by the pointer and carried, not let go. */
const press = (element: HTMLElement, from: Point, to: Point) => {
  fireEvent.pointerDown(element, { button: 0, clientX: from.x, clientY: from.y });
  fireEvent.pointerMove(element, { clientX: to.x, clientY: to.y });
};

beforeEach(notesInFrench);

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('a note written from the keyboard', () => {
  it('Alt+N on the step chosen opens the note of that step; Ctrl+Enter writes it; Alt+N without a choice writes one of the map', async () => {
    const created = notedMap([noteOf('n1', { text: 'À revoir' })]);
    const sent = fakeApi({ [`POST ${NOTES}`]: done(created) });
    const { canvas, editor } = await showEditor(notedMap([]));
    act(() => { editor.store.setState({ selection: { steps: ['s2'], flows: [] } }); });
    fireEvent.keyDown(canvas, { key: 'n', altKey: true });
    expect(within(await screen.findByTestId('note-form')).getByText(/VIS-E002/)).toBeInTheDocument();
    expect(document.activeElement).toBe(screen.getByTestId('note-form-text'));
    typed('À revoir');
    fireEvent.keyDown(screen.getByTestId('note-form-text'), { key: 'Enter', ctrlKey: true });
    await vi.waitFor(() => { expect(screen.queryByTestId('note-form')).toBeNull(); });
    expect(card('n1')).toHaveTextContent('À revoir');
    act(() => { editor.store.setState({ selection: { steps: [], flows: [] } }); });
    fireEvent.keyDown(canvas, { key: 'n', altKey: true });
    typed('Légende');
    fireEvent.click(screen.getByTestId('note-form-save'));
    await vi.waitFor(() => { expect(callsTo(sent, 'POST', NOTES)).toHaveLength(2); });
    expect(sent.map((call) => (call.body as { step_id: string | null }).step_id)).toEqual(['s2', null]);
  });

  it('a composition under way opens nothing, nor does the key typed in a field', async () => {
    fakeApi({});
    const { canvas } = await showEditor(notedMap([]));
    fireEvent.keyDown(canvas, { key: 'n', altKey: true, isComposing: true });
    fireEvent.keyDown(canvas, { key: 'Process', altKey: true, keyCode: 229 });
    const field = document.createElement('input');
    document.body.append(field);
    fireEvent.keyDown(field, { key: 'n', altKey: true });
    field.remove();
    expect(screen.queryByTestId('note-form')).toBeNull();
  });

  // The guard is the one of the keyboard manager (decision 152): the form has none of its own. The write leaves in a later turn
  // of the page, so what was sent is read once the page has settled; and the same key out of a composition writes the note.
  it.each([
    ['a composition open', { key: 'Enter', isComposing: true }],
    ['the code of a key the input method takes', { key: 'Enter', keyCode: 229 }],
  ])('Ctrl+Enter that the input method takes (%s) leaves the form as it is and sends nothing; pressed again after it, it writes', async (_, taken) => {
    const sent = fakeApi({ [`POST ${NOTES}`]: done(notedMap([noteOf('n1', { text: '確認' })])) });
    const { canvas } = await showEditor(notedMap([]));
    fireEvent.keyDown(canvas, { key: 'n', altKey: true });
    typed('確認');
    fireEvent.keyDown(screen.getByTestId('note-form-text'), { code: 'Enter', ctrlKey: true, ...taken });
    await settleTexts();
    expect(sent).toEqual([]);
    expect(screen.getByTestId('note-form-save')).toBeEnabled();
    expect(screen.getByTestId<HTMLTextAreaElement>('note-form-text').value).toBe('確認');
    fireEvent.keyUp(screen.getByTestId('note-form-text'), { key: 'Enter', code: 'Enter', ctrlKey: true });
    fireEvent.keyDown(screen.getByTestId('note-form-text'), { key: 'Enter', code: 'Enter', ctrlKey: true });
    await vi.waitFor(() => { expect(screen.queryByTestId('note-form')).toBeNull(); });
    expect(callsTo(sent, 'POST', NOTES).map((call) => (call.body as { text: string }).text)).toEqual(['確認']);
  });

  it('refused, the form stays with what was typed, says why, and its button works again', async () => {
    const sent = fakeApi({ [`POST ${NOTES}`]: [{ refused: 409, code: 'NOTES_CARTE_LIMITE', message: '500 notes au plus sur une carte.' }, done(notedMap([noteOf('n1')]))] });
    const { canvas } = await showEditor(notedMap([]));
    fireEvent.keyDown(canvas, { key: 'n', altKey: true });
    typed('Une de plus');
    fireEvent.click(screen.getByTestId('note-form-save'));
    expect(await screen.findByRole('alert')).toHaveTextContent('500 notes au plus sur une carte.');
    expect([screen.getByTestId<HTMLTextAreaElement>('note-form-text').value, screen.getByTestId<HTMLButtonElement>('note-form-save').disabled]).toEqual(['Une de plus', false]);
    fireEvent.click(screen.getByTestId('note-form-save'));
    await vi.waitFor(() => { expect(screen.queryByTestId('note-form')).toBeNull(); });
    expect(sent.filter((call) => call.method === 'POST')).toHaveLength(2);
  });
});

describe('a note read and changed where it stands', () => {
  it('its card cuts a long text, its dialog shows it whole; the text follows the direction of its own writing', async () => {
    const long = `${'Très long. '.repeat(60)}FIN`;
    fakeApi({});
    await showEditor(notedMap([noteOf('n1', { text: long })]));
    expect(within(card('n1')).getByText(long.trim(), { exact: false }).closest('[dir]')).toHaveAttribute('dir', 'auto');
    fireEvent.click(card('n1'));
    expect(screen.getByTestId('note-body')).toHaveTextContent('FIN');
    expect(screen.getByTestId('note-body').querySelector('[dir="auto"]')).not.toBeNull();
  });

  it('read next to its card, over a map left clear; a press beside it closes what is read, never what is written', async () => {
    fakeApi({});
    await showEditor(notedMap([noteOf('n1')]));
    vi.spyOn(card('n1'), 'getBoundingClientRect').mockReturnValue(new DOMRect(310, 180, 150, 42));
    fireEvent.click(card('n1'));
    const read = screen.getByTestId('note');
    expect([read.classList.contains('dialog--placed'), read.style.getPropertyValue('--dialog-x'), read.style.getPropertyValue('--dialog-y')]).toEqual([true, '310px', '222px']);
    fireEvent.pointerDown(screen.getByTestId('note-body'));
    expect(screen.getByTestId('note')).toBeInTheDocument();
    fireEvent.pointerDown(screen.getByTestId('note-overlay'));
    expect(screen.queryByTestId('note')).toBeNull();
    act(() => { card('n1').focus(); });
    fireEvent.keyDown(card('n1'), { key: 'F2' });
    fireEvent.pointerDown(screen.getByTestId('note-form-overlay'));
    expect(screen.getByTestId('note-form')).toBeInTheDocument();
  });

  it('changed by someone else meanwhile, the text typed stays and the one saved shows; saved again, it leaves with the new version', async () => {
    const sent = fakeApi({ 'PATCH /api/notes/n1': [{ refused: 409, code: 'CONFLIT_VERSION', message: 'Cette note a changé.' }, done(notedMap([noteOf('n1', { text: 'La mienne', version: 6 })]))] });
    await showEditor(notedMap([noteOf('n1', { text: 'Avant' })]), notedMap([noteOf('n1', { text: 'La leur', version: 5 })]));
    act(() => { card('n1').focus(); });
    fireEvent.keyDown(card('n1'), { key: 'F2' });
    typed('La mienne');
    fireEvent.click(screen.getByTestId('note-form-save'));
    expect(await screen.findByTestId('note-form-refusal')).toHaveTextContent('Cette note a changé.');
    expect([screen.getByTestId('note-form-saved').textContent, screen.getByTestId<HTMLTextAreaElement>('note-form-text').value]).toEqual(['Texte enregistré entre-tempsLa leur', 'La mienne']);
    fireEvent.click(screen.getByTestId('note-form-save'));
    await vi.waitFor(() => { expect(screen.queryByTestId('note-form')).toBeNull(); });
    expect(sent.map((call) => call.headers.get('If-Match'))).toEqual(['"1"', '"5"']);
  });

  it('left as it was, it sends nothing', async () => {
    const sent = fakeApi({});
    await showEditor(notedMap([noteOf('n1')]));
    act(() => { card('n1').focus(); });
    fireEvent.keyDown(card('n1'), { key: 'F2' });
    fireEvent.click(screen.getByTestId('note-form-save'));
    await vi.waitFor(() => { expect(screen.queryByTestId('note-form')).toBeNull(); });
    expect(sent).toEqual([]);
  });

  it('translated from its menu, a refusal stays in the dialog', async () => {
    const path = `/api/projects/${PROJECT_ID}/translations/note/n1`;
    const sent = fakeApi({ [`PUT ${path}`]: [{ refused: 400, code: 'TEXTE_HTML_INTERDIT', message: 'Pas de balise.' }, { json: {} }] });
    await showEditorWith({ languages: ['fr', 'en'] }, notedMap([noteOf('n1', { translations: { en: 'Old' }, stale: ['en'] })]));
    fireEvent.contextMenu(card('n1'));
    fireEvent.click(within(screen.getByTestId('menu-note')).getByRole('menuitem', { name: 'Traduire…' }));
    fireEvent.change(await screen.findByLabelText('Traduction (English)'), { target: { value: 'To check' } });
    fireEvent.click(screen.getByTestId('manual-translations-save'));
    expect(await screen.findByTestId('manual-translations-refusal')).toHaveTextContent('Pas de balise.');
    fireEvent.click(screen.getByTestId('manual-translations-save'));
    await vi.waitFor(() => { expect(screen.queryByTestId('manual-translations')).toBeNull(); });
    expect(sent.map((call) => call.body)).toEqual(Array(2).fill({ field: 'text', translations: { en: 'To check' } }));
  });
});

describe('a note moved', () => {
  const map = notedMap([noteOf('n1', { offset_x: 100, offset_y: 60 })]);

  it('dragged, it sends its new offset once; pressed without a move, it opens; Escape gives the gesture up', async () => {
    const sent = fakeApi({ 'PATCH /api/notes/n1': done(map) });
    await showEditor(map);
    press(card('n1'), { x: 400, y: 300 }, { x: 420, y: 330 });
    expect(card('n1')).toHaveClass('is-held');
    act(() => { card('n1').focus(); });
    fireEvent.keyDown(card('n1'), { key: 'Escape' });
    fireEvent.pointerUp(card('n1'), { clientX: 420, clientY: 330 });
    expect(sent).toEqual([]);
    press(card('n1'), { x: 400, y: 300 }, { x: 420, y: 330 });
    fireEvent.pointerUp(card('n1'), { clientX: 420, clientY: 330 });
    fireEvent.click(card('n1'), { detail: 1 });
    expect(screen.queryByTestId('note')).toBeNull();
    await vi.waitFor(() => { expect(sent.map((call) => call.body)).toEqual([{ offset_x: 120, offset_y: 90 }]); });
    fireEvent.pointerDown(card('n1'), { button: 0, clientX: 400, clientY: 300 });
    fireEvent.pointerUp(card('n1'), { clientX: 401, clientY: 300 });
    fireEvent.click(card('n1'), { detail: 1 });
    fireEvent.click(screen.getByTestId('note-close'));
    // Dragged again without the click of the browser, then Enter: the click of a key (`detail` 0) is never taken for the end of the drag.
    press(card('n1'), { x: 400, y: 300 }, { x: 420, y: 330 });
    fireEvent.pointerUp(card('n1'), { clientX: 420, clientY: 330 });
    fireEvent.click(card('n1'), { detail: 0 });
    expect(screen.getByTestId('note')).toBeInTheDocument();
  });

  it('dropped on another step it hangs there, above the canvas on the whole map, the target shown meanwhile', async () => {
    const sent = fakeApi({ 'PATCH /api/notes/n1': done(map) });
    await showEditor(map);
    // The pointer holds the corner of the card, then the corner of the step, both read through the view of the canvas.
    const view = placeOf(document.querySelector<HTMLElement>('.react-flow__viewport') as HTMLElement);
    const [from, to] = [placeOf(card('n1')), boxOf(map, 's3')].map((point) => ({ x: point.x + view.x, y: point.y + view.y })) as [Point, Point];
    press(card('n1'), from, { x: to.x + 5, y: to.y + 5 });
    expect(screen.getByTestId('note-target')).toBeInTheDocument();
    fireEvent.pointerUp(card('n1'), { clientX: to.x + 5, clientY: to.y + 5 });
    await vi.waitFor(() => { expect(card('n1')).not.toHaveClass('is-held'); });
    press(card('n1'), from, { x: 200, y: -10 });
    expect(screen.getByTestId('note-map-target')).toHaveClass('is-aimed');
    fireEvent.pointerUp(card('n1'), { clientX: 200, clientY: -10 });
    await vi.waitFor(() => { expect(sent.map((call) => call.body)).toEqual([{ step_id: 's3' }, { map_id: MAP_ID }]); });
  });

  it('by the arrows, pushed while they are held and written once they are released; the steps chosen before are left alone', async () => {
    const sent = fakeApi({ 'PATCH /api/notes/n1': done(map) });
    const { editor } = await showEditor(map);
    act(() => { editor.store.setState({ selection: { steps: ['s1'], flows: [] } }); });
    act(() => { card('n1').focus(); });
    expect(editor.store.getState().selection.steps).toEqual([]);
    fireEvent.keyDown(card('n1'), { key: 'ArrowRight' });
    fireEvent.keyDown(card('n1'), { key: 'ArrowRight' });
    fireEvent.keyDown(card('n1'), { key: 'ArrowDown', shiftKey: true });
    expect(sent).toEqual([]);
    fireEvent.keyUp(card('n1'), { key: 'ArrowDown' });
    await vi.waitFor(() => { expect(sent.map((call) => [call.path, call.body])).toEqual([['/api/notes/n1', { offset_x: 120, offset_y: 100 }]]); });
  });

  it('hung elsewhere and ranked from its menu, without a mouse', async () => {
    const two = notedMap([headerNoteOf('h1', { sort_order: 0 }), headerNoteOf('h2', { sort_order: 1 })]);
    const sent = fakeApi({ 'PATCH /api/notes/h1': done(two), 'PUT /api/notes/h1/rank': done(two) });
    await showEditor(two);
    const strip = screen.getByTestId('note-strip');
    expect(within(strip).getAllByTestId('note-card').map((item) => item.dataset.noteId)).toEqual(['h1', 'h2']);
    fireEvent.contextMenu(card('h1'));
    const menu = screen.getByTestId('menu-note');
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Reculer dans l’ordre' }));
    await vi.waitFor(() => { expect(sent.map((call) => call.body)).toEqual([{ position: 1 }]); });
    fireEvent.contextMenu(card('h1'));
    fireEvent.click(within(screen.getByTestId('menu-note')).getByRole('menuitem', { name: 'Rattacher à…' }));
    fireEvent.change(screen.getByTestId('note-reanchor-to'), { target: { value: 'flow:f1' } });
    fireEvent.click(screen.getByTestId('note-reanchor-confirm'));
    await vi.waitFor(() => { expect(callsTo(sent, 'PATCH', '/api/notes/h1').map((call) => call.body)).toEqual([{ flow_id: 'f1' }]); });
  });
});

describe('a note moved, the gesture interrupted', () => {
  it('taken away by the browser, which has already given the pointer back, the gesture ends: the note returns to its place, nothing is sent', async () => {
    const sent = fakeApi({});
    await showEditor(notedMap([noteOf('n1', { offset_x: 100, offset_y: 60 })]));
    const before = card('n1').style.transform;
    // As a browser answers once the capture is gone: nothing is held, and giving it back is an error.
    vi.spyOn(card('n1'), 'hasPointerCapture').mockReturnValue(false);
    vi.spyOn(card('n1'), 'releasePointerCapture').mockImplementation(() => { throw new DOMException('No active pointer with the given id is found.', 'NotFoundError'); });
    press(card('n1'), { x: 400, y: 300 }, { x: 460, y: 360 });
    expect(card('n1')).toHaveClass('is-held');
    fireEvent.pointerCancel(card('n1'));
    await settleTexts();
    expect([card('n1').classList.contains('is-held'), card('n1').style.transform, sent]).toEqual([false, before, []]);
  });
});

describe('a note filed into the sheet, deleted, taken back', () => {
  it('« Ranger dans la fiche » reads the sheet open again, and one Ctrl+Z gives the note and the sheet back', async () => {
    const [before, after] = [notedMap([noteOf('n1', { text: 'À ranger' })]), notedMap([])];
    const sheet = (text: string | null) => ({ json: sheetViewOf({ content: contentOf({ free_text: text }) }) });
    const sent = fakeApi({
      'GET /api/steps/s2/sheet': [sheet(null), sheet('À ranger'), sheet(null)], [`GET /api/projects/${PROJECT_ID}`]: { json: { members: [memberOf(OTHER_ID, 'Alex Martin')], sharing_group_label: null } },
      'POST /api/notes/n1/file-into-sheet': done(after, { code: 'ranger_note', history: { undo: [{ operation_id: 'o1', kind: 'ranger_note' }], redo: [] } }),
      [`POST /api/maps/${MAP_ID}/undo`]: done(before, { code: 'ranger_note' }),
    });
    const { canvas } = await showEditor(before);
    openSheetOf(canvas, 's2');
    // The free text, whichever way of writing the sheet drawn again shows first.
    const read = () => {
      if (screen.queryByTestId('sheet-free-text') === null) fireEvent.click(screen.getByTestId('sheet-mode-free'));
      return screen.getByTestId<HTMLTextAreaElement>('sheet-free-text').value;
    };
    await vi.waitFor(() => { expect(read()).toBe(''); });
    fireEvent.click(card('n1'));
    fireEvent.click(screen.getByTestId('note-dialog-note.file'));
    await vi.waitFor(() => { expect(read()).toBe('À ranger'); });
    expect([callsTo(sent, 'POST', '/api/notes/n1/file-into-sheet')[0]?.body, card('n1')]).toEqual([undefined, null]);
    fireEvent.keyDown(canvas, { key: 'z', ctrlKey: true });
    await vi.waitFor(() => { expect(read()).toBe(''); });
    expect(card('n1')).toHaveTextContent('À ranger');
  });

  it('deleted from the keyboard once confirmed, Ctrl+Z said to bring it back; a refusal stays in the question', async () => {
    const sent = fakeApi({ 'DELETE /api/notes/n1': [{ refused: 404, code: 'INTROUVABLE', message: 'Note introuvable.' }, done(notedMap([]))] });
    await showEditor(notedMap([noteOf('n1')]));
    act(() => { card('n1').focus(); });
    fireEvent.keyDown(card('n1'), { key: 'Delete' });
    expect(screen.getByTestId('note-delete-effect')).toHaveTextContent('Annulation possible avec Ctrl+Z.');
    expect(sent).toEqual([]);
    fireEvent.click(screen.getByTestId('note-delete-confirm'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Note introuvable.');
    fireEvent.click(screen.getByTestId('note-delete-confirm'));
    await vi.waitFor(() => { expect(card('n1')).toBeNull(); });
  });
});

describe('a note whose object the map does not draw', () => {
  it('stands in the strip of the map, read and hung elsewhere from there: counted, it is never out of sight', async () => {
    const map = notedMap([noteOf('n1', { step_id: 'elsewhere', text: 'Sans étape' }), flowNoteOf('n2', 'elsewhere', { text: 'Sans flèche', sort_order: 1 }), headerNoteOf('h1', { sort_order: 2 })]);
    const sent = fakeApi({ 'PATCH /api/notes/n1': done(notedMap([noteOf('n1', { step_id: 's3', text: 'Sans étape' })])) });
    await showEditor(map);
    expect(screen.getByTestId('ribbon-notes')).toHaveAccessibleName('Notes (3)');
    expect(within(screen.getByTestId('note-strip')).getAllByTestId('note-card').map((item) => item.dataset.noteId)).toEqual(['n1', 'n2', 'h1']);
    fireEvent.click(card('n1'));
    expect(screen.getByTestId('note-body')).toHaveTextContent('Sans étape');
    fireEvent.click(screen.getByTestId('note-dialog-note.reanchor'));
    fireEvent.change(screen.getByTestId('note-reanchor-to'), { target: { value: 'step:s3' } });
    fireEvent.click(screen.getByTestId('note-reanchor-confirm'));
    await vi.waitFor(() => { expect(within(screen.getByTestId('note-layer')).getByTestId('note-card').dataset.noteId).toBe('n1'); });
    expect(sent.map((call) => call.body)).toEqual([{ step_id: 's3' }]);
  });
});

describe('the notes hidden', () => {
  it('« Notes (N) » of the ribbon hides them on this browser, the strip says how many and shows them again; the marks stay', async () => {
    fakeApi({});
    const storage = memoryStorage();
    const map = notedMap([noteOf('n1'), flowNoteOf('n2', 'f1'), headerNoteOf('h1')]);
    const { editor } = await showEditorWith({ storage }, { ...map, steps: map.steps.map((step) => ({ ...step, needs_review: step.id === 's1' })) });
    const button = screen.getByTestId('ribbon-notes');
    expect([button.getAttribute('aria-label'), button.getAttribute('aria-pressed'), screen.getAllByTestId('note-card').length]).toEqual(['Notes (3)', 'true', 3]);
    fireEvent.click(button);
    expect([button.getAttribute('aria-pressed'), screen.queryAllByTestId('note-card').length, editor.preferences.getState().hideNotes, storage.written.get('app.hideNotes')]).toEqual(['false', 0, true, '1']);
    expect(screen.getByTestId('review-s1')).toBeInTheDocument();
    expect(screen.getByTestId('note-strip-show')).toHaveTextContent('3 notes masquées : afficher');
    fireEvent.click(screen.getByTestId('note-strip-show'));
    expect(screen.getAllByTestId('note-card')).toHaveLength(3);
  });

  it('an image of the map draws the notes itself: the layer of the screen is left out of the capture, twice over', async () => {
    fakeApi({});
    const { editor } = await showEditor(notedMap([noteOf('n1')]));
    expect(keptInCapture(screen.getByTestId('note-layer'))).toBe(false);
    act(() => { editor.store.setState({ exporting: { format: 'png', caption: null } }); });
    expect([screen.queryByTestId('note-layer'), card('n1')]).toEqual([null, null]);
    act(() => { editor.store.setState({ exporting: null }); });
    expect(card('n1')).not.toBeNull();
  });
});

describe('the marks « to check »', () => {
  it('are shown on their objects and counted, lifted one by one or all at once, and nowhere set', async () => {
    const start = notedMap([noteOf('n1', { needs_review: true })]);
    const map = {
      ...start, lanes: start.lanes.map((lane) => ({ ...lane, needs_review: lane.id === 'l1' })), steps: start.steps.map((step) => ({ ...step, needs_review: step.id === 's1' })),
      flows: start.flows.map((flow) => ({ ...flow, needs_review: flow.id === 'f1' })),
    };
    const sent = fakeApi({ 'DELETE /api/steps/s1/review-mark': done(map), [`DELETE /api/maps/${MAP_ID}/review-marks`]: done(start) });
    const { canvas } = await showEditor(map);
    expect(screen.getByTestId('note-strip-marks')).toHaveTextContent('4 éléments à vérifier');
    for (const id of ['review-l1', 'review-s1', 'review-f1', 'note-review']) expect(screen.getByTestId(id)).toHaveAccessibleName('À vérifier');
    fireEvent.contextMenu(node(canvas, 's1'));
    fireEvent.click(within(screen.getByTestId('menu-step')).getByRole('menuitem', { name: 'Marquer comme vérifié' }));
    await vi.waitFor(() => { expect(sent).toHaveLength(1); });
    // A step without the mark: nothing to lift, nothing to set.
    fireEvent.contextMenu(node(canvas, 's2'));
    expect(within(screen.getByTestId('menu-step')).queryByText(/vérifi/)).toBeNull();
    fireEvent.click(screen.getByTestId('note-strip-check-all'));
    await vi.waitFor(() => { expect(sent.map((call) => call.path)).toEqual(['/api/steps/s1/review-mark', `/api/maps/${MAP_ID}/review-marks`]); });
  });
});

describe('the marks « to check » while the notes are hidden', () => {
  const ALL = `/api/maps/${MAP_ID}/review-marks`;
  const strip = () => ({ marks: screen.queryByTestId('note-strip-marks')?.textContent ?? null, lift: screen.queryByTestId('note-strip-check-all') !== null });
  /** The step s1 and the lane l1 marked or not, with the notes given. */
  const markedMap = (notes: MapView['notes'], object: boolean, overrides: Partial<MapView> = {}) => {
    const map = notedMap(notes ?? [], overrides);
    return { ...map, lanes: map.lanes.map((lane) => ({ ...lane, needs_review: object && lane.id === 'l1' })), steps: map.steps.map((step) => ({ ...step, needs_review: object && step.id === 's1' })) };
  };
  const show = (map: MapView, hidden = true) => showEditorWith({ storage: memoryStorage(hidden ? { 'app.hideNotes': '1' } : {}) }, map);
  const THREE = [noteOf('n1', { needs_review: true }), flowNoteOf('n2', 'f1', { needs_review: true }), headerNoteOf('h1', { needs_review: true })];

  it('three notes alone bear one: the strip counts none, as the box of an export, and offers no lift of what is not seen', async () => {
    const map = markedMap(THREE, false);
    fakeApi({});
    await show(map);
    expect(strip()).toEqual({ marks: null, lift: false });
    expect(leftToReview(map, false)).toBe(0);
    // Shown again by the strip, they count and can be lifted: they are seen.
    fireEvent.click(screen.getByTestId('note-strip-show'));
    expect([strip(), leftToReview(map, true)]).toEqual([{ marks: '3 éléments à vérifier', lift: true }, 3]);
  });

  it('a lane and a step bear one too: only those are counted, and lifted from their own menu while a hidden note keeps one', async () => {
    const map = markedMap(THREE, true);
    const sent = fakeApi({ [`DELETE ${ALL}`]: done(map) });
    const { editor } = await show(map);
    expect([strip(), leftToReview(map, false)]).toEqual([{ marks: '2 éléments à vérifier', lift: false }, 2]);
    // Asked all the same, nothing leaves: the host would lift the marks of the notes nobody sees.
    await act(() => liftAllMarks(editor));
    expect(sent).toEqual([]);
  });

  it('no hidden note bears one: everything lifted at once, in one operation, as when the notes show', async () => {
    const map = markedMap([noteOf('n1')], true);
    const sent = fakeApi({ [`DELETE ${ALL}`]: done(markedMap([noteOf('n1')], false)) });
    await show(map);
    expect(strip()).toEqual({ marks: '2 éléments à vérifier', lift: true });
    fireEvent.click(screen.getByTestId('note-strip-check-all'));
    await vi.waitFor(() => { expect(strip()).toEqual({ marks: null, lift: false }); });
    expect(sent.map((call) => `${call.method} ${call.path}`)).toEqual([`DELETE ${ALL}`]);
  });

  it('the box of an export says what the strip says: nothing left to check while they are hidden, all of them once it shows them', async () => {
    fakeApi({});
    const { editor } = await show(markedMap(THREE, false));
    expect([screen.getByTestId('note-strip-show').textContent, strip()]).toEqual(['3 notes masquées : afficher', { marks: null, lift: false }]);
    act(() => { runMapCommand(editor, 'file.png'); });
    const box = within(screen.getByTestId('export-image'));
    expect(box.getByTestId('export-hide-notes')).toBeChecked();
    expect(box.queryByTestId('export-to-review')).toBeNull();
    fireEvent.click(box.getByTestId('export-hide-notes'));
    expect(box.getByTestId('export-to-review')).toHaveTextContent('3 éléments restent à vérifier');
  });

  it('a step checked from its menu while two notes marked are hidden: shown again, both still bear their mark and are counted', async () => {
    const two = [noteOf('n1', { needs_review: true }), headerNoteOf('h1', { needs_review: true })];
    const marked = notedMap(two);
    const sent = fakeApi({ 'DELETE /api/steps/s1/review-mark': done(marked), [`DELETE ${ALL}`]: done(notedMap([noteOf('n1'), headerNoteOf('h1')])) });
    const { canvas } = await show({ ...marked, steps: marked.steps.map((step) => ({ ...step, needs_review: step.id === 's1' })) });
    expect(strip()).toEqual({ marks: '1 élément à vérifier', lift: false });

    fireEvent.contextMenu(node(canvas, 's1'));
    fireEvent.click(within(screen.getByTestId('menu-step')).getByRole('menuitem', { name: 'Marquer comme vérifié' }));
    await vi.waitFor(() => { expect(strip()).toEqual({ marks: null, lift: false }); });
    expect(sent.map((call) => `${call.method} ${call.path}`)).toEqual(['DELETE /api/steps/s1/review-mark']);

    fireEvent.click(screen.getByTestId('ribbon-notes'));
    for (const id of ['n1', 'h1']) expect(within(card(id)).getByTestId('note-review')).toHaveAccessibleName('À vérifier');
    expect(strip()).toEqual({ marks: '2 éléments à vérifier', lift: true });
  });
});

describe('what the page never offers', () => {
  it('no colour of a note to choose, in its form, its dialog nor its menu', async () => {
    fakeApi({});
    const { canvas } = await showEditor(notedMap([noteOf('n1')]));
    const none = () => { expect([document.querySelectorAll('input[type="color"], .menu-swatches, [data-testid^="menu-swatch"]').length, screen.queryByText(/couleur/i)]).toEqual([0, null]); };
    fireEvent.click(card('n1'));
    none();
    fireEvent.click(screen.getByTestId('note-dialog-note.edit'));
    none();
    fireEvent.click(screen.getByTestId('note-form-cancel'));
    fireEvent.contextMenu(card('n1'));
    none();
    fireEvent.keyDown(screen.getByTestId('menu-note'), { key: 'Escape' });
    fireEvent.keyDown(canvas, { key: 'n', altKey: true });
    none();
  });
});
