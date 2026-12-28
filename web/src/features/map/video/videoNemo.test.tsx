// videoNemo.test.tsx
// The optional voice VOICEVOX Nemo in the presentation video (3.6, lot 12, A3): its credits (three seconds, black, two lines in the language of the interface), added to the video only when this voice speaks in it; the dialog that offers its voices only with the pack and a text in Japanese, shows the reminder of its terms, keeps the choice and reads the sentences with it.

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Schema } from '../../../api/client.ts';
import { i18next, loadLanguage, PRODUCT_NAME } from '../../../shared/i18n/i18n.ts';
import { KeyboardProvider } from '../../../shared/keyboard/KeyboardContext.tsx';
import { captureDownloads } from '../../../test/downloads.ts';
import { sampleMap } from '../../../test/maps.ts';
import { fakeSpeech } from '../../../test/speech.ts';
import { EditorProvider } from '../state/EditorContext.tsx';
import { createMapEditor } from '../state/editor.ts';
import type { VideoVoiceSource } from './nemoVoices.ts';
import { VideoExportDialog } from './VideoExportDialog.tsx';
import { CREDIT_FRAMES, CREDIT_MS, creditLinesOf, creditOpacity, drawCredits } from './videoCredits.ts';
import { exportPresentationVideo, type VideoRuntimeDeps } from './videoExporter.ts';
import type { SpeechRequest, SpeechSource } from './videoSpeech.ts';
import type { VideoMuxer } from './videoTypes.ts';

type Call = readonly unknown[];

const NO_COMMENTS = { read: () => Promise.resolve([]), write: () => Promise.resolve([]), readFlows: () => Promise.resolve([]), writeFlow: () => Promise.resolve([]) };
const NEMO = ['VOICEVOX Nemo (女声1)', 'VOICEVOX Nemo (男声2)'];
const nemoVoices: VideoVoiceSource = () => Promise.resolve(NEMO.map((name) => ({ name, language: 'ja-JP' })));
const noVoices: VideoVoiceSource = () => Promise.resolve([]);

/** The host of the tests: a sentence said is a buffer as long as its sound in samples at 48 kHz, which the fake decoding reads back. */
const sayNow: SpeechSource = (_mapId, request) => Promise.resolve(new ArrayBuffer(Math.round(((1200 + 50 * request.text.length) * 48) / request.rate)));

/** A canvas whose pen records the texts it writes and how visible they are, and measures each character seven pixels wide. */
function installFakeCanvas(written: string[] = []): () => void {
  const pen: Record<string | symbol, unknown> = {
    measureText: (text: string) => ({ width: text.length * 7 }),
    fillText(this: { globalAlpha?: number }, text: string) { written.push(`${text} ${String(this.globalAlpha ?? 1)}`); },
  };
  const context = new Proxy(pen, { get: (target, key) => (key in target ? target[key] : () => undefined), set: (target, key, value) => { target[key] = value; return true; } });
  const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(((id: string) => (id === '2d' ? context : null)) as never);
  return () => { spy.mockRestore(); };
}

/** The image and the sound of the export made by fakes, AAC in MP4; the calls of every assembler kept, each sentence asked kept by its voice. */
function runtimeOf(calls: Call[], asked: string[], speech: SpeechSource = sayNow, videoVoices: VideoVoiceSource = nemoVoices): VideoRuntimeDeps {
  const classification: Schema<'Classification'> = 'internal';
  const muxer = (): VideoMuxer => ({
    open: (track) => { calls.push(['open', track]); },
    addSample: (sample) => { calls.push(['video', sample.timestampUs, sample.isKeyFrame]); },
    addAudioChunk: (chunk) => { calls.push(['audio', chunk.timestampUs]); },
    finalize: () => [new Uint8Array([1])],
  });
  const coder = <T,>(encode: (data: T) => void) => {
    let state: CodecState = 'unconfigured';
    return {
      get state() { return state; }, encodeQueueSize: 0, configure: () => { state = 'configured'; }, encode,
      flush: () => Promise.resolve(), close: () => { state = 'closed'; },
    };
  };
  return {
    probeEnv: { available: true, isConfigSupported: (config) => Promise.resolve(config.codec.startsWith('avc1')) },
    readProject: () => Promise.resolve({ classification }),
    rasterize: (_svg, frame) => Promise.resolve({ source: document.createElement('canvas'), frame, close: () => undefined }),
    createMuxer: muxer,
    createEncoder: (callbacks) => coder((frame: VideoFrame, options?: VideoEncoderEncodeOptions) => {
      const sample = frame as unknown as { timestampUs: number; durationUs: number };
      callbacks.output({ data: new Uint8Array([1]), isKeyFrame: options?.keyFrame === true, timestampUs: sample.timestampUs, durationUs: sample.durationUs });
    }),
    encodeCanvasFrame: (encoder, _canvas, timestampUs, durationUs, keyFrame) => { encoder.encode({ timestampUs, durationUs } as unknown as VideoFrame, { keyFrame }); },
    speech: (mapId, request: SpeechRequest, signal) => { asked.push(request.voice); return speech(mapId, request, signal); },
    decodeSound: (wav) => Promise.resolve(new Float32Array(wav.byteLength).fill(0.5)),
    audioProbe: { available: true, isConfigSupported: (config) => Promise.resolve(config.codec === 'mp4a.40.2') },
    createAudioEncoder: (callbacks) => coder((data: AudioData) => {
      for (let at = 0; at < data.numberOfFrames; at += 1024) callbacks.output({ data: new Uint8Array([1]), timestampUs: 0, durationUs: null });
    }),
    encodeSoundBlock: (encoder, samples) => { encoder.encode({ numberOfFrames: samples.length } as AudioData); },
    videoVoices,
  };
}

