// associateImage.test.tsx
// The gestures that link an image to a step, on the screen of a map (3.7, lot A, decision D4): the menu of a step and the choice of a file, the step named by its code or its number, Ctrl+V of a capture, a file dropped on a step or on a cell, the button of a cell, Alt+I; the menu of a thumbnail (another step, one step more, a document, the link taken away, the image removed and its « Annuler »); every refusal said; nothing of it for who may not change the map.

import { act, createEvent, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { fileOf, png } from '../../../test/capturePhotos.ts';
import { captureDownloads } from '../../../test/downloads.ts';
import { memoryStorage, openSheetOf, renderMapScreen, sourceOf } from '../../../test/editor.tsx';
import { callsTo, fakeApi, type FakeRoutes } from '../../../test/fakeApi.ts';
import { MAP_ID, PROJECT_ID, replyOf, sampleMap, stepOf } from '../../../test/maps.ts';
import { documentOf, sheetViewOf } from '../../../test/sheets.ts';
import { imageOf, MAP_RIGHTS, notesInFrench } from '../../../test/workshopNotes.ts';
import type { ToastAction, ToastKind } from '../../../shared/ui/toasts.ts';
import { LANE_HEADER_WIDTH } from '../model/geometry/constants.ts';
import { createMapEditor } from '../state/editor.ts';
import { askImage, associateImageToStep, imageAsk } from './associateImage.ts';
import { documentReading } from './reading.ts';
import { columnsOf } from './stripModel.ts';
import { stripPlace } from './stripPlace.ts';

const JOIN = `/api/maps/${MAP_ID}/attachments`;
const UNDO = `/api/maps/${MAP_ID}/undo`;
const linked = (id: string, link: { step_id?: string | null; document_id?: string | null } = {}, name = `${id}.png`) => ({ ...imageOf(id, { name }), has_thumbnail: true, ...link });
const DOCUMENTS = [{ document_id: 'd1', name: 'Bon de commande', direction: 'output' as const }, { document_id: 'd2', name: 'Devis', direction: 'input' as const }];
/** The sample map, its step VIS-E002 producing a document and a second task under it in the same column. */
const mapWith = (images: ReturnType<typeof linked>[], overrides: Parameters<typeof sampleMap>[0] = {}) => {
  const sample = sampleMap();
  return sampleMap({ steps: sample.steps.map((step) => (step.id === 's2' ? { ...step, markers: { documents: DOCUMENTS, pain_points: [] } } : step)), attachments: images, ...overrides });
};
const STEPS = [0, 1, 2, 3].map((column) => ({ code: `VIS-E00${String(column + 1)}`, box: { x: 30 + column * 220, y: 30, width: 170, height: 64 } }));
const tell = (steps = STEPS) => {
  act(() => { stripPlace.setState({ place: { mapId: MAP_ID, columns: columnsOf(steps), view: { x: LANE_HEADER_WIDTH, y: 0, zoom: 1 }, width: 1200, head: LANE_HEADER_WIDTH, move: null } }); });
};
const photo = (name = 'Bon de commande.png') => fileOf(name, png(1200, 800), 'image/png');
const carrying = (...files: File[]) => ({ dataTransfer: { types: ['Files'], files, dropEffect: 'none' } });

/** The browser of the test decodes any image and writes it small, as the canvas jsdom has not would. */
function browserDraws(): void {
  class Picture {
    readonly width = 1200;
    readonly height = 800;
    close(): void {
      // Nothing to free in the tests.
    }
  }
  vi.stubGlobal('ImageBitmap', Picture);
  vi.stubGlobal('createImageBitmap', () => Promise.resolve(new Picture()));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({ fillRect: () => undefined, drawImage: () => undefined, measureText: (text: string) => ({ width: text.length * 6 }) }) as unknown as null);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((give, type = 'image/png') => { give(new Blob(['small'], { type })); });
}

interface Notice { readonly text: string; readonly kind: ToastKind | undefined; readonly action: ToastAction | undefined }
let urls: ReturnType<typeof captureDownloads>;
let opened: string[];

/** The map shown in an editor whose notices keep their action; the next readings give the maps given after it. */
async function show(routes: FakeRoutes, map: ReturnType<typeof sampleMap>, stored: Record<string, string> = {}, ...next: ReturnType<typeof sampleMap>[]) {
  const sent = fakeApi({ 'GET /api/attachments/a1/thumbnail': { blob: new Blob(['small'], { type: 'image/webp' }) }, 'PUT /api/attachments/n1/thumbnail': { json: replyOf(null, { id: 'n1', ids: ['n1'] }) }, ...routes });
  const notices: Notice[] = [];
  const storage = memoryStorage(stored);
  const editor = createMapEditor({ source: sourceOf(map, ...next), storage, notify: (text, kind, action) => { notices.push({ text, kind, action }); }, navigate: () => undefined });
  const { container } = renderMapScreen({ mapId: MAP_ID, editor });
  const canvas = await within(container).findByTestId('map-canvas');
  tell();
  const node = (stepId: string) => canvas.querySelector<HTMLElement>(`.react-flow__node[data-id="${stepId}"]`) as HTMLElement;
  return { editor, canvas, sent, notices, storage, node };
}
const said = (notices: readonly Notice[]) => notices.map((notice) => [notice.text, notice.kind, notice.action?.label]);
const joins = (sent: ReturnType<typeof fakeApi>) => callsTo(sent, 'POST', JOIN).map((call) => [call.query.get('kind'), call.query.get('step_id'), call.query.get('document_id'), decodeURIComponent(call.headers.get('X-File-Name') ?? '')]);
const chooseFile = (...files: File[]) => { fireEvent.change(screen.getByTestId('link-file'), { target: { files } }); };
const menuLines = () => within(screen.getByTestId('menu-image')).getAllByRole('menuitem').map((line) => line.textContent);
const thumb = () => screen.getByTestId('document-thumb');
const lineOf = (menu: string, name: string) => within(screen.getByTestId(menu)).getByRole('menuitem', { name });
const nameStep = (typed: string) => {
  fireEvent.change(screen.getByTestId('link-step-input'), { target: { value: typed } });
  return screen.getByTestId('link-step-hint').textContent;
};

