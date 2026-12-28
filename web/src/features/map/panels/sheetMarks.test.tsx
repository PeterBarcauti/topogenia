// sheetMarks.test.tsx
// The mark of a sheet whose typing was lost (ADR 144): set when a sheet closed gets the failure of its last send, dropped by a successful send of that sheet or by the closing of a panel that showed the editable form, never by a reading; the six orders of events replayed with the panel mounted from the map and a fake host; the tab a marked step opens on; the gate of a sheet, which waits for the writes, then reads the mark.

import { act, fireEvent, screen } from '@testing-library/react';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { openSheetOf, showEditor } from '../../../test/editor.tsx';
import { callsTo, fakeApi, heldReply, type FakeReply, type FakeRoutes, type SentCall } from '../../../test/fakeApi.ts';
import { PROJECT_ID, sampleMap } from '../../../test/maps.ts';
import { contentOf, documentOf, documentUseOf, inputOf, sheetViewOf } from '../../../test/sheets.ts';
import { bpmnView } from '../bpmn/bpmnState.ts';
import type { MapEditor } from '../state/editor.ts';

const project = { json: { members: [], sharing_group_label: null } };
/** The host does not answer the send: the typing stays in the queue of its sheet. */
const DOWN: FakeReply = { refused: 503, code: 'SERVICE_INDISPONIBLE', message: 'Service indisponible.' };
const savedWith = (notes: string): FakeReply => ({ json: sheetViewOf({ status: 'draft', version: 1, content: contentOf({ free_text: notes }) }) });

/** The map shown in an editor the test holds, every section of a sheet unfolded, the sheets of s2 and s3 answered empty unless told. */
async function showMap(routes: FakeRoutes) {
  const sent = fakeApi({
    'GET /api/steps/s2/sheet': { json: sheetViewOf() }, 'GET /api/steps/s3/sheet': { json: sheetViewOf({ step_id: 's3' }) }, [`GET /api/projects/${PROJECT_ID}`]: project, ...routes,
  });
  const shown = await showEditor(sampleMap());
  shown.editor.store.setState({ sheetsUnfolded: true });
  return { ...shown, sent };
}

/** Opens the sheet of a step from the map, as the user does, and waits for its editable form. */
async function open(canvas: HTMLElement, stepId: string) {
  openSheetOf(canvas, stepId);
  await screen.findByTestId('sheet-body');
}

/** Types notes in the free text of the sheet open. */
function typeNotes(text: string) {
  fireEvent.click(screen.getByTestId('sheet-mode-free'));
  fireEvent.change(screen.getByTestId('sheet-free-text'), { target: { value: text } });
}

const close = () => {
  fireEvent.click(screen.getByTestId('sheet-close'));
};
const marks = (editor: MapEditor) => editor.sheetMarks.getState().steps;
/** The notes and the version of each send of the sheet of a step, in order. */
const sends = (sent: readonly SentCall[], stepId: string) =>
  callsTo(sent, 'PUT', `/api/steps/${stepId}/sheet`).map((call) => [(call.body as { free_text: string | null }).free_text, call.headers.get('If-Match')]);
/** Waits for what the replies set in motion: a mark set or dropped late would be seen. */
const settled = () => act(() => new Promise<void>((resolve) => { setTimeout(resolve, 20); }));
const tabOf = () => (screen.getByTestId('sheet-mode-free').getAttribute('aria-checked') === 'true' ? 'free' : 'form');

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  act(() => { bpmnView.setState({ open: false }); });
  vi.unstubAllGlobals();
});

