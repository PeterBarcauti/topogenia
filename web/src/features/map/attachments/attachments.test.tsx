// attachments.test.tsx
// The images joined to a map (3.6, lot 13, grid of task 13.26, essay 3): joined through the preparation of an attachment, which keeps the format, the size and the name that follows it, looked at, replaced, removed; every refusal said, an image that cannot be read named with a way out.

import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fileOf, heic, png } from '../../../test/capturePhotos.ts';
import { captureDownloads } from '../../../test/downloads.ts';
import { memoryStorage, settleTexts, showEditor, showEditorWith } from '../../../test/editor.tsx';
import { callsTo, fakeApi, type FakeReply, type FakeRoutes } from '../../../test/fakeApi.ts';
import { MAP_ID, replyOf } from '../../../test/maps.ts';
import { imageOf, MAP_RIGHTS, notedMap, notesInFrench } from '../../../test/workshopNotes.ts';
import { fileGroupOf } from '../state/commands/fileMenu.ts';

const PATH = `/api/maps/${MAP_ID}/attachments`;
const withImages = (...images: ReturnType<typeof imageOf>[]) => notedMap([], { attachments: images });
const done = (map: ReturnType<typeof notedMap>, overrides = {}): FakeReply => ({ json: replyOf(map, overrides) });
const BYTES: FakeReply = { blob: new Blob(['png'], { type: 'image/png' }) };

/** What the browser draws of an image, in place of the canvas jsdom has not: its size, the format asked, whether a paper was painted under it. */
interface Drawn { readonly width: number; readonly height: number; readonly type: string; readonly painted: boolean }
const drawn: Drawn[] = [];

/** The browser of the test decodes an image at the size given and writes it in as many bytes as said, a few by default. */
function browserDraws(width: number, height: number, bytes = 5): void {
  class Picture {
    readonly width = width;
    readonly height = height;
    close(): void {
      // Nothing to free in the tests.
    }
  }
  vi.stubGlobal('ImageBitmap', Picture);
  vi.stubGlobal('createImageBitmap', () => Promise.resolve(new Picture()));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function context(this: HTMLCanvasElement) {
    return { fillRect: () => { this.dataset.painted = 'yes'; }, drawImage: () => undefined, measureText: (text: string) => ({ width: text.length * 6 }) } as unknown as null;
  });
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function toBlob(this: HTMLCanvasElement, give, type = 'image/png') {
    drawn.push({ width: this.width, height: this.height, type, painted: this.dataset.painted === 'yes' });
    const blob = new Blob(['ecrit'], { type });
    // Only its weight is made up: no megabyte is held by a test.
    Object.defineProperty(blob, 'size', { value: bytes });
    give(blob);
  });
}

let urls: ReturnType<typeof captureDownloads>;

beforeEach(async () => {
  await notesInFrench();
  drawn.length = 0;
  urls = captureDownloads();
});

