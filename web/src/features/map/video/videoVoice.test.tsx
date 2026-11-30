// videoVoice.test.tsx
// The voice in the presentation video (lot 13, V3): a fake host that says each sentence in a WAV of known length, a fake encoder of sound and an assembler that records its calls; the sentences held the time said plus a pause, the sound on one continuous track whose packets reach the assembler in order, end to end; a sentence not obtained gives the silent video of before and a notice; without the box, the export of before, call for call; the box of the dialog.

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Schema } from '../../../api/client.ts';
import { ApiError, NETWORK_ERROR } from '../../../api/errors.ts';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { KeyboardProvider } from '../../../shared/keyboard/KeyboardContext.tsx';
import { captureDownloads } from '../../../test/downloads.ts';
import { sampleMap } from '../../../test/maps.ts';
import { fakeSpeech } from '../../../test/speech.ts';
import { layoutMap } from '../model/mapLayout.ts';
import { estimateMeasure } from '../model/textSize.ts';
import { ARROW, spokenOf } from '../presenter/model/voice.ts';
import { EditorProvider } from '../state/EditorContext.tsx';
import { createMapEditor, type EditorOptions } from '../state/editor.ts';
import { shownTexts } from '../state/shownTexts.ts';
import { Mp4Muxer } from './mp4Muxer.ts';
import { VideoExportDialog } from './VideoExportDialog.tsx';
import { exportPresentationVideo, type VideoRuntimeDeps } from './videoExporter.ts';
import { encodeSoundTrack, selectSoundCodec } from './videoSound.ts';
import type { SpeechRequest } from './videoSpeech.ts';
import type { RasterizedScene } from './videoStageCanvas.ts';
import { buildVideoTimeline } from './videoTimeline.ts';
import { VIDEO_VOICE_PAUSE_MS, type VideoExportFiles } from './videoTypes.ts';
import { voicedVideo } from './videoVoice.ts';

const VOICE_FR = {
  video: {
    voice: {
      label: 'Avec la voix',
      hint: 'Voix de Windows choisie pour la présentation : {{name}}.',
      preparing: 'Préparation de la voix…',
      failed: 'La voix n’a pas pu être obtenue : la vidéo est muette, avec ses sous-titres.',
      too_long: 'Avec la voix, la vidéo dépasserait {{max}} minutes : elle est muette, avec ses sous-titres.',
    },
  },
};

type Call = readonly unknown[];

interface Recorded {
  readonly calls: Call[];
  readonly frameTexts: string[][];
}

interface Heard {
  readonly asked: (SpeechRequest & { readonly mapId: string })[];
  readonly blocks: { readonly timestampUs: number; readonly samples: Float32Array }[];
  readonly configured: AudioEncoderConfig[];
}

const NO_COMMENTS = { read: () => Promise.resolve([]), write: () => Promise.resolve([]), readFlows: () => Promise.resolve([]), writeFlow: () => Promise.resolve([]) };
/** A comment of presentation that names a handoff by its arrow, which the voice says as a word. */
const HANDOFF_COMMENT = { ...NO_COMMENTS, read: () => Promise.resolve([{ step_id: 's2', text: `Commercial ${ARROW} Comptabilité, puis contrôle.`, language: 'fr', source: 'manual', version: 1 }]) };
const RATE = 48_000;

/** What the fake host says a sentence lasts, in milliseconds: known from its text and the rate, longer than its reading. */
const saidMs = (text: string, rate: number): number => Math.round((900 + 60 * text.length) / rate);

function installFakeCanvas(frameTexts: string[][]): () => void {
  let current: string[] = [];
  const context = {
    fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: 'butt', lineJoin: 'miter', globalAlpha: 1,
    font: '14px sans-serif', textAlign: 'start', textBaseline: 'alphabetic',
    save: () => undefined, restore: () => undefined, translate: () => undefined, scale: () => undefined,
    beginPath: () => undefined, closePath: () => undefined, moveTo: () => undefined, lineTo: () => undefined,
    arcTo: () => undefined, arc: () => undefined, rect: () => undefined, clip: () => undefined,
    fill: () => undefined, stroke: () => undefined, strokeRect: () => undefined, drawImage: () => undefined,
    fillRect: (_x: number, _y: number, w: number, h: number) => {
      if (w >= 1200 && h >= 700) {
        current = [];
        frameTexts.push(current);
      }
    },
    fillText: (text: string) => { current.push(text); },
    measureText: (text: string) => ({ width: text.length * 7 } as TextMetrics),
  } as unknown as CanvasRenderingContext2D;
  const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(((id: string) => (id === '2d' ? context : null)) as never);
  return () => { spy.mockRestore(); };
}

