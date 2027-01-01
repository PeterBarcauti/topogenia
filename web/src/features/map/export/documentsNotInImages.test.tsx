// documentsNotInImages.test.tsx
// The images of the steps stay out of the images of a map (3.7, lot A, decision D10): the image SVG of a map with images is byte for byte the one of the same map without them; what the PNG captures holds neither the strip of the documents nor the name of an image; no export of an image reads the bytes of one.

import { act, screen } from '@testing-library/react';
import { toCanvas } from 'html-to-image';
import type { Schema } from '../../../api/client.ts';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { captureDownloads } from '../../../test/downloads.ts';
import { showEditor } from '../../../test/editor.tsx';
import { fakeApi } from '../../../test/fakeApi.ts';
import { MAP_ID, PROJECT_ID, sampleMap } from '../../../test/maps.ts';
import { imageOf } from '../../../test/workshopNotes.ts';
import { exportMap } from '../state/actions/exports.ts';

vi.mock('html-to-image', () => ({ toCanvas: vi.fn() }));

const TOKENS: Readonly<Record<string, string>> = { '--surface': '#FFFFFF', '--edge': '#80858E' };
const BYTES = { blob: new Blob(['png'], { type: 'image/png' }) };
const IMAGES = [{ ...imageOf('a1', { name: 'Bon de commande.png' }), step_id: 's2' }, { ...imageOf('a2', { name: 'Plan du site.png' }) }] as Schema<'AttachmentView'>[];
const ROUTES = {
  [`GET /api/projects/${PROJECT_ID}`]: { json: { id: PROJECT_ID, code: 'VIS', classification: 'internal', version: 4 } },
  [`GET /api/maps/${MAP_ID}/action-plan`]: { json: { lines: [] } },
  'GET /api/attachments/a1/content': BYTES, 'GET /api/attachments/a2/content': BYTES,
};

let downloads: ReturnType<typeof captureDownloads>;
let captured: { readonly text: string; readonly strips: number; readonly pictures: number }[];

beforeEach(async () => {
  await i18next.changeLanguage('fr');
  downloads = captureDownloads();
  captured = [];
  const original = window.getComputedStyle.bind(window);
  vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) =>
    (element === document.documentElement ? ({ getPropertyValue: (name: string) => TOKENS[name] ?? '' } as CSSStyleDeclaration) : original(element, pseudo)));
  vi.mocked(toCanvas).mockReset().mockImplementation((view: HTMLElement) => {
    captured.push({ text: view.textContent, strips: view.querySelectorAll('.document-strip, .document-thumb').length, pictures: view.querySelectorAll('img').length });
    return Promise.resolve({ toBlob: (done: (blob: Blob) => void) => { done(new Blob(['png'], { type: 'image/png' })); } } as unknown as HTMLCanvasElement);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  downloads.restore();
});

const contentCalls = (sent: readonly { readonly path: string }[]): number => sent.filter((call) => call.path.startsWith('/api/attachments/')).length;

describe('the images of the steps and the images of a map (D10)', () => {
  it('the image SVG of a map with images is byte for byte the one of the map without them, and reads the bytes of none', async () => {
    const sent = fakeApi(ROUTES);
    const withImages = await showEditor(sampleMap({ attachments: IMAGES }));
    expect(await screen.findByTestId('document-strip')).toBeInTheDocument();
    const before = contentCalls(sent);
    await act(() => exportMap(withImages.editor, 'svg'));
    expect(contentCalls(sent)).toBe(before);
    fakeApi(ROUTES);
    const bare = await showEditor(sampleMap());
    await act(() => exportMap(bare.editor, 'svg'));
    const [shown, without] = await Promise.all(downloads.files.map((file) => file.content.text()));
    expect(shown).toBe(without);
    expect(shown).not.toMatch(/Bon de commande|Plan du site|<image/);
  });

  it('what the PNG captures holds neither the strip of the documents nor a thumbnail nor the name of an image, and reads the bytes of none', async () => {
    const sent = fakeApi(ROUTES);
    const { editor } = await showEditor(sampleMap({ attachments: IMAGES }));
    expect(await screen.findByTestId('document-strip')).toBeInTheDocument();
    const before = contentCalls(sent);
    await act(() => exportMap(editor, 'png'));
    expect(captured).toHaveLength(1);
    expect([captured[0]?.strips, captured[0]?.pictures]).toEqual([0, 0]);
    expect(captured[0]?.text).not.toMatch(/Bon de commande|Plan du site/);
    expect(contentCalls(sent)).toBe(before);
    expect(downloads.files).toHaveLength(1);
  });
});
