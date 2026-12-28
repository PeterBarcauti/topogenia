// writtenAsBefore.test.tsx
// What a presentation writes does not follow what it says (3.6, lot 13, task 13.29, review M1): a map entered in French and shown in Japanese, half translated, taken through the real preparation of the video and of the slides; the text of the slides and of their notes, their marks of language, and the subtitles of the video without a voice are those the commit before the task (8311b47) wrote, to the character: the words of the language shown around the texts left in French; with the voices, the French voice says the French wording and nothing written moves.

import type { Schema } from '../../../api/client.ts';
import { i18next, loadLanguage } from '../../../shared/i18n/i18n.ts';
import { flowOf, laneOf, mapOf, stepOf, streamOf } from '../../../test/maps.ts';
import { TEST_LOOK } from '../../../test/pptx.ts';
import { percentText } from '../model/valueStream.ts';
import { deckOf } from '../pptx/pptxDeck.ts';
import type { PptxParagraph } from '../pptx/pptxXml.ts';
import { createMapEditor } from '../state/editor.ts';
import { exportPresentationVideo, loadMapComments, prepareVideoTimeline, type VideoRuntimeDeps } from './videoExporter.ts';
import type { SpeechRequest } from './videoSpeech.ts';
import type { VideoMuxer } from './videoTypes.ts';
import { sentencesToSay } from './videoVoice.ts';

type MapView = Schema<'MapView'>;

/**
 * A request entered in French and shown in Japanese, half translated: documents, a pain point, a lane, a step and the
 * exit of a decision left in French beside their translated neighbours; one handoff between a lane translated and one
 * left in French, another between two lanes left in French; a comment of presentation without a Japanese line.
 */
function halfShown(): MapView {
  const document = (id: string, name: string, direction: 'input' | 'output') => ({ document_id: id, name, direction, medium: null, language: 'fr' });
  return mapOf({
    project_code: 'DEM', name: 'Demande', translations: { ja: '依頼' },
    lanes: [laneOf('l1', 0, { name: 'Commercial', translations: { ja: '営業' } }), laneOf('l2', 1, { name: 'Comptabilité' }), laneOf('l3', 2, { name: 'Direction' })],
    steps: [
      stepOf('s1', 'l1', 0, { type: 'start', label: 'Demande reçue', translations: { ja: '依頼受付' } }),
      stepOf('s2', 'l1', 1, { label: 'Créer la demande', translations: { ja: '依頼を作成する' }, markers: { documents: [document('d1', 'Formulaire de demande', 'output')], pain_points: [] } }),
      stepOf('s3', 'l2', 2, {
        label: 'Classer',
        markers: {
          documents: [document('d1', 'Formulaire de demande', 'input'), document('d2', 'Avis du responsable', 'output')],
          pain_points: [{ pain_point_id: 'p1', code: 'DEM-I01', description: 'Double saisie' }], pain_point_languages: { p1: 'fr' },
        },
      }),
      stepOf('s4', 'l2', 3, { type: 'decision', label: 'Conforme ?', translations: { ja: '適合か' } }),
      stepOf('s5', 'l3', 4, { label: 'Valider' }),
      stepOf('s6', 'l3', 5, { type: 'end', label: 'Fin', translations: { ja: '終了' } }),
      stepOf('s7', 'l2', 4, { type: 'end', label: 'Refus', row: 1, translations: { ja: '却下' } }),
    ],
    flows: [
      flowOf('f1', 's1', 's2'), flowOf('f2', 's2', 's3'), flowOf('f3', 's3', 's4'),
      flowOf('f4', 's4', 's5', { label: 'Oui' }), flowOf('f5', 's4', 's7', { label: 'Non', translations: { ja: 'いいえ' } }), flowOf('f6', 's5', 's6'),
    ],
    value_stream: streamOf({
      flows: { f4: { flow_id: 'f4', share: 0.97, origin: 'entered' }, f5: { flow_id: 'f5', share: 0.03, origin: 'remainder' } },
      handoffs: { flows: ['f2', 'f4'], detailed_steps: {}, count: 2, per_case: null },
    }),
    languages: { origin: 'fr', total: 12, written: { fr: 12, ja: 7 } },
  });
}

const comment = (stepId: string, text: string, language: string): Schema<'PresentationCommentView'> => ({ step_id: stepId, text, language, source: 'manual', version: 1 });
const COMMENTS = [comment('s5', 'Ici la direction valide.', 'fr')];
const SOURCE = { read: () => Promise.resolve(COMMENTS), write: () => Promise.resolve([]), readFlows: () => Promise.resolve([]), writeFlow: () => Promise.resolve([]) };
const editorOf = () => createMapEditor({
  desktop: true, comments: SOURCE, onlineVoices: () => Promise.resolve(true), notify: () => undefined,
  voices: { read: () => Promise.resolve([]), write: () => Promise.resolve([]), remove: () => Promise.resolve([]) },
});
const SETTINGS = { resolution: '720p' as const, speed: 1, stepMessages: true, flowMessages: true, fromStepId: null };