beforeEach(async () => {
  await notesInFrench();
  urls = captureDownloads();
  opened = [];
  vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function click(this: HTMLInputElement) { opened.push(this.dataset.testid ?? ''); });
  browserDraws();
  documentReading.getState().read(null);
  askImage(null);
});

afterEach(() => {
  document.querySelector('input[data-testid="link-file"]')?.remove();
  urls.restore();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const after = (map: ReturnType<typeof sampleMap>, id: string | null = 'n1') => ({ json: replyOf(map, { id, history: { undo: [{ id: 'op1', kind: 'joindre_image' }], redo: [] } as never }) });

describe('the right click on a step', () => {
  it('« Associer une image… » opens the choice of a file; the image leaves for that step as a document, cleaned, its thumbnail after it; said with « Annuler », which undoes', async () => {
    const before = mapWith([]);
    const done = mapWith([linked('n1', { step_id: 's2' }, 'Bon de commande.png')]);
    const { sent, notices, node } = await show({ [`POST ${JOIN}`]: after(done), [`POST ${UNDO}`]: { json: replyOf(before, { code: 'joindre_image' }) } }, before);
    fireEvent.contextMenu(node('s2'), { clientX: 400, clientY: 100 });
    fireEvent.click(lineOf('menu-step', 'Associer une image…'));
    expect(opened).toEqual(['link-file']);
    chooseFile(photo());
    await waitFor(() => { expect(joins(sent)).toEqual([['document', 's2', null, 'Bon de commande.png']]); });
    // The bytes sent are those the browser wrote again, not the file chosen: nothing of the device leaves with them.
    expect((callsTo(sent, 'POST', JOIN)[0]?.body as Blob).size).toBe(5);
    await waitFor(() => { expect(callsTo(sent, 'PUT', '/api/attachments/n1/thumbnail')).toHaveLength(1); });
    await waitFor(() => { expect(said(notices)).toEqual([['Image associée à VIS-E002.', 'success', 'Annuler']]); });
    expect(thumb()).toHaveAccessibleName('Bon de commande.png, étape VIS-E002 Vérifier la demande');
    act(() => { notices[0]?.action?.run(); });
    await waitFor(() => { expect(callsTo(sent, 'POST', UNDO)).toHaveLength(1); });
  });

  it('the host gives the image joined without thumbnail yet: the page sends the one it makes from the bytes it holds, and never asks the host for a thumbnail that is not there', async () => {
    // An image of its own: the thumbnails of a visit are tried once each, and the visit is the file of these tests.
    const before = mapWith([]);
    const done = mapWith([{ ...linked('n7', { step_id: 's2' }, 'Bon de commande.png'), has_thumbnail: false }]);
    const { sent, node } = await show({
      [`POST ${JOIN}`]: after(done, 'n7'), 'PUT /api/attachments/n7/thumbnail': { json: replyOf(null, { id: 'n7', ids: ['n7'] }) },
      'GET /api/attachments/n7/thumbnail': { blob: new Blob(['small'], { type: 'image/webp' }) }, 'GET /api/attachments/n7/content': { blob: new Blob(['whole'], { type: 'image/png' }) },
    }, before);
    fireEvent.contextMenu(node('s2'), { clientX: 400, clientY: 100 });
    fireEvent.click(lineOf('menu-step', 'Associer une image…'));
    chooseFile(photo());
    await waitFor(() => { expect(callsTo(sent, 'GET', '/api/attachments/n7/thumbnail')).toHaveLength(1); });
    // The thumbnail is written from the bytes sent, then read once: the strip that catches up the images without one found this one taken care of.
    const exchanges = sent.filter((call) => call.path === '/api/attachments/n7/thumbnail').map((call) => call.method);
    expect(exchanges).toEqual(['PUT', 'GET']);
    // The other half: the whole image, which the route above would serve, is never read to be drawn while its thumbnail is on its way.
    expect(callsTo(sent, 'GET', '/api/attachments/n7/content')).toEqual([]);
  });

  it('a step without sheet has the line greyed; the strip hidden is shown again by an image linked', async () => {
    const { sent, storage, node, editor } = await show({ [`POST ${JOIN}`]: after(mapWith([linked('n1', { step_id: 's2' })])) }, mapWith([]), { 'app.showDocuments': '0' });
    expect(screen.queryByTestId('document-strip')).toBeNull();
    fireEvent.contextMenu(node('s1'), { clientX: 200, clientY: 100 });
    expect(lineOf('menu-step', 'Associer une image…')).toHaveAttribute('aria-disabled', 'true');
    act(() => { editor.floating.getState().close(); });
    act(() => { associateImageToStep(editor, { stepId: 's2' }); });
    chooseFile(photo());
    await waitFor(() => { expect(joins(sent)).toHaveLength(1); });
    await waitFor(() => { expect(storage.written.get('app.showDocuments')).toBe('1'); });
    expect(await screen.findByTestId('document-strip')).toBeInTheDocument();
  });
});

describe('the choice of a file, opened in the gesture itself', () => {
  it('the box opens while the click is still being handled, not after it; given up, it leaves nothing waiting, and the next gesture opens it again', async () => {
    const { sent } = await show({ [`POST ${JOIN}`]: after(mapWith([linked('n1', { step_id: 's2' })])) }, mapWith([]));
    // A browser opens the box of the files only for a click made while the gesture of the person is handled.
    let inGesture = false;
    const during: boolean[] = [];
    const begin = () => { inGesture = true; };
    const end = () => { inGesture = false; };
    window.addEventListener('click', begin, true);
    window.addEventListener('click', end);
    vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => { during.push(inGesture); });
    const add = () => within(screen.getAllByTestId('document-cell')[1] as HTMLElement).getByTestId('document-add');
    fireEvent.click(add());
    window.removeEventListener('click', begin, true);
    window.removeEventListener('click', end);
    expect(during).toEqual([true]);
    const chooser = screen.getByTestId<HTMLInputElement>('link-file');
    expect([chooser.type, chooser.accept, chooser.multiple]).toEqual(['file', 'image/jpeg,image/png,image/webp', true]);
    // The box given up: its field leaves, no gesture stays under way, nothing is sent.
    fireEvent(chooser, new Event('cancel'));
    expect([screen.queryByTestId('link-file'), imageAsk.getState().ask, joins(sent)]).toEqual([null, null, []]);
    // A browser that does not tell the box was given up: the next gesture leaves one field only, its own.
    fireEvent.click(add());
    fireEvent.click(add());
    expect(screen.getAllByTestId('link-file')).toHaveLength(1);
    chooseFile(photo('Devis.png'));
    await waitFor(() => { expect(joins(sent)).toEqual([['document', 's2', null, 'Devis.png']]); });
    expect(screen.queryByTestId('link-file')).toBeNull();
  });

  it('for a document of the sheet of the step, the image is joined as the picture of that document', async () => {
    const { sent, editor } = await show({ [`POST ${JOIN}`]: after(mapWith([linked('n1', { step_id: 's2', document_id: 'd1' })])) }, mapWith([]));
    act(() => { associateImageToStep(editor, { stepId: 's2', documentId: 'd1' }); });
    chooseFile(photo());
    await waitFor(() => { expect(joins(sent)).toEqual([['document', 's2', 'd1', 'Bon de commande.png']]); });
  });
});

describe('the same gesture from the sheet of a step and from the reading window', () => {
  const WHOLE = { blob: new Blob(['whole'], { type: 'image/png' }) };
  const order = documentOf('d1', { step_id: 's2', name: 'Bon de commande' });
  const sheetRoutes = { 'GET /api/steps/s2/sheet': { json: sheetViewOf({ outputs: [{ document: order, used_by: [] }] }) }, [`GET /api/projects/${PROJECT_ID}`]: { json: { members: [], sharing_group_label: null } } };
  const first = linked('a1', { step_id: 's2' }, 'Bon.png');
  /** A map the host never gives here: read, it would say the page read the map again. */
  const readAgain = mapWith([], { structure_version: 99 });

  it('« Ajouter une image » of a document of the sheet opens the choice of a file in the click itself; the image chosen is joined with its step and its document, and the sheet, the strip and the reading window show it without the map read again', async () => {
    const done = mapWith([first, linked('n1', { step_id: 's2', document_id: 'd1' }, 'Scan.png')]);
    const { sent, editor, canvas, notices } = await show({ [`POST ${JOIN}`]: after(done), ...sheetRoutes, 'GET /api/attachments/a1/content': WHOLE, 'GET /api/attachments/n1/content': WHOLE }, mapWith([first]), {}, readAgain);
    act(() => { editor.store.setState({ sheetsUnfolded: true }); });
    openSheetOf(canvas, 's2');
    const line = await screen.findByTestId('output-d1');
    fireEvent.click(thumb());
    expect(documentReading.getState().reading).toEqual({ mapId: MAP_ID, imageId: 'a1', stepId: 's2' });
    let inGesture = false;
    const during: boolean[] = [];
    vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => { during.push(inGesture); });
    inGesture = true;
    fireEvent.click(within(line).getByRole('button', { name: 'Ajouter une image à « Bon de commande »' }));
    inGesture = false;
    expect(during).toEqual([true]);
    chooseFile(photo('Scan.png'));
    await waitFor(() => { expect(joins(sent)).toEqual([['document', 's2', 'd1', 'Scan.png']]); });
    await waitFor(() => { expect(said(notices)).toEqual([['Image associée à VIS-E002.', 'success', 'Annuler']]); });
    // The sheet under its document, the strip under its step, the window open on that step: each shows the new image.
    expect(within(screen.getByTestId('output-d1')).getAllByTestId('sheet-image').map((image) => image.dataset.image)).toEqual(['n1']);
    expect(screen.getAllByTestId('document-thumb').map((image) => image.dataset.image)).toEqual(['a1', 'n1']);
    expect(documentReading.getState().reading).toEqual({ mapId: MAP_ID, imageId: 'n1', stepId: 's2' });
    expect(within(screen.getByTestId('reading-window')).getByTestId('reading-title').textContent).toBe('VIS-E002 Scan.png Vérifier la demande');
    expect(editor.store.getState().map?.structure_version).not.toBe(99);
  });

  it('the reading window on a step without document offers « Associer une image… », live for who may change the map: the file is chosen in the click, and the window then shows the image joined, as the strip does', async () => {
    const done = mapWith([first, linked('n1', { step_id: 's3' }, 'Grille.png')]);
    const { sent, node, editor } = await show({ [`POST ${JOIN}`]: after(done), 'GET /api/attachments/a1/content': WHOLE, 'GET /api/attachments/n1/content': WHOLE }, mapWith([first]), {}, readAgain);
    fireEvent.click(thumb());
    fireEvent.click(node('s3'));
    const reader = screen.getByTestId('reading-window');
    expect(within(reader).getByTestId('reading-empty')).toBeInTheDocument();
    const add = within(reader).getByRole<HTMLButtonElement>('button', { name: 'Associer une image…' });
    expect(add.disabled).toBe(false);
    fireEvent.click(add);
    expect(opened).toEqual(['link-file']);
    chooseFile(photo('Grille.png'));
    await waitFor(() => { expect(joins(sent)).toEqual([['document', 's3', null, 'Grille.png']]); });
    await waitFor(() => { expect(within(reader).getByTestId('reading-title').textContent).toBe('VIS-E003 Grille.png Conforme ?'); });
    expect(documentReading.getState().reading).toEqual({ mapId: MAP_ID, imageId: 'n1', stepId: 's3' });
    expect(screen.getAllByTestId('document-thumb').map((image) => image.dataset.image)).toEqual(['a1', 'n1']);
    expect(editor.store.getState().map?.structure_version).not.toBe(99);
  });

  it('the window open on another step keeps its document when an image is joined elsewhere', async () => {
    const done = mapWith([first, linked('n1', { step_id: 's3' }, 'Grille.png')]);
    const { sent, editor } = await show({ [`POST ${JOIN}`]: after(done), 'GET /api/attachments/a1/content': WHOLE }, mapWith([first]));
    fireEvent.click(thumb());
    act(() => { associateImageToStep(editor, { stepId: 's3' }); });
    chooseFile(photo('Grille.png'));
    await waitFor(() => { expect(joins(sent)).toHaveLength(1); });
    await waitFor(() => { expect(screen.getAllByTestId('document-thumb')).toHaveLength(2); });
    expect(documentReading.getState().reading).toEqual({ mapId: MAP_ID, imageId: 'a1', stepId: 's2' });
  });
});

