// VideoExport.test.tsx
// Integration tests for `exportPresentationVideo`, `defaultEncodeCanvasFrame`, and `VideoExportDialog` (ADR 131): permanent `S-4.1-08` classification on every frame, charter tokens read without colour literals, real slow-encoder queue backpressure (`encodeQueueSize <= VIDEO_QUEUE_LIMIT` at every frame push, M1 / E-BACK), `VideoFrame.close()` and `ImageBitmap.close()` on normal/error/abort paths, single-run duration estimator (no B1 loop), >30 min disabled confirm button, direct `.dialog-foot` spacing (m3), accessible progress and translated error messages.

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Schema } from '../../../api/client.ts';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { KeyboardProvider } from '../../../shared/keyboard/KeyboardContext.tsx';
import { flowOf, laneOf, mapOf, sampleMap, stepOf } from '../../../test/maps.ts';
import { EditorProvider } from '../state/EditorContext.tsx';
import { createMapEditor } from '../state/editor.ts';
import { VideoExportDialog } from './VideoExportDialog.tsx';
import * as exporterMod from './videoExporter.ts';
import { defaultEncodeCanvasFrame, exportPresentationVideo, type VideoEncoderLike, type VideoRuntimeDeps } from './videoExporter.ts';
import type { RasterizedScene } from './videoStageCanvas.ts';
import { VIDEO_KEYFRAME_INTERVAL, VIDEO_MAX_DURATION_MS, VIDEO_QUEUE_LIMIT, VideoDurationExceededError, VideoEncodingError } from './videoTypes.ts';

const VIDEO_FR_FALLBACK = {
  video: {
    title: 'Exporter la présentation en vidéo',
    help: 'Génère une vidéo muette avec sous-titres incrustés, mention permanente de classification et fichier de sous-titres (.vtt) compagnon.',
    menu_label: 'Vidéo de la présentation…',
    menu_unsupported: 'Vidéo non prise en charge',
    export_button: 'Exporter la vidéo',
    resolution: 'Définition de l’image',
    resolution_1080p: '1920 × 1080 (Full HD)',
    resolution_720p: '1280 × 720 (HD)',
    speed: 'Vitesse de lecture',
    step_messages: 'Afficher les messages des étapes',
    flow_messages: 'Afficher les messages des passages et relais',
    estimated_duration: 'Durée estimée : {{duration}}',
    too_long: 'La durée estimée dépasse la limite de {{max}} minutes : réduisez le périmètre ou accélérez la vitesse.',
    webm_fallback: 'L’encodage MP4 (H.264) n’est pas disponible sur ce poste : la vidéo sera enregistrée au format WebM (.webm).',
    unsupported: 'Ce navigateur ne propose aucun encodeur vidéo compatible.',
    failed: 'La génération de la vidéo a été interrompue par une erreur de l’encodeur.',
    progress: 'Génération en cours : {{percent}} % ({{current}} / {{total}} images)',
  },
};

interface CanvasLog {
  readonly frameTexts: string[][];
}

function installFakeCanvas2D(log: CanvasLog): () => void {
  let currentTexts: string[] = [];
  const fakeContext = {
    fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: 'butt', lineJoin: 'miter', globalAlpha: 1,
    font: '14px sans-serif', textAlign: 'start', textBaseline: 'alphabetic',
    save: () => undefined, restore: () => undefined, translate: () => undefined, scale: () => undefined,
    beginPath: () => undefined, closePath: () => undefined, moveTo: () => undefined, lineTo: () => undefined,
    arcTo: () => undefined, arc: () => undefined, rect: () => undefined, clip: () => undefined,
    fill: () => undefined, stroke: () => undefined, strokeRect: () => undefined, drawImage: () => undefined,
    fillRect: (_x: number, _y: number, w: number, h: number) => {
      if (w >= 1200 && h >= 700) {
        currentTexts = [];
        log.frameTexts.push(currentTexts);
      }
    },
    fillText: (text: string) => { currentTexts.push(text); },
    measureText: (text: string) => ({ width: text.length * 7 } as TextMetrics),
  } as unknown as CanvasRenderingContext2D;
  const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    ((contextId: string) => (contextId === '2d' ? fakeContext : null)) as never,
  );
  return () => { spy.mockRestore(); };
}