function videoDeps(container: 'mp4' | 'webm', recorded: Recorded, refuseSound = false): VideoRuntimeDeps {
  const classification: Schema<'Classification'> = 'internal';
  return {
    probeEnv: { available: true, isConfigSupported: (config) => Promise.resolve(container === 'mp4' ? config.codec.startsWith('avc1') : config.codec.startsWith('vp09')) },
    readProject: () => Promise.resolve({ classification }),
    rasterize: (_svg, frame): Promise<RasterizedScene> => Promise.resolve({ source: document.createElement('canvas'), frame, close: () => undefined }),
    createMuxer: () => ({
      open: (track: { audio?: unknown }) => {
        if (refuseSound && track.audio !== undefined) throw new Error('This assembler takes no sound track.');
        recorded.calls.push(['open', track]);
      },
      addSample: (sample: { timestampUs: number; durationUs: number; isKeyFrame: boolean }) => {
        recorded.calls.push(['video', sample.timestampUs, sample.durationUs, sample.isKeyFrame]);
      },
      addAudioChunk: (chunk: { timestampUs: number; durationUs: number }) => { recorded.calls.push(['audio', chunk.timestampUs, chunk.durationUs]); },
      finalize: () => [new Uint8Array([1])],
    }),
    createEncoder: (callbacks) => {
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
        close: () => { state = 'closed'; },
      };
    },
    encodeCanvasFrame: (encoder, _canvas, timestampUs, durationUs, keyFrame) => {
      encoder.encode({ timestampUs, durationUs } as unknown as VideoFrame, { keyFrame });
    },
  };
}

