// exportNotes.test.tsx
// The workshop notes in the exports of the map shown (3.6, lot 13): the image SVG, the PNG, the PDF of the map, the poster and the picture of the workbook draw them unless the person hides them, by the box of the export or by the preference; the image of the 3.5 without them; no mark « to review » drawn; a refusal of the host said in its words, nothing saved.

import { act } from '@testing-library/react';
import { toCanvas } from 'html-to-image';
import { i18next } from '../../../../shared/i18n/i18n.ts';
import { captureDownloads } from '../../../../test/downloads.ts';
import { showEditor } from '../../../../test/editor.tsx';
import { fakeApi } from '../../../../test/fakeApi.ts';
import { ARABIC_NOTE, crowdedMap, notedMap, noteOf, reviewedMap } from '../../../../test/mapNotes.ts';
import { MAP_ID, PROJECT_ID, sampleMap } from '../../../../test/maps.ts';
import { viewBoxOf } from '../../export/project/mapRaster.ts';
import { exportMap, setupOf, svgText, wallSize } from './exports.ts';
import { copyMapImage } from './copyImage.ts';

vi.mock('html-to-image', () => ({ toCanvas: vi.fn() }));
vi.mock('../../export/pdfFonts.ts', async () => {
  const { interFonts } = await import('../../../../test/pdf.ts');
  return { pdfFonts: () => Promise.resolve(interFonts()), pdfFontSource: async () => (await import('../../../../test/pdf.ts')).fontSource() };
});

/** What the canvas held when it was captured: the notes drawn over it and under its flows, their texts, the place of the caption, the size and the move of the image. */
interface Seen {
  readonly notes: readonly string[];
  readonly layers: readonly (string | null)[];
  readonly text: string;
  readonly caption: string;
  readonly width: number;
  readonly height: number;
  readonly transform: string;
}

const TOKENS: Readonly<Record<string, string>> = { '--note-bg': ' #FFF7C2', '--note-border': '#8F7400', '--note-text': '#1D1D1F', '--surface': '#FFFFFF', '--edge': '#80858E' };
const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

let downloads: ReturnType<typeof captureDownloads>;
let seen: Seen[];

beforeEach(async () => {
  await i18next.changeLanguage('fr');
  downloads = captureDownloads();
  seen = [];
  const original = window.getComputedStyle.bind(window);
  vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) =>
    (element === document.documentElement ? ({ getPropertyValue: (name: string) => TOKENS[name] ?? '' } as CSSStyleDeclaration) : original(element, pseudo)));
  vi.mocked(toCanvas).mockReset().mockImplementation((view: HTMLElement, options) => {
    seen.push({
      notes: [...view.querySelectorAll('g.note')].map((note) => note.textContent), layers: [...view.querySelectorAll('.export-notes')].map((layer) => layer.getAttribute('class')),
      text: view.textContent, caption: view.querySelector<HTMLElement>('[data-testid="export-caption"]')?.style.transform ?? '',
      width: options?.width ?? 0, height: options?.height ?? 0, transform: String(options?.style?.transform),
    });
    return Promise.resolve({ toBlob: (done: (blob: Blob) => void) => { done(new Blob(['png'], { type: 'image/png' })); }, toDataURL: () => PIXEL } as unknown as HTMLCanvasElement);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  downloads.restore();
});

const project = { [`GET /api/projects/${PROJECT_ID}`]: { json: { id: PROJECT_ID, code: 'VIS', classification: 'internal', version: 4 } }, [`GET /api/maps/${MAP_ID}/action-plan`]: { json: { lines: [] } } };

async function editing(map = notedMap()) {
  fakeApi(project);
  return showEditor(map);
}

/** The images of the SVG given to the browser to be drawn: the pages of a poster, the picture of the workbook. */
function drawnImages(): Blob[] {
  const images: Blob[] = [];
  vi.stubGlobal('Image', class { src = ''; decode = () => Promise.resolve(); });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ font: '', fillStyle: '', fillRect: vi.fn(), drawImage: vi.fn(), measureText: (text: string) => ({ width: 7 * text.length }) } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=');
  const record = URL.createObjectURL.bind(URL);
  URL.createObjectURL = (content: Blob | MediaSource) => {
    if ((content as Blob).type === 'image/svg+xml') images.push(content as Blob);
    return record(content);
  };
  return images;
}

