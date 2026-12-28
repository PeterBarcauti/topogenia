// videoVoiceProgress.test.tsx
// How far the voice of the presentation video is while its sentences are asked (3.6, lot 13, task 13.29): the count told after each sentence settled, its total the sentences a voice really says (none for a sentence shown in silence, with nothing to say, or said twice); in the box of the dialog, the count and its bar advance at each sentence, the export opens at the last one, and the box unticked or the dialog closed on the way leaves nothing asked nor shown after it.

import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Schema } from '../../../api/client.ts';
import enTexts from '../../../shared/i18n/fragments/36-lot13-t29.en.json';
import frTexts from '../../../shared/i18n/fragments/36-lot13-t29.fr.json';
import jaTexts from '../../../shared/i18n/fragments/36-lot13-t29.ja.json';
import { i18next, loadLanguage } from '../../../shared/i18n/i18n.ts';
import { KeyboardProvider } from '../../../shared/keyboard/KeyboardContext.tsx';
import { flowOf, laneOf, mapOf, sampleMap, stepOf, streamOf } from '../../../test/maps.ts';
import { fakeSpeech } from '../../../test/speech.ts';
import { EditorProvider } from '../state/EditorContext.tsx';
import { createMapEditor } from '../state/editor.ts';
import { VideoExportDialog } from './VideoExportDialog.tsx';
import { loadMapComments, prepareVideoTimeline, type VideoRuntimeDeps } from './videoExporter.ts';
import { createSpeechCache, obtainSounds, type SentenceToSay, type SoundProgress, type SpeechRequest, type SpeechSource } from './videoSpeech.ts';

type MapView = Schema<'MapView'>;

const HORTENSE = 'Hortense';
const HARUKA = 'Haruka';
const PAIN = 'Double saisie';

const NO_COMMENTS = { read: (): Promise<Schema<'PresentationCommentView'>[]> => Promise.resolve([]), write: () => Promise.resolve([]), readFlows: () => Promise.resolve([]), writeFlow: () => Promise.resolve([]) };

/** A host that holds each sentence until the test lets it go, in the order asked; it answers even when the request was cut, and keeps the signal of each request. */
function steppedHost() {
  const asked: SpeechRequest[] = [];
  const signals: AbortSignal[] = [];
  const held: (() => void)[] = [];
  const speech: SpeechSource = (_mapId, request, signal) => new Promise((resolve) => {
    asked.push(request);
    signals.push(signal);
    held.push(() => { resolve(new ArrayBuffer(4800)); });
  });
  /** Lets the oldest sentence held go, and leaves the time for what follows it to end. */
  const next = () => act(async () => {
    held.shift()?.();
    await new Promise<void>((resolve) => { setTimeout(resolve, 30); });
  });
  return { asked, signals, held, speech, next };
}

const runtimeOf = (speech: SpeechSource): VideoRuntimeDeps => ({
  probeEnv: { available: true, isConfigSupported: (config) => Promise.resolve(config.codec.startsWith('avc1')) },
  speech,
  decodeSound: (wav) => Promise.resolve(new Float32Array(wav.byteLength).fill(0.5)),
});

const editorOf = (comments: typeof NO_COMMENTS = NO_COMMENTS) => createMapEditor({
  desktop: true, comments, onlineVoices: () => Promise.resolve(true), notify: () => undefined,
  voices: { read: () => Promise.resolve([]), write: () => Promise.resolve([]), remove: () => Promise.resolve([]) },
});

function dialogOf(map: MapView, deps: VideoRuntimeDeps, editor = editorOf()) {
  return render(
    <KeyboardProvider>
      <EditorProvider editor={editor}>
        <VideoExportDialog map={map} deps={deps} onClose={() => undefined} />
      </EditorProvider>
    </KeyboardProvider>,
  );
}