/**
 * The text and the notes of each slide, each paragraph as « language|text » of its portions, as the code of the commit
 * before the task (8311b47) writes them for this map: read once from that code (its `sceneSentences` put back under the
 * same preparation), and kept here to the character. Every paragraph is marked Japanese, and is Japanese around the
 * texts left in French; the words « Étape suivante » are those of the interface, French in this test.
 */
const AS_BEFORE: readonly { readonly text: readonly string[]; readonly notes: readonly string[] }[] = [
  { text: [], notes: ['ja|この流れは 7 ステップで構成されます。', 'ja|関わる担当は 3 です。', 'ja|案件を追ってみましょう。'] },
  { text: [], notes: ['fr|Étape suivante'] },
  { text: ['ja|Formulaire de demande を作成します。'], notes: ['ja|Formulaire de demande を作成します。', 'fr|Étape suivante', 'ja|営業 から Comptabilité への引き継ぎです。'] },
  { text: ['ja|Formulaire de demande を受領します。', 'ja|Avis du responsable を作成します。', 'ja|問題点：Double saisie。'], notes: ['ja|Formulaire de demande を受領します。', 'ja|Avis du responsable を作成します。', 'ja|問題点：Double saisie。', 'fr|Étape suivante'] },
  { text: ['ja|「Oui」：案件の 97%。', 'ja|「いいえ」：案件の 3%。', 'ja|発表は「いいえ」の経路をたどります。'], notes: ['ja|「Oui」：案件の 97%。', 'ja|「いいえ」：案件の 3%。', 'ja|発表は「いいえ」の経路をたどります。', 'fr|Étape suivante'] },
  { text: [], notes: ['fr|Étape suivante'] },
  { text: ['ja|発表は「Oui」の経路をたどります。'], notes: ['ja|発表は「Oui」の経路をたどります。', 'fr|Étape suivante', 'ja|Comptabilité から Direction への引き継ぎです。'] },
  { text: [], notes: ['fr|Étape suivante'] },
  { text: [], notes: [] },
  { text: ['ja|流れの終わりです。', 'ja|引き継ぎ 2 回。'], notes: ['ja|流れの終わりです。', 'ja|引き継ぎ 2 回。'] },
];

/** The subtitles of the video without a voice, in their order, as the same commit writes them. */
const CUES_AS_BEFORE: readonly string[] = [
  'この流れは 7 ステップで構成されます。',
  '関わる担当は 3 です。',
  '案件を追ってみましょう。',
  'Formulaire de demande を作成します。',
  '営業 から Comptabilité への引き継ぎです。',
  'Formulaire de demande を受領します。',
  'Avis du responsable を作成します。',
  '問題点：Double saisie。',
  '「Oui」：案件の 97%。',
  '「いいえ」：案件の 3%。',
  '発表は「いいえ」の経路をたどります。',
  '発表は「Oui」の経路をたどります。',
  'Comptabilité から Direction への引き継ぎです。',
  '流れの終わりです。',
  '引き継ぎ 2 回。',
];

/** What the French voice is asked to say for the texts left in French: the French wording, never written anywhere. */
const saidInFrench = (): string[] => [
  'Produit Formulaire de demande.', 'Reçoit Formulaire de demande.', 'Produit Avis du responsable.', 'Irritant : Double saisie.',
  // The share as French writes it, its spaces those of the browser.
  i18next.getFixedT('fr')('presenter.say.decision_exit', { label: 'Oui', share: percentText(0.97, 'fr') }), 'Le récit suit « Oui ».', 'Relais : Comptabilité vers Direction.',
];

const marked = (paragraphs: readonly PptxParagraph[] | undefined): string[] =>
  (paragraphs ?? []).map((paragraph) => paragraph.portions.map((portion) => `${portion.language}|${portion.text}`).join(''));

function installFakeCanvas(): () => void {
  const pen: Record<string | symbol, unknown> = { measureText: (text: string) => ({ width: text.length * 7 }) };
  const context = new Proxy(pen, { get: (target, key) => (key in target ? target[key] : () => undefined), set: (target, key, value) => { target[key] = value; return true; } });
  const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(((id: string) => (id === '2d' ? context : null)) as never);
  return () => { spy.mockRestore(); };
}

