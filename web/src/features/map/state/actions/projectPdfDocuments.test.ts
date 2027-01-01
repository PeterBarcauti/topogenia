// projectPdfDocuments.test.ts
// The task of the PDF of the project and the images of the steps (3.7, lot A, D10) against a fake host: not asked, no image is read; asked, the bytes of each image read by the route of the images after the maps, one after the other, a PNG written as it is, a WebP drawn again by the browser, an image the host refuses said by a line, the progress said image by image.

import { i18next } from '../../../../shared/i18n/i18n.ts';
import { captureDownloads } from '../../../../test/downloads.ts';
import { editorOf } from '../../../../test/editorStore.ts';
import { fakeApi, type FakeRoutes } from '../../../../test/fakeApi.ts';
import { laneOf, mapOf, PROJECT_ID, stepOf } from '../../../../test/maps.ts';
import { pdfPages, type PdfPage } from '../../../../test/pdf.ts';
import { PIXEL_JPEG, plainPng } from '../../../../test/pictures.ts';
import { imageOf } from '../../../../test/workshopNotes.ts';
import type { LinkedImage } from '../../documents/imageApi.ts';
import type { ProjectPdfChoice } from '../../export/project/projectPdf.ts';
import { exportProjectPdf, type ProjectPdfStatus } from './projectPdf.ts';

vi.mock('../../export/pdfFonts.ts', async () => {
  const { fontSource, interFonts } = await import('../../../../test/pdf.ts');
  return { pdfFonts: () => Promise.resolve(interFonts()), pdfFontSource: () => Promise.resolve(fontSource()) };
});

const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const WEBP = new Uint8Array([0x52, 0x49, 0x46, 0x46, 32, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20, ...new Array<number>(24).fill(0)]);

let downloads: ReturnType<typeof captureDownloads>;

beforeEach(async () => {
  await i18next.changeLanguage('fr');
  downloads = captureDownloads();
  // The browser of the test: each map drawn as a pixel; an image decoded at 800 by 600 and written as the JPEG of a pixel.
  class Picture {
    readonly width = 800;
    readonly height = 600;
    close(): void {
      // Nothing to free in the tests.
    }
  }
  vi.stubGlobal('Image', class { src = ''; decode = () => Promise.resolve(); });
  vi.stubGlobal('ImageBitmap', Picture);
  vi.stubGlobal('createImageBitmap', () => Promise.resolve(new Picture()));
  const context = { font: '', fillStyle: '', textBaseline: '', fillRect: vi.fn(), fillText: vi.fn(), measureText: (text: string) => ({ width: 7 * text.length }), drawImage: vi.fn() };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(PIXEL);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((give, type = 'image/png') => { give(new Blob([PIXEL_JPEG], { type })); });
});

