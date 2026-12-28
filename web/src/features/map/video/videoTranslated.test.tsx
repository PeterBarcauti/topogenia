// videoTranslated.test.tsx
// The video of a French map shown in Japanese (lot 13): the pain points and the documents translated are those of its timeline, of its subtitles file, of the sentences asked of the Japanese voice and of the label its light carries; the French voice is asked for the two texts left in French alone, and the box of the export counts their steps alone; shown in French, the video is the one it was; a map turned before, as that of the slides, gives the same timeline.

import { cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import type { Schema } from '../../../api/client.ts';
import { i18next, loadLanguage } from '../../../shared/i18n/i18n.ts';
import { KeyboardProvider } from '../../../shared/keyboard/KeyboardContext.tsx';
import { streamOf } from '../../../test/maps.ts';
import { fakeSpeech } from '../../../test/speech.ts';
import { STORY, storyMap, storyWithoutTranslations } from '../../../test/translatedStory.ts';
import { mapInLanguage } from '../export/translatedMap.ts';
import { EditorProvider } from '../state/EditorContext.tsx';
import { createMapEditor } from '../state/editor.ts';
import { useOtherVideoVoices } from './useVideoVoice.ts';
import { VideoExportDialog } from './VideoExportDialog.tsx';
import { exportPresentationVideo, prepareVideoTimeline, type VideoRuntimeDeps } from './videoExporter.ts';
import type { SpeechRequest } from './videoSpeech.ts';
import { buildWebVtt, frameStateAt, type VideoTimeline } from './videoTimeline.ts';
import type { VideoMuxer } from './videoTypes.ts';
import { sentencesToSay } from './videoVoice.ts';

type MapView = Schema<'MapView'>;

const HARUKA = 'Haruka';
const HORTENSE = 'Hortense';
const VOICES = [{ name: HARUKA, lang: 'ja-JP', localService: true }, { name: HORTENSE, lang: 'fr-FR', localService: true }, { name: 'Hedda', lang: 'de-DE', localService: true }];
const SETTINGS = { resolution: '720p' as const, speed: 1, stepMessages: true, flowMessages: true, fromStepId: null };
const NO_COMMENTS = { read: () => Promise.resolve([]), write: () => Promise.resolve([]), readFlows: () => Promise.resolve([]), writeFlow: () => Promise.resolve([]) };

/** An editor of the desktop mode whose map is shown in a language, the interface staying in French. */
function editorIn(shown: string) {
  const editor = createMapEditor({
    desktop: true, comments: NO_COMMENTS, onlineVoices: () => Promise.resolve(true), notify: () => undefined,
    voices: { read: () => Promise.resolve([]), write: () => Promise.resolve([]), remove: () => Promise.resolve([]) },
  });
  editor.store.getState().show({ language: shown, origin: 'fr', locked: false });
  return editor;
}

const timelineIn = (shown: string, map: MapView = storyMap()): Promise<VideoTimeline> => prepareVideoTimeline(editorIn(shown), map, SETTINGS, {});

/** The subtitles of a timeline that hold a text of the map, each with the language its voice must speak. */
const segmentsOf = (timeline: VideoTimeline) => timeline.scenes.filter((plan) => plan.scene.kind === 'step').flatMap((plan) => plan.segments.map((segment) => [segment.text, segment.actualLanguage]));

/** The labels the light carries, in the order of the passages. */
const cargoOf = (timeline: VideoTimeline): string[] =>
  [...new Set(Array.from({ length: timeline.totalFrames }, (_, frame) => frameStateAt(timeline, frame)).flatMap((state) => state.flights.flatMap((flight) => (flight.cargoText === null ? [] : [flight.cargoText]))))];

const pain = (language: string, text: string): string => i18next.getFixedT(language)('presenter.say.pain', { text });
const outputs = (language: string, list: string): string => i18next.getFixedT(language)('presenter.say.outputs', { list });

/** The pen of the canvas: it draws nothing, and keeps each text written with the language it was told. */
function installPen(written: [string, string][]): () => void {
  const pen: Record<string | symbol, unknown> = { lang: '', measureText: (text: string) => ({ width: text.length * 7 }) };
  pen.fillText = (text: string) => { written.push([text, String(pen.lang)]); };
  const context = new Proxy(pen, { get: (target, name) => (name in target ? target[name] : () => undefined), set: (target, name, value) => { target[name] = value; return true; } });
  const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(((id: string) => (id === '2d' ? context : null)) as never);
  return () => { spy.mockRestore(); };
}

/** The image and the sound made by fakes; each sentence asked of the host kept with its voice. */
function runtimeOf(asked: SpeechRequest[]): VideoRuntimeDeps {
  const muxer = (): VideoMuxer => ({ open: () => undefined, addSample: () => undefined, addAudioChunk: () => undefined, finalize: () => [new Uint8Array([1])] });
  const coder = <T,>(encode: (data: T) => void) => {
    let state: CodecState = 'unconfigured';
    return { get state() { return state; }, encodeQueueSize: 0, configure: () => { state = 'configured'; }, encode, flush: () => Promise.resolve(), close: () => { state = 'closed'; } };
  };
  return {
    probeEnv: { available: true, isConfigSupported: (config) => Promise.resolve(config.codec.startsWith('avc1')) },
    readProject: () => Promise.resolve({ classification: 'internal' }),
    rasterize: (_svg, frame) => Promise.resolve({ source: document.createElement('canvas'), frame, close: () => undefined }),
    createMuxer: muxer,
    createEncoder: (callbacks) => coder((frame: VideoFrame) => {
      const sample = frame as unknown as { timestampUs: number; durationUs: number };
      callbacks.output({ data: new Uint8Array([1]), isKeyFrame: true, timestampUs: sample.timestampUs, durationUs: sample.durationUs });
    }),
    encodeCanvasFrame: (encoder, _canvas, timestampUs, durationUs) => { encoder.encode({ timestampUs, durationUs } as unknown as VideoFrame); },
    speech: (_mapId, request) => { asked.push(request); return Promise.resolve(new ArrayBuffer(48_000)); },
    decodeSound: (wav) => Promise.resolve(new Float32Array(wav.byteLength).fill(0.5)),
    audioProbe: { available: true, isConfigSupported: (config) => Promise.resolve(config.codec === 'mp4a.40.2') },
    createAudioEncoder: (callbacks) => coder((data: AudioData) => {
      for (let at = 0; at < data.numberOfFrames; at += 1024) callbacks.output({ data: new Uint8Array([1]), timestampUs: 0, durationUs: null });
    }),
    encodeSoundBlock: (encoder, samples) => { encoder.encode({ numberOfFrames: samples.length } as AudioData); },
    videoVoices: () => Promise.resolve([]),
  };
}

beforeAll(async () => {
  await loadLanguage('ja');
});

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the timeline of a French map shown in Japanese', () => {
  it('says in Japanese the pain point and the document translated, and gives to the French those left in it', async () => {
    const timeline = await timelineIn('ja');
    expect(segmentsOf(timeline)).toEqual([
      [pain('ja', STORY.pain.ja), 'ja'], [pain('ja', STORY.painLeft), 'fr'], [outputs('ja', STORY.document.ja), 'ja'], [expect.stringContaining(STORY.documentLeft), 'fr'],
    ]);
    expect(cargoOf(timeline)).toEqual([STORY.document.ja, STORY.documentLeft]);
  });

  it('writes them in the file of the subtitles', async () => {
    const vtt = buildWebVtt(await timelineIn('ja'), 'Interne');
    expect(vtt).toContain(pain('ja', STORY.pain.ja));
    expect(vtt).toContain(outputs('ja', STORY.document.ja));
    expect([vtt.includes(STORY.painLeft), vtt.includes(STORY.documentLeft)]).toEqual([true, true]);
    expect([vtt.includes(STORY.pain.fr), vtt.includes(STORY.document.fr)]).toEqual([false, false]);
  });

  it('bounds the text shown, not the one it stands for: a long pain point translated in a word is not cut', async () => {
    const map = storyMap();
    const long = 'Chaque demande est saisie deux fois. '.repeat(50);
    const steps = map.steps.map((step) => ({ ...step, markers: { ...step.markers, pain_points: step.markers.pain_points.map((point) => (point.pain_point_id === 'p1' ? { ...point, description: long } : point)) } }));
    expect(segmentsOf(await timelineIn('ja', { ...map, steps }))[0]).toEqual([pain('ja', STORY.pain.ja), 'ja']);
  });

  it('gives each sentence to the voice of its language', async () => {
    const said = sentencesToSay(await timelineIn('ja'), { name: HARUKA, others: { fr: HORTENSE } });
    const by = (voice: string) => said.filter((sentence) => sentence.voice === voice).map((sentence) => sentence.text);
    expect(by(HARUKA)).toEqual(expect.arrayContaining([pain('ja', STORY.pain.ja), outputs('ja', STORY.document.ja)]));
    expect(by(HORTENSE)).toEqual([pain('fr', STORY.painLeft), outputs('fr', STORY.documentLeft)]);
  });

  it('is the same from a map turned towards the Japanese before, as the slides give theirs', async () => {
    const [raw, turned] = await Promise.all([timelineIn('ja'), timelineIn('ja', mapInLanguage(storyMap(), 'ja'))]);
    expect([turned.map, turned.scenes, turned.layout, turned.totalFrames]).toEqual([raw.map, raw.scenes, raw.layout, raw.totalFrames]);
  });
});