interface FakeRuntimeOptions {
  readonly codec?: 'mp4' | 'webm' | 'none';
  readonly classification?: Schema<'Classification'>;
  readonly holdQueue?: boolean;
  readonly encodeDelayMs?: number;
  readonly failAtFrame?: number;
}

function createFakeRuntime(options: FakeRuntimeOptions = {}) {
  const { codec = 'mp4', classification = 'confidential', holdQueue = false, encodeDelayMs = 0, failAtFrame = -1 } = options;
  const counters = {
    openedBitmaps: 0, closedBitmaps: 0, encodedFrames: 0, flushed: 0, encoderClosed: false,
    inFlight: 0, maxQueueAtEncode: 0, encodedWhileFull: 0,
  };
  const timestamps: number[] = [];
  const keyIndices: number[] = [];
  const pendingTimers: ReturnType<typeof setTimeout>[] = [];

  const deps: VideoRuntimeDeps = {
    probeEnv: { available: codec !== 'none', isConfigSupported: (cfg) => Promise.resolve(codec === 'mp4' ? cfg.codec.startsWith('avc1') : cfg.codec.startsWith('vp09')) },
    readProject: () => Promise.resolve({ classification }),
    rasterize: (_svgText, frame): Promise<RasterizedScene> => {
      counters.openedBitmaps += 1;
      let closed = false;
      return Promise.resolve({ source: document.createElement('canvas'), frame, close: () => { if (!closed) { closed = true; counters.closedBitmaps += 1; } } });
    },
    createEncoder: (callbacks) => {
      let state: CodecState = 'unconfigured';
      const emitSample = (index: number, ts: number, dur: number, key: boolean) => {
        callbacks.output({
          data: new Uint8Array([0, 0, 0, 2, key ? 0x65 : 0x41, (index + 1) & 0xff]),
          isKeyFrame: key, timestampUs: ts, durationUs: dur,
          ...(key ? { decoderDescription: new Uint8Array([1, 0x64, 0, 0x28, 0xff, 0xe1, 0, 0, 1, 0, 0]) } : {}),
        });
      };
      const encoder: VideoEncoderLike = {
        get state() { return state; },
        get encodeQueueSize() {
          if (holdQueue) return VIDEO_QUEUE_LIMIT + 1;
          return counters.inFlight;
        },
        configure: () => { state = 'configured'; },
        encode: () => undefined,
        flush: async () => {
          while (counters.inFlight > 0 && state !== 'closed') {
            await new Promise<void>((resolve) => { setTimeout(resolve, 1); });
          }
          counters.flushed += 1;
          callbacks.output({ data: new Uint8Array([0, 0, 0, 2, 0x41, 0xff]), isKeyFrame: false, timestampUs: counters.encodedFrames * Math.round(1_000_000 / 24), durationUs: Math.round(1_000_000 / 24) });
        },
        close: () => {
          state = 'closed';
          counters.encoderClosed = true;
          while (pendingTimers.length > 0) clearTimeout(pendingTimers.pop());
          counters.inFlight = 0;
        },
      };
      (encoder as unknown as { push: (ts: number, dur: number, key: boolean) => void }).push = (ts, dur, key) => {
        if (counters.inFlight > counters.maxQueueAtEncode) counters.maxQueueAtEncode = counters.inFlight;
        if (counters.inFlight > VIDEO_QUEUE_LIMIT) counters.encodedWhileFull += 1;
        const index = counters.encodedFrames;
        counters.encodedFrames += 1;
        timestamps.push(ts);
        if (key) keyIndices.push(index);
        if (failAtFrame >= 0 && index === failAtFrame) { callbacks.error(new Error('Hardware encoder lost')); return; }
        if (encodeDelayMs > 0) {
          counters.inFlight += 1;
          const timer = setTimeout(() => {
            counters.inFlight = Math.max(0, counters.inFlight - 1);
            if (state === 'configured') emitSample(index, ts, dur, key);
          }, encodeDelayMs);
          pendingTimers.push(timer);
          return;
        }
        emitSample(index, ts, dur, key);
      };
      return encoder;
    },
    encodeCanvasFrame: (encoder, _canvas, ts, dur, key) => { (encoder as unknown as { push: (t: number, d: number, k: boolean) => void }).push(ts, dur, key); },
  };
  return { deps, stats: () => ({ ...counters, timestamps, keyIndices }) };
}

