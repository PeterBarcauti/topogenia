// videoNotes.test.tsx
// The workshop notes in the video of the presentation (3.6, lot 13): drawn in every scene and inside the views of the whole map, hidden by the box of the dialog or by the preference, the scenes of the 3.5 without them; never a sentence, never in the subtitles nor said by the voice; no mark « to review » drawn; the dialog with notes and without.

import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Schema } from '../../../api/client.ts';
import frTexts from '../../../shared/i18n/fragments/36-lot13-t27.fr.json';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { KeyboardProvider } from '../../../shared/keyboard/KeyboardContext.tsx';
import { captureDownloads } from '../../../test/downloads.ts';
import { memoryStorage } from '../../../test/editor.tsx';
import { ARABIC_NOTE, crowdedMap, JAPANESE_NOTE, notedMap, noteOf, reviewedMap } from '../../../test/mapNotes.ts';
import { sampleMap } from '../../../test/maps.ts';
import { svgIcons } from '../export/svgIcons.ts';
import { setupOf } from '../state/actions/exports.ts';
import { EditorProvider } from '../state/EditorContext.tsx';
import { createMapEditor, type MapEditor } from '../state/editor.ts';
import { VideoExportDialog } from './VideoExportDialog.tsx';
import { exportPresentationVideo, prepareVideoTimeline, stageInputsOf, type VideoRuntimeDeps } from './videoExporter.ts';
import { buildSceneBitmap, readVideoPalette } from './videoStageCanvas.ts';
import { buildWebVtt, type VideoScenePlan, type VideoTimeline } from './videoTimeline.ts';
import type { VideoExportSettings } from './videoTypes.ts';

type MapView = Schema<'MapView'>;

const TOKENS = { '--surface': '#FFFFFF', '--bg-app': '#F7F7F8', '--text': '#1D1D1F', '--accent': '#5B5BD6', '--note-bg': '#FFF7C2', '--note-border': '#8F7400', '--note-text': '#1D1D1F' };
const SETTINGS: VideoExportSettings = { resolution: '720p', speed: 1.25, stepMessages: true, flowMessages: true, fromStepId: null };

beforeAll(() => {
  i18next.addResourceBundle('fr', 'translation', frTexts, true, true);
});

beforeEach(async () => {
  await i18next.changeLanguage('fr');
  for (const [name, value] of Object.entries(TOKENS)) document.documentElement.style.setProperty(name, value);
  const own: Record<string, unknown> = { font: '', globalAlpha: 1 };
  const context = new Proxy(own, {
    get: (kept, name: string) => (name in kept ? kept[name] : name === 'measureText' ? (text: string) => ({ width: 7 * text.length }) : () => undefined),
    set: (kept, name: string, value) => { kept[name] = value; return true; },
  });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(((id: string) => (id === '2d' ? context : null)) as never);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  for (const name of Object.keys(TOKENS)) document.documentElement.style.removeProperty(name);
});

const editorWith = (stored: Record<string, string> = {}): MapEditor => createMapEditor({
  storage: memoryStorage(stored), comments: { read: () => Promise.resolve([]), write: () => Promise.resolve([]), readFlows: () => Promise.resolve([]), writeFlow: () => Promise.resolve([]) },
});

/** The timeline of a map and the drawing of each of its scenes. */
async function scenesOf(map: MapView, settings: VideoExportSettings = SETTINGS, editor = editorWith()): Promise<{ timeline: VideoTimeline; svgs: string[] }> {
  const timeline = await prepareVideoTimeline(editor, map, settings, {});
  const inputs = stageInputsOf(map, timeline, { icons: await svgIcons(), fonts: '', palette: readVideoPalette(), setup: setupOf(editor), analysis: null });
  const svgs: string[] = [];
  for (const plan of timeline.scenes) {
    await buildSceneBitmap(inputs, plan, (svg, frame) => { svgs.push(svg); return Promise.resolve({ source: document.createElement('canvas'), frame, close: () => undefined }); });
  }
  return { timeline, svgs };
}

/** A browser with its codecs and a fake encoder: the images of the scenes kept as they are asked. */
function runtime(): { deps: VideoRuntimeDeps; svgs: string[] } {
  const svgs: string[] = [];
  const deps: VideoRuntimeDeps = {
    probeEnv: { available: true, isConfigSupported: (config) => Promise.resolve(config.codec.startsWith('avc1')) },
    readProject: () => Promise.resolve({ classification: 'internal' }),
    rasterize: (svg, frame) => { svgs.push(svg); return Promise.resolve({ source: document.createElement('canvas'), frame, close: () => undefined }); },
    createEncoder: (callbacks) => ({
      state: 'configured', encodeQueueSize: 0, configure: () => undefined, encode: () => undefined, flush: () => Promise.resolve(), close: () => undefined,
      push: (timestampUs: number, durationUs: number, isKeyFrame: boolean) => {
        callbacks.output({ data: new Uint8Array([0, 0, 0, 2, isKeyFrame ? 0x65 : 0x41, 1]), isKeyFrame, timestampUs, durationUs, ...(isKeyFrame ? { decoderDescription: new Uint8Array([1, 0x64, 0, 0x28, 0xff, 0xe1, 0, 0, 1, 0, 0]) } : {}) });
      },
    } as unknown as ReturnType<NonNullable<VideoRuntimeDeps['createEncoder']>>),
    encodeCanvasFrame: (encoder, _canvas, at, duration, key) => { (encoder as unknown as { push: (at: number, duration: number, key: boolean) => void }).push(at, duration, key); },
  };
  return { deps, svgs };
}