const confirmButton = (): HTMLElement => screen.getByTestId('export-video-confirm');
const countLine = (): string | null => screen.queryByTestId('export-video-voice-preparing')?.textContent ?? null;
const told = (texts: typeof frTexts, done: number, total: number): string =>
  texts.video.voice.preparing_progress.replace('{{done}}', String(done)).replace('{{total}}', String(total));
/** The two numbers of the count shown, read whatever the language. */
const numbersOf = (text: string | null): number[] => (text?.match(/\d+/g) ?? []).map(Number);

/** The box ticked, and the count waited for until its first sentence is asked of the host. */
async function tickVoice(host: ReturnType<typeof steppedHost>): Promise<number> {
  await screen.findByTestId('export-video-estimate');
  fireEvent.click(await screen.findByTestId('export-video-voice'));
  await waitFor(() => { expect(host.asked).toHaveLength(1); });
  await screen.findByTestId('export-video-voice-progress');
  const [, total = 0] = numbersOf(countLine());
  return total;
}

const language = i18next.language;

beforeAll(async () => {
  await loadLanguage('ja');
  // The texts of this task are still in its fragments: read as their merge will write them.
  i18next.addResourceBundle('fr', 'translation', frTexts, true, false);
  i18next.addResourceBundle('en', 'translation', enTexts, true, false);
  i18next.addResourceBundle('ja', 'translation', jaTexts, true, false);
});

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  await i18next.changeLanguage(language);
});

describe('how far the sentences of the voice are, told by obtainSounds (task 13.29)', () => {
  const said = (key: string, more: Partial<SentenceToSay> = {}): SentenceToSay => ({ key, text: key, voice: HORTENSE, ...more });
  const obtain = (sentences: readonly SentenceToSay[], speech: SpeechSource, progress: SoundProgress[]) => obtainSounds({
    mapId: 'map-7', speed: 1, sentences, speech, decode: () => Promise.resolve(new Float32Array(480)), cache: createSpeechCache(),
    signal: new AbortController().signal, onProgress: (one) => { progress.push(one); },
  });
  const sayNow: SpeechSource = () => Promise.resolve(new ArrayBuffer(8));

  it('tells nothing done before the first sentence, then one more after each sentence said', async () => {
    const progress: SoundProgress[] = [];
    await obtain([said('Un.'), said('Deux.'), said('Trois.')], sayNow, progress);
    expect(progress).toEqual([{ done: 0, total: 3 }, { done: 1, total: 3 }, { done: 2, total: 3 }, { done: 3, total: 3 }]);
  });

  it('counts neither a sentence with nothing to say nor a sentence said twice, and asks the host as many sentences as its total', async () => {
    const progress: SoundProgress[] = [];
    const asked: string[] = [];
    const sounds = await obtain([said('Un.'), said('suite', { text: '  ' }), said('Un.'), said('Deux.')], (_mapId, request) => {
      asked.push(request.text);
      return Promise.resolve(new ArrayBuffer(8));
    }, progress);
    expect([asked, progress.at(-1), [...(sounds?.keys() ?? [])]]).toEqual([['Un.', 'Deux.'], { done: 2, total: 2 }, ['Un.', 'Deux.']]);
  });

  it('ends its count when the voice of another language cannot speak, its sentences settled without sound, and tells nothing more once the voice of the language shown fails', async () => {
    const refuse = (voice: string): SpeechSource => (_mapId, request) => (request.voice === voice ? Promise.reject(new Error('The voice cannot speak.')) : Promise.resolve(new ArrayBuffer(8)));
    const aside: SoundProgress[] = [];
    const sentences = [said('Un.'), said('One.', { voice: 'Zira', aside: true }), said('Two.', { voice: 'Zira', aside: true }), said('Deux.')];
    const sounds = await obtain(sentences, refuse('Zira'), aside);
    expect([[...(sounds?.keys() ?? [])], aside.map((one) => one.done), aside.every((one) => one.total === 4)]).toEqual([['Un.', 'Deux.'], [0, 1, 2, 3, 4], true]);
    const main: SoundProgress[] = [];
    expect(await obtain(sentences, refuse(HORTENSE), main)).toBeNull();
    expect(main).toEqual([{ done: 0, total: 4 }]);
  });
});