function buildOverLimitMap(): Schema<'MapView'> {
  const steps = Array.from({ length: 420 }, (_, idx) =>
    stepOf(`s${String(idx)}`, 'l1', idx, {
      label: `Step ${String(idx)}`,
      markers: {
        documents: [],
        pain_points: [
          { pain_point_id: `pp-${String(idx)}-1`, code: `P-${String(idx)}-1`, description: 'Premier irritant detaille qui rallonge chaque arret de la visite.' },
          { pain_point_id: `pp-${String(idx)}-2`, code: `P-${String(idx)}-2`, description: 'Second irritant detaille qui rallonge encore la lecture a l ecran.' },
        ],
      },
    }));
  const flows = Array.from({ length: 419 }, (_, idx) => flowOf(`f${String(idx)}`, `s${String(idx)}`, `s${String(idx + 1)}`));
  return mapOf({ lanes: [laneOf('l1', 0)], steps, flows });
}

let restoreCanvas: (() => void) | null = null;
let canvasLog: CanvasLog = { frameTexts: [] };

beforeAll(() => {
  i18next.addResourceBundle('fr', 'translation', VIDEO_FR_FALLBACK, true, false);
});

beforeEach(async () => {
  await i18next.changeLanguage('fr');
  document.documentElement.style.setProperty('--surface', '#FFFFFF');
  document.documentElement.style.setProperty('--bg-app', '#F7F7F8');
  document.documentElement.style.setProperty('--text', '#1D1D1F');
  document.documentElement.style.setProperty('--accent', '#5B5BD6');
  canvasLog = { frameTexts: [] };
  restoreCanvas = installFakeCanvas2D(canvasLog);
});

afterEach(() => {
  cleanup();
  restoreCanvas?.();
  restoreCanvas = null;
  vi.unstubAllGlobals();
});