describe('the analysis under the steps of a video', () => {
  it('writes its numbers in the language of its words, the one shown, whatever the language of the interface', async () => {
    const work = {
      step_id: 's2', throughput: null, entry: null, entry_volume: null, inflows: [], opened_by: null, executions: null, basis: 'none' as const, work_minutes: 90,
      work_origin: 'sheet' as const, lead_hours: null, lead_origin: 'none' as const, expected_lead_hours: null, work_per_case_minutes: null, charge_hours: null, fte: null,
      human: true, from_draft: false,
    };
    const editor = editorIn('en');
    editor.preferences.getState().set('showValueStream', true);
    const { layout } = await prepareVideoTimeline(editor, { ...storyMap(), value_stream: streamOf({ steps: { s2: work } }) }, SETTINGS, {});
    const figure = layout.steps.find((one) => one.step.id === 's2')?.stream;
    expect(figure?.kind === 'card' ? figure.cases.find((one) => one.kind === 'work')?.quantity : null).toEqual({ value: '1.5', unit: i18next.getFixedT('en')('stream.units.hours') });
  });
});

describe('the video exported from a French map shown in Japanese', () => {
  it('asks the Japanese voice for the texts translated, the French one for those left in French, and writes the label of a flow in its own language', async () => {
    const asked: SpeechRequest[] = [];
    const drawn: [string, string][] = [];
    const restore = installPen(drawn);
    try {
      const files = await exportPresentationVideo({
        editor: editorIn('ja'), map: storyMap(), settings: SETTINGS, signal: new AbortController().signal, deps: runtimeOf(asked), voice: { name: HARUKA, others: { fr: HORTENSE } },
      });
      const by = (voice: string) => asked.filter((request) => request.voice === voice).map((request) => request.text);
      expect(by(HARUKA)).toEqual(expect.arrayContaining([pain('ja', STORY.pain.ja), outputs('ja', STORY.document.ja)]));
      expect(by(HORTENSE)).toEqual([pain('fr', STORY.painLeft), outputs('fr', STORY.documentLeft)]);
      expect(await files.vttBlob.text()).toContain(pain('ja', STORY.pain.ja));
      const labels = new Set(drawn.filter(([text]) => [STORY.document.fr, STORY.document.ja, STORY.documentLeft].some((name) => name === text)).map((one) => one.join(' ')));
      expect([...labels]).toEqual([`${STORY.document.ja} ja`, `${STORY.documentLeft} fr`]);
    } finally {
      restore();
    }
  }, 40_000);
});