const editorOf = () => createMapEditor({
  desktop: true, comments: NO_COMMENTS, onlineVoices: () => Promise.resolve(true), notify: () => undefined,
  voices: { read: () => Promise.resolve([]), write: () => Promise.resolve([]), remove: () => Promise.resolve([]) },
});

function exportOf(deps: VideoRuntimeDeps, voice?: { readonly name: string; readonly credited?: boolean }) {
  const settings = { resolution: '720p' as const, speed: 1, stepMessages: true, flowMessages: true, fromStepId: null };
  return exportPresentationVideo({ editor: editorOf(), map: sampleMap(), settings, signal: new AbortController().signal, deps, ...(voice === undefined ? {} : { voice }) });
}

const videoCalls = (calls: readonly Call[]): Call[] => calls.filter((call) => call[0] === 'video');

describe('the credits of VOICEVOX Nemo (3.6, lot 12, A3)', () => {
  it('last three seconds, appear and go in 0.4 s, and are written in the language of the interface with the fonts of its script', async () => {
    await loadLanguage('ja');
    await loadLanguage('zh');
    expect([CREDIT_FRAMES, CREDIT_MS, creditOpacity(0), creditOpacity(5), creditOpacity(10), creditOpacity(40), creditOpacity(61), creditOpacity(71)]).toEqual([72, 3000, 0, 0.5, 1, 1, 1, 0]);
    expect(creditLinesOf('fr')).toMatchObject({ made: `Réalisé avec ${PRODUCT_NAME}.`, voice: 'Voix : VOICEVOX Nemo', fonts: '"Inter Variable", system-ui, sans-serif' });
    expect(creditLinesOf('ja')).toMatchObject({ made: `${PRODUCT_NAME} で制作`, voice: '音声：VOICEVOX Nemo' });
    expect(creditLinesOf('ja').fonts).toContain('Yu Gothic UI');
    expect(creditLinesOf('zh').fonts).toContain('Microsoft YaHei UI');
  });

  it('name VOICEVOX Nemo as its terms write it, with the reminder and the detail of the terms, in the three languages of their fragments', () => {
    const folder = join(import.meta.dirname, '../../../shared/i18n/fragments');
    const fragment = (language: string): Record<string, string> =>
      (JSON.parse(readFileSync(join(folder, `36-lot12-a3-nemo.${language}.json`), 'utf8')) as { nemo: Record<string, string> }).nemo;
    const termsOf = (terms = ''): string => terms.slice(terms.lastIndexOf(' ') + 1);
    const french = fragment('fr');
    expect(termsOf(french.terms)).toMatch(/\/nemo\/term\/$/);
    for (const language of ['fr', 'en', 'ja']) {
      const nemo = fragment(language);
      expect([language, Object.keys(nemo)]).toEqual([language, ['credits_made', 'credits_voice', 'reminder', 'terms']]);
      expect([language, nemo.credits_voice?.includes('VOICEVOX Nemo'), nemo.reminder?.includes('VOICEVOX Nemo'), nemo.credits_made?.includes('$t(app.name)')]).toEqual([language, true, true, true]);
      expect([language, termsOf(nemo.terms).endsWith(termsOf(french.terms))]).toEqual([language, true]);
    }
  });

  it('draw a black image and the two lines centred, as visible as the image of the credits asks', () => {
    const written: string[] = [];
    const restore = installFakeCanvas(written);
    try {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
      drawCredits(ctx, 1280, 720, creditLinesOf('fr'), 5);
      drawCredits(ctx, 1280, 720, creditLinesOf('fr'), 30);
      const made = `Réalisé avec ${PRODUCT_NAME}.`;
      expect(written).toEqual([`${made} 0.5`, 'Voix : VOICEVOX Nemo 0.5', `${made} 1`, 'Voix : VOICEVOX Nemo 1']);
    } finally {
      restore();
    }
  });

  it('end the video only when its voice speaks: three seconds more, after the last image, a key image first; none for another voice nor for the silent video', async () => {
    const restore = installFakeCanvas();
    try {
      const plain: Call[] = [];
      const credited: Call[] = [];
      const silent: Call[] = [];
      const other = await exportOf(runtimeOf(plain, []), { name: NEMO[0] ?? '' });
      const nemo = await exportOf(runtimeOf(credited, []), { name: NEMO[0] ?? '', credited: true });
      const failed = await exportOf(runtimeOf(silent, [], () => Promise.reject(new Error('no voice'))), { name: NEMO[0] ?? '', credited: true });

      expect([nemo.frameCount - other.frameCount, nemo.durationMs - other.durationMs]).toEqual([CREDIT_FRAMES, CREDIT_MS]);
      expect(videoCalls(credited).length - videoCalls(plain).length).toBe(CREDIT_FRAMES);
      const [first] = videoCalls(credited).slice(-CREDIT_FRAMES);
      expect(first).toEqual(['video', Math.round(1_000_000 / 24) * other.frameCount, true]);
      expect([failed.voiceNotice, failed.frameCount, videoCalls(silent).length]).toEqual(['failed', failed.frameCount, failed.frameCount]);
      expect(await nemo.vttBlob.text()).toBe(await other.vttBlob.text());
    } finally {
      restore();
    }
  });
});