describe('the step named by its code or its number', () => {
  it('Alt+I with no step chosen asks the step: its number says it under the field, Enter opens the choice of a file for it; with one step chosen, the file at once', async () => {
    const { sent, canvas, editor } = await show({ [`POST ${JOIN}`]: after(mapWith([linked('n1', { step_id: 's3' })])) }, mapWith([]));
    fireEvent.keyDown(canvas, { key: 'i', altKey: true });
    const field = screen.getByRole('dialog', { name: 'Associer une image' });
    expect(within(field).getByTestId('link-step-input')).toHaveFocus();
    expect([nameStep('9'), screen.getByTestId('link-step-confirm')]).toEqual(['Aucune étape à ce code.', expect.objectContaining({ disabled: true })]);
    expect(nameStep('1')).toBe('Cette étape ne peut pas porter d’image.');
    expect(nameStep('3')).toBe('VIS-E003 Conforme ?');
    fireEvent.submit(field);
    expect([opened, screen.queryByTestId('link-step')]).toEqual([['link-file'], null]);
    chooseFile(photo('Écran.png'));
    await waitFor(() => { expect(joins(sent)).toEqual([['document', 's3', null, 'Écran.png']]); });
    act(() => { editor.store.setState({ selection: { steps: ['s2'], flows: [] } }); });
    fireEvent.keyDown(canvas, { key: 'i', altKey: true });
    expect([opened, screen.queryByTestId('link-step'), imageAsk.getState().ask]).toEqual([['link-file', 'link-file'], null, null]);
  });

  it('Escape gives the field up, nothing asked', async () => {
    const { canvas, sent } = await show({}, mapWith([]));
    fireEvent.keyDown(canvas, { key: 'i', altKey: true });
    fireEvent.keyDown(screen.getByTestId('link-step-input'), { key: 'Escape' });
    expect([screen.queryByTestId('link-step'), opened, sent.filter((call) => call.method !== 'GET')]).toEqual([null, [], []]);
  });
});