describe('what the box of the export tells of a French map shown in Japanese', () => {
  it('counts the two steps left in French alone, and asks its estimate of the voice of each language', async () => {
    fakeSpeech({ voices: VOICES });
    const asked: SpeechRequest[] = [];
    render(<KeyboardProvider><EditorProvider editor={editorIn('ja')}><VideoExportDialog map={storyMap()} deps={runtimeOf(asked)} onClose={() => undefined} /></EditorProvider></KeyboardProvider>);
    await screen.findByTestId('export-video-estimate');
    fireEvent.click(await screen.findByTestId('export-video-voice'));
    await waitFor(() => { expect(screen.getByTestId('export-video-confirm')).not.toBeDisabled(); }, { timeout: 20_000 });
    expect(screen.getByTestId('export-video-untranslated')).toHaveTextContent(i18next.t('video.untranslated', { count: 2 }));
    expect(asked.filter((request) => request.voice === HORTENSE).map((request) => request.text)).toEqual([pain('fr', STORY.painLeft), outputs('fr', STORY.documentLeft)]);
  }, 40_000);

  it('looks for a voice of another language only for a text still left in it', () => {
    fakeSpeech({ voices: VOICES });
    const map = storyMap();
    /** The document translated was entered in German: once shown in Japanese, nothing of the map is said in German. */
    const german = (translated: boolean): MapView => ({
      ...map, steps: map.steps.map((step) => ({ ...step, markers: { ...step.markers, documents: step.markers.documents.map((one) => (one.document_id === 'd1' ? { ...one, language: 'de', translations: translated ? one.translations : {} } : one)) } })),
    });
    const voicesOf = (shown: MapView) => {
      const editor = editorIn('ja');
      const wrapper = ({ children }: { children: ReactNode }) => <EditorProvider editor={editor}>{children}</EditorProvider>;
      return renderHook(() => useOtherVideoVoices(editor, shown), { wrapper }).result.current;
    };
    expect(voicesOf(german(false))).toEqual({ de: 'Hedda', fr: HORTENSE });
    expect(voicesOf(german(true))).toEqual({ fr: HORTENSE });
  });
});

describe('the video of the same map shown in French, the language it was entered in', () => {
  it('is the one of a map without any translation', async () => {
    const [shown, plain] = await Promise.all([timelineIn('fr'), timelineIn('fr', storyWithoutTranslations())]);
    expect(segmentsOf(shown)).toEqual([[pain('fr', STORY.pain.fr), 'fr'], [pain('fr', STORY.painLeft), 'fr'], [outputs('fr', STORY.document.fr), 'fr'], [outputs('fr', STORY.documentLeft), 'fr']]);
    expect(cargoOf(shown)).toEqual([STORY.document.fr, STORY.documentLeft]);
    expect([shown.scenes, shown.totalFrames, buildWebVtt(shown, 'Interne')]).toEqual([plain.scenes, plain.totalFrames, buildWebVtt(plain, 'Interne')]);
  });
});