/** The image and the sound made by fakes; each sentence asked of the host kept with its voice. */
function runtimeOf(asked: SpeechRequest[]): VideoRuntimeDeps {
  const classification: Schema<'Classification'> = 'internal';
  const muxer = (): VideoMuxer => ({ open: () => undefined, addSample: () => undefined, addAudioChunk: () => undefined, finalize: () => [new Uint8Array([1])] });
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
  };
}

/** The texts of the cues of a WebVTT file, in their order. */
const cueTexts = (vtt: string): string[] => {
  const lines = vtt.split('\n');
  return lines.flatMap((line, index) => (line.includes(' --> ') ? [lines[index + 1] ?? ''] : []));
};

const language = i18next.language;
let restore: () => void = () => undefined;

beforeAll(async () => {
  await loadLanguage('ja');
});

beforeEach(async () => {
  restore = installFakeCanvas();
  await i18next.changeLanguage('ja');
});

afterEach(async () => {
  restore();
  await i18next.changeLanguage(language);
});

describe('what is written by a map shown in Japanese and half translated (task 13.29, review M1)', () => {
  it('writes the slides and their notes as before the task, marks of language included, from the real preparation of the video', async () => {
    const map = halfShown();
    const comments = await loadMapComments(SOURCE, map.id, new AbortController().signal);
    const timeline = await prepareVideoTimeline(editorOf(), map, SETTINGS, comments);
    // The texts of the French are read, for the voice: the slides are written without a look at them.
    expect(timeline.texts?.('fr')).toBeDefined();
    const deck = deckOf({
      timeline, comments, classification: 'Interne', beforeAfter: { offered: false, comparison: null }, role: 'facilitator',
      ui: { language: 'fr', t: i18next.getFixedT('fr') }, codes: true, look: TEST_LOOK,
    });
    const slides = deck.slides.map((slide) => ({ text: marked('text' in slide ? slide.text : undefined), notes: marked('notes' in slide ? slide.notes : undefined) }));
    expect(slides).toEqual(AS_BEFORE);
    // No paragraph in the French wording, none marked Japanese on a French sentence.
    const paragraphs = slides.flatMap((slide) => [...slide.text, ...slide.notes]);
    expect(paragraphs.filter((paragraph) => saidInFrench().some((said) => paragraph.includes(said) || paragraph.includes(said.replace('vers', '→'))))).toEqual([]);
  });

  it('writes the subtitles of the video without a voice as before the task', async () => {
    const files = await exportPresentationVideo({ editor: editorOf(), map: halfShown(), settings: SETTINGS, signal: new AbortController().signal, deps: runtimeOf([]) });
    expect(cueTexts(await files.vttBlob.text())).toEqual(CUES_AS_BEFORE);
  });

  it('gives the French wording to the French voice alone, the Japanese voice never a text left in French, and moves nothing written', async () => {
    const asked: SpeechRequest[] = [];
    const files = await exportPresentationVideo({
      editor: editorOf(), map: halfShown(), settings: SETTINGS, signal: new AbortController().signal, deps: runtimeOf(asked), voice: { name: 'Haruka', others: { fr: 'Hortense' } },
    });
    const by = (voice: string) => asked.filter((request) => request.voice === voice).map((request) => request.text);
    expect(by('Hortense')).toEqual(saidInFrench());
    const french = ['Formulaire', 'Avis du responsable', 'Double saisie', 'Oui', 'Comptabilité', 'Direction'];
    expect(by('Haruka').filter((text) => french.some((word) => text.includes(word)))).toEqual([]);
    expect(by('Haruka').length).toBeGreaterThan(5);
    expect(cueTexts(await files.vttBlob.text())).toEqual(CUES_AS_BEFORE);
    expect(files.voiceNotice).toBeUndefined();
  });

  it('keys each sound by the subtitle it is heard under and asks the voice for the wording of its own language', async () => {
    const map = halfShown();
    const comments = await loadMapComments(SOURCE, map.id, new AbortController().signal);
    const timeline = await prepareVideoTimeline(editorOf(), map, SETTINGS, comments);
    const said = sentencesToSay(timeline, { name: 'Haruka', others: { fr: 'Hortense' } });
    const aside = said.filter((sentence) => sentence.aside === true);
    expect(aside.map((sentence) => [sentence.voice, sentence.text])).toEqual(saidInFrench().map((text) => ['Hortense', text]));
    expect(said.filter((sentence) => sentence.aside !== true).every((sentence) => sentence.voice === 'Haruka' && sentence.key === sentence.text)).toBe(true);
    // The handoff between a lane translated and a lane left in French is of no single language: no voice is asked for it.
    expect(said.filter((sentence) => sentence.text.includes('営業'))).toEqual([]);
  });
});