afterEach(() => {
  downloads.restore();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const lanes = [laneOf('l1', 0, { name: 'Accueil' })];
const IMAGES: LinkedImage[] = [
  { ...imageOf('p1', { name: 'Bon.png' }), step_id: 'a' }, { ...imageOf('w1', { name: 'Ecran.webp', media_type: 'image/webp' }), step_id: 'b' },
  { ...imageOf('gone', { name: 'Perdue.png' }), step_id: 'b' },
];
const ROOT = mapOf({
  id: 'root', name: 'Visites', lanes, breadcrumb: [{ map_id: 'root', name: 'Visites', source_language: 'fr', translations: {} }], summary: null, attachments: IMAGES,
  steps: [stepOf('a', 'l1', 0, { code: 'VIS-E001', label: 'Accueillir' }), stepOf('b', 'l1', 1, { code: 'VIS-E002', label: 'Facturer' })],
});
const PROJECT = {
  id: PROJECT_ID, code: 'VIS', name: 'Visites clients', source_language: 'fr', name_translations: {}, description: null, shared_folder: null, classification: 'internal',
  sharing_group_label: null, translation_glossary: null, root_map_id: 'root', role: 'reader', members: [], version: 4,
};
const ROUTES: FakeRoutes = {
  [`GET /api/projects/${PROJECT_ID}`]: { json: PROJECT },
  'GET /api/maps/root': { json: { map: ROOT, history: { undo: [], redo: [] } } },
  'GET /api/attachments/gone/content': { refused: 404, code: 'INTROUVABLE', message: 'Image introuvable.' },
};
/** The bytes the host serves for an image: the fake host of the tests carries no bytes, so these two routes answer here, every call still told. */
const BYTES: Readonly<Record<string, Uint8Array>> = { '/api/attachments/p1/content': plainPng(640, 320), '/api/attachments/w1/content': WEBP };
const NONE: ProjectPdfChoice = { sheets: false, raci: false, stream: false, plan: false };

async function run(choice: ProjectPdfChoice) {
  const sent = fakeApi(ROUTES);
  const routed = globalThis.fetch;
  vi.stubGlobal('fetch', (input: string, init?: RequestInit) => {
    const path = new URL(input, 'http://localhost').pathname;
    const bytes = BYTES[path];
    if (bytes === undefined) return routed(input, init);
    sent.push({ method: (init?.method ?? 'GET').toUpperCase(), path, query: new URLSearchParams(), headers: new Headers(init?.headers), body: undefined });
    return Promise.resolve(new Response(bytes as BodyInit, { status: 200 }));
  });
  const { editor } = await editorOf(ROOT);
  const statuses: ProjectPdfStatus[] = [];
  const outcome = await exportProjectPdf(editor, { scope: 'project', choice }, { signal: new AbortController().signal, progress: (status) => statuses.push(status) });
  return { sent, statuses, outcome };
}
const contents = (sent: readonly { readonly method: string; readonly path: string }[]): string[] => sent.filter((call) => call.path.startsWith('/api/attachments/')).map((call) => `${call.method} ${call.path}`);
async function savedPages(): Promise<PdfPage[]> {
  return pdfPages(new TextDecoder('latin1').decode(await downloads.files[0]?.content.arrayBuffer()));
}

describe('the images of the steps in the task of the PDF of the project', () => {
  it('not asked, no image is read and the document has its three pages', { timeout: 15_000 }, async () => {
    const { sent, outcome } = await run(NONE);
    expect([outcome, contents(sent)]).toEqual([{ kind: 'done' }, []]);
    expect(await savedPages()).toHaveLength(3);
  });

  it('asked, each image is read once by the route of its bytes, in the order of the steps, nothing written to the host; a PNG as it is, a WebP as a JPEG, an image refused said by a line', { timeout: 15_000 }, async () => {
    const { sent, statuses, outcome } = await run({ ...NONE, documents: true });
    expect(outcome).toEqual({ kind: 'done' });
    expect(contents(sent)).toEqual(['GET /api/attachments/p1/content', 'GET /api/attachments/w1/content', 'GET /api/attachments/gone/content']);
    // Every exchange of the task, by name: nothing written to the host, and nothing read but what the document is made of.
    expect(sent.map((call) => `${call.method} ${call.path}`).filter((call) => !contents(sent).includes(call))).toEqual([`GET /api/projects/${PROJECT_ID}`, 'GET /api/maps/root']);
    const pages = (await savedPages()).slice(3);
    expect(pages.map((page) => page.images.map((drawn) => drawn.filter))).toEqual([['FlateDecode'], ['DCTDecode'], []]);
    expect(pages[2]?.texts.map((text) => text.text)).toEqual(expect.arrayContaining(['Perdue.png', 'Image illisible : elle n’a pas pu être écrite dans ce PDF.']));
    // The WebP was decoded at 800 by 600: its page is landscape and its image keeps these proportions.
    const [drawn] = pages[1]?.images ?? [];
    expect((drawn?.width ?? 0) / (drawn?.height ?? 1)).toBeCloseTo(800 / 600, 3);
    expect(statuses.filter((status) => status.text.startsWith('Image ')).map((status) => [status.text, status.value, status.max])).toEqual([['Image 1 sur 3', 1, 3], ['Image 2 sur 3', 2, 3], ['Image 3 sur 3', 3, 3]]);
  });
});