const NOTES = ['Ressaisie à chaquedemande', 'Par courriel', 'Atelier du 20 décembre'];
const written = (svg: string): string[] => [...new DOMParser().parseFromString(svg, 'image/svg+xml').querySelectorAll('g.note')].map((note) => note.textContent.replace(/\s/g, ''));
const plain = (texts: readonly string[]): string[] => texts.map((text) => text.replace(/\s/g, ''));

describe('the image SVG', () => {
  it('draws the notes in the colour of the charter; the box of the export hides them, whatever the preference', async () => {
    const { editor } = await editing();
    await act(() => exportMap(editor, 'svg'));
    await act(() => exportMap(editor, 'svg', { hideNotes: true }));
    act(() => { editor.preferences.getState().set('hideNotes', true); });
    await act(() => exportMap(editor, 'svg'));
    await act(() => exportMap(editor, 'svg', { hideNotes: false }));
    const [shown, hidden, preferred, asked] = await Promise.all(downloads.files.map((file) => file.content.text()));
    expect(written(shown ?? '').sort()).toEqual(plain(NOTES).sort());
    expect(shown).toContain('fill="#FFF7C2" stroke="#8F7400"');
    expect(shown).not.toMatch(/var\(/);
    expect([written(hidden ?? ''), written(preferred ?? '')]).toEqual([[], []]);
    expect(asked).toBe(shown);
  });

  it('hidden, the file is byte for byte the one of the map without notes', async () => {
    const noted = await editing(notedMap());
    await act(() => exportMap(noted.editor, 'svg', { hideNotes: true }));
    const bare = await editing(sampleMap());
    await act(() => exportMap(bare.editor, 'svg'));
    const [hidden, without] = await Promise.all(downloads.files.map((file) => file.content.text()));
    expect(hidden).toBe(without);
  });

  it('five hundred notes: the file is whole, in finite numbers', { timeout: 30_000 }, async () => {
    const { editor } = await editing(crowdedMap());
    await act(() => exportMap(editor, 'svg'));
    const svg = await downloads.files[0]?.content.text() ?? '';
    expect(svg).not.toMatch(/NaN|Infinity/);
    expect(written(svg)).toHaveLength(500);
  });
});

describe('the PNG and the PDF of the map', () => {
  it('the canvas holds the notes while its image is captured, under its flows, inside the image, the classification under them; then it holds none', async () => {
    const far = notedMap({ notes: [noteOf('up', { step_id: 's2', offset_x: 0, offset_y: -600 }), noteOf('low', { step_id: 's4', offset_x: 600, offset_y: 600 }), noteOf('ar', { step_id: 's1', text: ARABIC_NOTE, source_language: 'ar' })] });
    const { editor, canvas } = await editing(far);
    await act(() => exportMap(editor, 'png', { hideNotes: true }));
    await act(() => exportMap(editor, 'png'));
    await act(() => exportMap(editor, 'pdf'));
    const [bare, image, pdf] = seen;
    expect([bare?.notes, bare?.layers]).toEqual([[], []]);
    expect(image?.notes).toHaveLength(3);
    expect(image?.layers).toEqual(['export-notes export-notes--under']);
    expect(pdf?.notes).toEqual(image?.notes);
    const setup = setupOf(editor);
    const { size } = await svgText(far, 'fr', { title: '', caption: '', editable: false, analysis: false }, setup);
    expect([image?.width, image?.height]).toEqual([size.width, size.height]);
    expect(bare?.height).toBeLessThan((image?.height ?? 0) - 600);
    // The move of the view brings the highest note into the image; the caption stands under the lowest one.
    const [, down = '0'] = /translate\([-\d.]+px, ([-\d.]+)px\)/.exec(image?.transform ?? '') ?? [];
    const [, captionTop = '0'] = /translate\([-\d.]+px, ([-\d.]+)px\)/.exec(image?.caption ?? '') ?? [];
    expect(Number(down)).toBeGreaterThan(500);
    expect(Number(captionTop) + Number(down)).toBe((image?.height ?? 0) - 24 - 24);
    expect(canvas.querySelectorAll('.export-notes')).toHaveLength(0);
    expect(downloads.files.map((file) => file.name.slice(-4))).toEqual(['.png', '.png', '.pdf']);
  });

  it('the notes are copied into the image in one piece: whatever their number, the capture does not copy them one by one (a minute for five hundred)', { timeout: 30_000 }, async () => {
    const { editor } = await editing(crowdedMap(500, 20));
    let copied = 0;
    let held = 0;
    // As html-to-image copies the view: each element alone, then each of its children.
    const copy = (node: Node): void => {
      if (node instanceof Element && node.closest('.export-notes') !== null) {
        copied += 1;
        held += (node.cloneNode(false) as Element).querySelectorAll('g.note').length;
      }
      for (const child of Array.from(node.childNodes)) copy(child);
    };
    vi.mocked(toCanvas).mockImplementationOnce((view: HTMLElement) => {
      copy(view);
      return Promise.resolve({ toBlob: (done: (blob: Blob) => void) => { done(new Blob(['png'])); } } as unknown as HTMLCanvasElement);
    });
    await act(() => exportMap(editor, 'png'));
    expect(copied).toBeLessThanOrEqual(2);
    expect(held).toBe(500);
  });

  it('a map without notes is captured as in the 3.5, its state of export the same', async () => {
    const { editor } = await editing(sampleMap());
    const states: unknown[] = [];
    editor.store.subscribe((state) => { states.push(state.exporting); });
    await act(() => exportMap(editor, 'png'));
    expect(states).toContainEqual({ format: 'png', caption: 'Classification : Interne' });
    expect(seen[0]?.layers).toEqual([]);
  });

  it('a note over a step is drawn over it with the flows it meets, so that no flow is hidden', async () => {
    const { editor } = await editing(sampleMap({ notes: [noteOf('over', { step_id: 's2', offset_x: 40, offset_y: -10, text: 'Posée sur la case et sur la flèche qui en sort' })] }));
    let flows = 0;
    vi.mocked(toCanvas).mockImplementationOnce((view: HTMLElement) => {
      flows = view.querySelectorAll('.export-notes--over g.note ~ g.flow').length;
      return Promise.resolve({ toBlob: (done: (blob: Blob) => void) => { done(new Blob(['png'])); } } as unknown as HTMLCanvasElement);
    });
    await act(() => exportMap(editor, 'png'));
    expect(flows).toBeGreaterThan(0);
  });

  it('the image of a selection holds the notes of its steps and of the flows between them, no other', async () => {
    const clipboard = { write: vi.fn((items: { data: Record<string, Promise<Blob>> }[]) => Promise.all(items.flatMap((item) => Object.values(item.data))).then(() => undefined)) };
    vi.stubGlobal('ClipboardItem', class { readonly data: unknown; constructor(data: unknown) { this.data = data; } });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: clipboard });
    const map = notedMap({ notes: [noteOf('in', { step_id: 's2', text: 'dedans' }), noteOf('between', { flow_id: 'f2', text: 'entre' }), noteOf('out', { step_id: 's4', text: 'dehors' }), noteOf('head', { text: 'carte' })] });
    const { editor } = await editing(map);
    await act(() => copyMapImage(editor, ['s2', 's3']));
    await act(() => copyMapImage(editor));
    act(() => { editor.preferences.getState().set('hideNotes', true); });
    await act(() => copyMapImage(editor));
    expect(seen.map((image) => [...image.notes].sort())).toEqual([['dedans', 'entre'], ['carte', 'dedans', 'dehors', 'entre'], []]);
  });
});