describe('exportPresentationVideo pipeline, queue regulation and resource release', () => {
  it('draws classification on every frame, never encodes while encodeQueueSize > VIDEO_QUEUE_LIMIT on a slow encoder (M1), awaits flush, emits keyframes every 48 frames, and closes VideoFrame', async () => {
    const editor = createMapEditor({
      comments: { read: () => Promise.resolve([]), write: () => Promise.resolve([]), readFlows: () => Promise.resolve([]), writeFlow: () => Promise.resolve([]) },
    });
    editor.preferences.getState().set('presenterSubtitles', false);
    const runtime = createFakeRuntime({ codec: 'mp4', classification: 'confidential', encodeDelayMs: 3 });
    const files = await exportPresentationVideo({
      editor, map: sampleMap(),
      settings: { resolution: '720p', speed: 2, stepMessages: true, flowMessages: true },
      signal: new AbortController().signal,
      deps: runtime.deps,
    });
    const stats = runtime.stats();
    expect([files.container, stats.flushed, stats.encoderClosed, stats.closedBitmaps === stats.openedBitmaps]).toEqual(['mp4', 1, true, true]);
    expect(stats.encodedFrames).toBeGreaterThan(VIDEO_KEYFRAME_INTERVAL);
    expect(stats.maxQueueAtEncode).toBe(VIDEO_QUEUE_LIMIT);
    expect(stats.encodedWhileFull).toBe(0);
    expect(stats.keyIndices[0]).toBe(0);
    expect(stats.keyIndices[1]).toBe(VIDEO_KEYFRAME_INTERVAL);
    expect(stats.timestamps[1]).toBeGreaterThan(stats.timestamps[0] ?? 0);
    expect(canvasLog.frameTexts.length).toBeGreaterThan(7);
    expect(canvasLog.frameTexts.length).toBeLessThan(files.frameCount);
    expect(canvasLog.frameTexts.every((texts) => texts.includes('Classification : Confidentiel'))).toBe(true);

    let closedFrames = 0;
    vi.stubGlobal('VideoFrame', class {
      close() { closedFrames += 1; }
    });
    const okEncoder = { state: 'configured', encodeQueueSize: 0, configure: () => undefined, encode: () => undefined, flush: () => Promise.resolve(), close: () => undefined } as VideoEncoderLike;
    defaultEncodeCanvasFrame(okEncoder, document.createElement('canvas'), 0, 41_667, true);
    const throwingEncoder = { ...okEncoder, encode: () => { throw new Error('encode boom'); } } as VideoEncoderLike;
    expect(() => { defaultEncodeCanvasFrame(throwingEncoder, document.createElement('canvas'), 0, 41_667, false); }).toThrow('encode boom');
    expect(closedFrames).toBe(2);
  });

  it('propagates async encoder errors and >30 min ceiling while closing every bitmap and encoder', async () => {
    const editor = createMapEditor();
    const failing = createFakeRuntime({ codec: 'mp4', failAtFrame: 3 });
    await expect(exportPresentationVideo({
      editor, map: sampleMap(),
      settings: { resolution: '720p', speed: 1, stepMessages: true, flowMessages: true },
      signal: new AbortController().signal,
      deps: failing.deps,
    })).rejects.toBeInstanceOf(VideoEncodingError);
    expect([failing.stats().closedBitmaps, failing.stats().encoderClosed]).toEqual([failing.stats().openedBitmaps, true]);

    const ceiling = createFakeRuntime({ codec: 'mp4' });
    await expect(exportPresentationVideo({
      editor, map: buildOverLimitMap(),
      settings: { resolution: '1080p', speed: 0.75, stepMessages: true, flowMessages: true },
      signal: new AbortController().signal,
      deps: ceiling.deps,
    })).rejects.toBeInstanceOf(VideoDurationExceededError);
    expect([ceiling.stats().encodedFrames, VIDEO_MAX_DURATION_MS]).toEqual([0, 1_800_000]);
  });
});

describe('exportPresentationVideo scene bitmaps under the limit of the canvases', () => {
  it('rasterizes the scenes of a map 40 000 px wide within the 8 192 px a side of a bitmap (EFF-01)', async () => {
    const editor = createMapEditor();
    const runtime = createFakeRuntime({ codec: 'mp4' });
    const rasterize = runtime.deps.rasterize;
    if (rasterize === undefined) throw new Error('Missing rasterizer');
    const sides: { readonly frame: number; readonly bitmap: number }[] = [];
    const wide = mapOf({ lanes: [laneOf('l1', 0)], steps: [stepOf('s1', 'l1', 0), stepOf('s2', 'l1', 180)], flows: [flowOf('f1', 's1', 's2')] });
    await exportPresentationVideo({
      editor, map: wide,
      settings: { resolution: '720p', speed: 2, stepMessages: false, flowMessages: false },
      signal: new AbortController().signal,
      deps: {
        ...runtime.deps,
        rasterize: (svgText, frame, scale) => {
          const longest = Math.max(frame.width, frame.height);
          // As the default rasterizer sizes its bitmap: the side of the frame times the scale, rounded.
          sides.push({ frame: longest, bitmap: Math.round(longest * scale) });
          return rasterize(svgText, frame, scale);
        },
      },
    });
    expect(sides.length).toBeGreaterThan(0);
    expect(sides.filter((side) => side.frame < 40_000)).toEqual([]);
    expect(sides.filter((side) => side.bitmap > 8_192)).toEqual([]);
  });
});

