// linkAfterReview.test.tsx
// The gestures that link an image to a step after their review (3.7, lot A, relecture A.8): the field of the step is a dialog of its own, which holds its keys and stands alone; a file dropped goes to the step whose box holds the pointer, and nowhere in link mode; a step that already shows an image is not offered for it; a file named as a capture keeps its name unless pasted; the button of a cell covers no thumbnail.

import { act, createEvent, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { fileOf, png } from '../../../test/capturePhotos.ts';
import { captureDownloads } from '../../../test/downloads.ts';
import { memoryStorage, renderMapScreen, sourceOf } from '../../../test/editor.tsx';
import { callsTo, fakeApi, type FakeRoutes } from '../../../test/fakeApi.ts';
import { MAP_ID, replyOf, sampleMap, stepOf } from '../../../test/maps.ts';
import { imageOf, notesInFrench } from '../../../test/workshopNotes.ts';
import { LANE_HEADER_WIDTH } from '../model/geometry/constants.ts';
import { createMapEditor } from '../state/editor.ts';
import { imageAsk } from './associateImage.ts';
import { documentReading } from './reading.ts';
import { columnsOf } from './stripModel.ts';
import { stripPlace } from './stripPlace.ts';

const JOIN = `/api/maps/${MAP_ID}/attachments`;
const linked = (id: string, stepId: string | null, name = `${id}.png`) => ({ ...imageOf(id, { name }), has_thumbnail: true, step_id: stepId });
const mapWith = (images: ReturnType<typeof linked>[], overrides: Parameters<typeof sampleMap>[0] = {}) => sampleMap({ attachments: images, ...overrides });
/** The sample map with a second task under VIS-E002, in the same column: its cell asks which step. */
const twoInColumn = () => mapWith([], { steps: [...sampleMap().steps, stepOf('s5', 'l2', 1, { code: 'VIS-E005', label: 'Classer' })] });
const STEPS = [0, 1, 2, 3].map((column) => ({ code: `VIS-E00${String(column + 1)}`, box: { x: 30 + column * 220, y: 30, width: 170, height: 64 } }));
const BELOW = { code: 'VIS-E005', box: { x: 250, y: 150, width: 170, height: 64 } };
const tell = (steps = STEPS) => {
  act(() => { stripPlace.setState({ place: { mapId: MAP_ID, columns: columnsOf(steps), steps, view: { x: LANE_HEADER_WIDTH, y: 0, zoom: 1 }, width: 1200, head: LANE_HEADER_WIDTH, move: null } }); });
};
const photo = (name = 'Bon de commande.png') => fileOf(name, png(1200, 800), 'image/png');
const after = (map: ReturnType<typeof sampleMap>, id = 'n1') => ({ json: replyOf(map, { id, ids: [id] }) });

let urls: ReturnType<typeof captureDownloads>;

async function show(routes: FakeRoutes, map: ReturnType<typeof sampleMap>) {
  const sent = fakeApi({ 'GET /api/attachments/a1/thumbnail': { blob: new Blob(['small'], { type: 'image/webp' }) }, 'PUT /api/attachments/n1/thumbnail': { json: replyOf(null, { id: 'n1', ids: ['n1'] }) }, ...routes });
  const editor = createMapEditor({ source: sourceOf(map), storage: memoryStorage(), notify: () => undefined, navigate: () => undefined });
  const { container } = renderMapScreen({ mapId: MAP_ID, editor });
  const canvas = await within(container).findByTestId('map-canvas');
  tell();
  const node = (stepId: string) => canvas.querySelector<HTMLElement>(`.react-flow__node[data-id="${stepId}"]`) as HTMLElement;
  return { editor, canvas, sent, node };
}
const joins = (sent: ReturnType<typeof fakeApi>) => callsTo(sent, 'POST', JOIN).map((call) => [call.query.get('step_id'), decodeURIComponent(call.headers.get('X-File-Name') ?? '')]);
const nameStep = (typed: string) => {
  fireEvent.change(screen.getByTestId('link-step-input'), { target: { value: typed } });
  return screen.getByTestId('link-step-hint').textContent;
};
const cellOf = (rank: number) => screen.getAllByTestId('document-cell')[rank] as HTMLElement;
const settle = () => act(() => new Promise<void>((resolve) => { setTimeout(resolve, 20); }));

beforeEach(async () => {
  await notesInFrench();
  urls = captureDownloads();
  vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => undefined);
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
  documentReading.getState().read(null);
  imageAsk.setState({ ask: null });
});

