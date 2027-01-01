// stripSameCommit.test.tsx
// The thumbnails of the strip drawn in the same pass as the strip itself (3.7, review 1516, minor m1): an image of the map without step, the strip shown by its key on a map already drawn, a map read again with the strip open; the strip asks for the thumbnails before any of its images reads, so the whole image is never read to be drawn and called off at once.

import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { captureDownloads } from '../../../test/downloads.ts';
import { memoryStorage, showEditorWith } from '../../../test/editor.tsx';
import { callsTo, fakeApi } from '../../../test/fakeApi.ts';
import { MAP_ID, replyOf, sampleMap } from '../../../test/maps.ts';
import { imageOf, notesInFrench } from '../../../test/workshopNotes.ts';
import { LANE_HEADER_WIDTH } from '../model/geometry/constants.ts';
import { imageApi } from './imageApi.ts';
import { documentReading } from './reading.ts';
import { columnsOf } from './stripModel.ts';
import { stripPlace } from './stripPlace.ts';

// The two exchanges of the thumbnail are watched here; their routes have their own essays (imageApi.test.ts).
vi.mock('./imageApi.ts', async (original) => {
  const real = await original<typeof import('./imageApi.ts')>();
  return { ...real, imageApi: { ...real.imageApi, thumbnail: vi.fn(), writeThumbnail: vi.fn() } };
});

const readThumbnail = vi.mocked(imageApi.thumbnail);
const writeThumbnail = vi.mocked(imageApi.writeThumbnail);
const BYTES = { blob: new Blob(['png'], { type: 'image/png' }) };
const SMALL = () => new Blob(['small'], { type: 'image/webp' });

/** An image without thumbnail, of a step or of the map alone. An identifier of its own per test: a thumbnail is tried once for the visit, and the visit is this file. */
const bare = (id: string, stepId: string | null) => ({ ...imageOf(id), has_thumbnail: false, step_id: stepId });

/** The view told by hand, as the canvas tells it: the four steps of the sample map, each in its column. */
const STEPS = [0, 1, 2, 3].map((column) => ({ code: `VIS-E00${String(column + 1)}`, box: { x: 30 + column * 220, y: 30, width: 170, height: 64 } }));
const tell = () => {
  act(() => { stripPlace.setState({ place: { mapId: MAP_ID, columns: columnsOf(STEPS), view: { x: 184, y: 0, zoom: 1 }, width: 1200, head: LANE_HEADER_WIDTH, move: null } }); });
};
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 20)));
const drawn = () => document.querySelectorAll('.document-thumb img').length;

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
  browserDraws();
  readThumbnail.mockReset().mockResolvedValue(SMALL());
  writeThumbnail.mockReset().mockRejectedValue(new Error('not expected'));
  documentReading.getState().read(null);
});

afterEach(() => {
  urls.restore();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('a thumbnail drawn in the same pass as the strip (review 1516, minor m1)', () => {
  it('an image of the map without step, drawn at the head as soon as the strip is: its thumbnail found at the host is drawn, the whole image is never asked', async () => {
    const sent = fakeApi({ 'GET /api/attachments/q1/content': BYTES });
    await showEditorWith({ storage: memoryStorage({}) }, sampleMap({ attachments: [bare('q1', null)] }));
    // Drawn at the head whatever the canvas told: no place of the view is waited for.
    expect(screen.getByTestId('document-map-lot').querySelectorAll('[data-testid="document-thumb"][data-image="q1"]')).toHaveLength(1);
    await waitFor(() => { expect(drawn()).toBe(1); });
    await settle();
    expect(writeThumbnail).not.toHaveBeenCalled();
    // Not one exchange through the routes below: the reading of the whole image, even called off at once, would be listed here.
    expect(sent.map((call) => `${call.method} ${call.path}`)).toEqual([]);
  });

  it('the strip hidden at the opening and shown by its key on a map already drawn: the whole image is read once, by who makes the thumbnail, never a second time to be drawn', async () => {
    const host = { written: false };
    writeThumbnail.mockReset().mockImplementation(() => {
      host.written = true;
      return Promise.resolve(replyOf(null, { ids: ['q2'] }));
    });
    // Asked before the write, the host has no thumbnail of q2; then it has the one written.
    readThumbnail.mockReset().mockImplementation(() => (host.written ? Promise.resolve(SMALL()) : Promise.reject(new Error('404'))));
    const sent = fakeApi({ 'GET /api/attachments/q2/content': BYTES });
    await showEditorWith({ storage: memoryStorage({ 'app.showDocuments': '0' }) }, sampleMap({ attachments: [bare('q2', 's2')] }));
    tell();
    await settle();
    expect([screen.queryByTestId('document-strip'), sent.length, readThumbnail.mock.calls.length]).toEqual([null, 0, 0]);
    // The view is known already: the thumbnail is drawn in the pass that draws the strip.
    fireEvent.keyDown(document.body, { key: 'd' });
    expect(document.querySelectorAll('[data-testid="document-thumb"][data-image="q2"]')).toHaveLength(1);
    await waitFor(() => { expect(writeThumbnail).toHaveBeenCalledTimes(1); });
    await waitFor(() => { expect(drawn()).toBe(1); });
    await settle();
    expect(sent.map((call) => `${call.method} ${call.path}`)).toEqual(['GET /api/attachments/q2/content']);
  });

  it('the map read again with the strip open shows an image joined elsewhere without thumbnail: found at the host, it is drawn and the whole image is never asked', async () => {
    const sent = fakeApi({ 'GET /api/attachments/q3/content': BYTES });
    const { editor } = await showEditorWith({ storage: memoryStorage({}) }, sampleMap({ attachments: [] }), sampleMap({ attachments: [bare('q3', 's2')], structure_version: 9 }));
    tell();
    expect(screen.queryByTestId('document-thumb')).toBeNull();
    await act(() => editor.reload());
    await waitFor(() => { expect(drawn()).toBe(1); });
    await settle();
    expect(writeThumbnail).not.toHaveBeenCalled();
    expect(callsTo(sent, 'GET', '/api/attachments/q3/content')).toEqual([]);
  });
});
