// ReadingWindow.test.tsx
// The reading window of the documents on the screen of a map (3.7, lot A, decisions D2, D3 and D6): opened by a thumbnail on half the screen, named, left open; the thumbnail then the whole image, the request called off when the image changes; the documents of the step turned by the buttons and the arrows; a click on a step showing its documents, or saying it has none; moved and sized by the pointer and the keys, kept by device; the map gliding beside it; Escape and the focus given back; a reader who only looks.

import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { captureDownloads } from '../../../test/downloads.ts';
import { memoryStorage, showEditorWith } from '../../../test/editor.tsx';
import { fakeApi, heldReply } from '../../../test/fakeApi.ts';
import { MAP_ID, sampleMap } from '../../../test/maps.ts';
import { imageOf, MAP_RIGHTS, notesInFrench } from '../../../test/workshopNotes.ts';
import { imageApi } from './imageApi.ts';
import { documentReading } from './reading.ts';
import { readingRoom } from './readingRoom.ts';
import { stripPlace } from './stripPlace.ts';
import { thumbnails } from './thumbnails.ts';

vi.mock('./imageApi.ts', async (original) => {
  const real = await original<typeof import('./imageApi.ts')>();
  return { ...real, imageApi: { ...real.imageApi, thumbnail: vi.fn(), writeThumbnail: vi.fn() } };
});

const readThumbnail = vi.mocked(imageApi.thumbnail);
const WHOLE = { blob: new Blob(['whole'], { type: 'image/png' }) };
const contentOf = (...ids: string[]) => Object.fromEntries(ids.map((id) => [`GET /api/attachments/${id}/content`, WHOLE]));

const linked = (id: string, link: { step_id?: string | null; document_id?: string | null; has_thumbnail?: boolean } = {}, name = `${id}.png`) =>
  ({ ...imageOf(id, { name }), has_thumbnail: true, ...link });
const mapWith = (images: ReturnType<typeof linked>[], overrides: Parameters<typeof sampleMap>[0] = {}) => sampleMap({ attachments: images, ...overrides });
/** Two documents under the task VIS-E002, one under the decision VIS-E003, an image of the map and the one of a remainder. */
const five = (overrides: Parameters<typeof sampleMap>[0] = {}) => mapWith([linked('a1', { step_id: 's2' }, 'Bon de commande.png'), linked('a2', { step_id: 's2' }, 'Devis.png'),
  linked('b1', { step_id: 's3' }, 'Grille.png'), linked('m1', {}, 'Plan du site.png'), linked('m2', { step_id: null, document_id: 'd9' }, 'Bordereau.png')], overrides);

/** The canvas measured as a browser would: jsdom lays nothing out, the window then takes the screen alone to place itself. */
function canvasMeasured(x: number, y: number, width: number, height: number): void {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function measure(this: HTMLElement) {
    const [left, top, wide, high] = this.classList.contains('map-canvas') ? [x, y, width, height] : [0, 0, 0, 0];
    return { x: left, y: top, left, top, width: wide, height: high, right: left + wide, bottom: top + high, toJSON: () => ({}) };
  });
}
const viewX = () => stripPlace.getState().place?.view.x ?? Number.NaN;

const thumbOf = (image: string) => {
  const thumb = document.querySelector<HTMLElement>(`[data-testid="document-thumb"][data-image="${image}"]`);
  if (thumb === null) throw new Error(`No thumbnail of ${image}.`);
  return thumb;
};
const stepNode = (canvas: HTMLElement, id: string) => canvas.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"]`) as HTMLElement;
const reader = () => screen.getByTestId('reading-window');
const boxOf = (element: HTMLElement) => [element.style.left, element.style.top, element.style.width, element.style.height].map((value) => Number.parseFloat(value));
const picture = () => within(reader()).getByTestId<HTMLImageElement>('reading-image');

let urls: ReturnType<typeof captureDownloads>;

beforeEach(async () => {
  await notesInFrench();
  urls = captureDownloads();
  readThumbnail.mockReset().mockResolvedValue(new Blob(['small'], { type: 'image/webp' }));
  documentReading.getState().read(null);
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
});

