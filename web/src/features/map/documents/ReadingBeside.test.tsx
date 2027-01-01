// ReadingBeside.test.tsx
// The reading window of the documents beside the panel docked at the right of the canvas (3.7, lot A, relecture A.7): held in the room the panel leaves, measured again when that room changes; one Escape closes one of the two, the one that holds the focus first; the side of its first opening follows the step read; a step pressed with a modifier keeps the document read.

import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { captureDownloads } from '../../../test/downloads.ts';
import { memoryStorage, openSheetOf, showEditorWith } from '../../../test/editor.tsx';
import { fakeApi } from '../../../test/fakeApi.ts';
import { PROJECT_ID, sampleMap } from '../../../test/maps.ts';
import { sheetViewOf } from '../../../test/sheets.ts';
import { imageOf, notesInFrench } from '../../../test/workshopNotes.ts';
import { imageApi } from './imageApi.ts';
import { documentReading } from './reading.ts';

vi.mock('./imageApi.ts', async (original) => {
  const real = await original<typeof import('./imageApi.ts')>();
  return { ...real, imageApi: { ...real.imageApi, thumbnail: vi.fn(), writeThumbnail: vi.fn() } };
});

type Box = readonly [number, number, number, number];
const WHOLE = { blob: new Blob(['whole'], { type: 'image/png' }) };
const routes = {
  'GET /api/attachments/a1/content': WHOLE, 'GET /api/attachments/b1/content': WHOLE,
  'GET /api/steps/s2/sheet': { json: sheetViewOf() }, [`GET /api/projects/${PROJECT_ID}`]: { json: { members: [], sharing_group_label: null } },
};
const linked = (id: string, stepId: string) => ({ ...imageOf(id, { name: `${id}.png` }), has_thumbnail: true, step_id: stepId });
const two = () => sampleMap({ attachments: [linked('a1', 's2'), linked('b1', 's3')] });

/** What the browser would measure: the canvas, and the stage around it, which holds the strip as well. */
const sizes: { canvas: Box | null; stage: Box | null } = { canvas: null, stage: null };
function measuredAs(canvas: Box | null, stage: Box | null = null): void {
  Object.assign(sizes, { canvas, stage });
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function measure(this: HTMLElement) {
    const [left, top, width, height] = (this.classList.contains('map-canvas') ? sizes.canvas : this.classList.contains('map-stage') ? sizes.stage : null) ?? [0, 0, 0, 0];
    return { x: left, y: top, left, top, width, height, right: left + width, bottom: top + height, toJSON: () => ({}) };
  });
}

/** The observers of the size of an element, kept to be told as the browser would tell them. */
const watched: { element: Element; run: () => void }[] = [];
class WatchedResize {
  private readonly run: () => void;

  constructor(run: () => void) {
    this.run = run;
  }

  observe(element: Element): void {
    watched.push({ element, run: this.run });
  }

  unobserve(): void {
    // Nothing to stop.
  }

  disconnect(): void {
    // Nothing to stop.
  }
}
const stageResized = () => { act(() => { for (const one of watched.filter((entry) => entry.element.classList.contains('map-stage'))) one.run(); }); };

const thumbOf = (image: string) => document.querySelector<HTMLElement>(`[data-testid="document-thumb"][data-image="${image}"]`) as HTMLElement;
const stepNode = (canvas: HTMLElement, id: string) => canvas.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"]`) as HTMLElement;
const reader = () => screen.getByTestId('reading-window');
const boxOf = (element: HTMLElement) => [element.style.left, element.style.top, element.style.width, element.style.height].map((value) => Number.parseFloat(value));
const show = (stored: Record<string, string> = {}) => showEditorWith({ storage: memoryStorage(stored) }, two());

let urls: ReturnType<typeof captureDownloads>;

beforeEach(async () => {
  await notesInFrench();
  urls = captureDownloads();
  vi.mocked(imageApi.thumbnail).mockReset().mockResolvedValue(new Blob(['small'], { type: 'image/webp' }));
  documentReading.getState().read(null);
  watched.length = 0;
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  fakeApi(routes);
});

