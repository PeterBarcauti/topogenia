// videoVoiceEdges.test.tsx
// The edges of the voice in the presentation video (lot 14, K4): an estimate with the voice that fails unexpectedly says the voice failed and leaves the export open, which makes the silent video; a cancellation while the video is made again silent starts no third pass and gives nothing; a setting or the voice changed during the preparation keeps the export closed until the new estimate ends.

import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Schema } from '../../../api/client.ts';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { KeyboardProvider } from '../../../shared/keyboard/KeyboardContext.tsx';
import { captureDownloads } from '../../../test/downloads.ts';
import { sampleMap } from '../../../test/maps.ts';
import { fakeSpeech } from '../../../test/speech.ts';
import { EditorProvider } from '../state/EditorContext.tsx';
import { createMapEditor } from '../state/editor.ts';
import { VideoExportDialog } from './VideoExportDialog.tsx';
import { exportPresentationVideo, type VideoRuntimeDeps } from './videoExporter.ts';
import type { SpeechRequest, SpeechSource } from './videoSpeech.ts';
import type { VideoMuxer } from './videoTypes.ts';

/** While set, the timeline made with the voice breaks: an unexpected failure, which no rule of the voice foresees. */
const broken = vi.hoisted(() => ({ voiced: false }));

vi.mock('./videoTimeline.ts', async (importOriginal) => {
  const original = await importOriginal<typeof import('./videoTimeline.ts')>();
  return {
    ...original,
    buildVideoTimeline: (input: Parameters<typeof original.buildVideoTimeline>[0]) => {
      if (broken.voiced && input.voiceMs !== undefined) throw new TypeError('The timeline with the voice breaks.');
      return original.buildVideoTimeline(input);
    },
  };
});

type Call = readonly unknown[];

interface MuxerRecord {
  readonly calls: Call[];
  finalized: boolean;
}

/** What the fakes saw: the calls of each assembler and of each encoder of image, in the order they were made; each sentence asked, as its voice and rate. */
interface Watched {
  readonly muxers: MuxerRecord[];
  readonly encoders: { closed: boolean }[];
  readonly asked: string[];
}

const watching = (): Watched => ({ muxers: [], encoders: [], asked: [] });
const isAudio = (call: Call): boolean => call[0] === 'audio';
const isVideo = (call: Call): boolean => call[0] === 'video';

const NO_COMMENTS = { read: () => Promise.resolve([]), write: () => Promise.resolve([]), readFlows: () => Promise.resolve([]), writeFlow: () => Promise.resolve([]) };

/** What the fake host says a sentence lasts, in samples at 48 kHz: Julie speaks twice as slowly as Hortense. */
const saidFrames = (request: SpeechRequest): number => Math.round(((1200 + 50 * request.text.length) * (request.voice === 'Julie' ? 2 : 1) * 48) / request.rate);

/** The host of the tests: a sentence said is a buffer as long as its sound in samples, which the fake decoding reads back. */
const sayNow: SpeechSource = (_mapId, request) => Promise.resolve(new ArrayBuffer(saidFrames(request)));

/** A canvas whose pen draws nothing and measures each character seven pixels wide. */
function installFakeCanvas(): () => void {
  const pen: Record<string | symbol, unknown> = { measureText: (text: string) => ({ width: text.length * 7 }) };
  const context = new Proxy(pen, { get: (target, key) => (key in target ? target[key] : () => undefined) });
  const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(((id: string) => (id === '2d' ? context : null)) as never);
  return () => { spy.mockRestore(); };
}

/** An assembler that records its calls; when asked, the first one refuses a packet of sound once it holds that many. */
function recordingMuxer(watched: Watched, refuseAfter: number | null = null): VideoMuxer {
  const record: MuxerRecord = { calls: [], finalized: false };
  watched.muxers.push(record);
  const refusing = refuseAfter !== null && watched.muxers.length === 1;
  return {
    open: (track) => { record.calls.push(['open', track]); },
    addSample: (sample) => { record.calls.push(['video', sample.timestampUs]); },
    addAudioChunk: (chunk) => {
      if (refusing && record.calls.filter(isAudio).length === refuseAfter) throw new Error('The assembler takes no more sound.');
      record.calls.push(['audio', chunk.timestampUs]);
    },
    finalize: () => {
      record.finalized = true;
      return [new Uint8Array([watched.muxers.length])];
    },
  };
}

