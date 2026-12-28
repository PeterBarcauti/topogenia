// videoVoiceLanguage.test.tsx
// The voice of the presentation video and the language each sentence is really written in (3.6, lot 13, task 13.29): a map entered in French and exported in Japanese, half translated; the Japanese voice never says the sentence left in French, the French voice of the computer says it in French when there is one, else its subtitle is shown in silence for its time to be read, as when that voice cannot say it, the rest of the video keeping its voice; the subtitles, always in the words of the language shown, follow the sounds; no note of a workshop is said; the credits of the optional voice of the video end it as soon as that voice spoke once, and that voice is never one of the live presentation.

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { Schema } from '../../../api/client.ts';
import frTexts from '../../../shared/i18n/fragments/36-lot13-t29.fr.json';
import jaTexts from '../../../shared/i18n/fragments/36-lot13-t29.ja.json';
import { i18next, loadLanguage } from '../../../shared/i18n/i18n.ts';
import { KeyboardProvider } from '../../../shared/keyboard/KeyboardContext.tsx';
import { captureDownloads } from '../../../test/downloads.ts';
import { noteOf } from '../../../test/mapNotes.ts';
import { flowOf, laneOf, mapOf, sampleMap, stepOf, streamOf } from '../../../test/maps.ts';
import { fakeSpeech } from '../../../test/speech.ts';
import { lineMs } from '../presenter/model/timing.ts';
import { EditorProvider } from '../state/EditorContext.tsx';
import { createMapEditor } from '../state/editor.ts';
import type { VideoVoiceSource } from './nemoVoices.ts';
import { VideoExportDialog } from './VideoExportDialog.tsx';
import { CREDIT_FRAMES, CREDIT_MS } from './videoCredits.ts';
import { exportPresentationVideo, loadMapComments, prepareVideoTimeline, type VideoRuntimeDeps } from './videoExporter.ts';
import { placementsOf } from './videoSound.ts';
import { soundKeyOf, VOICE_SAMPLE_RATE, type SpeechRequest, type SpokenSound } from './videoSpeech.ts';
import type { VideoMuxer } from './videoTypes.ts';
import { mainVoiceSpoke, sentencesToSay, type VideoVoice } from './videoVoice.ts';

type MapView = Schema<'MapView'>;

const PAIN = 'Double saisie';
const NOTES = ['Note atelier alpha', 'Note atelier beta', 'Note atelier gamma'];
const JA_CHECK = 'ここで依頼を確認します。';
const JA_ENTER = '担当者がデータを入力します。';
const NEMO = 'VOICEVOX Nemo (女声1)';
const HARUKA = 'Haruka';
const HORTENSE = 'Hortense';

/** A map entered in French: two steps whose comment is translated into Japanese, one left in French with a pain point never translated, three notes of a workshop. */
function halfTranslated(): MapView {
  const map = mapOf({
    lanes: [laneOf('l1', 0, { name: 'Commercial', translations: { ja: '営業' } })],
    steps: [
      stepOf('s1', 'l1', 0, { type: 'start', label: 'Demande reçue', translations: { ja: '依頼受付' } }),
      stepOf('s2', 'l1', 1, { label: 'Vérifier', translations: { ja: '確認する' } }),
      stepOf('s3', 'l1', 2, { label: 'Saisir', translations: { ja: '入力する' } }),
      stepOf('s4', 'l1', 3, {
        label: 'Classer',
        markers: { documents: [], pain_points: [{ pain_point_id: 'p1', code: 'VIS-I01', description: PAIN }], pain_point_languages: { p1: 'fr' } },
      }),
      stepOf('s5', 'l1', 4, { type: 'end', label: 'Fin', translations: { ja: '終了' } }),
    ],
    flows: [flowOf('f1', 's1', 's2'), flowOf('f2', 's2', 's3'), flowOf('f3', 's3', 's4'), flowOf('f4', 's4', 's5')],
    value_stream: streamOf(),
    languages: { origin: 'fr', total: 6, written: { fr: 6, ja: 5 } },
  });
  return Object.assign(map, { notes: NOTES.map((text, index) => noteOf(`n${String(index)}`, { step_id: 's2', text })) });
}

