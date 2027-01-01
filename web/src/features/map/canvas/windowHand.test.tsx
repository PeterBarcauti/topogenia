// windowHand.test.tsx
// The window that gives the hand, on the screen of a map (3.7, lot A, cadrage R10): after a copy the browser could not write to the clipboard of the system, the block wins over a capture while the window keeps the hand; the window left and found again (the event `blur` the browser sends, not a call made by the test), a capture pasted on a step is linked to it.

import { act, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { fileOf, png } from '../../../test/capturePhotos.ts';
import { memoryStorage, renderMapScreen, sourceOf } from '../../../test/editor.tsx';
import { fakeApi } from '../../../test/fakeApi.ts';
import { MAP_ID, replyOf, sampleMap } from '../../../test/maps.ts';
import { notesInFrench } from '../../../test/workshopNotes.ts';
import { clipboard, setClipboard } from '../state/clipboard.ts';
import { createMapEditor } from '../state/editor.ts';

const JOIN = `POST /api/maps/${MAP_ID}/attachments`;
const PASTE = `POST /api/maps/${MAP_ID}/paste`;
const capture = () => fileOf('image.png', png(1200, 800), 'image/png');
const settle = () => act(() => new Promise<void>((resolve) => { setTimeout(resolve, 20); }));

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

/** The sample map on its screen, the clipboard of the system refusing what is written to it. */
async function show() {
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('refused')) } });
  const map = sampleMap({ attachments: [] });
  const sent = fakeApi({
    [PASTE]: { json: replyOf(map, { ids: [] }) }, [JOIN]: { json: replyOf(map, { id: 'n1' }) }, 'PUT /api/attachments/n1/thumbnail': { json: replyOf(null, { id: 'n1', ids: ['n1'] }) },
  });
  const editor = createMapEditor({ source: sourceOf(map, map, map), storage: memoryStorage({}), notify: () => undefined, navigate: () => undefined });
  const { container } = renderMapScreen({ mapId: MAP_ID, editor });
  const canvas = await within(container).findByTestId('map-canvas');
  const choose = (step: string) => { act(() => { editor.store.setState({ selection: { steps: [step], flows: [] } }); }); };
  /** Ctrl+V as the browser plays it: the key, then the paste it sends with what the clipboard of the system holds. */
  const ctrlV = (...files: File[]) => {
    fireEvent.keyDown(canvas, { key: 'v', ctrlKey: true });
    fireEvent.paste(canvas, { clipboardData: { types: ['Files'], files, getData: () => '' } });
  };
  const written = () => sent.filter((call) => call.method === 'POST').map((call) => `${call.method} ${call.path}`);
  return { editor, canvas, choose, ctrlV, written };
}

beforeEach(async () => {
  await notesInFrench();
  setClipboard(null);
  browserDraws();
});

afterEach(() => {
  setClipboard(null);
  Reflect.deleteProperty(navigator, 'clipboard');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the window gives the hand after a copy the clipboard of the system refused', () => {
  it('the block copied wins over a capture while the window keeps the hand; the window left and found again, the capture pasted is linked to the step chosen', async () => {
    const { canvas, choose, ctrlV, written } = await show();
    choose('s3');
    fireEvent.keyDown(canvas, { key: 'c', ctrlKey: true });
    await waitFor(() => { expect(clipboard.getState().unwritten).toBe(true); });
    await settle();
    choose('s2');
    ctrlV(capture());
    await waitFor(() => { expect(written()).toEqual([PASTE]); });
    await settle();
    // The person leaves the window to take a capture, and comes back: the browser says the window lost the hand.
    act(() => { window.dispatchEvent(new Event('blur')); });
    expect(clipboard.getState().unwritten).toBe(false);
    choose('s2');
    ctrlV(capture());
    await waitFor(() => { expect(written()).toEqual([PASTE, JOIN]); });
  });

  it('the screen of the map left, the window that gives the hand changes nothing of the clipboard of the editor', async () => {
    const { canvas, choose } = await show();
    choose('s3');
    fireEvent.keyDown(canvas, { key: 'c', ctrlKey: true });
    await waitFor(() => { expect(clipboard.getState().unwritten).toBe(true); });
    await settle();
    cleanup();
    window.dispatchEvent(new Event('blur'));
    expect(clipboard.getState().unwritten).toBe(true);
  });
});