afterEach(() => {
  urls.restore();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function show(map: ReturnType<typeof sampleMap>, stored: Record<string, string> = {}) {
  const storage = memoryStorage(stored);
  const shown = await showEditorWith({ storage }, map);
  return { ...shown, storage };
}

describe('a click on a thumbnail', () => {
  it('opens a window named by the image and its step, on half the screen at the side its step is not, which takes the focus; the thumbnail is shown until the whole image is read', async () => {
    const held = heldReply();
    const sent = fakeApi({ 'GET /api/attachments/a1/content': held.reply });
    await show(five());
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(thumbOf('a1'));
    const dialog = screen.getByRole('dialog', { name: 'Bon de commande.png, étape VIS-E002 Vérifier la demande' });
    expect(within(dialog).getByTestId('reading-title').textContent).toBe('VIS-E002 Bon de commande.png Vérifier la demande');
    expect(dialog).toBe(reader());
    expect([dialog.parentElement?.className, dialog.getAttribute('aria-modal'), dialog.contains(document.activeElement)]).toEqual(['map-stage', 'false', true]);
    // The view of the tests is 1000 px wide: the task VIS-E002 stands in its right half, the window opens at the left.
    expect(boxOf(dialog)).toEqual([8, 8, window.innerWidth / 2, window.innerHeight - 16]);
    expect(within(dialog).getByTestId('reading-position')).toHaveTextContent('1 / 2');
    await waitFor(() => { expect(picture().getAttribute('src')).toMatch(/^blob:fake\//); });
    const small = picture().getAttribute('src');
    expect([picture().getAttribute('alt'), picture().classList.contains('is-waiting')]).toEqual(['Bon de commande.png', true]);
    act(() => { held.give(WHOLE); });
    await waitFor(() => { expect(picture().getAttribute('src')).not.toBe(small); });
    expect(picture().classList.contains('is-waiting')).toBe(false);
    expect(sent.filter((call) => call.path === '/api/attachments/a1/content')).toHaveLength(1);
    expect(sent.filter((call) => call.method !== 'GET')).toEqual([]);
  });

  it('another thumbnail changes the image in the same window: the request under way is called off, the addresses of the page given back', async () => {
    const calls: { url: string; signal: AbortSignal | null }[] = [];
    fakeApi({});
    vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => {
      calls.push({ url, signal: init?.signal ?? null });
      return url.includes('/a1/') ? new Promise<Response>(() => undefined) : Promise.resolve(new Response(WHOLE.blob, { status: 200 }));
    }));
    await show(five());
    fireEvent.click(thumbOf('a1'));
    await waitFor(() => { expect(picture().getAttribute('src')).toMatch(/^blob:fake\//); });
    const first = picture().getAttribute('src') as string;
    fireEvent.click(thumbOf('b1'));
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(screen.getByRole('dialog', { name: 'Grille.png, étape VIS-E003 Conforme ?' })).toBe(reader());
    expect(calls.find((call) => call.url.includes('/a1/content'))?.signal?.aborted).toBe(true);
    await waitFor(() => { expect(urls.revoked).toContain(first); });
    await waitFor(() => { expect(picture().classList.contains('is-waiting')).toBe(false); });
    const whole = picture().getAttribute('src') as string;
    fireEvent.click(within(reader()).getByTestId('reading-close'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(urls.revoked).toContain(whole);
  });

  it('an image that cannot be read says so, in the window left open', async () => {
    readThumbnail.mockRejectedValue(new Error('404'));
    fakeApi({ 'GET /api/attachments/a1/content': { refused: 404, code: 'INTROUVABLE' } });
    await show(five());
    fireEvent.click(thumbOf('a1'));
    expect(await within(reader()).findByTestId('reading-failed')).toHaveTextContent('L’image n’a pas pu être lue.');
  });
});

describe('the documents of the step', () => {
  it('are turned by the two arrows of the bar and by those of the keyboard while the focus is in the window, round; a step with one document has no other', async () => {
    fakeApi(contentOf('a1', 'a2', 'b1'));
    await show(five());
    fireEvent.click(thumbOf('a1'));
    const [previous, next] = [screen.getByRole('button', { name: 'Document précédent de l’étape' }), screen.getByRole('button', { name: 'Document suivant de l’étape' })];
    fireEvent.click(next);
    expect([within(reader()).getByTestId('reading-title').textContent, within(reader()).getByTestId('reading-position').textContent]).toEqual(['VIS-E002 Devis.png Vérifier la demande', '2 / 2']);
    expect(thumbOf('a2')).toHaveAttribute('aria-current', 'true');
    fireEvent.keyDown(reader(), { key: 'ArrowRight' });
    expect(documentReading.getState().reading?.imageId).toBe('a1');
    fireEvent.keyDown(reader(), { key: 'ArrowLeft' });
    expect(documentReading.getState().reading?.imageId).toBe('a2');
    fireEvent.click(previous);
    expect(documentReading.getState().reading?.imageId).toBe('a1');
    // Out of the window, the arrows are those of the map.
    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    expect(documentReading.getState().reading?.imageId).toBe('a1');
    fireEvent.click(thumbOf('b1'));
    expect([previous, next].map((button) => (button as HTMLButtonElement).disabled)).toEqual([true, true]);
    expect(within(reader()).getByTestId('reading-position')).toHaveTextContent('1 / 1');
  });

  it('an image of the map and the one of a remainder are read without error, named as such, and turned between themselves', async () => {
    fakeApi(contentOf('m1', 'm2'));
    await show(five());
    fireEvent.click(thumbOf('m1'));
    expect(screen.getByRole('dialog', { name: 'Plan du site.png, image de la carte' })).toBe(reader());
    // No step to stand beside: the window opens at the right.
    expect(boxOf(reader())).toEqual([window.innerWidth - window.innerWidth / 2 - 8, 8, window.innerWidth / 2, window.innerHeight - 16]);
    expect(within(reader()).getByTestId('reading-title').textContent).toBe('Plan du site.png image de la carte');
    fireEvent.click(screen.getByRole('button', { name: 'Document suivant de l’étape' }));
    expect(within(reader()).getByTestId('reading-title').textContent).toBe('Bordereau.png document à ranger');
    expect(screen.getByRole('dialog', { name: 'Bordereau.png, document à ranger' })).toBe(reader());
    expect(documentReading.getState().reading).toEqual({ mapId: MAP_ID, imageId: 'm2', stepId: null });
    await waitFor(() => { expect(picture().getAttribute('alt')).toBe('Bordereau.png'); });
  });
});

describe('a click on a step, the window open (decision D3)', () => {
  it('shows the documents of that step and frames its lot in the strip; a step without document says so and offers to associate one, the choice of a file opened in the click', async () => {
    const sent = fakeApi(contentOf('a1', 'a2', 'b1'));
    const { canvas, editor } = await show(mapWith([linked('a1', { step_id: 's2' }, 'Bon de commande.png'), linked('a2', { step_id: 's2' }, 'Devis.png')]));
    fireEvent.click(thumbOf('a1'));
    // Several steps chosen together (Shift, a rectangle) are not a step chosen to be read: the window stays on its own.
    act(() => { editor.store.setState((state) => ({ selection: { ...state.selection, steps: ['s2', 's3'] } })); });
    expect(documentReading.getState().reading?.stepId).toBe('s2');
    // The step pressed keeps the focus: its keys (a letter, Enter, F2, Delete, the arrows) stay its own.
    stepNode(canvas, 's3').focus();
    fireEvent.click(stepNode(canvas, 's3'));
    expect(document.activeElement).toBe(stepNode(canvas, 's3'));
    expect(documentReading.getState().reading).toEqual({ mapId: MAP_ID, imageId: null, stepId: 's3' });
    expect(screen.getByRole('dialog', { name: 'VIS-E003 Conforme ?' })).toBe(reader());
    expect(within(reader()).getByTestId('reading-title').textContent).toBe('VIS-E003 Conforme ?');
    expect(within(reader()).getByTestId('reading-empty')).toHaveTextContent('Aucun document pour cette étape.');
    expect(within(reader()).queryByTestId('reading-image')).toBeNull();
    const boxes: string[] = [];
    vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function click(this: HTMLInputElement) { boxes.push(this.dataset.testid ?? ''); });
    const add = within(reader()).getByRole<HTMLButtonElement>('button', { name: 'Associer une image…' });
    expect(add.disabled).toBe(false);
    fireEvent.click(add);
    expect(boxes).toEqual(['link-file']);
    document.querySelector('input[data-testid="link-file"]')?.remove();
    fireEvent.click(stepNode(canvas, 's2'));
    expect(documentReading.getState().reading).toEqual({ mapId: MAP_ID, imageId: 'a1', stepId: 's2' });
    expect(document.querySelector('.document-lot.is-on')?.getAttribute('data-step')).toBe('VIS-E002');
    // A step that takes no document (an event) says it has none, and offers nothing.
    fireEvent.click(stepNode(canvas, 's1'));
    expect(within(reader()).getByTestId('reading-empty')).toHaveTextContent('Aucun document pour cette étape.');
    expect(within(reader()).queryByTestId('reading-add')).toBeNull();
    expect(sent.filter((call) => call.method !== 'GET')).toEqual([]);
  });

  it('the window closed, a click on a step opens nothing', async () => {
    fakeApi({});
    const { canvas } = await show(five());
    fireEvent.click(stepNode(canvas, 's2'));
    expect([screen.queryByRole('dialog'), documentReading.getState().reading]).toEqual([null, null]);
  });

  it('a reader sees the window and the step without document, without any offer to write', async () => {
    const sent = fakeApi(contentOf('a1'));
    const { canvas } = await show(five({ rights: MAP_RIGHTS.reader }));
    fireEvent.click(thumbOf('a1'));
    expect(screen.getByRole('dialog')).toBe(reader());
    fireEvent.click(stepNode(canvas, 's4'));
    expect(within(reader()).getByTestId('reading-empty')).toBeInTheDocument();
    expect(within(reader()).queryByTestId('reading-add')).toBeNull();
    expect(sent.filter((call) => call.method !== 'GET')).toEqual([]);
  });

  it('the image read taken away by a map read again, the window shows what the step still has', async () => {
    fakeApi(contentOf('a1', 'a2'));
    const { editor } = await show(five());
    fireEvent.click(thumbOf('a2'));
    const map = editor.store.getState().map;
    act(() => { editor.store.setState({ map: { ...five(), ...(map === null ? {} : { structure_version: map.structure_version }), attachments: [linked('a1', { step_id: 's2' }, 'Bon de commande.png')] } }); });
    expect(within(reader()).getByTestId('reading-title').textContent).toBe('VIS-E002 Bon de commande.png Vérifier la demande');
    act(() => { editor.store.setState({ map: mapWith([]) }); });
    expect(within(reader()).getByTestId('reading-empty')).toBeInTheDocument();
  });
});

describe('Escape and the close button', () => {
  it('close the window and give the focus back to the thumbnail it was opened from; the map keeps its keys while it is open', async () => {
    fakeApi(contentOf('a1'));
    const { editor } = await show(five());
    fireEvent.click(thumbOf('a1'));
    expect(reader().contains(document.activeElement)).toBe(true);
    // No trap: a key of the map typed in the window still reaches the map (D hides the strip, and shows it again).
    fireEvent.keyDown(reader(), { key: 'd' });
    expect(editor.preferences.getState().showDocuments).toBe(false);
    fireEvent.keyDown(reader(), { key: 'd' });
    fireEvent.keyDown(reader(), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(thumbOf('a1'));
    fireEvent.click(thumbOf('a1'));
    fireEvent.click(screen.getByRole('button', { name: 'Fermer (Échap)' }));
    expect([screen.queryByRole('dialog'), document.activeElement]).toEqual([null, thumbOf('a1')]);
    // The focus left on another control of the page stays there when Escape closes the window.
    fireEvent.click(thumbOf('a1'));
    thumbOf('b1').focus();
    fireEvent.keyDown(thumbOf('b1'), { key: 'Escape' });
    expect([screen.queryByRole('dialog'), document.activeElement]).toEqual([null, thumbOf('b1')]);
  });
});

describe('moved and sized, kept by device (decision D2)', () => {
  it('the corner pulled sizes the window, the size is kept by the browser and found again at the next opening', async () => {
    fakeApi(contentOf('a1', 'm1'));
    const { storage } = await show(five());
    fireEvent.click(thumbOf('a1'));
    const [x, y, w, h] = boxOf(reader()) as [number, number, number, number];
    const corner = reader().querySelector<HTMLElement>('.reading-edge[data-side="se"]') as HTMLElement;
    fireEvent.pointerDown(corner, { button: 0, pointerId: 1, clientX: x + w, clientY: y + h });
    fireEvent.pointerMove(corner, { pointerId: 1, clientX: x + w + 100, clientY: y + h - 60 });
    expect(boxOf(reader())).toEqual([x, y, w + 100, h - 60]);
    expect(storage.written.has('app.readingWindow')).toBe(false);
    fireEvent.pointerUp(corner, { pointerId: 1, clientX: x + w + 100, clientY: y + h - 60 });
    expect(storage.written.get('app.readingWindow')).toBe(`${String(x)} ${String(y)} ${String(w + 100)} ${String(h - 60)}`);
    fireEvent.click(within(reader()).getByTestId('reading-close'));
    // Opened again, from a step at the other side of the view: the window is where it was left, at its size.
    fireEvent.click(thumbOf('m1'));
    expect(boxOf(reader())).toEqual([x, y, w + 100, h - 60]);
  });

  it('a window kept by the browser opens where it was left, at its size', async () => {
    fakeApi(contentOf('a1'));
    await show(five(), { 'app.readingWindow': '120 60 600 400' });
    fireEvent.click(thumbOf('a1'));
    expect(boxOf(reader())).toEqual([120, 60, 600, 400]);
  });

  it('the bar moves it; the arrows move it from the button of the sides and size it from its corner; one press sends it to the other side', async () => {
    fakeApi(contentOf('a1'));
    const { storage } = await show(five(), { 'app.readingWindow': '120 60 600 400' });
    fireEvent.click(thumbOf('a1'));
    const bar = reader().querySelector<HTMLElement>('.reading-bar') as HTMLElement;
    fireEvent.pointerDown(bar, { button: 0, pointerId: 1, clientX: 300, clientY: 70 });
    fireEvent.pointerMove(bar, { pointerId: 1, clientX: 340, clientY: 100 });
    fireEvent.pointerUp(bar, { pointerId: 1 });
    expect(boxOf(reader())).toEqual([160, 90, 600, 400]);
    const side = screen.getByRole('button', { name: 'Changer de côté (flèches : déplacer)' });
    fireEvent.keyDown(side, { key: 'ArrowLeft' });
    fireEvent.keyDown(side, { key: 'ArrowDown' });
    expect(boxOf(reader())).toEqual([136, 114, 600, 400]);
    const size = screen.getByRole('button', { name: 'Redimensionner (flèches)' });
    fireEvent.keyDown(size, { key: 'ArrowRight' });
    fireEvent.keyDown(size, { key: 'ArrowUp' });
    expect(boxOf(reader())).toEqual([136, 114, 624, 376]);
    expect(storage.written.get('app.readingWindow')).toBe('136 114 624 376');
    // The arrows on a handle are its own: the document does not turn.
    expect(documentReading.getState().reading?.imageId).toBe('a1');
    fireEvent.click(side);
    expect(boxOf(reader())).toEqual([window.innerWidth - 624 - 8, 114, 624, 376]);
    fireEvent.click(side);
    expect(boxOf(reader())).toEqual([8, 114, 624, 376]);
  });

  it('whole screen and back at one press, the size kept untouched', async () => {
    fakeApi(contentOf('a1'));
    const { storage } = await show(five(), { 'app.readingWindow': '120 60 600 400' });
    fireEvent.click(thumbOf('a1'));
    const full = screen.getByRole('button', { name: 'Plein écran' });
    expect(full).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(full);
    expect([boxOf(reader()), full.getAttribute('aria-pressed')]).toEqual([[6, 6, window.innerWidth - 12, window.innerHeight - 12], 'true']);
    fireEvent.click(full);
    expect(boxOf(reader())).toEqual([120, 60, 600, 400]);
    expect(storage.written.has('app.readingWindow')).toBe(false);
  });
});

describe('the image in the window', () => {
  it('is fitted whole; the buttons and the wheel zoom it, the double click gives it the whole width, « Page entière » brings it back', async () => {
    fakeApi(contentOf('a1'));
    await show(five(), { 'app.readingWindow': '120 60 600 400' });
    fireEvent.click(thumbOf('a1'));
    await waitFor(() => { expect(picture().classList.contains('is-waiting')).toBe(false); });
    // The space before the sign is the one of the language, whatever it is.
    const zoom = () => within(reader()).getByTestId('reading-zoom').textContent.replace(/\s/g, ' ');
    const view = within(reader()).getByTestId('reading-view');
    // An image of 1200 by 800 in a room of 598 by 352: fitted by its height, (352 - 24) / 800.
    expect([zoom(), picture().getAttribute('width'), picture().getAttribute('height')]).toEqual(['41 %', '1200', '800']);
    fireEvent.click(within(reader()).getByRole('button', { name: 'Zoom avant' }));
    expect(zoom()).toBe('51 %');
    fireEvent.click(within(reader()).getByRole('button', { name: 'Zoom arrière' }));
    expect(zoom()).toBe('41 %');
    fireEvent.wheel(view, { deltaY: -400 });
    expect(Number.parseInt(zoom(), 10)).toBeGreaterThan(41);
    fireEvent.click(screen.getByRole('button', { name: 'Page entière' }));
    expect(zoom()).toBe('41 %');
    fireEvent.doubleClick(view);
    expect(zoom()).toBe('49 %');
    fireEvent.doubleClick(view);
    expect(zoom()).toBe('41 %');
  });

  it('is moved by the drag and by the arrows on it, held to its edges', async () => {
    fakeApi(contentOf('a1'));
    await show(five(), { 'app.readingWindow': '120 60 600 400' });
    fireEvent.click(thumbOf('a1'));
    await waitFor(() => { expect(picture().classList.contains('is-waiting')).toBe(false); });
    const view = screen.getByRole('group', { name: 'Image (flèches : déplacer)' });
    for (let press = 0; press < 6; press += 1) fireEvent.click(within(reader()).getByRole('button', { name: 'Zoom avant' }));
    const before = picture().style.transform;
    fireEvent.pointerDown(view, { button: 0, pointerId: 1, clientX: 300, clientY: 200 });
    fireEvent.pointerMove(view, { pointerId: 1, clientX: 280, clientY: 190 });
    fireEvent.pointerUp(view, { pointerId: 1 });
    const dragged = picture().style.transform;
    expect(dragged).not.toBe(before);
    fireEvent.keyDown(view, { key: 'ArrowRight' });
    expect(picture().style.transform).not.toBe(dragged);
    expect(documentReading.getState().reading?.imageId).toBe('a1');
  });
});

describe('the map beside the window (point 5 of the design)', () => {
  it('glides to keep the step read and the next column in the room the window leaves, at once under reduced motion; the room is given back when the window closes', async () => {
    fakeApi(contentOf('b1', 'a1'));
    // A canvas of 1000 px under a ribbon of 100. The decision VIS-E003 stands in its right half: the window opens at the left and covers 520 px.
    canvasMeasured(0, 100, 1000, 500);
    // The window placed there by the person stays there: the map is what moves.
    await show(five(), { 'app.readingWindow': '8 108 512 484' });
    expect(viewX()).toBe(192);
    fireEvent.click(thumbOf('b1'));
    expect(boxOf(reader())).toEqual([8, 108, window.innerWidth / 2, 484]);
    expect(readingRoom.getState()).toEqual({ left: 520, right: 0 });
    // The decision stands at 470 in the drawing, 170 wide: the view comes back so that the next column (228 px) holds before the right of the canvas.
    await waitFor(() => { expect(viewX()).toBe(1000 - 228 - 170 - 470); });
    // The task before it, hidden by the window, comes beside it: the first columns may go right of their usual bound, up to the window.
    act(() => { documentReading.getState().read({ mapId: MAP_ID, imageId: 'a1', stepId: 's2' }); });
    await waitFor(() => { expect(viewX() + 250).toBe(520 + 82); });
    fireEvent.keyDown(reader(), { key: 'Escape' });
    expect(readingRoom.getState()).toEqual({ left: 0, right: 0 });
    // The window gone, the map takes its bounds back: its first column under the headers of the lanes.
    await waitFor(() => { expect(viewX()).toBe(192); });
  });

  it('a window at the right of the canvas brings a step it hides to its left, the map going past its usual end', async () => {
    fakeApi(contentOf('m1'));
    canvasMeasured(0, 100, 1000, 500);
    await show(five(), { 'app.readingWindow': '480 108 512 484' });
    fireEvent.click(thumbOf('m1'));
    expect([boxOf(reader())[0], readingRoom.getState()]).toEqual([480, { left: 0, right: 520 }]);
    expect(viewX()).toBe(192);
    // The end VIS-E004 stands at 690: read, it comes whole in the 296 px between the headers of the lanes and the window.
    act(() => { documentReading.getState().read({ mapId: MAP_ID, imageId: null, stepId: 's4' }); });
    await waitFor(() => { expect(viewX()).toBe(480 - 118 - 170 - 690); });
    expect(viewX() + 690).toBeGreaterThanOrEqual(184);
  });

  it('whole screen, the window leaves no room and moves nothing', async () => {
    fakeApi(contentOf('b1'));
    canvasMeasured(0, 100, 1000, 500);
    await show(five());
    fireEvent.click(thumbOf('b1'));
    await waitFor(() => { expect(viewX()).not.toBe(192); });
    const before = viewX();
    fireEvent.click(screen.getByRole('button', { name: 'Plein écran' }));
    expect([readingRoom.getState(), viewX()]).toEqual([{ left: 0, right: 0 }, before]);
  });
});

describe('the thumbnail written while the whole image is read (review 1526, remark r2)', () => {
  it('is drawn at once, and the reading under way goes on: neither called off nor asked a second time when the window is drawn again', async () => {
    const calls: { url: string; signal: AbortSignal | null }[] = [];
    fakeApi({});
    // The whole image never comes: a large one on a slow line.
    vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => {
      calls.push({ url, signal: init?.signal ?? null });
      return new Promise<Response>(() => undefined);
    }));
    // Who only reads catches nothing up: the strip and the window both read the whole image.
    await show(mapWith([linked('w1', { step_id: 's2', has_thumbnail: false })], { rights: MAP_RIGHTS.reader }));
    fireEvent.click(thumbOf('w1'));
    const whole = () => calls.filter((call) => call.url.includes('/w1/content'));
    await waitFor(() => { expect(whole()).toHaveLength(2); });
    const ofWindow = whole()[1];
    expect(within(reader()).queryByTestId('reading-image')).toBeNull();
    // Another view of the visit wrote the thumbnail meanwhile.
    act(() => { thumbnails.store.setState(({ known }) => ({ known: { ...known, w1: 'written' } })); });
    await waitFor(() => { expect(picture().classList.contains('is-waiting')).toBe(true); });
    // The window drawn again, put at the other side: the whole image is still the one asked at first.
    fireEvent.click(within(reader()).getByTestId('reading-side'));
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect([whole().length, ofWindow?.signal?.aborted, picture().classList.contains('is-waiting')]).toEqual([2, false, true]);
  });
});