/** The image and the sound of the export made by fakes: AAC in MP4, each block of sound encoded in packets of 1 024 samples. */
function runtimeOf(watched: Watched, speech: SpeechSource = sayNow): VideoRuntimeDeps {
  const classification: Schema<'Classification'> = 'internal';
  return {
    probeEnv: { available: true, isConfigSupported: (config) => Promise.resolve(config.codec.startsWith('avc1')) },
    readProject: () => Promise.resolve({ classification }),
    rasterize: (_svg, frame) => Promise.resolve({ source: document.createElement('canvas'), frame, close: () => undefined }),
    createMuxer: () => recordingMuxer(watched),
    createEncoder: (callbacks) => {
      const mark = { closed: false };
      watched.encoders.push(mark);
      let state: CodecState = 'unconfigured';
      return {
        get state() { return state; },
        encodeQueueSize: 0,
        configure: () => { state = 'configured'; },
        encode: (frame: VideoFrame, options?: VideoEncoderEncodeOptions) => {
          const sample = frame as unknown as { timestampUs: number; durationUs: number };
          callbacks.output({ data: new Uint8Array([1]), isKeyFrame: options?.keyFrame === true, timestampUs: sample.timestampUs, durationUs: sample.durationUs });
        },
        flush: () => Promise.resolve(),
        close: () => { state = 'closed'; mark.closed = true; },
      };
    },
    encodeCanvasFrame: (encoder, _canvas, timestampUs, durationUs, keyFrame) => { encoder.encode({ timestampUs, durationUs } as unknown as VideoFrame, { keyFrame }); },
    speech: (mapId, request, signal) => {
      watched.asked.push(`${request.voice} ${String(request.rate)}`);
      return speech(mapId, request, signal);
    },
    decodeSound: (wav) => Promise.resolve(new Float32Array(wav.byteLength).fill(0.5)),
    audioProbe: { available: true, isConfigSupported: (config) => Promise.resolve(config.codec === 'mp4a.40.2') },
    createAudioEncoder: (callbacks) => {
      let state: CodecState = 'unconfigured';
      return {
        get state() { return state; },
        encodeQueueSize: 0,
        configure: () => { state = 'configured'; },
        encode: (data: AudioData) => {
          for (let at = 0; at < data.numberOfFrames; at += 1024) callbacks.output({ data: new Uint8Array([1]), timestampUs: 0, durationUs: null });
        },
        flush: () => Promise.resolve(),
        close: () => { state = 'closed'; },
      };
    },
    encodeSoundBlock: (encoder, samples) => { encoder.encode({ numberOfFrames: samples.length } as AudioData); },
  };
}

/** The dialog of the export in desktop mode, its notifications kept. */
function dialogOf(deps: VideoRuntimeDeps, notified: string[] = []) {
  const editor = createMapEditor({
    desktop: true, comments: NO_COMMENTS, onlineVoices: () => Promise.resolve(true), notify: (text) => { notified.push(text); },
    voices: { read: () => Promise.resolve([]), write: () => Promise.resolve([]), remove: () => Promise.resolve([]) },
  });
  let closed = 0;
  render(
    <KeyboardProvider>
      <EditorProvider editor={editor}>
        <VideoExportDialog map={sampleMap()} deps={deps} onClose={() => { closed += 1; }} />
      </EditorProvider>
    </KeyboardProvider>,
  );
  return { editor, closed: () => closed };
}

const secondsOf = (text: string | null): number => {
  const [, minutes = '0', seconds = '0'] = /(\d+):(\d{2})/.exec(text ?? '') ?? [];
  return Number(minutes) * 60 + Number(seconds);
};

const confirmButton = (): HTMLElement => screen.getByTestId('export-video-confirm');

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  broken.voiced = false;
  cleanup();
  vi.unstubAllGlobals();
});

describe('an estimate with the voice that fails unexpectedly (lot 14, K4)', () => {
  it('says the voice failed, leaves the export open on the silent duration, and makes the silent video with its notice', async () => {
    fakeSpeech();
    const downloads = captureDownloads();
    const restoreCanvas = installFakeCanvas();
    try {
      broken.voiced = true;
      const watched = watching();
      const notified: string[] = [];
      const dialog = dialogOf(runtimeOf(watched), notified);
      const silent = (await screen.findByTestId('export-video-estimate')).textContent;
      fireEvent.click(await screen.findByTestId('export-video-voice'));
      expect(await screen.findByTestId('export-video-voice-failed')).toHaveTextContent(i18next.t('video.voice.failed'));
      expect([screen.queryByTestId('export-video-voice-preparing'), screen.getByTestId('export-video-estimate').textContent]).toEqual([null, silent]);
      expect(confirmButton()).not.toBeDisabled();
      fireEvent.click(confirmButton());
      await waitFor(() => { expect(dialog.closed()).toBe(1); }, { timeout: 20_000 });
      const [opened] = watched.muxers;
      expect([watched.muxers.length, opened?.calls[0]?.[0], opened?.calls.some(isAudio)]).toEqual([1, 'open', false]);
      expect(opened?.calls[0]?.[1]).not.toHaveProperty('audio');
      expect([notified, downloads.files.map((file) => file.name.slice(file.name.lastIndexOf('.')))]).toEqual([[i18next.t('export.done'), i18next.t('video.voice.failed')], ['.mp4', '.vtt']]);
    } finally {
      downloads.restore();
      restoreCanvas();
    }
  }, 40_000);
});

