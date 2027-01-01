// associateGates.test.tsx
// The steps that take no image, each by every gesture that links one (3.7, lot A, decision D4): a start, an end, a parallel gateway and an inclusive one refuse the line of the menu, clicked or played by the keys, the step named, the capture pasted and the file dropped, nothing sent; a decision takes them all.

import { act, createEvent, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { Schema } from '../../../api/client.ts';
import { fileOf, png } from '../../../test/capturePhotos.ts';
import { memoryStorage, renderMapScreen, sourceOf } from '../../../test/editor.tsx';
import { fakeApi } from '../../../test/fakeApi.ts';
import { MAP_ID, sampleMap } from '../../../test/maps.ts';
import { notesInFrench } from '../../../test/workshopNotes.ts';
import { LANE_HEADER_WIDTH } from '../model/geometry/constants.ts';
import { createMapEditor } from '../state/editor.ts';
import { askImage, imageAsk } from './associateImage.ts';
import { documentReading } from './reading.ts';
import { columnsOf } from './stripModel.ts';
import { stripPlace } from './stripPlace.ts';

const REFUSED = 'Cette étape ne peut pas porter d’image.';
const STEPS = [0, 1, 2, 3].map((column) => ({ code: `VIS-E00${String(column + 1)}`, box: { x: 30 + column * 220, y: 30, width: 170, height: 64 } }));
const photo = (name = 'Bon de commande.png') => fileOf(name, png(1200, 800), 'image/png');
const carrying = (...files: File[]) => ({ dataTransfer: { types: ['Files'], files, dropEffect: 'none' } });
const pasting = (...files: File[]) => ({ clipboardData: { types: ['Files'], files, getData: () => '' } });

let opened: string[];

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

/** The sample map shown to who may change it, its third step (VIS-E003) of the type given. */
async function show(type: Schema<'StepType'>) {
  const sample = sampleMap();
  const map = sampleMap({ steps: sample.steps.map((step) => (step.id === 's3' ? { ...step, type } : step)), attachments: [] });
  const sent = fakeApi({});
  const notices: string[] = [];
  const editor = createMapEditor({ source: sourceOf(map), storage: memoryStorage({}), notify: (text) => { notices.push(text); }, navigate: () => undefined });
  const { container } = renderMapScreen({ mapId: MAP_ID, editor });
  const canvas = await within(container).findByTestId('map-canvas');
  act(() => { stripPlace.setState({ place: { mapId: MAP_ID, columns: columnsOf(STEPS), view: { x: LANE_HEADER_WIDTH, y: 0, zoom: 1 }, width: 1200, head: LANE_HEADER_WIDTH, move: null } }); });
  const node = canvas.querySelector<HTMLElement>('.react-flow__node[data-id="s3"]') as HTMLElement;
  /** What was written to the host: every exchange that is not a reading. */
  const written = () => sent.filter((call) => call.method !== 'GET').map((call) => `${call.method} ${call.path}`);
  /** A file dropped on the step, the pointer in its box where the canvas draws it: the canvas finds the step by that place. */
  const drop = (...files: File[]) => {
    const box = stripPlace.getState().place?.steps?.find((step) => step.code === 'VIS-E003')?.box ?? { x: 0, y: 0, width: 0, height: 0 };
    const [x = 0, y = 0] = (/translate\((-?[\d.]+)px,\s*(-?[\d.]+)px\)/.exec(canvas.querySelector<HTMLElement>('.react-flow__viewport')?.style.transform ?? '') ?? []).slice(1).map(Number);
    const dropped = createEvent.drop(node, carrying(...files));
    Object.defineProperties(dropped, { clientX: { value: x + box.x + box.width / 2 }, clientY: { value: y + box.y + box.height / 2 } });
    fireEvent(node, dropped);
  };
  return { editor, canvas, node, notices, written, drop };
}

const line = () => within(screen.getByTestId('menu-step')).getByRole('menuitem', { name: 'Associer une image…' });
const settle = () => act(() => new Promise<void>((resolve) => { setTimeout(resolve, 20); }));

beforeEach(async () => {
  await notesInFrench();
  opened = [];
  vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function click(this: HTMLInputElement) { opened.push(this.dataset.testid ?? ''); });
  browserDraws();
  documentReading.getState().read(null);
  askImage(null);
});