describe('the sheet reopened while the send of its closing is on its way (ADR 144 point 5, orders A)', () => {
  it('order A: reopened during the send, failed, typed again and saved: no mark', async () => {
    const first = heldReply();
    const { canvas, editor, sent } = await showMap({ 'PUT /api/steps/s2/sheet': [first.reply, savedWith('N1 again')] });
    await open(canvas, 's2');
    typeNotes('N1');
    close();
    await open(canvas, 's2');
    first.give(DOWN);
    await vi.waitFor(() => { expect(marks(editor)).toEqual(['s2']); });
    typeNotes('N1 again');
    // Saved by the reopened sheet after its delay, the panel still open: the version moved, the mark drops.
    await vi.waitFor(() => { expect(marks(editor)).toEqual([]); }, { timeout: 3000 });
    close();
    await settled();
    expect([marks(editor), sends(sent, 's2')]).toEqual([[], [['N1', '"0"'], ['N1 again', '"0"']]]);
  });

  it('order A bis: reopened during the send, failed, closed with nothing unsaved: no mark', async () => {
    const first = heldReply();
    const { canvas, editor } = await showMap({ 'PUT /api/steps/s2/sheet': first.reply });
    await open(canvas, 's2');
    typeNotes('N1');
    close();
    await open(canvas, 's2');
    first.give(DOWN);
    await vi.waitFor(() => { expect(marks(editor)).toEqual(['s2']); });
    // The sheet was under the eyes of the person after the loss.
    close();
    await vi.waitFor(() => { expect(marks(editor)).toEqual([]); });
  });

  it('order A prime: reopened and closed before the send fails: marked', async () => {
    const first = heldReply();
    const { canvas, editor } = await showMap({ 'PUT /api/steps/s2/sheet': first.reply });
    await open(canvas, 's2');
    typeNotes('N1');
    close();
    await open(canvas, 's2');
    close();
    await settled();
    expect(marks(editor)).toEqual([]);
    // Nobody saw the sheet after the loss.
    first.give(DOWN);
    await vi.waitFor(() => { expect(marks(editor)).toEqual(['s2']); });
  });

  it('order A second: the reopened sheet saves first, the send gets 409: marked or not, never applied', async () => {
    const first = heldReply();
    const { canvas, editor, sent } = await showMap({ 'PUT /api/steps/s2/sheet': [first.reply, savedWith('N2')] });
    await open(canvas, 's2');
    typeNotes('N1');
    close();
    await open(canvas, 's2');
    typeNotes('N2');
    close();
    await vi.waitFor(() => { expect(sends(sent, 's2')).toHaveLength(2); });
    await settled();
    first.give({ refused: 409, code: 'CONFLIT_VERSION', message: 'Fiche modifiée entre-temps.' });
    // The conflict reads the sheet again: its third reading.
    await vi.waitFor(() => { expect(callsTo(sent, 'GET', '/api/steps/s2/sheet')).toHaveLength(3); });
    await settled();
    // The typing lost is never sent again over the newer one, and a request aimed at the sheet goes only when unmarked.
    const marked = marks(editor).includes('s2');
    const gate = await act(() => editor.sheetReady('s2'));
    expect([gate, sends(sent, 's2')]).toEqual([marked ? 'lost' : 'ready', [['N1', '"0"'], ['N2', '"0"']]]);
  });
});

describe('a mark kept by a reading, and the marks of two sheets (ADR 144 point 5, orders B and C)', () => {
  it('order B: failed, then opened read only: marked', async () => {
    const { canvas, editor } = await showMap({ 'PUT /api/steps/s2/sheet': DOWN });
    await open(canvas, 's2');
    typeNotes('N1');
    close();
    await vi.waitFor(() => { expect(marks(editor)).toEqual(['s2']); });
    // Beside the view in BPMN 2.0 the sheet is read only: nothing of it can be typed again there.
    act(() => { bpmnView.setState({ open: true }); });
    act(() => { editor.store.setState({ openSheet: 's2' }); });
    await screen.findByTestId('sheet-read');
    close();
    await settled();
    expect(marks(editor)).toEqual(['s2']);
  });

  it('order C: two sheets closed on a failure, the second reopened and closed: the first stays marked', async () => {
    const { canvas, editor } = await showMap({ 'PUT /api/steps/s2/sheet': DOWN, 'PUT /api/steps/s3/sheet': DOWN });
    await open(canvas, 's2');
    typeNotes('N2');
    close();
    await vi.waitFor(() => { expect(marks(editor)).toEqual(['s2']); });
    await open(canvas, 's3');
    typeNotes('N3');
    close();
    await vi.waitFor(() => { expect(marks(editor)).toEqual(['s2', 's3']); });
    await open(canvas, 's3');
    close();
    await vi.waitFor(() => { expect(marks(editor)).toEqual(['s2']); });
  });

  it('a form shown then turned to the BPMN view keeps having been shown', async () => {
    const { canvas, editor } = await showMap({ 'PUT /api/steps/s2/sheet': DOWN });
    await open(canvas, 's2');
    typeNotes('N1');
    close();
    await vi.waitFor(() => { expect(marks(editor)).toEqual(['s2']); });
    await open(canvas, 's2');
    // The same panel, read only beside the view in BPMN 2.0, then closed with nothing to save.
    act(() => { bpmnView.setState({ open: true }); });
    await screen.findByTestId('sheet-read');
    close();
    await vi.waitFor(() => { expect(marks(editor)).toEqual([]); });
  });
});