describe('a cancellation while the video is made again silent (lot 14, K4)', () => {
  it('starts no third pass and gives nothing when the export is cancelled during the silent pass that follows a packet of sound refused', async () => {
    const restoreCanvas = installFakeCanvas();
    try {
      const watched = watching();
      const control = new AbortController();
      const deps: VideoRuntimeDeps = {
        ...runtimeOf(watched),
        createMuxer: () => {
          const muxer = recordingMuxer(watched, 40);
          const pass = watched.muxers.length;
          return {
            ...muxer,
            addSample: (sample) => {
              muxer.addSample(sample);
              // The person cancels ten images into the silent pass.
              if (pass === 2 && watched.muxers[1]?.calls.filter(isVideo).length === 10) control.abort();
            },
          };
        },
      };
      const failure: unknown = await exportPresentationVideo({
        editor: createMapEditor({ comments: NO_COMMENTS }), map: sampleMap(), settings: { resolution: '720p', speed: 1, stepMessages: true, flowMessages: true },
        signal: control.signal, deps, voice: { name: 'Hortense' },
      }).then(() => null, (error: unknown) => error);
      const [first, second] = watched.muxers;
      expect([failure instanceof DOMException ? failure.name : failure, watched.muxers.length]).toEqual(['AbortError', 2]);
      expect([first?.calls.filter(isAudio).length, second?.calls.filter(isVideo).length, second?.calls.some(isAudio)]).toEqual([40, 10, false]);
      expect([watched.muxers.map((muxer) => muxer.finalized), watched.encoders.map((encoder) => encoder.closed)]).toEqual([[false, false], [true, true]]);
    } finally {
      restoreCanvas();
    }
  });
});

/** A host that holds the sentences of each voice and rate until the test lets them go, then answers even when the request was cancelled. */
function heldHost(): { readonly speech: SpeechSource; readonly release: (key: string) => Promise<void> } {
  const gates = new Map<string, { readonly passed: Promise<void>; readonly open: () => void }>();
  const gateOf = (key: string) => {
    const known = gates.get(key);
    if (known !== undefined) return known;
    let open = (): void => undefined;
    const passed = new Promise<void>((resolve) => { open = resolve; });
    const gate = { passed, open };
    gates.set(key, gate);
    return gate;
  };
  return {
    speech: async (mapId, request, signal) => {
      await gateOf(`${request.voice} ${String(request.rate)}`).passed;
      return sayNow(mapId, request, signal);
    },
    // The sentences let go, and the time for what follows them to end.
    release: (key) => act(async () => {
      gateOf(key).open();
      await new Promise<void>((resolve) => { setTimeout(resolve, 150); });
    }),
  };
}

describe('a setting or the voice changed during the preparation of the voice (lot 14, K4)', () => {
  it('keeps the export closed until the new estimate ends, whatever the estimates cut on the way give, then opens it on the new one', async () => {
    fakeSpeech({ voices: [{ name: 'Hortense', lang: 'fr-FR', localService: true }, { name: 'Julie', lang: 'fr-FR', localService: true }] });
    const watched = watching();
    const host = heldHost();
    const dialog = dialogOf(runtimeOf(watched, host.speech));
    await screen.findByTestId('export-video-estimate');
    fireEvent.click(await screen.findByTestId('export-video-voice'));
    await waitFor(() => { expect(watched.asked).toContain('Hortense 1'); });
    fireEvent.change(screen.getByTestId('export-video-speed'), { target: { value: '1.25' } });
    expect(confirmButton()).toBeDisabled();
    await waitFor(() => { expect(watched.asked).toContain('Hortense 1.25'); });
    const silent = screen.getByTestId('export-video-estimate').textContent;
    act(() => { dialog.editor.presenter.getState().pick('fr', { name: 'Julie', local: true }); });
    await waitFor(() => { expect(watched.asked).toContain('Julie 1.25'); });
    expect(confirmButton()).toBeDisabled();
    await host.release('Hortense 1');
    expect([confirmButton().hasAttribute('disabled'), screen.queryByTestId('export-video-voice-preparing') !== null]).toEqual([true, true]);
    await host.release('Julie 1.25');
    await waitFor(() => { expect(confirmButton()).not.toBeDisabled(); });
    const voiced = screen.getByTestId('export-video-estimate').textContent;
    expect(secondsOf(voiced)).toBeGreaterThan(secondsOf(silent));
    await host.release('Hortense 1.25');
    expect([confirmButton().hasAttribute('disabled'), screen.getByTestId('export-video-estimate').textContent, screen.queryByTestId('export-video-voice-preparing')]).toEqual([false, voiced, null]);
  }, 20_000);
});