describe('the count of the voice in the box of the video (task 13.29)', () => {
  it('advances at each sentence said, with its bar, keeps the export closed until the last one, then opens it and goes', async () => {
    fakeSpeech({ voices: [{ name: HORTENSE, lang: 'fr-FR', localService: true }] });
    const host = steppedHost();
    dialogOf(sampleMap(), runtimeOf(host.speech));
    const total = await tickVoice(host);
    expect(total).toBeGreaterThan(2);
    for (let done = 0; done < total; done++) {
      expect(countLine()).toBe(told(frTexts, done, total));
      const bar = screen.getByTestId<HTMLProgressElement>('export-video-voice-progress');
      expect([bar.tagName, bar.value, bar.max, bar.getAttribute('aria-label')]).toEqual(['PROGRESS', done, total, i18next.t('video.voice.preparing')]);
      expect(screen.getByTestId('export-video-voice-preparing').closest('[aria-live]')?.getAttribute('aria-live')).toBe('polite');
      expect(confirmButton()).toBeDisabled();
      await host.next();
    }
    await waitFor(() => { expect(confirmButton()).not.toBeDisabled(); });
    expect([countLine(), screen.queryByTestId('export-video-voice-progress'), host.asked.length, host.held.length]).toEqual([null, null, total, 0]);
  }, 40_000);

  it('writes the count in English and in Japanese as their fragments do', async () => {
    fakeSpeech({ voices: [{ name: 'Zira', lang: 'en-US', localService: true }, { name: HARUKA, lang: 'ja-JP', localService: true }] });
    for (const [code, texts] of [['en', enTexts], ['ja', jaTexts]] as const) {
      await i18next.changeLanguage(code);
      const host = steppedHost();
      dialogOf(sampleMap(), runtimeOf(host.speech));
      const total = await tickVoice(host);
      await host.next();
      expect(countLine()).toBe(told(texts as typeof frTexts, 1, total));
      cleanup();
    }
  }, 40_000);

  it('shows the short line without number while the sentences are not known, and no count for a voice with nothing to say', async () => {
    fakeSpeech({ voices: [{ name: HORTENSE, lang: 'fr-FR', localService: true }] });
    // A voice asked whose estimate never comes: the comments of the map are held.
    const comments = { ...NO_COMMENTS, read: () => new Promise<never>(() => undefined) };
    dialogOf(sampleMap(), runtimeOf(steppedHost().speech), editorOf(comments));
    fireEvent.click(await screen.findByTestId('export-video-voice'));
    expect(await screen.findByTestId('export-video-voice-preparing')).toHaveTextContent(i18next.t('video.voice.preparing'));
    expect(screen.queryByTestId('export-video-voice-progress')).toBeNull();
  }, 40_000);
});

/** A map entered in French, shown in Japanese: two steps said in Japanese, one whose pain point and comment are left in French. */
function halfTranslated(): MapView {
  return mapOf({
    lanes: [laneOf('l1', 0, { name: 'Commercial', translations: { ja: '営業' } })],
    steps: [
      stepOf('s1', 'l1', 0, { type: 'start', label: 'Demande reçue', translations: { ja: '依頼受付' } }),
      stepOf('s2', 'l1', 1, { label: 'Vérifier', translations: { ja: '確認する' } }),
      stepOf('s3', 'l1', 2, {
        label: 'Classer',
        markers: { documents: [], pain_points: [{ pain_point_id: 'p1', code: 'VIS-I01', description: PAIN }], pain_point_languages: { p1: 'fr' } },
      }),
      stepOf('s4', 'l1', 3, { type: 'end', label: 'Fin', translations: { ja: '終了' } }),
    ],
    flows: [flowOf('f1', 's1', 's2'), flowOf('f2', 's2', 's3'), flowOf('f3', 's3', 's4')],
    value_stream: streamOf(),
    languages: { origin: 'fr', total: 5, written: { fr: 5, ja: 4 } },
  });
}