afterEach(() => {
  document.querySelector('input[data-testid="link-file"]')?.remove();
  urls.restore();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the field where a step is named is a dialog of its own (relecture A.8, M1)', () => {
  it('Delete, D and Ctrl+V typed on its button stay with it; Escape there closes it and gives the focus back to the button that opened it, the choice on the map untouched', async () => {
    const { editor, sent } = await show({}, twoInColumn());
    tell([...STEPS, BELOW]);
    act(() => { editor.store.setState({ selection: { steps: ['s2'], flows: [] } }); });
    const add = within(cellOf(1)).getByRole('button', { name: 'Associer une image à une étape de la colonne' });
    act(() => { add.focus(); });
    fireEvent.click(add);
    nameStep('5');
    const confirm = screen.getByTestId('link-step-confirm');
    act(() => { confirm.focus(); });
    fireEvent.keyDown(confirm, { key: 'Delete' });
    fireEvent.keyDown(confirm, { key: 'd' });
    fireEvent.paste(confirm, { clipboardData: { types: ['Files'], files: [photo('image.png')], getData: () => '' } });
    await settle();
    expect([editor.floating.getState().floating, editor.preferences.getState().showDocuments, sent.filter((call) => call.method !== 'GET')]).toEqual([null, true, []]);
    fireEvent.keyDown(confirm, { key: 'Escape' });
    expect([screen.queryByTestId('link-step'), document.activeElement === add, editor.store.getState().selection.steps]).toEqual([null, true, ['s2']]);
  });

  it('stands alone: it closes the floating element of the editor open, and leaves when one opens; the panel of a remainder, docked, stays', async () => {
    const { editor } = await show({}, twoInColumn());
    tell([...STEPS, BELOW]);
    const add = () => within(cellOf(1)).getByRole('button', { name: 'Associer une image à une étape de la colonne' });
    act(() => { editor.floating.getState().open({ kind: 'command' }); });
    fireEvent.click(add());
    expect([editor.floating.getState().floating, screen.queryByTestId('link-step') === null]).toEqual([null, false]);
    act(() => { editor.floating.getState().open({ kind: 'command' }); });
    expect([screen.queryByTestId('link-step'), imageAsk.getState().ask]).toEqual([null, null]);
    act(() => { editor.floating.getState().open({ kind: 'remainder' }); });
    fireEvent.click(add());
    expect([editor.floating.getState().floating, screen.queryByTestId('link-step') === null]).toEqual([{ kind: 'remainder' }, false]);
  });
});