describe('the poster and the workbook', () => {
  it('the poster is cut from the image with its notes, its size told before; hidden, from the one of the 3.5', { timeout: 20_000 }, async () => {
    const images = drawnImages();
    const map = notedMap({ notes: [noteOf('low', { step_id: 's4', offset_x: 600, offset_y: 600 })] });
    const { editor } = await editing(map);
    const wall = { paper: 'a4', across: 1, analysis: false } as const;
    await act(() => exportMap(editor, 'wall', { wall }));
    const noted = images.length;
    await act(() => exportMap(editor, 'wall', { wall, hideNotes: true }));
    expect([written(await images[0]?.text() ?? ''), written(await images[noted]?.text() ?? '')]).toEqual([['Notelow'], []]);
    expect(wallSize(editor, map).height).toBeGreaterThan(wallSize(editor, map, true).height + 300);
    expect(wallSize(editor, map, true)).toEqual(wallSize(editor, sampleMap()));
  });

  it('the picture of the workbook follows the preference, and the box over it', { timeout: 20_000 }, async () => {
    const images = drawnImages();
    const { editor } = await editing();
    await act(() => exportMap(editor, 'xlsx'));
    act(() => { editor.preferences.getState().set('hideNotes', true); });
    await act(() => exportMap(editor, 'xlsx'));
    await act(() => exportMap(editor, 'xlsx', { hideNotes: false }));
    act(() => { editor.preferences.getState().set('hideNotes', false); });
    await act(() => exportMap(editor, 'xlsx', { hideNotes: true }));
    expect(await Promise.all(images.map(async (image) => written(await image.text()).length))).toEqual([3, 0, 3, 0]);
  });
});