describe('the tab a step opens on (ADR 144 point 5, B-4-19, R4-01)', () => {
  const invoice = documentOf('o1', { step_id: 's2', name: 'Facture' });
  const producer = { json: sheetViewOf({ outputs: [{ document: invoice, used_by: [documentUseOf('o1', 's3')] }] }) };
  const receiver = { json: sheetViewOf({ step_id: 's3', content: contentOf({ purpose: 'Facturer' }), inputs: [inputOf(invoice, { used: true, use: documentUseOf('o1', 's3') })] }) };

  it('a marked step opens on the free text, unless a pain point is asked', async () => {
    const { canvas, editor, sent } = await showMap({ 'GET /api/steps/s2/sheet': producer, 'GET /api/steps/s3/sheet': receiver, 'PUT /api/steps/s3/sheet': DOWN });
    await open(canvas, 's3');
    expect(tabOf()).toBe('form');
    typeNotes('N3');
    close();
    await vi.waitFor(() => { expect(marks(editor)).toEqual(['s3']); });
    // Reached from the outputs of its producer to note a pain point: the form, where the field is.
    await open(canvas, 's2');
    fireEvent.click(await screen.findByTestId('output-report-o1-s3'));
    await screen.findByLabelText('Irritant sur « Facture »');
    expect([tabOf(), marks(editor)]).toEqual(['form', ['s3']]);
    // Typed there and lost again, then opened from the map: the free text, where the notes are.
    typeNotes('N3 again');
    close();
    await vi.waitFor(() => { expect(sends(sent, 's3')).toHaveLength(2); });
    await settled();
    await open(canvas, 's3');
    expect([tabOf(), marks(editor)]).toEqual(['free', ['s3']]);
  });

  it('an unmarked step opens as in 3.5', async () => {
    const { canvas, editor } = await showMap({
      'GET /api/steps/s2/sheet': { json: sheetViewOf({ content: contentOf({ free_text: 'Tout est ici' }) }) }, 'GET /api/steps/s3/sheet': receiver,
    });
    await open(canvas, 's2');
    expect(tabOf()).toBe('free');
    close();
    await open(canvas, 's3');
    expect([tabOf(), marks(editor)]).toEqual(['form', []]);
  });
});

describe('the gate of a sheet (ADR 144 point 3)', () => {
  it('the gate of a sheet: unsaved when the writes fail, lost when the step is marked once they are sent, ready otherwise', async () => {
    const first = heldReply();
    const { canvas, editor } = await showMap({ 'PUT /api/steps/s2/sheet': first.reply });
    await open(canvas, 's2');
    typeNotes('N1');
    close();
    await open(canvas, 's2');
    close();
    await settled();
    // Asked while the send of s2 is on its way (order A prime): its failure, during the wait, marks s2 before the mark is read.
    const aimed = editor.sheetReady('s2');
    const other = editor.sheetReady('s3');
    first.give(DOWN);
    expect(await act(() => Promise.all([aimed, other]))).toEqual(['lost', 'unsaved']);
    // The queue of the closed sheet is no longer followed: the mark stays, the other sheet is ready.
    expect(await act(() => Promise.all([editor.sheetReady('s2'), editor.sheetReady('s3')]))).toEqual(['lost', 'ready']);
  });
});