afterEach(() => {
  document.querySelector('input[data-testid="link-file"]')?.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe.each(['start', 'end', 'parallel', 'inclusive'] as const)('a step without sheet (%s) takes no image', (type) => {
  it('the line of its menu is greyed and does nothing, clicked or played by Enter or by the space bar: no file is asked', async () => {
    const { node, written } = await show(type);
    fireEvent.contextMenu(node, { clientX: 200, clientY: 100 });
    expect(line()).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(line());
    for (const key of ['Enter', ' ']) {
      const menu = screen.queryByTestId('menu-step');
      if (menu !== null) fireEvent.keyDown(within(menu).getByRole('menuitem', { name: 'Associer une image…' }), { key });
    }
    await settle();
    expect([opened, document.querySelector('input[data-testid="link-file"]'), imageAsk.getState().ask, written()]).toEqual([[], null, null, []]);
  });

  it('Alt+I on that step chosen asks which step, never a file for it; named by its number it is refused under the field, and Enter asks nothing', async () => {
    const { canvas, editor, written } = await show(type);
    act(() => { editor.store.setState({ selection: { steps: ['s3'], flows: [] } }); });
    fireEvent.keyDown(canvas, { key: 'i', altKey: true });
    expect(opened).toEqual([]);
    const field = screen.getByRole('dialog', { name: 'Associer une image' });
    fireEvent.change(screen.getByTestId('link-step-input'), { target: { value: '3' } });
    expect([screen.getByTestId('link-step-hint').textContent, screen.getByTestId<HTMLButtonElement>('link-step-confirm').disabled]).toEqual([REFUSED, true]);
    fireEvent.submit(field);
    await settle();
    expect([opened, written()]).toEqual([[], []]);
  });

  it('a capture pasted on it and a file dropped on it are refused in plain words, nothing sent, and the step is not left marked', async () => {
    const { canvas, editor, node, notices, written, drop } = await show(type);
    act(() => { editor.store.setState({ selection: { steps: ['s3'], flows: [] } }); });
    fireEvent.paste(canvas, pasting(photo('image.png')));
    await waitFor(() => { expect(notices).toEqual([REFUSED]); });
    drop(photo());
    await waitFor(() => { expect(notices).toEqual([REFUSED, REFUSED]); });
    await settle();
    expect([written(), node.hasAttribute('data-image-drop'), opened]).toEqual([[], false, []]);
  });
});

describe('a decision, which has a sheet, takes an image by the same gestures', () => {
  it('the line of its menu is live and asks a file in the click', async () => {
    const { node } = await show('decision');
    fireEvent.contextMenu(node, { clientX: 200, clientY: 100 });
    expect(line()).not.toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(line());
    expect(opened).toEqual(['link-file']);
  });

  it('Alt+I on it chosen asks a file at once, and its number is taken under the field', async () => {
    const { canvas, editor } = await show('decision');
    act(() => { editor.store.setState({ selection: { steps: ['s3'], flows: [] } }); });
    fireEvent.keyDown(canvas, { key: 'i', altKey: true });
    expect([opened, imageAsk.getState().ask]).toEqual([['link-file'], null]);
  });

  it('a file dropped on it leaves for the host, with no refusal said', async () => {
    const { notices, written, drop } = await show('decision');
    drop(photo());
    await waitFor(() => { expect(written()).toEqual([`POST /api/maps/${MAP_ID}/attachments`]); });
    expect(notices.filter((notice) => notice === REFUSED)).toEqual([]);
  });
});