describe('the total of the count for a map half translated (task 13.29)', () => {
  it('counts the sentences a voice says alone: none for a sentence shown in silence, the computer without a voice for its language', async () => {
    await i18next.changeLanguage('ja');
    fakeSpeech({ voices: [{ name: HARUKA, lang: 'ja-JP', localService: true }] });
    const comments = { ...NO_COMMENTS, read: () => Promise.resolve([{ step_id: 's3', text: 'Ici on classe le dossier.', language: 'fr', source: 'manual' as const, version: 1 }]) };
    const editor = editorOf(comments);
    const map = halfTranslated();
    const settings = { resolution: '1080p' as const, speed: editor.presenter.getState().player.speed, stepMessages: true, flowMessages: true, fromStepId: null };
    const timeline = await prepareVideoTimeline(editor, map, settings, await loadMapComments(editor.comments, map.id, new AbortController().signal));
    const segments = timeline.scenes.flatMap((plan) => plan.segments);
    const japanese = new Set(segments.filter((segment) => segment.actualLanguage === 'ja' && segment.spoken.trim() !== '').map((segment) => segment.text));
    // The map has sentences no voice says: the count must be smaller than its subtitles.
    expect(japanese.size).toBeGreaterThan(2);
    expect(segments.length).toBeGreaterThan(japanese.size);

    const host = steppedHost();
    dialogOf(map, runtimeOf(host.speech), editor);
    const total = await tickVoice(host);
    expect(total).toBe(japanese.size);
    expect(countLine()).toBe(told(jaTexts as typeof frTexts, 0, total));
    for (let done = 0; done < total; done++) await host.next();
    await waitFor(() => { expect(confirmButton()).not.toBeDisabled(); });
    expect([host.asked.length, host.asked.filter((request) => request.voice !== HARUKA || request.text.includes(PAIN))]).toEqual([total, []]);
  }, 40_000);
});

describe('the box unticked or the dialog closed while the voice is prepared (task 13.29)', () => {
  it('cuts the sentence asked when the box is unticked, asks no other, and a late answer of the host changes nothing: no count, the export open on the silent video', async () => {
    fakeSpeech({ voices: [{ name: HORTENSE, lang: 'fr-FR', localService: true }] });
    const host = steppedHost();
    dialogOf(sampleMap(), runtimeOf(host.speech));
    const silent = (await screen.findByTestId('export-video-estimate')).textContent;
    await tickVoice(host);
    await host.next();
    expect(numbersOf(countLine())[0]).toBe(1);
    await waitFor(() => { expect(host.asked).toHaveLength(2); });
    fireEvent.click(screen.getByTestId('export-video-voice'));
    await waitFor(() => { expect(confirmButton()).not.toBeDisabled(); });
    expect(host.signals.map((signal) => signal.aborted)).toEqual([true, true]);
    // The host answers the sentence cut all the same.
    await host.next();
    expect([host.asked.length, countLine(), screen.queryByTestId('export-video-voice-progress'), confirmButton().hasAttribute('disabled'), screen.getByTestId('export-video-estimate').textContent])
      .toEqual([2, null, null, false, silent]);
  }, 40_000);

  it('cuts the sentence asked when the dialog is closed, and asks no other when the host answers late', async () => {
    fakeSpeech({ voices: [{ name: HORTENSE, lang: 'fr-FR', localService: true }] });
    const host = steppedHost();
    const failures = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const shown = dialogOf(sampleMap(), runtimeOf(host.speech));
      await tickVoice(host);
      shown.unmount();
      expect(host.signals.map((signal) => signal.aborted)).toEqual([true]);
      await host.next();
      await host.next();
      expect([host.asked.length, failures.mock.calls]).toEqual([1, []]);
    } finally {
      failures.mockRestore();
    }
  }, 40_000);
});