/** A WAV as the host gives it: PCM 16 bits, mono, 24 kHz, of the length given. */
function wavOf(ms: number): ArrayBuffer {
  const frames = (ms * 24_000) / 1000;
  const bytes = new ArrayBuffer(44 + frames * 2);
  const view = new DataView(bytes);
  const word = (at: number, text: string) => { for (let index = 0; index < text.length; index++) view.setUint8(at + index, text.charCodeAt(index)); };
  word(0, 'RIFF'); view.setUint32(4, 36 + frames * 2, true); word(8, 'WAVE'); word(12, 'fmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, 24_000, true);
  view.setUint32(28, 48_000, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true); word(36, 'data'); view.setUint32(40, frames * 2, true);
  return bytes;
}

/** The decoding of the browser: the sound at 48 kHz, each sample at 0.5. */
function decodeWav(wav: ArrayBuffer): Promise<Float32Array> {
  const view = new DataView(wav);
  const frames = view.getUint32(40, true) / 2;
  return Promise.resolve(new Float32Array(Math.round((frames * RATE) / view.getUint32(24, true))).fill(0.5));
}

function soundDeps(heard: Heard, failure?: { readonly at: number; readonly error: Error }): VideoRuntimeDeps {
  return {
    speech: (mapId, request) => {
      heard.asked.push({ mapId, ...request });
      if (failure !== undefined && heard.asked.length > failure.at) return Promise.reject(failure.error);
      return Promise.resolve(wavOf(saidMs(request.text, request.rate)));
    },
    decodeSound: decodeWav,
    audioProbe: { available: true, isConfigSupported: (config) => Promise.resolve(config.codec === 'mp4a.40.2' || config.codec === 'opus') },
    createAudioEncoder: (callbacks) => {
      let state: CodecState = 'unconfigured';
      let packet = 960;
      let pending = 0;
      let sent = 0;
      const emit = () => {
        const description = sent === 0 ? { description: new Uint8Array([0x11, 0x90]) } : {};
        callbacks.output({ data: new Uint8Array([sent & 0xff]), timestampUs: Math.round((sent * packet * 1e6) / RATE), durationUs: Math.round((packet * 1e6) / RATE), ...description });
        sent += 1;
      };
      return {
        get state() { return state; },
        encodeQueueSize: 0,
        configure: (config: AudioEncoderConfig) => { heard.configured.push(config); packet = config.codec === 'opus' ? 960 : 1024; state = 'configured'; },
        encode: (data: AudioData) => {
          pending += data.numberOfFrames;
          while (pending >= packet) { pending -= packet; emit(); }
        },
        flush: () => { if (pending > 0) { pending = 0; emit(); } return Promise.resolve(); },
        close: () => { state = 'closed'; },
      };
    },
    encodeSoundBlock: (encoder, samples, timestampUs) => {
      heard.blocks.push({ timestampUs, samples: samples.slice() });
      encoder.encode({ numberOfFrames: samples.length } as AudioData);
    },
  };
}

/** FNV-1a of a text: a short print of a long record. */
function printOf(text: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

interface Exported {
  readonly print: string;
  readonly calls: readonly Call[];
  readonly vtt: string;
  readonly files: VideoExportFiles;
  readonly heard: Heard;
}

interface ExportAsked {
  readonly voice?: boolean;
  readonly failure?: { readonly at: number; readonly error: Error };
  readonly sound?: VideoRuntimeDeps;
  readonly handoff?: boolean;
  readonly refuseSound?: boolean;
}

async function exported(container: 'mp4' | 'webm', speed: number, asked: ExportAsked = {}): Promise<Exported> {
  const recorded: Recorded = { calls: [], frameTexts: [] };
  const heard: Heard = { asked: [], blocks: [], configured: [] };
  const restore = installFakeCanvas(recorded.frameTexts);
  try {
    const files = await exportPresentationVideo({
      editor: createMapEditor({ comments: asked.handoff === true ? HANDOFF_COMMENT : NO_COMMENTS }), map: sampleMap(), settings: { resolution: '720p', speed, stepMessages: true, flowMessages: true },
      signal: new AbortController().signal, deps: { ...videoDeps(container, recorded, asked.refuseSound), ...soundDeps(heard, asked.failure), ...asked.sound },
      ...(asked.voice === true ? { voice: { name: 'Hortense' } } : {}),
    });
    const vtt = await files.vttBlob.text();
    // The name carries the day of the export (UTC): written as the day the prints were taken, so that they hold every day.
    const print = printOf(JSON.stringify({ calls: recorded.calls, frameTexts: recorded.frameTexts, vtt, durationMs: files.durationMs, frameCount: files.frameCount, name: files.videoFileName.replace(/_\d{4}-\d{2}-\d{2}\./, '_2026-11-29.') }));
    return { print, calls: recorded.calls, vtt, files, heard };
  } finally {
    restore();
  }
}

const msOf = (stamp: string): number => {
  const [hours = 0, minutes = 0, seconds = 0] = stamp.split(':').map(Number);
  return Math.round(((hours * 60 + minutes) * 60 + seconds) * 1000);
};

/** The cues of a WebVTT file: start and end in milliseconds, and text. */
function cuesOf(vtt: string): { readonly start: number; readonly end: number; readonly text: string }[] {
  const lines = vtt.split('\n');
  return lines.flatMap((line, index) => {
    if (!line.includes(' --> ')) return [];
    const [start = '', end = ''] = line.split(' --> ');
    return [{ start: msOf(start), end: msOf(end), text: lines[index + 1] ?? '' }];
  });
}

/** The runs of sound of a track, each as its first sample and the one after its last. */
function runsOf(track: Float32Array): [number, number][] {
  const runs: [number, number][] = [];
  let start = -1;
  track.forEach((sample, index) => {
    if (sample !== 0 && start < 0) start = index;
    if (sample === 0 && start >= 0) {
      runs.push([start, index]);
      start = -1;
    }
  });
  if (start >= 0) runs.push([start, track.length]);
  return runs;
}

beforeAll(() => {
  i18next.addResourceBundle('fr', 'translation', VOICE_FR, true, false);
});

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('without the box « With the voice », the export of before (lot 13, V3)', () => {
  it('gives the very calls to the assemblers, the frames, the subtitles and the durations of before, MP4 and WebM, and asks no sentence', async () => {
    const mp4 = await exported('mp4', 1);
    const webm = await exported('webm', 1.25);
    expect([mp4.print, webm.print, mp4.heard.asked.length + webm.heard.asked.length]).toEqual(['0c729f2a', '5df0d345', 0]);
    expect(mp4.files.voiceNotice).toBeUndefined();
  });
});

describe('the voice in the video (lot 13, V3)', () => {
  it('gives the sound to the MP4 assembler in AAC, in order and end to end, between the frames, each sentence asked once as it is said', async () => {
    const run = await exported('mp4', 1, { voice: true, handoff: true });
    expect(run.files.voiceNotice).toBeUndefined();
    expect(run.calls[0]).toEqual(['open', expect.objectContaining({ audio: { codec: 'aac', sampleRate: RATE, channels: 1, description: new Uint8Array([0x11, 0x90]) } })]);
    expect(run.heard.configured).toEqual([{ codec: 'mp4a.40.2', sampleRate: RATE, numberOfChannels: 1, bitrate: 96_000 }]);
    const sound = run.calls.filter((call) => call[0] === 'audio') as [string, number, number][];
    expect(sound[0]?.[1]).toBe(0);
    sound.slice(1).forEach(([, timestampUs], index) => {
      expect(timestampUs).toBe((sound[index]?.[1] ?? 0) + (sound[index]?.[2] ?? 0));
    });
    const soundEndUs = (sound.at(-1)?.[1] ?? 0) + (sound.at(-1)?.[2] ?? 0);
    const videoEndUs = (run.files.frameCount * 1_000_000) / 24;
    expect(soundEndUs).toBeGreaterThanOrEqual(videoEndUs);
    expect(soundEndUs - videoEndUs).toBeLessThan(22_000);
    let given = 0;
    for (const call of run.calls) {
      if (call[0] === 'audio') given += 1;
      if (call[0] === 'video') expect(given).toBe(sound.filter(([, timestampUs]) => timestampUs < (call[1] as number)).length);
    }
    const t = i18next.getFixedT('fr');
    const said = [...new Set(cuesOf(run.vtt).map((cue) => spokenOf(cue.text, t)))];
    expect(said.some((text) => text.includes(t('presenter.say.arrow')))).toBe(true);
    expect(run.heard.asked).toEqual(said.map((text) => ({ mapId: sampleMap().id, text, voice: 'Hortense', rate: 1 })));
  });

  it('lays each sentence at the start of its time on one continuous track, silence until the next, in Opus for WebM, each held the time said plus the pause', async () => {
    const run = await exported('webm', 1.25, { voice: true });
    expect(run.calls[0]).toEqual(['open', expect.objectContaining({ audio: expect.objectContaining({ codec: 'opus', sampleRate: RATE, channels: 1 }) as unknown })]);
    let frames = 0;
    for (const block of run.heard.blocks) {
      expect(block.timestampUs).toBe(Math.round((frames * 1_000_000) / RATE));
      frames += block.samples.length;
    }
    expect(frames).toBe(run.files.frameCount * (RATE / 24));
    const track = new Float32Array(frames);
    run.heard.blocks.reduce((at, block) => { track.set(block.samples, at); return at + block.samples.length; }, 0);
    const t = i18next.getFixedT('fr');
    const cues = cuesOf(run.vtt);
    expect(runsOf(track)).toEqual(cues.map((cue) => [cue.start * 48, (cue.start + saidMs(spokenOf(cue.text, t), 1.25)) * 48]));
    for (const cue of cues) expect(cue.end - cue.start).toBeGreaterThanOrEqual(saidMs(spokenOf(cue.text, t), 1.25) + VIDEO_VOICE_PAUSE_MS);
    expect(run.heard.asked.every((one) => one.rate === 1.25)).toBe(true);
  });

});

describe('the silent video when the voice fails on the way (lot 13, V3)', () => {
  it.each([
    ['refused (503)', new ApiError(503, 'HTTP_503', '')],
    ['voice not installed (404)', new ApiError(404, 'HTTP_404', '')],
    ['no answer', new ApiError(0, NETWORK_ERROR, '')],
  ])('makes the silent video of before, and says so, when a sentence is not obtained: %s', async (_, error) => {
    const run = await exported('mp4', 1, { voice: true, failure: { at: 1, error } });
    expect([run.files.voiceNotice, run.print, run.heard.asked.length]).toEqual(['failed', '0c729f2a', 2]);
  });

  it('makes the silent video of before, and says so, when the browser encodes no sound', async () => {
    const run = await exported('webm', 1.25, { voice: true, sound: { audioProbe: { available: false, isConfigSupported: () => Promise.resolve(false) } } });
    expect([run.files.voiceNotice, run.print]).toEqual(['failed', '5df0d345']);
  });

  it('makes the silent video of before, and says so, when the assembler refuses the sound track', async () => {
    const run = await exported('mp4', 1, { voice: true, refuseSound: true });
    expect([run.files.voiceNotice, run.print]).toEqual(['failed', '0c729f2a']);
  });

  it('keeps the silent video, and says the voice would take it over the ceiling, when the video with the voice is too long', async () => {
    const map = sampleMap();
    const settings = { resolution: '720p' as const, speed: 1, stepMessages: true, flowMessages: true };
    const silent = buildVideoTimeline({ map, layout: layoutMap(map, 'fr', estimateMeasure), language: 'fr', t: await shownTexts('fr'), settings });
    const heard: Heard = { asked: [], blocks: [], configured: [] };
    const voiced = await voicedVideo({
      mapId: map.id, voice: { name: 'Hortense' }, silent, retime: () => Promise.resolve({ ...silent, withinLimit: false }),
      container: 'mp4', deps: soundDeps(heard), signal: new AbortController().signal,
    });
    expect([voiced, heard.blocks.length]).toEqual([{ timeline: silent, track: null, notice: 'too_long' }, 0]);
  });

  it('makes the whole video again without sound, as the notice says, when the assembler refuses a packet in the middle', async () => {
    const before = await exported('mp4', 1);
    const muxers: Call[][] = [];
    const refusing: VideoRuntimeDeps = {
      createMuxer: () => {
        const calls: Call[] = [];
        muxers.push(calls);
        return {
          open: (track: unknown) => { calls.push(['open', track]); },
          addSample: (sample: { timestampUs: number; durationUs: number; isKeyFrame: boolean }) => { calls.push(['video', sample.timestampUs, sample.durationUs, sample.isKeyFrame]); },
          addAudioChunk: (chunk: { timestampUs: number; durationUs: number }) => {
            if (calls.filter((call) => call[0] === 'audio').length === 40) throw new Error('The assembler takes no more sound.');
            calls.push(['audio', chunk.timestampUs, chunk.durationUs]);
          },
          finalize: () => [new Uint8Array([muxers.length])],
        };
      },
    };
    const run = await exported('mp4', 1, { voice: true, sound: refusing });
    expect([muxers.length, muxers[0]?.filter((call) => call[0] === 'audio').length]).toEqual([2, 40]);
    expect([muxers[1], run.vtt, run.files.durationMs, run.files.voiceNotice]).toEqual([before.calls, before.vtt, before.files.durationMs, 'failed']);
    expect(new Uint8Array(await run.files.videoBlob.arrayBuffer())).toEqual(new Uint8Array([2]));
  });

  it('makes the silent video of before, and says so, when the encoder of sound fails, before any image is assembled', async () => {
    const failing: VideoRuntimeDeps = {
      createAudioEncoder: (callbacks) => ({
        state: 'configured', encodeQueueSize: 0, configure: () => undefined, close: () => undefined, flush: () => Promise.resolve(),
        encode: () => { callbacks.error(new Error('The encoder of sound is lost.')); },
      }),
      encodeSoundBlock: (encoder) => { encoder.encode({ numberOfFrames: 0 } as AudioData); },
    };
    const run = await exported('mp4', 1, { voice: true, sound: failing });
    expect([run.files.voiceNotice, run.print]).toEqual(['failed', '0c729f2a']);
  });

});

describe('the times of the packets of sound (lot 13, V3)', () => {
  it('times the AAC packets on their samples: four minutes of sound keep one run in the stts table of the MP4', async () => {
    const deps = soundDeps({ asked: [], blocks: [], configured: [] });
    const codec = await selectSoundCodec('mp4', deps.audioProbe);
    if (codec === null) throw new Error('The fake browser encodes AAC.');
    const track = await encodeSoundTrack({ placements: [], totalFrames: 4 * 60 * RATE, codec, decode: decodeWav, deps, signal: new AbortController().signal });
    const muxer = new Mp4Muxer();
    muxer.open({ width: 1280, height: 720, fps: 24, codec: 'avc1.640028', decoderDescription: AVCC, audio: track.config });
    muxer.addSample({ data: new Uint8Array([0, 0, 0, 1, 0x65]), isKeyFrame: true, timestampUs: 0, durationUs: 41_667 });
    for (const chunk of track.chunks) muxer.addAudioChunk(chunk);
    const sound = sttsOf(muxer.finalize()).at(-1) ?? [];
    expect([track.chunks.length, sound.length, sound]).toEqual([11_250, 1, [[11_250, 1024]]]);
  });
});

/** The decoder configuration of a small H.264 stream, for the MP4 assembler. */
const AVCC = new Uint8Array([0x01, 0x64, 0x00, 0x28, 0xff, 0xe1, 0x00, 0x04, 0x67, 0x64, 0x00, 0x28, 0x01, 0x00, 0x02, 0x68, 0xee]);

/** The runs of each `stts` table of an MP4 (before its `mdat`), each run as its count of samples and their delta. */
function sttsOf(chunks: readonly Uint8Array[]): [number, number][][] {
  const bytes = new Uint8Array(chunks.reduce((sum, part) => sum + part.byteLength, 0));
  chunks.reduce((at, part) => { bytes.set(part, at); return at + part.byteLength; }, 0);
  const view = new DataView(bytes.buffer);
  const text = new TextDecoder('latin1').decode(bytes);
  const tables: [number, number][][] = [];
  for (let at = text.indexOf('stts'); at >= 0 && at < text.indexOf('mdat'); at = text.indexOf('stts', at + 4)) {
    tables.push(Array.from({ length: view.getUint32(at + 8) }, (_, run): [number, number] => [view.getUint32(at + 12 + run * 8), view.getUint32(at + 16 + run * 8)]));
  }
  return tables;
}

function dialogOf(options: EditorOptions, deps: VideoRuntimeDeps, notified: string[] = []) {
  const editor = createMapEditor({
    comments: NO_COMMENTS, onlineVoices: () => Promise.resolve(true), notify: (text) => { notified.push(text); },
    voices: { read: () => Promise.resolve([]), write: () => Promise.resolve([]), remove: () => Promise.resolve([]) }, ...options,
  });
  let closed = 0;
  const show = () => render(
    <KeyboardProvider>
      <EditorProvider editor={editor}>
        <VideoExportDialog map={sampleMap()} deps={deps} onClose={() => { closed += 1; }} />
      </EditorProvider>
    </KeyboardProvider>,
  );
  return { editor, show, closed: () => closed };
}

const runtimeOf = (container: 'mp4' | 'webm', failure?: { readonly at: number; readonly error: Error }, recorded: Recorded = { calls: [], frameTexts: [] }): VideoRuntimeDeps => ({
  ...videoDeps(container, recorded), ...soundDeps({ asked: [], blocks: [], configured: [] }, failure),
});

const secondsOf = (text: string | null): number => {
  const [, minutes = '0', seconds = '0'] = /(\d+):(\d{2})/.exec(text ?? '') ?? [];
  return Number(minutes) * 60 + Number(seconds);
};

describe('the box « With the voice » of the dialog (lot 13, V3)', () => {
  it('is offered unticked in desktop mode for the voice of the computer chosen, with its name; never in server mode, nor for an online voice', async () => {
    fakeSpeech();
    dialogOf({ desktop: true }, runtimeOf('mp4')).show();
    expect(await screen.findByTestId('export-video-voice')).not.toBeChecked();
    expect(screen.getByTestId('export-video-voice-hint')).toHaveTextContent('Hortense');
    cleanup();
    dialogOf({ desktop: false }, runtimeOf('mp4')).show();
    await screen.findByTestId('export-video-estimate');
    expect(screen.queryByTestId('export-video-voice')).toBeNull();
    cleanup();
    const online = dialogOf({ desktop: true }, runtimeOf('mp4'));
    online.editor.preferences.getState().set('presenterOnlineVoices', true);
    online.editor.presenter.getState().pick('fr', { name: 'Denise Online', local: false });
    online.show();
    await screen.findByTestId('export-video-estimate');
    await waitFor(() => { expect(screen.queryByTestId('export-video-voice')).toBeNull(); });
  });

  it('lengthens the estimated duration once the sentences are said, and says when the voice cannot be obtained, before and after the export', async () => {
    fakeSpeech();
    const downloads = captureDownloads();
    const restoreCanvas = installFakeCanvas([]);
    try {
      const recorded: Recorded = { calls: [], frameTexts: [] };
      const notified: string[] = [];
      const speaking = dialogOf({ desktop: true }, runtimeOf('mp4', undefined, recorded), notified);
      speaking.show();
      const silent = (await screen.findByTestId('export-video-estimate')).textContent;
      fireEvent.click(await screen.findByTestId('export-video-voice'));
      await waitFor(() => { expect(secondsOf(screen.getByTestId('export-video-estimate').textContent)).toBeGreaterThan(secondsOf(silent)); });
      fireEvent.click(screen.getByTestId('export-video-confirm'));
      await waitFor(() => { expect(speaking.closed()).toBe(1); }, { timeout: 20_000 });
      expect(recorded.calls[0]).toEqual(['open', expect.objectContaining({ audio: expect.objectContaining({ codec: 'aac' }) as unknown })]);
      expect([recorded.calls.some((call) => call[0] === 'audio'), notified]).toEqual([true, [i18next.t('export.done')]]);
      cleanup();
      const failing = dialogOf({ desktop: true }, runtimeOf('webm', { at: 0, error: new ApiError(503, 'HTTP_503', '') }), notified);
      failing.show();
      fireEvent.click(await screen.findByTestId('export-video-voice'));
      expect(await screen.findByTestId('export-video-voice-failed')).toHaveTextContent('muette');
      await waitFor(() => { expect(screen.getByTestId('export-video-confirm')).not.toBeDisabled(); });
      fireEvent.click(screen.getByTestId('export-video-confirm'));
      await waitFor(() => { expect(failing.closed()).toBe(1); }, { timeout: 20_000 });
      expect(notified).toContain(VOICE_FR.video.voice.failed);
      expect(downloads.files.map((file) => file.name.slice(file.name.lastIndexOf('.')))).toEqual(['.mp4', '.vtt', '.webm', '.vtt']);
    } finally {
      downloads.restore();
      restoreCanvas();
    }
  }, 40_000);

});

describe('the box « With the voice » when the voice would take the video over 30 minutes (lot 13, V3)', () => {
  it('keeps the export open, silent, when the voice would take the video over 30 minutes, and waits for the sentences before it starts', async () => {
    fakeSpeech();
    const downloads = captureDownloads();
    const restoreCanvas = installFakeCanvas([]);
    try {
      let release = (): void => undefined;
      const gate = new Promise<void>((resolve) => { release = resolve; });
      const notified: string[] = [];
      const long = dialogOf({ desktop: true }, {
        ...runtimeOf('mp4'),
        speech: async () => { await gate; return wavOf(100); },
        // Each sentence said in seven minutes: what the estimate reads of a sound is its length.
        decodeSound: () => Promise.resolve({ length: 7 * 60 * RATE } as unknown as Float32Array),
      }, notified);
      long.show();
      const silent = (await screen.findByTestId('export-video-estimate')).textContent;
      await waitFor(() => { expect(screen.getByTestId('export-video-confirm')).not.toBeDisabled(); });
      fireEvent.click(await screen.findByTestId('export-video-voice'));
      expect(await screen.findByTestId('export-video-voice-preparing')).toBeInTheDocument();
      expect(screen.getByTestId('export-video-confirm')).toBeDisabled();
      release();
      expect(await screen.findByTestId('export-video-voice-too-long')).toHaveTextContent('30 minutes');
      expect([screen.queryByTestId('export-video-too-long'), screen.getByTestId('export-video-estimate').textContent]).toEqual([null, silent]);
      await waitFor(() => { expect(screen.getByTestId('export-video-confirm')).not.toBeDisabled(); });
      fireEvent.click(screen.getByTestId('export-video-confirm'));
      await waitFor(() => { expect(long.closed()).toBe(1); }, { timeout: 20_000 });
      expect(notified).toContain(i18next.t('video.voice.too_long', { max: 30 }));
      expect(downloads.files).toHaveLength(2);
    } finally {
      downloads.restore();
      restoreCanvas();
    }
  }, 40_000);
});