const comment = (stepId: string, text: string, language: string): Schema<'PresentationCommentView'> => ({ step_id: stepId, text, language, source: 'manual', version: 1 });
const COMMENTS: readonly Schema<'PresentationCommentView'>[] = [
  comment('s2', 'Ici on vérifie la demande.', 'fr'), comment('s2', JA_CHECK, 'ja'),
  comment('s3', 'Ici on saisit les données.', 'fr'), comment('s3', JA_ENTER, 'ja'),
  comment('s4', 'Ici on classe le dossier.', 'fr'),
];
const COMMENT_SOURCE = { read: () => Promise.resolve(COMMENTS), write: () => Promise.resolve([]), readFlows: () => Promise.resolve([]), writeFlow: () => Promise.resolve([]) };

type Call = readonly unknown[];

function installFakeCanvas(): () => void {
  const pen: Record<string | symbol, unknown> = { measureText: (text: string) => ({ width: text.length * 7 }) };
  const context = new Proxy(pen, { get: (target, key) => (key in target ? target[key] : () => undefined), set: (target, key, value) => { target[key] = value; return true; } });
  const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(((id: string) => (id === '2d' ? context : null)) as never);
  return () => { spy.mockRestore(); };
}

const nemoVoices: VideoVoiceSource = () => Promise.resolve([{ name: NEMO, language: 'ja-JP' }]);

/** The image and the sound made by fakes; each sentence asked of the host kept with its voice. */
function runtimeOf(calls: Call[], asked: SpeechRequest[]): VideoRuntimeDeps {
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
    speech: (_mapId, request) => {
      asked.push(request);
      return Promise.resolve(new ArrayBuffer(Math.round(((1200 + 50 * request.text.length) * 48) / request.rate)));
    },
    decodeSound: (wav) => Promise.resolve(new Float32Array(wav.byteLength).fill(0.5)),
    audioProbe: { available: true, isConfigSupported: (config) => Promise.resolve(config.codec === 'mp4a.40.2') },
    createAudioEncoder: (callbacks) => coder((data: AudioData) => {
      for (let at = 0; at < data.numberOfFrames; at += 1024) callbacks.output({ data: new Uint8Array([1]), timestampUs: 0, durationUs: null });
    }),
    encodeSoundBlock: (encoder, samples) => { encoder.encode({ numberOfFrames: samples.length } as AudioData); },
    videoVoices: nemoVoices,
  };
}

const editorOf = () => createMapEditor({
  desktop: true, comments: COMMENT_SOURCE, onlineVoices: () => Promise.resolve(true), notify: () => undefined,
  voices: { read: () => Promise.resolve([]), write: () => Promise.resolve([]), remove: () => Promise.resolve([]) },
});

const SETTINGS = { resolution: '720p' as const, speed: 1, stepMessages: true, flowMessages: true, fromStepId: null };

function exportOf(deps: VideoRuntimeDeps, voice: VideoVoice) {
  return exportPresentationVideo({ editor: editorOf(), map: halfTranslated(), settings: SETTINGS, signal: new AbortController().signal, deps, voice });
}

interface Cue { readonly start: number; readonly end: number; readonly text: string }

/** The cues of a WebVTT file: their times in milliseconds and their text. */
function cuesOf(vtt: string): Cue[] {
  const ms = (stamp: string): number => {
    const [hours = '0', minutes = '0', seconds = '0'] = stamp.split(':');
    return Math.round((Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds)) * 1000);
  };
  const lines = vtt.split('\n');
  return lines.flatMap((line, index): Cue[] => {
    const [start, end] = line.split(' --> ');
    return start === undefined || end === undefined ? [] : [{ start: ms(start), end: ms(end), text: lines[index + 1] ?? '' }];
  });
}

/** The pain point left in French as the French voice says it, and as its subtitle writes it: in the words of the language shown. */
const french = (): string => i18next.getFixedT('fr')('presenter.say.pain', { text: PAIN });
const written = (): string => i18next.getFixedT('ja')('presenter.say.pain', { text: PAIN });
const language = i18next.language;

beforeAll(async () => {
  await loadLanguage('ja');
  // The texts of this task are still in its fragments: read as their merge will write them.
  i18next.addResourceBundle('fr', 'translation', frTexts, true, false);
  i18next.addResourceBundle('ja', 'translation', jaTexts, true, false);
});

beforeEach(async () => {
  await i18next.changeLanguage('ja');
});

afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  await i18next.changeLanguage(language);
});

describe('the video of a French map exported in Japanese, half translated (task 13.29)', () => {
  it('has the Japanese sentences said by the voice asked, the sentence left in French by the French voice of the computer, and no note said', async () => {
    const restore = installFakeCanvas();
    try {
      const asked: SpeechRequest[] = [];
      const files = await exportOf(runtimeOf([], asked), { name: HARUKA, others: { fr: HORTENSE } });
      const by = (voice: string) => asked.filter((request) => request.voice === voice).map((request) => request.text);
      expect(by(HORTENSE)).toEqual([french()]);
      expect(by(HARUKA)).toEqual(expect.arrayContaining([JA_CHECK, JA_ENTER]));
      expect(by(HARUKA).filter((text) => text.includes(PAIN))).toEqual([]);
      expect(new Set(asked.map((request) => request.voice))).toEqual(new Set([HARUKA, HORTENSE]));
      const vtt = await files.vttBlob.text();
      expect(NOTES.filter((note) => vtt.includes(note) || asked.some((request) => request.text.includes(note)))).toEqual([]);
      expect(files.voiceNotice).toBeUndefined();
      // What is written does not follow what is said: the subtitle of the sentence said in French is the one of the video without a voice.
      const mute = await exportPresentationVideo({ editor: editorOf(), map: halfTranslated(), settings: SETTINGS, signal: new AbortController().signal, deps: runtimeOf([], []) });
      const texts = async (blob: Blob) => cuesOf(await blob.text()).map((cue) => cue.text);
      expect(await texts(files.vttBlob)).toEqual(await texts(mute.vttBlob));
      expect((await texts(files.vttBlob)).filter((text) => text.includes(PAIN))).toEqual([written()]);
    } finally {
      restore();
    }
  });

  it('shows the sentence left in French in silence, for its time to be read, when the computer has no French voice: the Japanese voice is never asked for it', async () => {
    const restore = installFakeCanvas();
    try {
      const asked: SpeechRequest[] = [];
      const calls: Call[] = [];
      const files = await exportOf(runtimeOf(calls, asked), { name: HARUKA });
      expect(asked.filter((request) => request.text.includes(PAIN))).toEqual([]);
      expect(new Set(asked.map((request) => request.voice))).toEqual(new Set([HARUKA]));
      const cue = cuesOf(await files.vttBlob.text()).find((one) => one.text === written());
      expect(cue).toBeDefined();
      expect((cue?.end ?? 0) - (cue?.start ?? 0)).toBeGreaterThanOrEqual(lineMs(written()));
      expect((cue?.end ?? 0) - (cue?.start ?? 0)).toBeLessThanOrEqual(7000);
      // The video still speaks: its sound track is there, no notice of a silent video.
      expect([calls.some((call) => call[0] === 'audio'), files.voiceNotice]).toEqual([true, undefined]);
    } finally {
      restore();
    }
  });

  it('keeps the subtitles on the sounds: each sentence said starts with its sound, the one shown in silence lasts its time to be read, none overlaps the next', async () => {
    const editor = editorOf();
    const map = halfTranslated();
    const comments = await loadMapComments(COMMENT_SOURCE, map.id, new AbortController().signal);
    const silent = await prepareVideoTimeline(editor, map, SETTINGS, comments);
    const voice: VideoVoice = { name: NEMO, credited: true };
    const said = sentencesToSay(silent, voice);
    expect(said.filter((sentence) => sentence.voice !== NEMO || sentence.text.includes(PAIN))).toEqual([]);
    // Every sentence said lasts three seconds: longer than the time to read a short one, so that the times of the voice show.
    const sound: SpokenSound = { wav: new ArrayBuffer(0), frames: 3 * VOICE_SAMPLE_RATE };
    const sounds = new Map(said.map((sentence) => [sentence.key, sound]));
    const voiced = await prepareVideoTimeline(editor, map, SETTINGS, comments, new Map(said.map((sentence) => [sentence.key, 3000])));
    const placements = placementsOf(voiced, sounds).map((placement) => Math.round((placement.startFrame * 1000) / VOICE_SAMPLE_RATE));
    const spans = voiced.scenes.flatMap((plan) => plan.segments.map((segment, index) => ({
      segment, start: plan.startMs + (index === 0 ? 0 : (plan.lineEndsMs?.[index - 1] ?? 0)), end: plan.startMs + (plan.lineEndsMs?.[index] ?? 0),
    })));
    const heard = spans.filter((span) => sounds.has(soundKeyOf(span.segment.text, span.segment.actualLanguage, voiced.language)));
    expect(placements).toEqual(heard.map((span) => span.start));
    expect(heard.every((span) => span.end - span.start >= 3000)).toBe(true);
    const mute = spans.filter((span) => span.segment.text === written());
    expect(mute.map((span) => [span.segment.actualLanguage, span.segment.spoken, span.end - span.start])).toEqual([['fr', french(), lineMs(written())]]);
    expect(spans.every((span, index) => index === 0 || span.start >= (spans[index - 1]?.end ?? 0) || span.start === 0)).toBe(true);
    expect([mainVoiceSpoke(voiced, sounds), mainVoiceSpoke(voiced, new Map()), mainVoiceSpoke(voiced, new Map([[soundKeyOf(written(), 'fr', 'ja'), sound]]))]).toEqual([true, false, false]);
  });

});