describe('the voices of VOICEVOX Nemo in the dialog of the video (3.6, lot 12, A3)', () => {
  const language = i18next.language;
  afterEach(async () => {
    cleanup();
    await i18next.changeLanguage(language);
  });

  function dialogOf(deps: VideoRuntimeDeps) {
    const editor = editorOf();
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

  it('shows nothing new without the pack, and offers nothing for a text in another language', async () => {
    fakeSpeech();
    await loadLanguage('ja');
    await i18next.changeLanguage('ja');
    dialogOf(runtimeOf([], [], sayNow, noVoices));
    await screen.findByTestId('export-video-estimate');
    expect(screen.queryByTestId('export-video-voice')).toBeNull();
    expect(screen.queryByTestId('export-video-voice-choice')).toBeNull();
    cleanup();
    await i18next.changeLanguage('fr');
    const asked = vi.fn(nemoVoices);
    dialogOf(runtimeOf([], [], sayNow, asked));
    await screen.findByTestId('export-video-voice');
    // The host names the language of its voices: the page asks once and keeps none that does not speak the text (NF12: no code of a language here).
    await waitFor(() => { expect(asked).toHaveBeenCalledTimes(1); });
    expect(screen.queryByTestId('export-video-voice-choice')).toBeNull();
  });

  it('offers its voices with the pack and a text in Japanese, reminds its terms, keeps the choice, reads the sentences with it and ends the video with its credits', async () => {
    fakeSpeech();
    await loadLanguage('ja');
    await i18next.changeLanguage('ja');
    const downloads = captureDownloads();
    const restore = installFakeCanvas();
    try {
      const calls: Call[] = [];
      const asked: string[] = [];
      const dialog = dialogOf(runtimeOf(calls, asked));
      const choice = await screen.findByTestId('export-video-voice-choice');
      expect([...choice.querySelectorAll('option')].map((option) => option.value)).toEqual(NEMO);
      expect(screen.getByTestId('export-video-voice-terms')).toHaveTextContent(i18next.t('nemo.reminder'));
      fireEvent.change(choice, { target: { value: NEMO[1] } });
      expect(dialog.editor.preferences.getState().videoVoiceName).toBe(NEMO[1]);
      fireEvent.click(screen.getByTestId('export-video-voice'));
      await waitFor(() => { expect(screen.getByTestId('export-video-confirm')).not.toBeDisabled(); });
      fireEvent.click(screen.getByTestId('export-video-confirm'));
      await waitFor(() => { expect(dialog.closed()).toBe(1); }, { timeout: 20_000 });
      // The texts of the map left in French (task 13.29) are said by the French voice of the computer, never by the voice of the pack.
      expect(new Set(asked)).toEqual(new Set([NEMO[1], 'Hortense']));
      expect(calls.some((call) => call[0] === 'audio')).toBe(true);
      expect(downloads.files.map((file) => file.name.slice(file.name.lastIndexOf('.')))).toEqual(['.mp4', '.vtt']);
    } finally {
      downloads.restore();
      restore();
    }
  }, 40_000);
});
