// presenterTranslated.test.tsx
// The presentation on the screen of a French map shown in Japanese (lot 13): the pain points and the documents translated are those of its subtitles, of its voice, of the light of its passages and of its pictograms; one left in French is shown as it was written, said by the voice of its own language and marked with it; shown in French, nothing of it changes; nothing more is asked of the host.

import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import type { Schema } from '../../../api/client.ts';
import { i18next, loadLanguage } from '../../../shared/i18n/i18n.ts';
import { memoryStorage, showEditorWith } from '../../../test/editor.tsx';
import { fakeApi } from '../../../test/fakeApi.ts';
import { fakeSpeech } from '../../../test/speech.ts';
import { STORY, storyMap, storyWithoutTranslations } from '../../../test/translatedStory.ts';

const VOICES = [{ name: 'Haruka', lang: 'ja-JP', localService: true }, { name: 'Hortense', lang: 'fr-FR', localService: true }];

/** The voice on, its question answered, and the subtitles shown. */
const KEPT = { 'app.presenterVoice': '1', 'app.presenterVoiceAsked': '1', 'app.presenterSubtitles': '1' };

const key = (name: string) => {
  act(() => {
    fireEvent.keyDown(window, { key: name });
  });
};

const settle = () => act(async () => {
  for (let turn = 0; turn < 6; turn++) await Promise.resolve();
});

const stage = () => within(screen.getByTestId('presenter'));
const titles = (picto: string): (string | null)[] => stage().queryAllByTestId(picto).map((item) => item.getAttribute('title'));

/** The presentation of a map shown in a language, played to its end: its subtitles, what each voice said, the documents beside the light, the pictograms of the stage. */
async function presented(shown: string, map: Schema<'MapView'> = storyMap()) {
  const spoken = fakeSpeech({ voices: VOICES });
  const { editor } = await showEditorWith({ storage: memoryStorage(KEPT) }, map);
  act(() => {
    editor.store.getState().show({ language: shown, origin: 'fr', locked: false });
  });
  await settle();
  key('F5');
  await settle();
  const pictos = { documents: titles('picto-documents'), pains: titles('picto-pain-points'), carried: titles('edge-documents') };
  key(' ');
  await settle();
  const captions: string[] = [];
  const seen = () => {
    const line = screen.queryByTestId('presenter-line')?.textContent ?? '';
    if (line !== '' && captions.at(-1) !== line) captions.push(line);
  };
  seen();
  for (let step = 0; step < 12; step++) {
    key('PageDown');
    await settle();
    if (!editor.presenter.getState().player.playing) key(' ');
    await settle();
    seen();
  }
  const cargo = new Set<string>();
  for (let scene = 0; scene < 16; scene++) {
    act(() => {
      editor.presenter.setState({ player: { ...editor.presenter.getState().player, playing: false, scene, elapsed: 0 } });
    });
    for (const item of screen.queryAllByTestId('presenter-cargo')) cargo.add([item.textContent, item.querySelector('[lang]')?.getAttribute('lang') ?? 'page'].join(' '));
  }
  const by = (voice: string) => [...new Set(spoken.filter((one) => one.voice === voice).map((one) => one.text))];
  return { captions, cargo: [...cargo], pictos, haruka: by('Haruka'), hortense: by('Hortense') };
}

beforeAll(async () => {
  await loadLanguage('ja');
});

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const pain = (language: string, text: string): string => i18next.getFixedT(language)('presenter.say.pain', { text });
const outputs = (language: string, list: string): string => i18next.getFixedT(language)('presenter.say.outputs', { list });

describe('a French map presented in Japanese', () => {
  it('writes in its subtitles the pain point and the document translated in Japanese, and those left in French as they were written', async () => {
    const { captions } = await presented('ja');
    expect(captions).toEqual(expect.arrayContaining([pain('ja', STORY.pain.ja), pain('ja', STORY.painLeft), outputs('ja', STORY.document.ja)]));
    expect(captions.some((caption) => caption.includes(STORY.documentLeft))).toBe(true);
    expect(captions.filter((caption) => caption.includes(STORY.pain.fr) || caption.includes(STORY.document.fr))).toEqual([]);
  });

  it('has them said by the Japanese voice, and by the French one the two texts left in French alone', async () => {
    const { haruka, hortense } = await presented('ja');
    expect(haruka).toEqual(expect.arrayContaining([pain('ja', STORY.pain.ja), outputs('ja', STORY.document.ja)]));
    expect(hortense).toEqual([pain('fr', STORY.painLeft), outputs('fr', STORY.documentLeft)]);
  });

  it('carries beside its light the document in Japanese, in the forms of that language, and as it was written the one not translated', async () => {
    const { cargo } = await presented('ja');
    expect(cargo).toEqual([`${STORY.document.ja} ja`, `${STORY.documentLeft} page`]);
  });

  it('keeps on its pictograms the mark of the language of a text left in French, and none on a text translated', async () => {
    const { pictos } = await presented('ja');
    expect(pictos.documents).toEqual([expect.stringContaining(STORY.document.ja), expect.stringContaining(STORY.documentLeft)]);
    expect(pictos.pains).toEqual([expect.stringContaining(STORY.pain.ja), expect.stringContaining(STORY.painLeft)]);
    expect([...pictos.documents, ...pictos.pains].map((title) => title?.includes('français'))).toEqual([false, true, false, true]);
    expect(pictos.carried).toEqual([expect.stringContaining(STORY.document.ja), expect.stringContaining(STORY.documentLeft)]);
  });

  it('asks nothing of the host for it: the translations came with the map', async () => {
    const asked = fakeApi({});
    await presented('ja');
    const translated = asked.splice(0).map((call) => `${call.method} ${call.path}`);
    cleanup();
    await presented('ja', storyWithoutTranslations());
    expect(translated).toEqual(asked.map((call) => `${call.method} ${call.path}`));
  });
});

describe('the same map presented in French, the language it was entered in', () => {
  it('writes, says and carries what it did without any translation', async () => {
    const shown = await presented('fr');
    expect(shown.captions).toEqual(expect.arrayContaining([pain('fr', STORY.pain.fr), pain('fr', STORY.painLeft), outputs('fr', STORY.document.fr), outputs('fr', STORY.documentLeft)]));
    expect(shown.cargo).toEqual([`${STORY.document.fr} page`, `${STORY.documentLeft} page`]);
    expect(shown.haruka).toEqual([]);
    cleanup();
    expect(await presented('fr', storyWithoutTranslations())).toEqual(shown);
  });
});