afterEach(() => {
  urls.restore();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the window beside the panel docked at the right (relecture A.7, M1 and m1)', () => {
  it('kept at the right of the screen, it is held whole at the left of the panel; neither the arrows nor the whole screen take it over the panel', async () => {
    // A screen of 1024 px whose panel leaves 584 px to the canvas.
    measuredAs([0, 60, 584, 600]);
    await show({ 'app.readingWindow': '500 60 500 400' });
    fireEvent.click(thumbOf('a1'));
    expect(boxOf(reader())).toEqual([84, 60, 500, 400]);
    fireEvent.keyDown(screen.getByRole('button', { name: 'Changer de côté (flèches : déplacer)' }), { key: 'ArrowRight' });
    fireEvent.keyDown(screen.getByRole('button', { name: 'Redimensionner (flèches)' }), { key: 'ArrowRight' });
    expect(boxOf(reader())).toEqual([84, 60, 500, 400]);
    fireEvent.click(screen.getByRole('button', { name: 'Plein écran' }));
    expect(boxOf(reader())).toEqual([6, 6, 584 - 12, window.innerHeight - 12]);
  });

  it('is measured again when the room of the stage changes, a panel opened or a strip shown; the stage measures while the view in BPMN 2.0 has no canvas yet', async () => {
    vi.stubGlobal('ResizeObserver', WatchedResize);
    measuredAs([0, 60, 1024, 600]);
    await show({ 'app.readingWindow': '500 60 500 400' });
    fireEvent.click(thumbOf('a1'));
    expect(boxOf(reader())).toEqual([500, 60, 500, 400]);
    // The sheet of a step opens at the right: the window leaves it its place.
    measuredAs([0, 60, 584, 600]);
    stageResized();
    expect(boxOf(reader())).toEqual([84, 60, 500, 400]);
    measuredAs(null, [0, 60, 700, 650]);
    stageResized();
    expect(boxOf(reader())).toEqual([200, 60, 500, 400]);
  });
});

describe('Escape with the sheet of a step open beside the window (relecture A.7, M1 and m3)', () => {
  it('pressed in the window, closes the window alone, the sheet opened after it staying; pressed in the sheet, closes the sheet alone', async () => {
    const { canvas } = await show();
    fireEvent.click(thumbOf('a1'));
    openSheetOf(canvas, 's2');
    const sheet = await screen.findByTestId('sheet-panel');
    act(() => { reader().focus(); });
    fireEvent.keyDown(reader(), { key: 'Escape' });
    expect([screen.queryByTestId('reading-window'), screen.queryByTestId('sheet-panel')]).toEqual([null, sheet]);
    // The window opened again, after the sheet this time: Escape in the sheet is the sheet's.
    fireEvent.click(thumbOf('a1'));
    act(() => { sheet.focus(); });
    fireEvent.keyDown(sheet, { key: 'Escape' });
    await waitFor(() => { expect(screen.queryByTestId('sheet-panel')).toBeNull(); });
    expect(screen.getByTestId('reading-window')).toBeInTheDocument();
  });

  it('pressed on the map, closes one of the two at each press: the sheet, then the window', async () => {
    const { canvas } = await show();
    fireEvent.click(thumbOf('a1'));
    openSheetOf(canvas, 's2');
    await screen.findByTestId('sheet-panel');
    act(() => { stepNode(canvas, 's2').focus(); });
    fireEvent.keyDown(stepNode(canvas, 's2'), { key: 'Escape' });
    await waitFor(() => { expect(screen.queryByTestId('sheet-panel')).toBeNull(); });
    expect(screen.getByTestId('reading-window')).toBeInTheDocument();
    fireEvent.keyDown(stepNode(canvas, 's2'), { key: 'Escape' });
    expect(screen.queryByTestId('reading-window')).toBeNull();
  });
});

describe('the step read and the side of the window (relecture A.7, m2 and m3)', () => {
  it('while the person placed nothing, the window opens at the side the step chosen is not, step after step', async () => {
    const { canvas } = await show();
    // The view of the tests is 1000 px wide: the task VIS-E002 stands in its right half, the start in its left half.
    fireEvent.click(thumbOf('a1'));
    expect(boxOf(reader())[0]).toBe(8);
    fireEvent.click(stepNode(canvas, 's1'));
    expect(documentReading.getState().reading?.stepId).toBe('s1');
    expect(boxOf(reader())[0]).toBe(window.innerWidth - window.innerWidth / 2 - 8);
  });

  it.each([['Ctrl', { ctrlKey: true }], ['Maj', { shiftKey: true }], ['Cmd', { metaKey: true }]])('a step pressed with %s is added to the choice and keeps the document read; pressed alone, it shows its documents', async (_key, pressed) => {
    const { canvas } = await show();
    fireEvent.click(thumbOf('a1'));
    fireEvent.click(stepNode(canvas, 's3'), pressed);
    expect(documentReading.getState().reading).toMatchObject({ imageId: 'a1', stepId: 's2' });
    fireEvent.click(stepNode(canvas, 's3'));
    expect(documentReading.getState().reading).toMatchObject({ imageId: 'b1', stepId: 's3' });
  });
});