describe('Ctrl+V of a capture on the step chosen', () => {
  it('the image of the clipboard is linked to the one step chosen, under the name of a capture; nothing is pasted in the page', async () => {
    const { sent, canvas, editor } = await show({ [`POST ${JOIN}`]: after(mapWith([linked('n1', { step_id: 's2' })])) }, mapWith([]));
    act(() => { editor.store.setState({ selection: { steps: ['s2'], flows: [] } }); });
    const capture = fileOf('image.png', png(1200, 800), 'image/png');
    const left = fireEvent.paste(canvas, { clipboardData: { types: ['Files'], files: [capture], getData: () => '' } });
    await waitFor(() => { expect(joins(sent)).toEqual([['document', 's2', null, 'Capture d’écran.png']]); });
    expect(left).toBe(false);
  });
});

describe('a file dropped', () => {
  it('held over a step it marks it; dropped, its images are linked to that step, in their order; dropped beside any step, the step is asked', async () => {
    const done = mapWith([linked('n1', { step_id: 's2' })]);
    const { sent, notices, node, canvas } = await show({ [`POST ${JOIN}`]: [after(done), after(done, 'n2')], 'PUT /api/attachments/n2/thumbnail': { json: replyOf(null, { id: 'n2', ids: ['n2'] }) } }, mapWith([]));
    const over = fireEvent.dragOver(node('s2'), carrying(photo()));
    expect([over, node('s2').hasAttribute('data-image-drop')]).toEqual([false, true]);
    fireEvent.drop(node('s2'), carrying(photo('Devis.png'), photo('Facture.png')));
    expect(node('s2').hasAttribute('data-image-drop')).toBe(false);
    await waitFor(() => { expect(joins(sent).map((join) => [join[1], join[3]])).toEqual([['s2', 'Devis.png'], ['s2', 'Facture.png']]); });
    // Two writes: « Annuler » would take one back only, it is not offered.
    await waitFor(() => { expect(said(notices)).toEqual([['2 images associées à VIS-E002.', 'success', undefined]]); });
    fireEvent.drop(canvas.querySelector('.react-flow__pane') as HTMLElement, carrying(photo('Reçu.png')));
    expect(screen.getByRole('dialog', { name: 'Associer l’image déposée' })).toBeInTheDocument();
    nameStep('vis-e003');
    fireEvent.click(screen.getByTestId('link-step-confirm'));
    await waitFor(() => { expect(joins(sent)[2]).toEqual(['document', 's3', null, 'Reçu.png']); });
  });

  it('on a cell of the strip it goes to the step of the column; the button « + » of the cell is the same gesture without dragging', async () => {
    const { sent } = await show({ [`POST ${JOIN}`]: after(mapWith([linked('n1', { step_id: 's2' })])) }, mapWith([]));
    const cells = screen.getAllByTestId('document-cell');
    // A start and an end take no image: their cells offer nothing.
    expect(cells.map((cell) => within(cell).queryByTestId('document-add')?.getAttribute('aria-label') ?? null)).toEqual([null, 'Associer une image à VIS-E002', 'Associer une image à VIS-E003', null]);
    fireEvent.drop(cells[1] as HTMLElement, carrying(photo('Devis.png')));
    await waitFor(() => { expect(joins(sent)).toEqual([['document', 's2', null, 'Devis.png']]); });
    fireEvent.click(within(screen.getAllByTestId('document-cell')[2] as HTMLElement).getByTestId('document-add'));
    expect([opened, imageAsk.getState().ask]).toEqual([['link-file'], null]);
    chooseFile(photo('Écran.png'));
    await waitFor(() => { expect(joins(sent)[1]).toEqual(['document', 's3', null, 'Écran.png']); });
  });

  it('a column of several steps asks which one, for its button as for a drop', async () => {
    const sample = mapWith([]);
    const two = mapWith([], { steps: [...sample.steps, stepOf('s5', 'l2', 1, { code: 'VIS-E005', label: 'Classer' })] });
    const { sent } = await show({ [`POST ${JOIN}`]: after(two) }, two);
    tell([...STEPS, { code: 'VIS-E005', box: { x: 250, y: 150, width: 170, height: 64 } }]);
    const cell = screen.getAllByTestId('document-cell')[1] as HTMLElement;
    fireEvent.click(within(cell).getByRole('button', { name: 'Associer une image à une étape de la colonne' }));
    expect(nameStep('5')).toBe('VIS-E005 Classer');
    fireEvent.submit(screen.getByTestId('link-step'));
    expect(opened).toEqual(['link-file']);
    fireEvent.drop(cell, carrying(photo('Devis.png')));
    nameStep('2');
    fireEvent.submit(screen.getByTestId('link-step'));
    await waitFor(() => { expect(joins(sent)).toEqual([['document', 's2', null, 'Devis.png']]); });
  });
});

