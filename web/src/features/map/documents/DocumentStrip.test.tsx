// DocumentStrip.test.tsx
// The strip of the documents on the screen of a map (3.7, lot A, decision D1 and E.1): a region named under the canvas, a cell under each column at two zooms, thumbnails named and piles counted, the images of the map at its head, its thumbnail or the whole image, the catch-up by who may write alone, D and N with the zone « Atelier », a reader who only looks, the map read again followed.

import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { captureDownloads } from '../../../test/downloads.ts';
import { memoryStorage, showEditorWith } from '../../../test/editor.tsx';
import { callsTo, fakeApi } from '../../../test/fakeApi.ts';
import { MAP_ID, replyOf, sampleMap } from '../../../test/maps.ts';
import { imageOf, MAP_RIGHTS, noteOf, notesInFrench } from '../../../test/workshopNotes.ts';
import { LANE_HEADER_WIDTH } from '../model/geometry/constants.ts';
import { imageApi } from './imageApi.ts';
import { documentReading } from './reading.ts';
import { columnsOf } from './stripModel.ts';
import { stripPlace } from './stripPlace.ts';
import { thumbnails } from './thumbnails.ts';

// The two exchanges of the thumbnail are watched here; their routes have their own essays (imageApi.test.ts).
vi.mock('./imageApi.ts', async (original) => {
  const real = await original<typeof import('./imageApi.ts')>();
  return { ...real, imageApi: { ...real.imageApi, thumbnail: vi.fn(), writeThumbnail: vi.fn() } };
});

const readThumbnail = vi.mocked(imageApi.thumbnail);
const writeThumbnail = vi.mocked(imageApi.writeThumbnail);
const BYTES = { blob: new Blob(['png'], { type: 'image/png' }) };

/** An image with what the 3.7 says of it: every one has its thumbnail unless told otherwise. */
const linked = (id: string, link: { step_id?: string | null; document_id?: string | null; has_thumbnail?: boolean } = {}, name = `${id}.png`) =>
  ({ ...imageOf(id, { name }), has_thumbnail: true, ...link });
const mapWith = (images: ReturnType<typeof linked>[], overrides: Parameters<typeof sampleMap>[0] = {}) => sampleMap({ attachments: images, ...overrides });

/** The four steps of the sample map as the canvas places them, and the view told by hand: a zoom, a move. */
const STEPS = [0, 1, 2, 3].map((column) => ({ code: `VIS-E00${String(column + 1)}`, box: { x: 30 + column * 220, y: 30, width: 170, height: 64 } }));
const tell = (zoom: number, x: number, head = LANE_HEADER_WIDTH, move: ((pixels: number) => void) | null = null, mapId = MAP_ID) => {
  act(() => { stripPlace.setState({ place: { mapId, columns: columnsOf(STEPS), view: { x, y: 0, zoom }, width: 1200, head, move } }); });
};
const thumbOf = (image: string) => document.querySelector<HTMLElement>(`[data-testid="document-thumb"][data-image="${image}"]`) as HTMLElement;
/** Gives the focus as the keyboard does: from nowhere, then to the element. */
const focusOn = (element: HTMLElement) => {
  act(() => { (document.activeElement as HTMLElement | null)?.blur(); });
  act(() => { element.focus(); });
};
const cells = () => screen.getAllByTestId('document-cell');
const thumbsOf = (holder: HTMLElement) => within(holder).queryAllByTestId('document-thumb').map((thumb) => thumb.getAttribute('aria-label'));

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

let urls: ReturnType<typeof captureDownloads>;

beforeEach(async () => {
  await notesInFrench();
  urls = captureDownloads();
  readThumbnail.mockReset().mockResolvedValue(new Blob(['small'], { type: 'image/webp' }));
  writeThumbnail.mockReset().mockRejectedValue(new Error('not expected'));
  documentReading.getState().read(null);
});