const written = (svg: string): string[] => [...new DOMParser().parseFromString(svg, 'image/svg+xml').querySelectorAll('g.note')].map((note) => note.textContent.replace(/\s/g, ''));
const NOTES = ['Atelierdu20décembre', 'Parcourriel', 'Ressaisieàchaquedemande'];

/** What a view shows of the map, in its units, over the area the texts of the video leave free. */
const seenBy = ({ toView: view }: Pick<VideoScenePlan, 'toView'>, screen: { width: number; height: number }) => (
  { left: (196 - view.x) / view.zoom, top: (100 - view.y) / view.zoom, right: (screen.width - 28 - view.x) / view.zoom, bottom: (screen.height - 224 - view.y) / view.zoom }
);

describe('the scenes of the video', () => {
  it('hold the notes of the map in the colour of the charter; hidden by the settings or by the preference, they are those of the map without notes', async () => {
    const shown = await scenesOf(notedMap());
    expect(shown.svgs.length).toBeGreaterThan(3);
    for (const svg of shown.svgs) {
      expect(written(svg).sort()).toEqual(NOTES);
      expect(svg).toContain('fill="#FFF7C2" stroke="#8F7400"');
      expect(svg).not.toMatch(/var\(|foreignObject|<script|NaN|Infinity/);
    }
    const bare = await scenesOf(sampleMap());
    const hidden = await scenesOf(notedMap(), { ...SETTINGS, hideNotes: true });
    const preferred = await scenesOf(notedMap(), SETTINGS, editorWith({ 'app.hideNotes': '1' }));
    const asked = await scenesOf(notedMap(), { ...SETTINGS, hideNotes: false }, editorWith({ 'app.hideNotes': '1' }));
    expect(hidden.svgs).toEqual(bare.svgs);
    expect(hidden.timeline.scenes).toEqual(bare.timeline.scenes);
    expect(preferred.svgs).toEqual(bare.svgs);
    expect(asked.svgs).toEqual(shown.svgs);
  });

  it('the views of the whole map hold a note 600 px away and the notes of the header; each scene keeps its duration', async () => {
    const notes = [noteOf('up', { step_id: 's2', offset_x: 0, offset_y: -600 }), noteOf('low', { step_id: 's4', offset_x: 600, offset_y: 600 }), noteOf('head', { text: 'Atelier' })];
    const { timeline } = await scenesOf(sampleMap({ notes }));
    const bounds = timeline.notes?.bounds;
    if (bounds === undefined) throw new Error('No notes.');
    const wide = timeline.scenes.filter(({ scene }) => scene.kind === 'opening' || scene.kind === 'closing');
    expect(wide.map(({ scene }) => scene.kind)).toEqual(['opening', 'closing']);
    for (const plan of wide) {
      const seen = seenBy(plan, timeline.screen);
      expect(seen.left).toBeLessThanOrEqual(bounds.x + 0.5);
      expect(seen.top).toBeLessThanOrEqual(bounds.y + 0.5);
      expect(seen.right).toBeGreaterThanOrEqual(bounds.x + bounds.width - 0.5);
      expect(seen.bottom).toBeGreaterThanOrEqual(bounds.y + bounds.height - 0.5);
    }
    const bare = await scenesOf(sampleMap());
    expect(timeline.scenes.map((plan) => plan.realDurationMs)).toEqual(bare.timeline.scenes.map((plan) => plan.realDurationMs));
  });

  it('five hundred notes, the longest in Japanese and one in Arabic: finite numbers everywhere', { timeout: 30_000 }, async () => {
    const editor = editorWith();
    const map = crowdedMap(500, 40);
    const timeline = await prepareVideoTimeline(editor, map, SETTINGS, {});
    expect(timeline.notes?.figures).toHaveLength(500);
    const inputs = stageInputsOf(map, timeline, { icons: await svgIcons(), fonts: '', palette: readVideoPalette(), setup: setupOf(editor), analysis: null });
    let drawn = '';
    let scaled = 0;
    const [opening] = timeline.scenes;
    if (opening === undefined) throw new Error('No scene.');
    await buildSceneBitmap(inputs, opening, (svg, frame, scale) => { drawn = svg; scaled = Math.max(frame.width, frame.height) * scale; return Promise.resolve({ source: document.createElement('canvas'), frame, close: () => undefined }); });
    expect(written(drawn)).toHaveLength(500);
    expect(drawn).not.toMatch(/NaN|Infinity/);
    expect(scaled).toBeLessThanOrEqual(8_192);
    expect(timeline.scenes.flatMap((plan) => [plan.toView.x, plan.toView.y, plan.toView.zoom]).every(Number.isFinite)).toBe(true);
  });
});

describe('what the voice says and the subtitles write', () => {
  const texts = ['Ressaisie', 'courriel', 'Atelier', JAPANESE_NOTE.slice(0, 12), ARABIC_NOTE];
  const map = () => notedMap({ notes: [...(notedMap().notes ?? []), noteOf('ja', { step_id: 's3', text: JAPANESE_NOTE, source_language: 'ja' }), noteOf('ar', { step_id: 's4', text: ARABIC_NOTE, source_language: 'ar' })] });

  it('never a note: neither in the sentences, nor in the languages the voice looks for, nor in the subtitles', async () => {
    const { timeline } = await scenesOf(map());
    const bare = await scenesOf(sampleMap());
    const said = JSON.stringify(timeline.scenes.flatMap((plan) => [plan.lines, plan.segments]));
    for (const text of texts) expect(said).not.toContain(text);
    expect(timeline.scenes.map((plan) => plan.segments)).toEqual(bare.timeline.scenes.map((plan) => plan.segments));
    expect(buildWebVtt(timeline, 'Interne')).toBe(buildWebVtt(bare.timeline, 'Interne'));
  });

  it('no mark « to review » nor « stale » in a scene nor in the subtitles', async () => {
    const { timeline, svgs } = await scenesOf(reviewedMap());
    for (const text of [...svgs, buildWebVtt(timeline, 'Interne')]) expect(text).not.toMatch(/à vérifier|à revoir/i);
  });
});

describe('the dialog of the video', () => {
  async function shownDialog(map: MapView, deps: VideoRuntimeDeps, editor = editorWith()) {
    render(<KeyboardProvider><EditorProvider editor={editor}><VideoExportDialog map={map} deps={deps} onClose={() => undefined} /></EditorProvider></KeyboardProvider>);
    await waitFor(() => { expect(screen.getByTestId('export-video-confirm')).toBeEnabled(); });
  }

  it('with notes: the box starts as the preference says, its export follows it by the keyboard, the preference left', { timeout: 30_000 }, async () => {
    const downloads = captureDownloads();
    try {
      const { deps, svgs } = runtime();
      const editor = editorWith({ 'app.hideNotes': '1' });
      await shownDialog(notedMap(), deps, editor);
      const box = screen.getByRole('checkbox', { name: 'Masquer les notes' });
      expect(box).toBeChecked();
      box.focus();
      await userEvent.keyboard(' ');
      expect(box).not.toBeChecked();
      expect(screen.getByTestId('export-video-confirm')).toBeEnabled();
      await userEvent.click(screen.getByTestId('export-video-confirm'));
      await waitFor(() => { expect(downloads.files).toHaveLength(2); }, { timeout: 20_000 });
      expect(svgs.length).toBeGreaterThan(3);
      for (const svg of svgs) expect(written(svg)).toHaveLength(3);
      expect(editor.preferences.getState().hideNotes).toBe(true);
    } finally {
      downloads.restore();
    }
  });

  it('without notes: no box; the marks left are told to the facilitator, in the way of nothing', async () => {
    await shownDialog(sampleMap(), runtime().deps);
    expect(screen.queryByRole('checkbox', { name: 'Masquer les notes' })).toBeNull();
    expect(screen.queryByText(/à vérifier/)).toBeNull();
    cleanup();
    await shownDialog(reviewedMap(), runtime().deps);
    expect(screen.getByText('4 éléments restent à vérifier.')).toBeInTheDocument();
    act(() => { screen.getByRole('checkbox', { name: 'Masquer les notes' }).click(); });
    expect(screen.getByText('3 éléments restent à vérifier.')).toBeInTheDocument();
    cleanup();
    await shownDialog(reviewedMap({ rights: { structure: false, role: 'reader' } }), runtime().deps);
    expect(screen.queryByText(/à vérifier/)).toBeNull();
  });

  it('hidden by the settings of the export, no scene of the file holds one', { timeout: 30_000 }, async () => {
    const { deps, svgs } = runtime();
    const files = await exportPresentationVideo({ editor: editorWith(), map: notedMap(), settings: { ...SETTINGS, hideNotes: true }, signal: new AbortController().signal, deps });
    expect(files.videoBlob.size).toBeGreaterThan(0);
    expect(svgs.length).toBeGreaterThan(3);
    for (const svg of svgs) expect(written(svg)).toEqual([]);
  });
});