describe('the menu of a thumbnail', () => {
  const one = mapWith([linked('a1', { step_id: 's2' }, 'Bon.png')]);

  it('another step: the link is written with the version of the image, its document left; one step more: a second image on the same bytes', async () => {
    const { sent, notices } = await show({ 'PUT /api/attachments/a1/link': after(mapWith([linked('a1', { step_id: 's3' }, 'Bon.png')]), 'a1'), 'POST /api/attachments/a1/also': after(one, 'n1') }, one);
    fireEvent.contextMenu(thumb(), { clientX: 500, clientY: 600 });
    expect(screen.getByRole('menu', { name: 'Image « Bon.png »' })).toBeInTheDocument();
    expect(menuLines()).toEqual(['Ouvrir', 'Changer d’étape…', 'Aussi à une autre étape…', 'Lier au document « Bon de commande »', 'Détacher de l’étape', 'Retirer l’image']);
    fireEvent.click(lineOf('menu-image', 'Changer d’étape…'));
    expect(screen.getByRole('dialog', { name: 'Changer d’étape' })).toBeInTheDocument();
    nameStep('3');
    fireEvent.submit(screen.getByTestId('link-step'));
    await waitFor(() => { expect(callsTo(sent, 'PUT', '/api/attachments/a1/link').map((call) => [call.headers.get('If-Match'), call.body])).toEqual([['"1"', { step_id: 's3', document_id: null }]]); });
    await waitFor(() => { expect(said(notices)).toEqual([['Image placée sous VIS-E003.', 'success', 'Annuler']]); });
    fireEvent.contextMenu(thumb(), { clientX: 500, clientY: 600 });
    fireEvent.click(lineOf('menu-image', 'Aussi à une autre étape…'));
    nameStep('VIS-E002');
    fireEvent.submit(screen.getByTestId('link-step'));
    await waitFor(() => { expect(callsTo(sent, 'POST', '/api/attachments/a1/also').map((call) => call.body)).toEqual([{ step_id: 's2', document_id: null }]); });
    await waitFor(() => { expect(said(notices)[1]).toEqual(['Image associée aussi à VIS-E002.', 'success', 'Annuler']); });
  });

  it('a document of the sheet of its step is linked, then unlinked, the step kept; the menu key opens the menu on the thumbnail', async () => {
    const withDocument = mapWith([linked('a1', { step_id: 's2', document_id: 'd1' }, 'Bon.png')]);
    const { sent, notices } = await show({ 'PUT /api/attachments/a1/link': [after(withDocument, 'a1'), after(one, 'a1')] }, one);
    // The menu key sends a context menu without a point.
    fireEvent.contextMenu(thumb());
    fireEvent.click(lineOf('menu-image', 'Lier au document « Bon de commande »'));
    await waitFor(() => { expect(callsTo(sent, 'PUT', '/api/attachments/a1/link').map((call) => call.body)).toEqual([{ step_id: 's2', document_id: 'd1' }]); });
    await waitFor(() => { expect(said(notices)).toEqual([['Image liée au document.', 'success', 'Annuler']]); });
    fireEvent.contextMenu(thumb(), { clientX: 500, clientY: 600 });
    expect(menuLines()).toEqual(['Ouvrir', 'Changer d’étape…', 'Aussi à une autre étape…', 'Délier du document', 'Détacher de l’étape', 'Retirer l’image']);
    fireEvent.click(lineOf('menu-image', 'Délier du document'));
    await waitFor(() => { expect(callsTo(sent, 'PUT', '/api/attachments/a1/link').map((call) => call.body)[1]).toEqual({ step_id: 's2', document_id: null }); });
  });

  it('the link taken away leaves an image of the map; the image removed is said with « Annuler », which brings it back by the usual undo', async () => {
    const free = mapWith([linked('a1', {}, 'Bon.png')]);
    const { sent, notices } = await show({ 'PUT /api/attachments/a1/link': after(free, 'a1'), 'DELETE /api/attachments/a1': after(mapWith([]), null), [`POST ${UNDO}`]: { json: replyOf(free, { code: 'retirer_image' }) } }, one);
    fireEvent.contextMenu(thumb(), { clientX: 500, clientY: 600 });
    fireEvent.click(lineOf('menu-image', 'Détacher de l’étape'));
    await waitFor(() => { expect(callsTo(sent, 'PUT', '/api/attachments/a1/link').map((call) => call.body)).toEqual([{ step_id: null, document_id: null }]); });
    await waitFor(() => { expect(thumb()).toHaveAccessibleName('Bon.png, image de la carte'); });
    // A free image of the map: it goes to a step, or away.
    fireEvent.contextMenu(thumb(), { clientX: 60, clientY: 600 });
    expect(menuLines()).toEqual(['Ouvrir', 'Associer à une étape…', 'Retirer l’image']);
    fireEvent.click(lineOf('menu-image', 'Retirer l’image'));
    await waitFor(() => { expect(callsTo(sent, 'DELETE', '/api/attachments/a1').map((call) => call.headers.get('If-Match'))).toEqual(['"1"']); });
    await waitFor(() => { expect(said(notices)[1]).toEqual(['Image retirée.', 'success', 'Annuler']); });
    expect(screen.queryByTestId('document-thumb')).toBeNull();
    act(() => { notices[1]?.action?.run(); });
    await waitFor(() => { expect(callsTo(sent, 'POST', UNDO)).toHaveLength(1); });
    expect(await screen.findByTestId('document-thumb')).toBeInTheDocument();
  });

  it('« Ouvrir » reads the image; the image of a document waiting in a remainder is opened or removed, never linked', async () => {
    await show({}, mapWith([linked('a1', { step_id: null, document_id: 'd9' }, 'Reliquat.png')]));
    fireEvent.contextMenu(thumb(), { clientX: 60, clientY: 600 });
    expect(menuLines()).toEqual(['Ouvrir', 'Retirer l’image']);
    fireEvent.click(lineOf('menu-image', 'Ouvrir'));
    expect(documentReading.getState().reading).toEqual({ mapId: MAP_ID, imageId: 'a1', stepId: null });
  });
});