afterEach(() => {
  urls.restore();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function show(map: ReturnType<typeof sampleMap>, stored: Record<string, string> = {}, ...next: ReturnType<typeof sampleMap>[]) {
  const storage = memoryStorage(stored);
  const shown = await showEditorWith({ storage }, map, ...next);
  return { ...shown, storage };
}

describe('the strip of the documents under the canvas', () => {
  it('is a region named, after the canvas in the same column, with the count of the images; each thumbnail is a button named by its image and its step', async () => {
    fakeApi({});
    const { canvas } = await show(mapWith([linked('a1', { step_id: 's2' }, 'Bon de commande.png'), linked('a2', { step_id: 's4' }, 'Facture.png')]));
    const strip = screen.getByRole('region', { name: 'Documents des étapes' });
    expect(strip).toBe(screen.getByTestId('document-strip'));
    expect([strip.parentElement?.className, strip.previousElementSibling === canvas || strip.previousElementSibling?.contains(canvas)]).toEqual(['map-stage', true]);
    expect(screen.getByTestId('document-count')).toHaveTextContent('2 images');
    tell(1, LANE_HEADER_WIDTH);
    expect(cells()).toHaveLength(4);
    expect(cells().map(thumbsOf)).toEqual([[], ['Bon de commande.png, étape VIS-E002 Vérifier la demande'], [], ['Facture.png, étape VIS-E004 Facture émise']]);
    const [thumb] = within(cells()[1] as HTMLElement).getAllByTestId('document-thumb');
    expect([thumb?.tagName, thumb?.getAttribute('type'), thumb?.textContent]).toEqual(['BUTTON', 'button', 'VIS-E002']);
    // The lot of a step wears the ink of its lane.
    expect(within(cells()[3] as HTMLElement).getByTestId('document-lot').style.getPropertyValue('--ink')).toBe('var(--lane-2-ink)');
  });

  it('the canvas of the map tells where its columns stand: the strip follows it, its track starting under the headers of the lanes', async () => {
    fakeApi({});
    await show(mapWith([linked('b1', { step_id: 's2' })]));
    const place = stripPlace.getState().place;
    expect([place?.mapId, place?.head, place?.columns.map((column) => column.codes)]).toEqual([MAP_ID, LANE_HEADER_WIDTH, [['VIS-E001'], ['VIS-E002'], ['VIS-E003'], ['VIS-E004']]]);
    expect(typeof place?.move).toBe('function');
    expect(document.querySelector<HTMLElement>('.document-strip-track')?.style.left).toBe(`${String(LANE_HEADER_WIDTH)}px`);
  });

  it.each([[1, 184], [0.5, 40], [2, -300]])('each cell stands right under its column at the zoom %f, the view moved to %i: same centre as its step on the screen, as wide as the column', async (zoom, x) => {
    fakeApi({});
    await show(mapWith([linked(`c${String(zoom)}`, { step_id: 's2' })]));
    tell(zoom, x);
    cells().forEach((cell, column) => {
      const stepCentre = x + (30 + column * 220 + 85) * zoom;
      const left = Number.parseFloat(cell.style.left);
      const width = Number.parseFloat(cell.style.width);
      expect(width).toBeCloseTo(220 * zoom, 6);
      expect(LANE_HEADER_WIDTH + left + width / 2).toBeCloseTo(stepCentre, 6);
    });
  });

  it('under the view in BPMN 2.0, which keeps nothing fixed at its left, the track starts at the left and the head is narrow', async () => {
    fakeApi({});
    await show(mapWith([linked('d1', { step_id: 's2' })]));
    tell(1, 16, 0);
    expect(document.querySelector<HTMLElement>('.document-strip-track')?.style.left).toBe('0px');
    expect(document.querySelector('.document-strip-head')).toHaveClass('is-narrow');
    const cell = cells()[1] as HTMLElement;
    expect(Number.parseFloat(cell.style.left) + Number.parseFloat(cell.style.width) / 2).toBeCloseTo(16 + 250 + 85, 6);
  });

  it('the wheel over the strip moves the view sideways, by the view itself', async () => {
    fakeApi({});
    await show(mapWith([linked('e1', { step_id: 's2' })]));
    const moved: number[] = [];
    tell(1, 184, LANE_HEADER_WIDTH, (pixels) => moved.push(pixels));
    fireEvent.wheel(screen.getByTestId('document-strip'), { deltaY: 40 });
    fireEvent.wheel(screen.getByTestId('document-strip'), { deltaX: -15, deltaY: 40 });
    expect(moved).toEqual([40, -15]);
  });
});

describe('the piles and the images of the map', () => {
  const three = () => mapWith([linked('p1', { step_id: 's2' }, 'Un.png'), linked('p2', { step_id: 's2' }, 'Deux.png'), linked('p3', { step_id: 's2' }, 'Trois.png'), linked('p4', {}, 'Plan du site.png')]);

  it('a step with several images keeps what fits and piles the others with their count; at a small zoom the pile alone, with the count of all', async () => {
    fakeApi({});
    await show(three());
    tell(1, 184);
    const cell = () => cells()[1] as HTMLElement;
    expect(thumbsOf(cell())).toEqual(['Un.png, étape VIS-E002 Vérifier la demande']);
    expect([within(cell()).getByTestId('document-pile').textContent, within(cell()).getByTestId('document-pile').getAttribute('aria-label')]).toEqual(['+2', 'Voir les 3 images de la colonne']);
    tell(0.4, 184);
    expect(thumbsOf(cell())).toEqual([]);
    expect(within(cell()).getByTestId('document-pile')).toHaveTextContent(/^3$/);
    tell(2, 184);
    expect(thumbsOf(cell())).toHaveLength(3);
    expect(within(cell()).queryByTestId('document-pile')).toBeNull();
  });

  it('a pile opens the tray of its cell, every image named, closed by Escape or its button; a thumbnail of the tray is read as one of the strip', async () => {
    fakeApi({});
    await show(three());
    tell(0.4, 184);
    const pile = within(cells()[1] as HTMLElement).getByTestId('document-pile');
    expect(pile).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(pile);
    const tray = screen.getByRole('group', { name: 'Images de la colonne' });
    expect(pile).toHaveAttribute('aria-expanded', 'true');
    expect([...tray.querySelectorAll('.document-thumb-name')].map((name) => name.textContent)).toEqual(['Un.png', 'Deux.png', 'Trois.png']);
    fireEvent.click(within(tray).getAllByTestId('document-thumb')[1] as HTMLElement);
    expect(documentReading.getState().reading).toEqual({ mapId: MAP_ID, imageId: 'p2', stepId: 's2' });
    fireEvent.keyDown(tray, { key: 'Escape' });
    expect(screen.queryByTestId('document-tray')).toBeNull();
    // The reading window opened by the thumbnail made the canvas tell its own place again (A.7): the place of the test is told anew.
    tell(0.4, 184);
    fireEvent.click(within(cells()[1] as HTMLElement).getByTestId('document-pile'));
    fireEvent.click(screen.getByTestId('document-tray-close'));
    expect(screen.queryByTestId('document-tray')).toBeNull();
  });

  it('the images of the map that no step shows have their place at the head of the strip, named as such; the one of a remainder is not said free', async () => {
    fakeApi({});
    await show(mapWith([linked('m1', {}, 'Plan du site.png'), linked('m2', { step_id: null, document_id: 'd9' }, 'Bordereau.png'), linked('m3', { step_id: 's2' })]));
    const lot = screen.getByRole('group', { name: 'Images de la carte' });
    expect(thumbsOf(lot)).toEqual(['Plan du site.png, image de la carte', 'Bordereau.png, document à ranger']);
    expect(within(lot).queryByTestId('document-pile')).toBeNull();
    tell(1, 184);
    expect(cells().flatMap(thumbsOf)).toHaveLength(1);
  });
});

describe('many images of the map', () => {
  it('are piled at the head with their count, the tray showing them all', async () => {
    fakeApi({});
    await show(mapWith(['q1', 'q2', 'q3', 'q4', 'q5'].map((id) => linked(id))));
    const lot = screen.getByRole('group', { name: 'Images de la carte' });
    expect(within(lot).getByTestId('document-pile')).toHaveTextContent(/^\+\d$/);
    // The pile and its tray are those of the map: never said of a column (relecture M3).
    const pile = within(lot).getByTestId('document-pile');
    expect([pile.getAttribute('aria-label'), pile.getAttribute('title')]).toEqual(['Voir les 5 images de la carte', 'Voir les 5 images de la carte']);
    fireEvent.click(pile);
    expect(thumbsOf(screen.getByTestId('document-tray'))).toHaveLength(5);
    expect(screen.getByTestId('document-tray').getAttribute('aria-label')).toBe('Images de la carte');
  });
});

/** Three images under VIS-E002 and many of the map: piles at the head and in the cell. */
const piled = () => mapWith([linked('p1', { step_id: 's2' }, 'Un.png'), linked('p2', { step_id: 's2' }, 'Deux.png'), linked('p3', { step_id: 's2' }, 'Trois.png'), linked('p4', {}, 'Plan du site.png')]);
const pileOf = (rank: number) => within(cells()[rank] as HTMLElement).getByTestId('document-pile');

describe('the keyboard in the strip (relecture M2 and M3)', () => {

  it('a thumbnail focused out of the sight of the track brings its cell in sight by the view itself, the map and the strip moving together; one hidden under the narrow head of the view in BPMN 2.0 as well', async () => {
    fakeApi({});
    await show(mapWith([linked('f1', { step_id: 's1' }), linked('f4', { step_id: 's4' })]));
    const moves: number[] = [];
    const move = (pixels: number) => { moves.push(pixels); };
    // The track is 1016 px wide. The first column starts 595 px left of it; the last one stands whole in it.
    tell(1, 184 - 600, LANE_HEADER_WIDTH, move);
    focusOn(thumbOf('f4'));
    expect(moves).toEqual([]);
    focusOn(thumbOf('f1'));
    expect(moves).toEqual([-595]);
    // The last column ends 269 px right of the track.
    tell(1, 184 + 400, LANE_HEADER_WIDTH, move);
    focusOn(thumbOf('f4'));
    expect(moves).toEqual([-595, 269]);
    // Under the view in BPMN 2.0 the track starts at the left of the strip, where the narrow head covers 60 px: a cell at 25 px is under it.
    tell(1, 20, 0, move);
    focusOn(thumbOf('f1'));
    expect(moves).toEqual([-595, 269, -35]);
    // A press of the pointer on a thumbnail cut by the edge moves nothing: the thumbnail stays under the pointer.
    tell(1, 184 - 600, LANE_HEADER_WIDTH, move);
    act(() => { (document.activeElement as HTMLElement | null)?.blur(); });
    fireEvent.pointerDown(thumbOf('f1'));
    act(() => { thumbOf('f1').focus(); });
    fireEvent.pointerUp(thumbOf('f1'));
    expect(moves).toHaveLength(3);
    // A view that cannot be moved is left alone.
    tell(1, 184 - 600);
    focusOn(thumbOf('f1'));
    expect(moves).toHaveLength(3);
  });

  it('a pile opened hands the focus to its tray, named as what it controls; Tab leaves the tray for what follows the pile, Shift+Tab goes back to the pile; closed by Escape or by its button, the tray gives the focus back to its pile', async () => {
    fakeApi({});
    const { canvas } = await show(piled());
    tell(0.4, 184);
    focusOn(pileOf(1));
    fireEvent.click(pileOf(1));
    const tray = () => screen.getByTestId('document-tray');
    const inTray = () => [...tray().querySelectorAll<HTMLElement>('button')];
    expect([tray().id === '', pileOf(1).getAttribute('aria-controls') === tray().id]).toEqual([false, true]);
    expect(document.activeElement).toBe(inTray()[0]);
    fireEvent.keyDown(inTray()[0] as HTMLElement, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(pileOf(1));
    fireEvent.keyDown(pileOf(1), { key: 'Tab' });
    expect(document.activeElement).toBe(inTray()[0]);
    // After the last button of the tray comes what follows the pile in the strip, not the end of the page: here the button of the next cell (a cell its pile fills has none).
    focusOn(inTray().at(-1) as HTMLElement);
    fireEvent.keyDown(inTray().at(-1) as HTMLElement, { key: 'Tab' });
    expect(document.activeElement).toBe(within(cells()[2] as HTMLElement).getByTestId('document-add'));
    focusOn(inTray()[1] as HTMLElement);
    fireEvent.keyDown(inTray()[1] as HTMLElement, { key: 'Escape' });
    expect([screen.queryByTestId('document-tray'), document.activeElement === pileOf(1), pileOf(1).hasAttribute('aria-controls')]).toEqual([null, true, false]);
    fireEvent.click(pileOf(1));
    fireEvent.click(screen.getByTestId('document-tray-close'));
    expect([screen.queryByTestId('document-tray'), document.activeElement === pileOf(1)]).toEqual([null, true]);
    // The focus left on the map stays there when Escape closes the tray.
    fireEvent.click(pileOf(1));
    const step = canvas.querySelector<HTMLElement>('.react-flow__node[data-id="s3"]') as HTMLElement;
    focusOn(step);
    fireEvent.keyDown(step, { key: 'Escape' });
    expect([screen.queryByTestId('document-tray'), document.activeElement === step]).toEqual([null, true]);
  });
});

describe('the tray of a pile and the map shown (relecture M3)', () => {
  it('a tray left open follows neither to the other view of the map nor to another map', async () => {
    fakeApi({});
    const { editor } = await show(piled());
    tell(0.4, 184);
    fireEvent.click(pileOf(1));
    expect(screen.getByTestId('document-tray')).toBeInTheDocument();
    // The view in BPMN 2.0 takes the place of the canvas: its strip starts closed.
    tell(0.4, 20, 0);
    expect(screen.queryByTestId('document-tray')).toBeNull();
    fireEvent.click(pileOf(1));
    expect(screen.getByTestId('document-tray')).toBeInTheDocument();
    // A detailed map entered while the strip stays: the tray of the same column does not open by itself.
    const other = '0190a1b2-0000-7000-8000-00000000d0e1';
    act(() => { editor.store.setState({ map: { ...piled(), id: other } }); });
    tell(0.4, 20, 0, null, other);
    expect(cells()).toHaveLength(4);
    expect(screen.queryByTestId('document-tray')).toBeNull();
  });
});

describe('a click on a thumbnail', () => {
  it('names the image to the reading window (task A.7) and marks the thumbnail and the lot of its step; nothing is written', async () => {
    const sent = fakeApi({});
    await show(mapWith([linked('r1', { step_id: 's2' }), linked('r2', { step_id: 's4' })]));
    tell(1, 184);
    const thumb = within(cells()[1] as HTMLElement).getByTestId('document-thumb');
    expect(thumb).not.toHaveAttribute('aria-current');
    fireEvent.click(thumb);
    expect(documentReading.getState().reading).toEqual({ mapId: MAP_ID, imageId: 'r1', stepId: 's2' });
    expect(within(cells()[1] as HTMLElement).getByTestId('document-thumb')).toHaveAttribute('aria-current', 'true');
    expect(within(cells()[1] as HTMLElement).getByTestId('document-lot')).toHaveClass('is-on');
    expect(within(cells()[3] as HTMLElement).getByTestId('document-lot')).not.toHaveClass('is-on');
    expect(sent.filter((call) => call.method !== 'GET')).toEqual([]);
  });
});

describe('what a thumbnail draws', () => {
  it('the thumbnail of the host when the image has one; the whole image, reduced, when it has none or when its thumbnail is not read', async () => {
    readThumbnail.mockImplementation((id) => (id === 't3' ? Promise.reject(new Error('404')) : Promise.resolve(new Blob(['small']))));
    const sent = fakeApi({ 'GET /api/attachments/t2/content': BYTES, 'GET /api/attachments/t3/content': BYTES });
    await show(mapWith([linked('t1', { step_id: 's1' }), linked('t2', { step_id: 's2', has_thumbnail: false }), linked('t3', { step_id: 's3' })], { rights: MAP_RIGHTS.reader }));
    tell(1, 184);
    await waitFor(() => { expect(document.querySelectorAll('.document-thumb img')).toHaveLength(3); });
    expect(readThumbnail.mock.calls.map(([id]) => id).sort()).toEqual(['t1', 't3']);
    expect(sent.map((call) => call.path).sort()).toEqual(['/api/attachments/t2/content', '/api/attachments/t3/content']);
    const picture = document.querySelector<HTMLImageElement>('.document-thumb img');
    expect([picture?.getAttribute('alt'), picture?.getAttribute('height'), picture?.getAttribute('width')]).toEqual(['', '86', '129']);
  });

  it('no address is drawn that the page gave back (relecture m1): the blank while the thumbnail is made, while the one just written is read, and when neither it nor the whole image can be read; the whole image is never read to be drawn meanwhile', async () => {
    browserDraws();
    const host = { written: false };
    const late: { fail: (error: Error) => void } = { fail: () => undefined };
    writeThumbnail.mockReset().mockImplementation(() => {
      host.written = true;
      return Promise.resolve(replyOf(null, { ids: ['k7'] }));
    });
    // The host has no thumbnail of k7 (asked before the write); the one written is then read, and that reading is held.
    readThumbnail.mockReset().mockImplementation(() => (host.written ? new Promise<Blob>((_resolve, reject) => { late.fail = reject; }) : Promise.reject(new Error('404'))));
    // The whole image is served once, to who makes the thumbnail; asked again when the thumbnail cannot be read, it is refused.
    const sent = fakeApi({ 'GET /api/attachments/k7/content': [BYTES, { refused: 404, code: 'INTROUVABLE', message: 'Introuvable.' }] });
    await show(mapWith([linked('k7', { step_id: 's2', has_thumbnail: false })]));
    tell(1, 184);
    const drawn = () => [...document.querySelectorAll<HTMLImageElement>('.document-thumb img')].map((image) => image.getAttribute('src') ?? '');
    // The thumbnail is on its way: the image is read whole once, by who makes it small, and nothing is drawn of it meanwhile.
    await waitFor(() => { expect(writeThumbnail).toHaveBeenCalledTimes(1); });
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect([drawn(), document.querySelectorAll('.document-thumb-blank').length, callsTo(sent, 'GET', '/api/attachments/k7/content').length]).toEqual([[], 1, 1]);
    act(() => { late.fail(new Error('500')); });
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    // The thumbnail written cannot be read: the whole image is asked then, and refused; no address was made, none is left.
    expect([drawn(), document.querySelectorAll('.document-thumb-blank').length, callsTo(sent, 'GET', '/api/attachments/k7/content').length, urls.revoked]).toEqual([[], 1, 2, []]);
  });

  it('the whole image drawn leaves the page as soon as its thumbnail is on its way: its address given back is not left drawn', async () => {
    browserDraws();
    const late: { fail: (error: Error) => void } = { fail: () => undefined };
    readThumbnail.mockReset().mockImplementation(() => new Promise<Blob>((_resolve, reject) => { late.fail = reject; }));
    fakeApi({ 'GET /api/attachments/k9/content': BYTES });
    const image = linked('k9', { step_id: 's2', has_thumbnail: false });
    // Who may not write catches nothing up: the image is drawn whole.
    await show(mapWith([image], { rights: MAP_RIGHTS.reader }));
    tell(1, 184);
    const drawn = () => [...document.querySelectorAll<HTMLImageElement>('.document-thumb img')].map((picture) => picture.getAttribute('src') ?? '');
    await waitFor(() => { expect(drawn()).toHaveLength(1); });
    const [whole] = drawn();
    // The thumbnail is asked for elsewhere in the page (another view of the same visit): the host is asked, and its answer is held.
    act(() => { void thumbnails.catchUp([image], true); });
    await waitFor(() => { expect(urls.revoked).toEqual([whole]); });
    expect([drawn(), document.querySelectorAll('.document-thumb-blank').length]).toEqual([[], 1]);
    act(() => { late.fail(new Error('404')); });
  });

  it('an image left while its thumbnail is read asks nothing more: the reading called off is not taken for a thumbnail that cannot be read', async () => {
    const late: { fail: (error: Error) => void } = { fail: () => undefined };
    readThumbnail.mockReset().mockImplementation(() => new Promise<Blob>((_resolve, reject) => { late.fail = reject; }));
    const sent = fakeApi({ 'GET /api/attachments/k2/content': BYTES });
    await show(mapWith([linked('k2', { step_id: 's2' })], { rights: MAP_RIGHTS.reader }));
    tell(1, 184);
    await waitFor(() => { expect(readThumbnail).toHaveBeenCalledTimes(1); });
    // The strip hidden: the thumbnail leaves the page, its reading is called off.
    fireEvent.keyDown(document.body, { key: 'd' });
    act(() => { late.fail(new DOMException('Aborted', 'AbortError')); });
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(callsTo(sent, 'GET', '/api/attachments/k2/content')).toEqual([]);
  });
});

describe('the catch-up of the thumbnails', () => {
  it('who may write gives its thumbnail to an image that has none, once, after the host said it has none; the page takes no version from the answer and does not read the map again, and then draws the thumbnail', async () => {
    browserDraws();
    // Asked before the write, the host has no thumbnail of k1; then it has the one written.
    const host = { written: false };
    writeThumbnail.mockReset().mockImplementation(() => {
      host.written = true;
      return Promise.resolve(replyOf(null, { ids: ['k1'], structure_version: 12 }));
    });
    readThumbnail.mockReset().mockImplementation((id) => (id === 'k1' && !host.written ? Promise.reject(new Error('404')) : Promise.resolve(new Blob(['small'], { type: 'image/webp' }))));
    const sent = fakeApi({ 'GET /api/attachments/k1/content': BYTES });
    let reads = 0;
    const map = mapWith([linked('k1', { step_id: 's2', has_thumbnail: false }), linked('k2', { step_id: 's4' })]);
    const { editor } = await show(map);
    editor.store.subscribe((state, before) => { if (state.loading && !before.loading) reads += 1; });
    const version = editor.store.getState().map?.structure_version;
    await waitFor(() => { expect(writeThumbnail.mock.calls.map(([id, blob]) => [id, blob.type])).toEqual([['k1', 'image/webp']]); });
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    // A thumbnail is no change of the structure: whatever version the answer carries, the page keeps the one of its map.
    expect([version, editor.store.getState().map?.structure_version]).toEqual([map.structure_version, map.structure_version]);
    expect('adoptVersion' in editor.store.getState()).toBe(false);
    expect(reads).toBe(0);
    expect(editor.store.getState().map?.attachments).toHaveLength(2);
    await waitFor(() => { expect(readThumbnail.mock.calls.map(([id]) => id)).toContain('k1'); });
    // The map shown again, the strip hidden and shown: nothing more is asked.
    fireEvent.keyDown(document.body, { key: 'd' });
    fireEvent.keyDown(document.body, { key: 'd' });
    await act(() => editor.reload());
    expect(writeThumbnail).toHaveBeenCalledTimes(1);
    // The whole image is read once, to be made small; never a second time to be drawn while its thumbnail is on its way.
    expect(callsTo(sent, 'GET', '/api/attachments/k1/content')).toHaveLength(1);
  });

  it('a host that refuses the thumbnail is asked once, no loop: the image stays shown whole', async () => {
    browserDraws();
    writeThumbnail.mockReset().mockRejectedValue(new Error('422'));
    readThumbnail.mockReset().mockRejectedValue(new Error('404'));
    fakeApi({ 'GET /api/attachments/k5/content': BYTES });
    const { editor } = await show(mapWith([linked('k5', { step_id: 's2', has_thumbnail: false })]));
    await waitFor(() => { expect(writeThumbnail).toHaveBeenCalledTimes(1); });
    await act(() => editor.reload());
    fireEvent.keyDown(document.body, { key: 'd' });
    fireEvent.keyDown(document.body, { key: 'd' });
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(writeThumbnail).toHaveBeenCalledTimes(1);
    // Asked once before the one write, never read to be drawn: the image has none.
    expect(readThumbnail).toHaveBeenCalledTimes(1);
  });

  it('two pages on one map: the thumbnail the other page wrote meanwhile is found and drawn, nothing is read whole nor written here', async () => {
    browserDraws();
    const sent = fakeApi({ 'GET /api/attachments/k6/content': BYTES });
    await show(mapWith([linked('k6', { step_id: 's2', has_thumbnail: false })]));
    await waitFor(() => { expect(readThumbnail.mock.calls.length).toBeGreaterThanOrEqual(2); });
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(writeThumbnail).not.toHaveBeenCalled();
    // Not one exchange with the host but the thumbnail asked: the whole image the route below would serve is never read, to be drawn or to be made small.
    expect(sent.map((call) => `${call.method} ${call.path}`)).toEqual([]);
    await waitFor(() => { expect(document.querySelectorAll('.document-thumb img')).toHaveLength(1); });
  });

  it.each([['a reader', MAP_RIGHTS.reader], ['a contributor', MAP_RIGHTS.contributor]])('%s sees the strip and writes nothing: no thumbnail made, no gesture but looking', async (_who, rights) => {
    browserDraws();
    const sent = fakeApi({ 'GET /api/attachments/k8/content': BYTES });
    await show(mapWith([linked('k8', { step_id: 's2', has_thumbnail: false })], { rights }));
    tell(1, 184);
    await waitFor(() => { expect(document.querySelectorAll('.document-thumb img')).toHaveLength(1); });
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(writeThumbnail).not.toHaveBeenCalled();
    // One exchange through the routes, and it only reads: the whole image, drawn reduced since nobody here may make its thumbnail.
    expect(sent.map((call) => `${call.method} ${call.path}`)).toEqual(['GET /api/attachments/k8/content']);
    const strip = screen.getByTestId('document-strip');
    expect([...strip.querySelectorAll('button')].map((button) => button.dataset.testid)).toEqual(['document-thumb']);
    expect(strip.querySelector('input, [contenteditable], [draggable="true"]')).toBeNull();
  });
});

describe('the strip shown or hidden (E.1)', () => {
  it('D hides it and shows it again, for this browser; the button « Documents » of the zone « Atelier » says its state and does the same', async () => {
    fakeApi({});
    const { storage, editor } = await show(mapWith([linked('h1', { step_id: 's2' })]));
    const button = screen.getByTestId('ribbon-documents');
    expect(within(screen.getByTestId('ribbon-group-workshop')).getAllByRole('button').map((item) => item.dataset.testid)).toEqual(['ribbon-notes', 'ribbon-documents']);
    expect([screen.queryByTestId('document-strip') !== null, button.getAttribute('aria-pressed')]).toEqual([true, 'true']);
    fireEvent.keyDown(document.body, { key: 'd' });
    expect([screen.queryByTestId('document-strip'), screen.getByTestId('ribbon-documents').getAttribute('aria-pressed'), storage.written.get('app.showDocuments')]).toEqual([null, 'false', '0']);
    fireEvent.keyDown(document.body, { key: 'D', shiftKey: true });
    expect([screen.queryByTestId('document-strip') !== null, storage.written.get('app.showDocuments')]).toEqual([true, '1']);
    fireEvent.click(screen.getByTestId('ribbon-documents'));
    expect([screen.queryByTestId('document-strip'), editor.preferences.getState().showDocuments]).toEqual([null, false]);
    // With Ctrl, D is not the strip.
    fireEvent.keyDown(document.body, { key: 'd', ctrlKey: true });
    expect(editor.preferences.getState().showDocuments).toBe(false);
  });

  it('hidden in the browser, it is not drawn at the opening and nothing is read for it', async () => {
    const sent = fakeApi({});
    await show(mapWith([linked('h2', { step_id: 's2', has_thumbnail: false })]), { 'app.showDocuments': '0' });
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect([screen.queryByTestId('document-strip'), sent, readThumbnail.mock.calls]).toEqual([null, [], []]);
  });

  it('« Notes » stands in « Atelier » always: greyed with its reason on a map without note, where N does nothing; with notes, N hides and shows them', async () => {
    fakeApi({});
    const bare = await show(mapWith([]));
    expect(screen.getByTestId('ribbon-notes')).toBeDisabled();
    expect(screen.getByTestId('ribbon-notes').getAttribute('title')).toContain('Aucune note sur cette carte.');
    fireEvent.keyDown(document.body, { key: 'n' });
    expect(bare.editor.preferences.getState().hideNotes).toBe(false);
  });

  it('with notes, N hides them and shows them again, the button of the ribbon following', async () => {
    fakeApi({});
    const { editor } = await show(sampleMap({ notes: [noteOf('n1')] }));
    expect([screen.getByTestId('ribbon-notes').hasAttribute('disabled'), screen.getByTestId('ribbon-notes').getAttribute('aria-pressed')]).toEqual([false, 'true']);
    fireEvent.keyDown(document.body, { key: 'n' });
    expect([editor.preferences.getState().hideNotes, screen.getByTestId('ribbon-notes').getAttribute('aria-pressed')]).toEqual([true, 'false']);
    fireEvent.keyDown(document.body, { key: 'N', shiftKey: true });
    expect(editor.preferences.getState().hideNotes).toBe(false);
  });

  it('a map without image shows the strip to who may join one, empty and counted; to a reader, nothing', async () => {
    fakeApi({});
    await show(mapWith([]));
    expect(screen.getByTestId('document-count')).toHaveTextContent('0 image');
    expect(screen.queryByTestId('document-thumb')).toBeNull();
  });

  it('a reader of a map without image has no strip, and still the button', async () => {
    fakeApi({});
    await show(mapWith([], { rights: MAP_RIGHTS.reader }));
    expect([screen.queryByTestId('document-strip'), screen.getByTestId('ribbon-documents').hasAttribute('disabled')]).toEqual([null, false]);
  });
});

describe('the map read again (server mode)', () => {
  it('the strip is drawn from the map alone: an image linked by someone else is under its step at the next reading', async () => {
    fakeApi({});
    const before = mapWith([linked('z1', { step_id: 's2' })]);
    const after = mapWith([linked('z1', { step_id: 's4' }), linked('z2', { step_id: 's1' }, 'Nouveau.png')], { structure_version: 9 });
    const { editor } = await show(before, {}, after);
    tell(2, 184);
    expect(cells().map((cell) => thumbsOf(cell).length)).toEqual([0, 1, 0, 0]);
    await act(() => editor.reload());
    tell(2, 184);
    expect(cells().map((cell) => thumbsOf(cell).length)).toEqual([1, 0, 0, 1]);
    expect(screen.getByTestId('document-count')).toHaveTextContent('2 images');
  });
});

describe('the press of the pointer on the track (counter-check, minor m1)', () => {
  it('a press on the track released out of it, or cancelled, is over: the next focus by the keyboard brings its cell in sight', async () => {
    fakeApi({});
    await show(mapWith([linked('f1', { step_id: 's1' }), linked('f4', { step_id: 's4' })]));
    const moves: number[] = [];
    tell(1, 184 - 600, LANE_HEADER_WIDTH, (pixels: number) => { moves.push(pixels); });
    const track = document.querySelector<HTMLElement>('.document-strip-track') as HTMLElement;
    // Pressed on an empty place of the track, nothing focused, released on the page out of the track.
    fireEvent.pointerDown(track);
    fireEvent.pointerUp(document.body);
    focusOn(thumbOf('f1'));
    expect(moves).toEqual([-595]);
    // Pressed again, then cancelled by the browser (a gesture of the system took the pointer), out of the track as well.
    tell(1, 184 - 600, LANE_HEADER_WIDTH, (pixels: number) => { moves.push(pixels); });
    act(() => { (document.activeElement as HTMLElement | null)?.blur(); });
    fireEvent.pointerDown(track);
    fireEvent.pointerCancel(document.body);
    focusOn(thumbOf('f1'));
    expect(moves).toEqual([-595, -595]);
    // A press still held keeps the thumbnail under the pointer.
    act(() => { (document.activeElement as HTMLElement | null)?.blur(); });
    fireEvent.pointerDown(thumbOf('f1'));
    act(() => { thumbOf('f1').focus(); });
    expect(moves).toHaveLength(2);
    fireEvent.pointerUp(document.body);
  });

  it('the strip gone while a press is held leaves nothing listening on the window (review of the state of the page, minor m1)', async () => {
    fakeApi({});
    const heard: { type: string; signal: AbortSignal | undefined }[] = [];
    const listen = window.addEventListener.bind(window);
    vi.spyOn(window, 'addEventListener').mockImplementation((type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) => {
      if (type === 'pointerup' || type === 'pointercancel') heard.push({ type, signal: typeof options === 'object' ? options.signal : undefined });
      listen(type, listener, options);
    });
    await show(mapWith([linked('f1', { step_id: 's1' })]));
    tell(1, 0);
    // Pressed on the track and held, then the strip is hidden by its key: the press is never released over it.
    fireEvent.pointerDown(document.querySelector<HTMLElement>('.document-strip-track') as HTMLElement);
    expect(heard.map((listener) => listener.type).sort()).toEqual(['pointercancel', 'pointerup']);
    fireEvent.keyDown(document.body, { key: 'd' });
    expect(screen.queryByTestId('document-strip')).toBeNull();
    expect(heard.map((listener) => listener.signal?.aborted)).toEqual([true, true]);
  });
});