describe('a voice of another language that the host cannot make speak (task 13.29, review m5)', () => {
  /** The host refuses every sentence asked of the voices named. */
  const refusing = (deps: VideoRuntimeDeps, ...voices: string[]): VideoRuntimeDeps => ({
    ...deps,
    speech: (mapId, request, signal) => (voices.includes(request.voice) ? Promise.reject(new Error('refused')) : (deps.speech?.(mapId, request, signal) ?? Promise.reject(new Error('no host')))),
  });

  it('leaves that sentence alone in silence, for its time to be read: the video keeps its voice and tells no failure', async () => {
    const restore = installFakeCanvas();
    try {
      const asked: SpeechRequest[] = [];
      const calls: Call[] = [];
      const files = await exportOf(refusing(runtimeOf(calls, asked), HORTENSE), { name: HARUKA, others: { fr: HORTENSE } });
      expect([calls.some((call) => call[0] === 'audio'), files.voiceNotice]).toEqual([true, undefined]);
      expect(asked.map((request) => request.text)).toEqual(expect.arrayContaining([JA_CHECK, JA_ENTER]));
      expect(asked.filter((request) => request.text.includes(PAIN))).toEqual([]);
      const cue = cuesOf(await files.vttBlob.text()).find((one) => one.text === written());
      expect((cue?.end ?? 0) - (cue?.start ?? 0)).toBe(lineMs(written()));
    } finally {
      restore();
    }
  });

  it('still gives the silent video and its notice when the voice of the language shown cannot speak', async () => {
    const restore = installFakeCanvas();
    try {
      const calls: Call[] = [];
      const files = await exportOf(refusing(runtimeOf(calls, []), HARUKA), { name: HARUKA, others: { fr: HORTENSE } });
      expect([calls.some((call) => call[0] === 'audio'), files.voiceNotice]).toEqual([false, 'failed']);
    } finally {
      restore();
    }
  });
});

describe('the credits of the optional voice of the video for a map half translated (3.6, lot 12, A3; task 13.29)', () => {
  it('ends with the credits of the optional voice of the video as soon as it spoke once, a sentence shown in silence or said by another voice beside it', async () => {
    const restore = installFakeCanvas();
    try {
      const plain = await exportOf(runtimeOf([], []), { name: NEMO });
      const calls: Call[] = [];
      const asked: SpeechRequest[] = [];
      const mute = await exportOf(runtimeOf(calls, asked), { name: NEMO, credited: true });
      const mixed = await exportOf(runtimeOf([], []), { name: NEMO, credited: true, others: { fr: HORTENSE } });
      expect([mute.frameCount - plain.frameCount, mute.durationMs - plain.durationMs]).toEqual([CREDIT_FRAMES, CREDIT_MS]);
      expect(mixed.frameCount - (await exportOf(runtimeOf([], []), { name: NEMO, others: { fr: HORTENSE } })).frameCount).toBe(CREDIT_FRAMES);
      expect(calls.filter((call) => call[0] === 'video').length).toBe(mute.frameCount);
      // The optional voice was never asked for the French sentence.
      expect(asked.filter((request) => request.voice === NEMO && request.text.includes(PAIN))).toEqual([]);
    } finally {
      restore();
    }
  });
});