describe('the refusals, said short', () => {
  it.each([
    ['sixty images', { refused: 409, code: 'PIECES_LIMITE', message: 'Ce projet a déjà 60 pièces jointes. Retirez-en une pour en joindre une autre.' }, 'Ce projet a déjà 60 pièces jointes. Retirez-en une pour en joindre une autre.'],
    ['the weight of the project', { refused: 413, code: 'PIECES_POIDS', message: 'Les pièces jointes du projet dépassent 60 Mo.' }, 'Les pièces jointes du projet dépassent 60 Mo.'],
    ['a step gone to the trash', { refused: 422, code: 'ETAPE_HORS_CARTE', message: 'L’étape VIS-E002 n’est pas sur cette carte.' }, 'L’étape VIS-E002 n’est pas sur cette carte.'],
    ['the right taken away', { refused: 403, code: 'ACCES_REFUSE', message: 'Droits insuffisants pour cette action.' }, 'Droits insuffisants pour cette action.'],
  ] as const)('%s: the image is not joined, the words of the host are shown as an error, nothing is said done', async (_case, refusal, shown) => {
    const { sent, notices, editor } = await show({ [`POST ${JOIN}`]: refusal }, mapWith([]));
    act(() => { associateImageToStep(editor, { stepId: 's2' }); });
    chooseFile(photo(), photo('Autre.png'));
    await waitFor(() => { expect(said(notices)).toEqual([[shown, 'error', undefined]]); });
    // The first refusal stops the files that follow.
    expect([joins(sent).length, screen.queryByTestId('document-thumb')]).toEqual([1, null]);
  });

  it('a file that is no image is refused here, by its name, and nothing is sent', async () => {
    const { sent, notices, editor } = await show({}, mapWith([]));
    act(() => { associateImageToStep(editor, { stepId: 's2' }); });
    chooseFile(new File(['du texte'], 'notes.txt', { type: 'text/plain' }));
    await waitFor(() => { expect(said(notices)).toEqual([['« notes.txt » n’est ni un JPEG, ni un PNG, ni un WebP.', 'error', undefined]]); });
    expect(joins(sent)).toEqual([]);
  });

  it('a version out of date: the map is read again, and the gesture is asked again in plain words', async () => {
    const one = mapWith([linked('a1', { step_id: 's2' }, 'Bon.png')]);
    const newer = mapWith([{ ...linked('a1', { step_id: 's2' }, 'Bon.png'), version: 4 }]);
    const { sent, notices, editor } = await show({ 'PUT /api/attachments/a1/link': [{ refused: 409, code: 'CONFLIT_VERSION', message: 'Cet élément a été modifié. Recharger ?' }, after(newer, 'a1')] }, one, {}, newer);
    fireEvent.contextMenu(thumb(), { clientX: 500, clientY: 600 });
    fireEvent.click(lineOf('menu-image', 'Détacher de l’étape'));
    await waitFor(() => { expect(said(notices)).toEqual([['La carte a changé entre-temps et vient d’être relue. Refaites le geste.', 'error', undefined]]); });
    expect(editor.store.getState().map?.attachments?.[0]?.version).toBe(4);
    // The gesture made again leaves with the version read.
    fireEvent.contextMenu(thumb(), { clientX: 500, clientY: 600 });
    fireEvent.click(lineOf('menu-image', 'Détacher de l’étape'));
    await waitFor(() => { expect(callsTo(sent, 'PUT', '/api/attachments/a1/link').map((call) => call.headers.get('If-Match'))).toEqual(['"1"', '"4"']); });
  });

  it('a start takes no image: a capture pasted on it and a file dropped on it are refused in plain words, nothing sent; what is dragged without a file is left alone', async () => {
    const { sent, notices, canvas, editor, node } = await show({}, mapWith([]));
    act(() => { editor.store.setState({ selection: { steps: ['s1'], flows: [] } }); });
    fireEvent.paste(canvas, { clipboardData: { types: ['Files'], files: [photo('image.png')], getData: () => '' } });
    await waitFor(() => { expect(said(notices)).toEqual([['Cette étape ne peut pas porter d’image.', 'error', undefined]]); });
    // The pointer in the box of the start, where the canvas draws it.
    const start = stripPlace.getState().place?.steps?.find((step) => step.code === 'VIS-E001')?.box ?? { x: 0, y: 0, width: 0, height: 0 };
    const [x = 0, y = 0] = (/translate\((-?[\d.]+)px,\s*(-?[\d.]+)px\)/.exec(canvas.querySelector<HTMLElement>('.react-flow__viewport')?.style.transform ?? '') ?? []).slice(1).map(Number);
    const dropped = createEvent.drop(node('s1'), carrying(photo()));
    Object.defineProperties(dropped, { clientX: { value: x + start.x + start.width / 2 }, clientY: { value: y + start.y + start.height / 2 } });
    fireEvent(node('s1'), dropped);
    await waitFor(() => { expect(said(notices)).toHaveLength(2); });
    expect([said(notices)[1], joins(sent)]).toEqual([['Cette étape ne peut pas porter d’image.', 'error', undefined], []]);
    // A step, a lane or a note dragged carries no file: neither taken nor marked.
    const other = { dataTransfer: { types: ['text/plain'], files: [], dropEffect: 'none' } };
    expect([fireEvent.dragOver(node('s2'), other), fireEvent.drop(node('s2'), other), node('s2').hasAttribute('data-image-drop')]).toEqual([true, true, false]);
  });

  it('a link the host refuses without giving the map back (a document it no longer has): its words are said, and the map is read again', async () => {
    const one = mapWith([linked('a1', { step_id: 's2' }, 'Bon.png')]);
    const read = mapWith([linked('a1', { step_id: 's2' }, 'Bon relu.png')]);
    const { sent, notices } = await show({ 'PUT /api/attachments/a1/link': { refused: 400, code: 'VALEUR_INVALIDE', message: 'Ce document n’est plus dans la fiche de l’étape.' } }, one, {}, read);
    fireEvent.contextMenu(thumb(), { clientX: 500, clientY: 600 });
    fireEvent.click(lineOf('menu-image', 'Lier au document « Bon de commande »'));
    await waitFor(() => { expect(said(notices)).toEqual([['Ce document n’est plus dans la fiche de l’étape.', 'error', undefined]]); });
    await waitFor(() => { expect(thumb()).toHaveAccessibleName('Bon relu.png, étape VIS-E002 Vérifier la demande'); });
    expect(callsTo(sent, 'PUT', '/api/attachments/a1/link')).toHaveLength(1);
  });

  it('a step gone from the map since the gesture began is said, nothing sent', async () => {
    const { sent, notices, editor } = await show({}, mapWith([]));
    act(() => { associateImageToStep(editor, { stepId: 's9' }); });
    chooseFile(photo());
    await waitFor(() => { expect(said(notices)).toEqual([['Cette étape n’est plus sur la carte.', 'error', undefined]]); });
    expect(joins(sent)).toEqual([]);
  });
});