afterEach(() => {
  urls.restore();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function openImages(map: ReturnType<typeof notedMap>, routes: FakeRoutes) {
  const sent = fakeApi(routes);
  // The strip of the documents (3.7), which reads the images it shows, is hidden here: these essays count what the dialog sends; the strip has its own.
  const shown = await showEditorWith({ storage: memoryStorage({ 'app.showDocuments': '0' }) }, map);
  fireEvent.click(screen.getByTestId('note-strip-images'));
  return { ...shown, sent };
}
const choose = (file: File) => { fireEvent.change(screen.getByTestId('attachments-file'), { target: { files: [file] } }); };

describe('an image joined', () => {
  it('a large PNG leaves in its size, in PNG, its transparency kept, under its name .png, with its kind', async () => {
    browserDraws(6000, 4000);
    const first = imageOf('i1');
    const { sent } = await openImages(withImages(first), { [`POST ${PATH}`]: done(withImages(first, imageOf('i2', { name: 'Schéma du mur.png' })), { id: 'i2' }) });
    fireEvent.click(screen.getByTestId('attachments-join-diagram'));
    choose(fileOf('Schéma du mur.png', png(6000, 4000), 'image/png'));
    await waitFor(() => { expect(screen.getAllByTestId('attachment')).toHaveLength(2); });
    // The image as it leaves, then its thumbnail (3.7, lot A): a WebP of 520 pixels at most, sent for the image the host just named.
    await waitFor(() => { expect(callsTo(sent, 'PUT', '/api/attachments/i2/thumbnail')).toHaveLength(1); });
    expect(drawn).toEqual([{ width: 6000, height: 4000, type: 'image/png', painted: false }, { width: 520, height: 347, type: 'image/webp', painted: false }]);
    const call = callsTo(sent, 'POST', PATH)[0];
    expect([call?.query.get('kind'), call?.headers.get('X-File-Name'), (call?.body as Blob).type]).toEqual(['diagram', encodeURIComponent('Schéma du mur.png'), 'image/png']);
    expect(screen.getAllByTestId('attachment-open').map((button) => [button.textContent, button.querySelector('bdi') !== null])).toEqual([['i1.png', true], ['Schéma du mur.png', true]]);
  });

  it('a photo of a phone the browsers do not read is refused here with what to do, nothing sent', async () => {
    const { sent } = await openImages(withImages(imageOf('i1')), {});
    fireEvent.click(screen.getByTestId('attachments-join-photo'));
    choose(fileOf('IMG_01.heic', heic()));
    expect(await screen.findByTestId('attachments-refusal')).toHaveTextContent('IMG_01.heic');
    expect(sent).toEqual([]);
  });

  it('a side past the bound is refused here with that very bound, nothing sent; a side at the bound is taken, brought down to what a canvas draws', async () => {
    const [first, bound] = [imageOf('i1'), 32_768];
    const { sent } = await openImages(withImages(first), { [`POST ${PATH}`]: done(withImages(first, imageOf('i2')), { id: 'i2' }) });
    fireEvent.click(screen.getByTestId('attachments-join-diagram'));
    choose(fileOf('frise.png', png(bound + 1, 300), 'image/png'));
    const refusal = await screen.findByTestId('attachments-refusal');
    expect(refusal).toHaveTextContent(/frise\.png.* 32768 px/);
    expect(refusal).not.toHaveTextContent('16384');
    expect(sent).toEqual([]);
    browserDraws(bound, 300);
    fireEvent.click(screen.getByTestId('attachments-join-diagram'));
    choose(fileOf('frise.png', png(bound, 300), 'image/png'));
    await waitFor(() => { expect(screen.getAllByTestId('attachment')).toHaveLength(2); });
    expect([screen.queryByTestId('attachments-refusal'), drawn.map(({ width, height }) => [width, height])]).toEqual([null, [[16_384, 150]]]);
  });

  it('an image that stays too heavy once brought down is refused with the 10 MB of an image joined, the bound of the host, never with the 40 of the file chosen', async () => {
    browserDraws(4000, 4000, 15 * 1024 * 1024);
    const { sent } = await openImages(withImages(imageOf('i1')), {});
    fireEvent.click(screen.getByTestId('attachments-join-diagram'));
    choose(fileOf('schema.png', png(4000, 4000), 'image/png'));
    expect((await screen.findByTestId('attachments-refusal')).textContent).toMatch(new RegExp('schema\\.png.* 10 Mo'));
    expect(sent).toEqual([]);
  });

  it.each(['PIECE_METADONNEES', 'PIECE_TROP_GROSSE', 'PIECES_LIMITE', 'PIECES_VOLUME'])('refused by %s, the dialog says it, the images stay, the buttons work again', async (code) => {
    browserDraws(800, 600);
    await openImages(withImages(imageOf('i1')), { [`POST ${PATH}`]: { refused: 400, code, message: `Refus ${code}.` } });
    fireEvent.click(screen.getByTestId('attachments-join-photo'));
    choose(fileOf('mur.png', png(800, 600), 'image/png'));
    expect(await screen.findByTestId('attachments-refusal')).toHaveTextContent(`Refus ${code}.`);
    expect([screen.getAllByTestId('attachment').length, screen.getByTestId<HTMLButtonElement>('attachments-join-photo').disabled]).toEqual([1, false]);
  });
});

describe('an image looked at, replaced, removed', () => {
  it('opened from the list in the window, then at its real size; Escape closes the view, not the list', async () => {
    await openImages(withImages(imageOf('i1', { name: 'mur.png' })), { 'GET /api/attachments/i1/content': BYTES });
    fireEvent.click(screen.getByTestId('attachment-open'));
    const image = await screen.findByTestId('attachment-viewer-image');
    expect([image.getAttribute('alt'), image.classList.contains('is-whole'), within(screen.getByTestId('attachment-viewer')).getByText('mur.png').tagName]).toEqual(['mur.png', true, 'BDI']);
    fireEvent.click(screen.getByTestId('attachment-viewer-size'));
    expect(image).not.toHaveClass('is-whole');
    fireEvent.keyDown(screen.getByTestId('attachment-viewer'), { key: 'Escape' });
    await waitFor(() => { expect(screen.queryByTestId('attachment-viewer')).toBeNull(); });
    expect([screen.queryByTestId('attachments') !== null, urls.revoked.length]).toEqual([true, 1]);
  });

  it('one that cannot be read says so with its name; its facilitator replaces it from there', async () => {
    browserDraws(800, 600);
    const [lost, found] = [imageOf('i1', { name: 'mur.png', version: 3 }), imageOf('i2', { name: 'mur-2.png' })];
    const { sent } = await openImages(withImages(lost), {
      'GET /api/attachments/i1/content': { refused: 422, code: 'PIECE_JOINTE_ILLISIBLE', message: 'L’image « mur.png » est illisible.', details: { nom: 'mur.png' } },
      'GET /api/attachments/i2/content': BYTES, 'PUT /api/attachments/i1/content': done(withImages(found), { id: 'i2' }),
    });
    fireEvent.click(screen.getByTestId('attachment-open'));
    expect(await screen.findByTestId('attachment-viewer-refusal')).toHaveTextContent('« mur.png » est illisible.');
    expect([screen.queryByTestId('attachment-viewer-remove') !== null, screen.queryByTestId('attachment-viewer-size')]).toEqual([true, null]);
    fireEvent.click(screen.getByTestId('attachment-viewer-replace'));
    choose(fileOf('mur-2.png', png(800, 600), 'image/png'));
    expect(await screen.findByTestId('attachment-viewer-image')).toHaveAttribute('alt', 'mur-2.png');
    const put = callsTo(sent, 'PUT', '/api/attachments/i1/content')[0];
    expect([put?.query.get('kind'), put?.headers.get('X-File-Name'), put?.headers.get('If-Match')]).toEqual(['photo', 'mur-2.png', '"3"']);
  });

  it('closed while the new image is made ready, the view stays closed once it has replaced the one looked at', async () => {
    browserDraws(800, 600);
    const held: (() => void)[] = [];
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((give) => { held.push(() => { give(new Blob(['ecrit'], { type: 'image/png' })); }); });
    const { sent } = await openImages(withImages(imageOf('i1')), {
      'GET /api/attachments/i1/content': BYTES, 'GET /api/attachments/i2/content': BYTES, 'PUT /api/attachments/i1/content': done(withImages(imageOf('i2', { name: 'mur-2.png' })), { id: 'i2' }),
    });
    fireEvent.click(screen.getByTestId('attachment-open'));
    fireEvent.click(screen.getByTestId('attachment-viewer-replace'));
    choose(fileOf('mur-2.png', png(800, 600), 'image/png'));
    await waitFor(() => { expect(held).toHaveLength(1); });
    fireEvent.click(screen.getByTestId('attachment-viewer-close'));
    held[0]?.();
    await waitFor(() => { expect(screen.getByTestId('attachment-open')).toHaveTextContent('mur-2.png'); });
    await settleTexts();
    expect(screen.queryByTestId('attachment-viewer')).toBeNull();
    expect(callsTo(sent, 'GET', '/api/attachments/i2/content')).toEqual([]);
  });

  it('removed once confirmed, with its version; the confirmation names it and says Ctrl+Z', async () => {
    const { sent } = await openImages(withImages(imageOf('i1', { version: 2 })), { 'DELETE /api/attachments/i1': done(withImages()) });
    fireEvent.click(screen.getByTestId('attachment-remove'));
    expect(screen.getByTestId('attachment-remove-dialog')).toHaveTextContent(/i1\.png.*Ctrl\+Z/);
    expect(sent).toEqual([]);
    fireEvent.click(screen.getByTestId('attachment-remove-dialog-confirm'));
    expect(await screen.findByTestId('attachments-none')).toBeInTheDocument();
    expect(sent.map((call) => call.headers.get('If-Match'))).toEqual(['"2"']);
  });
});

describe('the images of a map for a reader and an authorised visitor, whom the host gives the same rights', () => {
  const read = (...images: ReturnType<typeof imageOf>[]) => notedMap([], { attachments: images, rights: MAP_RIGHTS.reader });
  /** The entry of the File menu, its group opened by a click; null when it is not offered. */
  const menuEntry = async (editor: Awaited<ReturnType<typeof showEditor>>['editor']) => {
    act(() => { editor.floating.getState().open({ kind: 'menu', target: { kind: 'file' }, at: { x: 10, y: 10 } }); });
    await userEvent.click(screen.getByTestId(`menu-file-cascade-${fileGroupOf('file.images') ?? ''}`));
    return screen.queryByTestId('menu-file-file.images');
  };

  it('listed from the strip and from the File menu, opened at both sizes, never joined, replaced nor removed', async () => {
    const { editor, sent } = await openImages(read(imageOf('i1', { name: 'mur.png' })), { 'GET /api/attachments/i1/content': BYTES });
    const written = ['attachments-join-photo', 'attachments-join-diagram', 'attachment-replace', 'attachment-remove', 'attachment-viewer-replace', 'attachment-viewer-remove'];
    const offered = () => written.filter((id) => screen.queryByTestId(id) !== null);
    expect([screen.getAllByTestId('attachment').length, offered()]).toEqual([1, []]);
    fireEvent.click(screen.getByTestId('attachment-open'));
    const image = await screen.findByTestId('attachment-viewer-image');
    expect([image.getAttribute('alt'), offered()]).toEqual(['mur.png', []]);
    fireEvent.click(screen.getByTestId('attachment-viewer-size'));
    expect(image).not.toHaveClass('is-whole');
    expect(sent.map((call) => call.method)).toEqual(['GET']);
    fireEvent.click(screen.getByTestId('attachment-viewer-close'));
    fireEvent.click(screen.getByTestId('attachments-close'));
    expect(await menuEntry(editor)).toHaveTextContent('Images jointes (1)…');
  });

  it('an image that cannot be read is named to a reader, with no gesture they may not do', async () => {
    await openImages(read(imageOf('i1', { name: 'mur.png' })), { 'GET /api/attachments/i1/content': { refused: 422, code: 'PIECE_JOINTE_ILLISIBLE', message: 'L’image « mur.png » est illisible.' } });
    fireEvent.click(screen.getByTestId('attachment-open'));
    expect(await screen.findByTestId('attachment-viewer-refusal')).toHaveTextContent('« mur.png » est illisible.');
    expect([screen.queryByTestId('attachment-viewer-replace'), screen.queryByTestId('attachment-viewer-remove')]).toEqual([null, null]);
  });

  it('without an image, a reader sees neither the strip nor the entry of the menu, which a facilitator has', async () => {
    fakeApi({});
    const { editor } = await showEditor(read());
    expect([screen.queryByTestId('note-strip-images'), await menuEntry(editor)]).toEqual([null, null]);
    cleanup();
    const facilitated = await showEditor(withImages());
    expect(await menuEntry(facilitated.editor)).toHaveTextContent('Images jointes (0)…');
  });
});