describe('the dialog of the video for a map half translated (task 13.29)', () => {
  it('reads the Japanese with the optional voice chosen and the French with the French voice of the computer, and ends with the credits', async () => {
    fakeSpeech({ voices: [{ name: HARUKA, lang: 'ja-JP', localService: true }, { name: HORTENSE, lang: 'fr-FR', localService: true }] });
    const downloads = captureDownloads();
    const restore = installFakeCanvas();
    try {
      const calls: Call[] = [];
      const asked: SpeechRequest[] = [];
      const editor = editorOf();
      let closed = 0;
      render(
        <KeyboardProvider>
          <EditorProvider editor={editor}>
            <VideoExportDialog map={halfTranslated()} deps={runtimeOf(calls, asked)} onClose={() => { closed += 1; }} />
          </EditorProvider>
        </KeyboardProvider>,
      );
      const choice = await screen.findByTestId('export-video-voice-choice');
      fireEvent.change(choice, { target: { value: NEMO } });
      fireEvent.click(screen.getByTestId('export-video-voice'));
      await waitFor(() => { expect(screen.getByTestId('export-video-confirm')).not.toBeDisabled(); });
      asked.length = 0;
      fireEvent.click(screen.getByTestId('export-video-confirm'));
      await waitFor(() => { expect(closed).toBe(1); }, { timeout: 20_000 });
      expect(downloads.files.map((file) => file.name.slice(file.name.lastIndexOf('.')))).toEqual(['.mp4', '.vtt']);
      // The sentences obtained for the estimate are not asked twice, and the video is three seconds longer than the same one without credits.
      expect(asked).toEqual([]);
      const plain = await exportOf(runtimeOf([], []), { name: NEMO, others: { fr: HORTENSE } });
      expect(calls.filter((call) => call[0] === 'video').length).toBe(plain.frameCount + CREDIT_FRAMES);
    } finally {
      downloads.restore();
      restore();
    }
  }, 40_000);

  it('asks each voice for its own language while the estimate is made: the optional voice for the Japanese, the French voice for the sentence left in French', async () => {
    fakeSpeech({ voices: [{ name: HARUKA, lang: 'ja-JP', localService: true }, { name: HORTENSE, lang: 'fr-FR', localService: true }] });
    const asked: SpeechRequest[] = [];
    render(
      <KeyboardProvider>
        <EditorProvider editor={editorOf()}>
          <VideoExportDialog map={halfTranslated()} deps={runtimeOf([], asked)} onClose={() => undefined} />
        </EditorProvider>
      </KeyboardProvider>,
    );
    fireEvent.change(await screen.findByTestId('export-video-voice-choice'), { target: { value: NEMO } });
    // The estimate of the silent video made, the voice not asked yet: nothing to tell of a voice (second review, m2).
    await screen.findByTestId('export-video-estimate');
    expect(screen.queryByTestId('export-video-untranslated')).toBeNull();
    fireEvent.click(screen.getByTestId('export-video-voice'));
    await waitFor(() => { expect(screen.getByTestId('export-video-confirm')).not.toBeDisabled(); });
    // The box tells the step left in French, and the export stays open.
    expect(screen.getByTestId('export-video-untranslated')).toHaveTextContent(jaTexts.video.untranslated_other.replace('{{count}}', '1'));
    const by = (voice: string) => asked.filter((request) => request.voice === voice).map((request) => request.text);
    expect(by(HORTENSE)).toEqual([french()]);
    expect(by(NEMO)).toEqual(expect.arrayContaining([JA_CHECK, JA_ENTER]));
    expect(by(NEMO).filter((text) => text.includes(PAIN))).toEqual([]);
    expect(by(HARUKA)).toEqual([]);
  }, 40_000);
});