describe('who may not change the map', () => {
  it.each([['a contributor', MAP_RIGHTS.contributor], ['a reader', MAP_RIGHTS.reader]])('%s is offered no gesture that writes: no line in the menu of a step, no menu on a thumbnail, no button nor drop on a cell, no field of files, no key', async (_role, rights) => {
    const { sent, canvas, node, editor } = await show({}, mapWith([linked('a1', { step_id: 's2' }, 'Bon.png')], { rights }));
    fireEvent.contextMenu(node('s2'), { clientX: 400, clientY: 100 });
    expect(within(screen.getByTestId('menu-step')).queryByRole('menuitem', { name: 'Associer une image…' })).toBeNull();
    fireEvent.keyDown(screen.getByTestId('menu-step'), { key: 'Escape' });
    // The right click on a thumbnail is left to the browser, and opens nothing of the map.
    expect([fireEvent.contextMenu(thumb(), { clientX: 500, clientY: 600 }), screen.queryByTestId('menu-image'), thumb().getAttribute('aria-haspopup')]).toEqual([true, null, null]);
    expect([screen.queryByTestId('document-add'), screen.queryByTestId('link-file')]).toEqual([null, null]);
    const cell = screen.getAllByTestId('document-cell')[1] as HTMLElement;
    expect([fireEvent.dragOver(cell, carrying(photo())), fireEvent.drop(cell, carrying(photo())), fireEvent.drop(node('s2'), carrying(photo()))]).toEqual([true, true, true]);
    fireEvent.keyDown(canvas, { key: 'i', altKey: true });
    expect(imageAsk.getState().ask).toBeNull();
    // A gesture asked by another part of the page (the reading window, the sheet) is dropped too.
    act(() => { associateImageToStep(editor, { stepId: 's2' }); });
    act(() => { askImage({ kind: 'menu', imageId: 'a1', stepId: 's2', at: { x: 10, y: 10 } }); });
    act(() => { askImage({ kind: 'step', intent: { move: 'a1' }, at: null }); });
    expect([opened, screen.queryByTestId('link-step'), screen.queryByTestId('menu-image'), sent.filter((call) => call.method !== 'GET')]).toEqual([[], null, null, []]);
  });
});