describe('what the exports never draw, and a refusal', () => {
  it('no mark « to review » nor « stale » in any image, in the languages of the map', { timeout: 20_000 }, async () => {
    const images = drawnImages();
    const { editor } = await editing(reviewedMap());
    await act(() => exportMap(editor, 'svg'));
    await act(() => exportMap(editor, 'png'));
    await act(() => exportMap(editor, 'pdf'));
    await act(() => exportMap(editor, 'wall', { wall: { paper: 'a4', across: 1, analysis: false } }));
    const texts = [await downloads.files[0]?.content.text() ?? '', ...seen.map((image) => image.text), ...await Promise.all(images.map((image) => image.text()))];
    expect(texts.length).toBeGreaterThan(3);
    for (const text of texts) expect(text).not.toMatch(/à vérifier|à revoir|to review|to check/i);
  });

  it('a refusal of the host is said in its words, nothing is saved and the canvas is itself again', async () => {
    fakeApi({ [`GET /api/projects/${PROJECT_ID}`]: { refused: 403, code: 'ACCES_REFUSE', message: 'Vous n’avez pas accès à ce projet.' } });
    const { editor, notes } = await showEditor(notedMap());
    for (const format of ['svg', 'png', 'pdf', 'wall'] as const) {
      await act(() => exportMap(editor, format));
      expect([notes.at(-1), editor.store.getState().exporting]).toEqual([['Vous n’avez pas accès à ce projet.', 'error', 'export'], null]);
    }
    expect([seen, downloads.files]).toEqual([[], []]);
  });
});

describe('a host that does not answer', () => {
  it('is said as such, nothing saved', async () => {
    const { editor, notes } = await editing();
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))));
    await act(() => exportMap(editor, 'png'));
    expect([notes.at(-1), downloads.files]).toEqual([[i18next.t('errors.RESEAU'), 'error', 'export'], []]);
  });
});

describe('the window of the image SVG', () => {
  it('its size told to the poster is its viewBox', async () => {
    const { editor } = await editing(crowdedMap(60, 20));
    const map = editor.store.getState().map ?? sampleMap();
    const { text, size } = await svgText(map, 'fr', { title: '', caption: '', editable: false, analysis: false }, setupOf(editor));
    expect(viewBoxOf(text)).toEqual({ x: 0, y: 0, ...size });
    expect(wallSize(editor, map)).toEqual(size);
  });
});