describe('the box of the video and the steps not translated (task 13.29, second pass)', () => {
  const shown = (map: MapView, editor = editorOf()) => render(
    <KeyboardProvider>
      <EditorProvider editor={editor}>
        <VideoExportDialog map={map} deps={runtimeOf([], [])} onClose={() => undefined} />
      </EditorProvider>
    </KeyboardProvider>,
  );
  /** The sample map entered in English, shown in French: its decision and its handoff are left in English. */
  const english = (): MapView => {
    const map = sampleMap();
    return { ...map, source_language: 'en', lanes: map.lanes.map((lane) => ({ ...lane, source_language: 'en', translations: {} })), steps: map.steps.map((step) => ({ ...step, source_language: 'en', translations: {} })) };
  };
  const withVoice = async () => {
    await waitFor(() => { expect(screen.getByTestId('export-video-voice')).not.toBeDisabled(); });
    fireEvent.click(screen.getByTestId('export-video-voice'));
  };

  it('tells nothing for a map shown in the language it was entered in, and counts in French with its plural the steps of a map shown in another one, the voice asked', async () => {
    fakeSpeech({ voices: [{ name: HORTENSE, lang: 'fr-FR', localService: true }] });
    await i18next.changeLanguage('fr');
    shown(sampleMap());
    await screen.findByTestId('export-video-estimate');
    await withVoice();
    await waitFor(() => { expect(screen.getByTestId('export-video-confirm')).not.toBeDisabled(); });
    expect(screen.queryByTestId('export-video-untranslated')).toBeNull();
    cleanup();
    shown(english());
    await screen.findByTestId('export-video-estimate');
    await withVoice();
    const told = await screen.findByTestId('export-video-untranslated');
    expect(told.textContent).toMatch(/^\d+ étapes? n(?:e sont pas traduites|’est pas traduite)\. La vidéo pourra faire entendre une autre voix, ou rester silencieuse sur ces phrases\.$/);
    await waitFor(() => { expect(screen.getByTestId('export-video-confirm')).not.toBeDisabled(); });
  }, 40_000);

  it('tells nothing of a voice for a video without one: the box « With the voice » unticked, or the server mode, which has none (second review, m2)', async () => {
    fakeSpeech({ voices: [{ name: HORTENSE, lang: 'fr-FR', localService: true }] });
    await i18next.changeLanguage('fr');
    shown(english());
    await screen.findByTestId('export-video-estimate');
    expect(screen.getByTestId('export-video-voice')).not.toBeChecked();
    expect(screen.queryByTestId('export-video-untranslated')).toBeNull();
    // Ticked, the notice comes; unticked again, it goes.
    await withVoice();
    await screen.findByTestId('export-video-untranslated');
    fireEvent.click(screen.getByTestId('export-video-voice'));
    await waitFor(() => { expect(screen.queryByTestId('export-video-untranslated')).toBeNull(); });
    cleanup();
    const server = createMapEditor({
      desktop: false, comments: COMMENT_SOURCE, onlineVoices: () => Promise.resolve(true), notify: () => undefined,
      voices: { read: () => Promise.resolve([]), write: () => Promise.resolve([]), remove: () => Promise.resolve([]) },
    });
    shown(english(), server);
    await screen.findByTestId('export-video-estimate');
    expect([screen.queryByTestId('export-video-voice'), screen.queryByTestId('export-video-untranslated')]).toEqual([null, null]);
    expect(screen.getByTestId('export-video-confirm')).not.toBeDisabled();
  }, 40_000);
});

describe('the optional voice of the video and the live presentation (3.6, lot 12, m1 and m2; task 13.29)', () => {
  const filesUnder = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });

  it('never meet: nothing of the live presentation reads the voices of the video alone, nor the route that lists them', () => {
    const presenter = join(import.meta.dirname, '../presenter');
    const scripts = filesUnder(presenter).filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file));
    expect(scripts.length).toBeGreaterThan(30);
    const reaching = scripts.filter((file) => /nemoVoices|video-voices|videoVoiceName|\/video\//.test(readFileSync(file, 'utf8')));
    expect(reaching).toEqual([]);
  });

  it('is never a voice of another language: the voices that read the texts left in their own language are voices of the computer by language, the voice asked reads its language alone', async () => {
    const editor = editorOf();
    const map = halfTranslated();
    const timeline = await prepareVideoTimeline(editor, map, SETTINGS, await loadMapComments(COMMENT_SOURCE, map.id, new AbortController().signal));
    const said = sentencesToSay(timeline, { name: NEMO, credited: true, others: { fr: HORTENSE } });
    expect(said.filter((sentence) => sentence.text.includes(PAIN)).map((sentence) => sentence.voice)).toEqual([HORTENSE]);
    expect(said.filter((sentence) => sentence.voice === NEMO).length).toBe(said.length - 1);
  });
});