describe('a file dropped on the canvas (pièges A.8)', () => {
  /** A file held over an element, or dropped there, the pointer in the box of a step by the view the canvas draws (jsdom gives a drag no place: it is told here). */
  function fileAt(type: 'dragOver' | 'drop', element: HTMLElement, canvas: HTMLElement, code: string, files: File[]): boolean {
    const [x = 0, y = 0, zoom = 1] = (/translate\((-?[\d.]+)px,\s*(-?[\d.]+)px\)\s*scale\((-?[\d.]+)\)/.exec(canvas.querySelector<HTMLElement>('.react-flow__viewport')?.style.transform ?? '') ?? []).slice(1).map(Number);
    const box = stripPlace.getState().place?.steps?.find((step) => step.code === code)?.box ?? { x: -9000, y: -9000, width: 0, height: 0 };
    const event = createEvent[type](element, { dataTransfer: { types: ['Files'], files, dropEffect: 'none' } });
    Object.defineProperties(event, { clientX: { value: x + (box.x + box.width / 2) * zoom }, clientY: { value: y + (box.y + box.height / 2) * zoom } });
    return fireEvent(element, event);
  }

  it('goes to the step whose box holds the pointer, whatever stands under it; beside every box, the step is asked', async () => {
    const done = mapWith([linked('n1', 's2')]);
    const { sent, canvas, node } = await show({ [`POST ${JOIN}`]: [after(done), after(done, 'n2')], 'PUT /api/attachments/n2/thumbnail': { json: replyOf(null, { id: 'n2', ids: ['n2'] }) } }, mapWith([]));
    const pane = canvas.querySelector('.react-flow__pane') as HTMLElement;
    fileAt('dragOver', pane, canvas, 'VIS-E002', [photo()]);
    expect(node('s2').hasAttribute('data-image-drop')).toBe(true);
    fileAt('drop', pane, canvas, 'VIS-E002', [photo('Devis.png')]);
    await waitFor(() => { expect(joins(sent)).toEqual([['s2', 'Devis.png']]); });
    // The pointer in the box of VIS-E002 over an element of another step: the place tells, not the element.
    fileAt('drop', node('s3'), canvas, 'VIS-E002', [photo('Facture.png')]);
    await waitFor(() => { expect(joins(sent)[1]).toEqual(['s2', 'Facture.png']); });
    fileAt('drop', node('s2'), canvas, 'nowhere', [photo('Reçu.png')]);
    expect(screen.getByRole('dialog', { name: 'Associer l’image déposée' })).toBeInTheDocument();
  });

  it('in link mode nothing is marked nor taken, and the browser still does not open the file', async () => {
    const { sent, canvas, editor, node } = await show({}, mapWith([]));
    act(() => { editor.store.setState({ mode: 'link' }); });
    const over = fileAt('dragOver', node('s2'), canvas, 'VIS-E002', [photo()]);
    const dropped = fileAt('drop', node('s2'), canvas, 'VIS-E002', [photo()]);
    await settle();
    expect([over, dropped, node('s2').hasAttribute('data-image-drop'), imageAsk.getState().ask, joins(sent)]).toEqual([false, false, false, null, []]);
    fileAt('drop', cellOf(1), canvas, 'VIS-E002', [photo()]);
    await settle();
    expect([imageAsk.getState().ask, joins(sent)]).toEqual([null, []]);
  });
});

describe('the step offered for an image, the name of a file, the button of a cell (relecture A.8)', () => {
  it('a step that already shows the image is not offered for it, nor taken when typed: said under the field', async () => {
    await show({}, mapWith([linked('a1', 's2', 'Bon.png')]));
    for (const line of ['Aussi à une autre étape…', 'Changer d’étape…']) {
      fireEvent.contextMenu(screen.getByTestId('document-thumb'), { clientX: 500, clientY: 600 });
      fireEvent.click(within(screen.getByTestId('menu-image')).getByRole('menuitem', { name: line }));
      expect([...screen.getByTestId('link-step').querySelectorAll('option')].map((option) => option.value)).toEqual(['VIS-E003 Conforme ?']);
      expect([nameStep('2'), screen.getByTestId('link-step-confirm').hasAttribute('disabled')]).toEqual(['Cette étape montre déjà cette image.', true]);
      expect(nameStep('3')).toBe('VIS-E003 Conforme ?');
      fireEvent.keyDown(screen.getByTestId('link-step-input'), { key: 'Escape' });
    }
  });

  it('a file chosen that is named as a capture keeps its name: only a paste is named « Capture d’écran »', async () => {
    const { sent } = await show({ [`POST ${JOIN}`]: after(mapWith([linked('n1', 's3')])) }, mapWith([]));
    fireEvent.click(within(cellOf(2)).getByTestId('document-add'));
    fireEvent.change(screen.getByTestId('link-file'), { target: { files: [photo('image.png')] } });
    await waitFor(() => { expect(joins(sent)).toEqual([['s3', 'image.png']]); });
  });

  it('the button « + » of a cell is drawn where it covers no thumbnail: not in a cell its images fill', async () => {
    await show({ 'GET /api/attachments/a2/thumbnail': { refused: 404, code: 'INTROUVABLE' } }, mapWith([linked('a1', 's2'), linked('a2', 's2')]));
    expect([1, 2].map((rank) => within(cellOf(rank)).queryByTestId('document-add') === null)).toEqual([true, false]);
  });
});