describe('VideoExportDialog estimator stability (B1), >30 min guard, a11y, footer spacing and errors', () => {
  it('computes estimated duration without looping (B1), disables confirm above 30 min, keeps direct .dialog-foot button spacing (m3), keeps focus on start, and translates errors', async () => {
    const editor = createMapEditor({
      comments: { read: () => Promise.resolve([]), write: () => Promise.resolve([]), readFlows: () => Promise.resolve([]), writeFlow: () => Promise.resolve([]) },
    });
    const prepSpy = vi.spyOn(exporterMod, 'prepareVideoTimeline');
    const overLimitRuntime = createFakeRuntime({ codec: 'mp4' });
    const { unmount } = render(
      <KeyboardProvider>
        <EditorProvider editor={editor}>
          <VideoExportDialog map={buildOverLimitMap()} deps={overLimitRuntime.deps} onClose={() => undefined} />
        </EditorProvider>
      </KeyboardProvider>,
    );
    await waitFor(() => {
      expect(screen.getByTestId('export-video-too-long')).toBeInTheDocument();
    }, { timeout: 10_000 });
    expect(screen.getByTestId('export-video-confirm')).toBeDisabled();
    expect(screen.getByTestId('export-video-cancel').parentElement).toHaveClass('dialog-foot');
    expect(screen.getByTestId('export-video-confirm').parentElement).toHaveClass('dialog-foot');
    const countAfterSettle = prepSpy.mock.calls.length;
    await new Promise((resolve) => { setTimeout(resolve, 120); });
    expect(prepSpy.mock.calls.length).toBe(countAfterSettle);
    expect(countAfterSettle).toBeLessThanOrEqual(2);
    unmount();
    prepSpy.mockRestore();

    const failingRuntime = createFakeRuntime({ codec: 'webm', failAtFrame: 1 });
    render(
      <KeyboardProvider>
        <EditorProvider editor={editor}>
          <VideoExportDialog map={sampleMap()} deps={failingRuntime.deps} onClose={() => undefined} />
        </EditorProvider>
      </KeyboardProvider>,
    );
    await waitFor(() => {
      expect(screen.getByTestId('export-video-webm')).toBeInTheDocument();
      expect(screen.getByTestId('export-video-confirm')).not.toBeDisabled();
    });
    fireEvent.click(screen.getByTestId('export-video-confirm'));
    expect(await screen.findByTestId('export-video-error')).toHaveTextContent('erreur de l’encodeur');

    let closed = 0;
    cleanup();
    const heldRuntime = createFakeRuntime({ codec: 'mp4', holdQueue: true });
    render(
      <KeyboardProvider>
        <EditorProvider editor={editor}>
          <VideoExportDialog map={sampleMap()} deps={heldRuntime.deps} onClose={() => { closed += 1; }} />
        </EditorProvider>
      </KeyboardProvider>,
    );
    await waitFor(() => { expect(screen.getByTestId('export-video-confirm')).not.toBeDisabled(); });
    screen.getByTestId('export-video-confirm').focus();
    fireEvent.click(screen.getByTestId('export-video-confirm'));
    await waitFor(() => { expect(screen.getByTestId('export-video-progress')).toBeInTheDocument(); });
    expect(document.activeElement).toBe(screen.getByTestId('export-video-cancel'));
    expect(screen.getByRole('status')).toHaveTextContent('Génération en cours');
    fireEvent.click(screen.getByTestId('export-video-cancel'));
    await waitFor(() => { expect(closed).toBe(1); });
  });
});
