// PresenterVoiceLanguage.test.tsx
// The voice of a live presentation and the language each sentence is really written in (3.6, lot 13, task 13.29): a map entered in French, shown in Japanese and half translated, played from its first sentence to its last; the Japanese voice reads the Japanese, never the sentence left in French, which the French voice of the computer reads in French when there is one; without one it is not said, and its subtitle is shown for that sentence alone though the subtitles are off; the subtitles always in the words of the language shown, the same with the voice off as before the task; no note of a workshop is said.

import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schema } from '../../../api/client.ts';
import texts from '../../../shared/i18n/fragments/36-lot13-t29.fr.json';
import { i18next, loadLanguage } from '../../../shared/i18n/i18n.ts';
import { otherTextsOf, textsAre } from './otherTexts.ts';
import { memoryComments, memoryStorage, showEditorWith } from '../../../test/editor.tsx';
import { flowOf, laneOf, mapOf, stepOf, streamOf } from '../../../test/maps.ts';
import { fakeSpeech, type FakeVoice } from '../../../test/speech.ts';
import { noteOf } from '../../../test/workshopNotes.ts';

type MapView = Schema<'MapView'>;

const PAIN = 'Double saisie';
const NOTES = ['Note atelier alpha', 'Note atelier beta', 'Note atelier gamma'];
const JA_CHECK = 'ここで依頼を確認します。';
const JA_ENTER = '担当者がデータを入力します。';
const FR_FILE = 'Ici on classe le dossier.';
const HARUKA: FakeVoice = { name: 'Haruka', lang: 'ja-JP', localService: true };
const HORTENSE: FakeVoice = { name: 'Hortense', lang: 'fr-FR', localService: true };

/** A map entered in French: two steps whose comment is translated into Japanese, one left in French with a pain point never translated, three notes of a workshop. */
function halfTranslated(whole = false): MapView {
  const map = mapOf({
    lanes: [laneOf('l1', 0, { name: 'Commercial', translations: { ja: '営業' } })],
    steps: [
      stepOf('s1', 'l1', 0, { type: 'start', label: 'Demande reçue', translations: { ja: '依頼受付' } }),
      stepOf('s2', 'l1', 1, { label: 'Vérifier', translations: { ja: '確認する' } }),
      stepOf('s3', 'l1', 2, { label: 'Saisir', translations: { ja: '入力する' } }),
      // Wholly translated (`whole`): the step left in French has no pain point, and its comment has its Japanese line.
      stepOf('s4', 'l1', 3, {
        label: 'Classer', translations: whole ? { ja: '整理する' } : {},
        markers: whole ? { documents: [], pain_points: [] } : { documents: [], pain_points: [{ pain_point_id: 'p1', code: 'VIS-I01', description: PAIN }], pain_point_languages: { p1: 'fr' } },
      }),
      stepOf('s5', 'l1', 4, { type: 'end', label: 'Fin', translations: { ja: '終了' } }),
    ],
    flows: [flowOf('f1', 's1', 's2'), flowOf('f2', 's2', 's3'), flowOf('f3', 's3', 's4'), flowOf('f4', 's4', 's5')],
    value_stream: streamOf(),
    languages: { origin: 'fr', total: 6, written: { fr: 6, ja: 5 } },
  });
  return Object.assign(map, { notes: NOTES.map((text, index) => noteOf(`n${String(index)}`, { text, sort_order: index })) });
}

const comment = (stepId: string, text: string, language: string): Schema<'PresentationCommentView'> => ({ step_id: stepId, text, language, source: 'manual', version: 1 });
const COMMENTS = [
  comment('s2', 'Ici on vérifie la demande.', 'fr'), comment('s2', JA_CHECK, 'ja'),
  comment('s3', 'Ici on saisit les données.', 'fr'), comment('s3', JA_ENTER, 'ja'),
  comment('s4', FR_FILE, 'fr'),
];

/** The voice kept on by the browser, its question answered, the subtitles off: the voice of the last session. */
const KEPT = { 'app.presenterVoice': '1', 'app.presenterVoiceAsked': '1', 'app.presenterSubtitles': '0' };

const key = (name: string) => {
  act(() => {
    fireEvent.keyDown(window, { key: name });
  });
};

const settle = () => act(async () => {
  for (let turn = 0; turn < 6; turn++) await Promise.resolve();
});

/** The pain point left in French as the French voice says it, and as its subtitle writes it: in the words of the language shown. */
const french = (): string => i18next.getFixedT('fr')('presenter.say.pain', { text: PAIN });
const written = (): string => i18next.getFixedT('ja')('presenter.say.pain', { text: PAIN });

/** The voice off and the subtitles on: a presentation read on the screen. */
const READ = { 'app.presenterVoice': '0', 'app.presenterVoiceAsked': '1', 'app.presenterSubtitles': '1' };

/** The presentation of the map shown in Japanese, played sentence after sentence to its end: what each voice said, and the subtitles seen. */
async function playIn(voices: readonly FakeVoice[], whole = false, kept: Readonly<Record<string, string>> = KEPT) {
  const spoken = fakeSpeech({ voices });
  const comments = whole ? [...COMMENTS, comment('s4', '書類を整理します。', 'ja')] : COMMENTS;
  const { editor } = await showEditorWith({ comments: memoryComments(comments).source, storage: memoryStorage(kept) }, halfTranslated(whole));
  act(() => {
    editor.store.getState().show({ language: 'ja', origin: 'fr', locked: false });
  });
  await settle();
  key('F5');
  await settle();
  // Before the story starts: what the stage tells of the sentences that will not be said in the language shown.
  const told = screen.queryByTestId('presenter-unread');
  const notice = told === null ? null : {
    other: screen.queryByTestId('presenter-unread-other')?.textContent ?? null, silent: screen.queryByTestId('presenter-unread-silent')?.textContent ?? null,
    detail: told.getAttribute('title'), role: told.getAttribute('role'),
  };
  key(' ');
  await settle();
  const started = screen.queryByTestId('presenter-unread');
  const captions: { text: string; lang: string | null }[] = [];
  const marks: { text: string; under: string }[] = [];
  const seen = () => {
    const shown = screen.queryByTestId('presenter-line');
    if (shown !== null && captions.at(-1)?.text !== shown.textContent) captions.push({ text: shown.textContent, lang: shown.getAttribute('lang') });
    const mark = screen.queryByTestId('presenter-line-unread');
    if (mark !== null && marks.at(-1)?.under !== (shown?.textContent ?? '')) marks.push({ text: mark.textContent, under: shown?.textContent ?? '' });
  };
  seen();
  for (let step = 0; step < 40; step++) {
    key('PageDown');
    await settle();
    if (!editor.presenter.getState().player.playing) key(' ');
    await settle();
    seen();
  }
  return { said: spoken.map(({ text, voice }) => ({ text, voice })), captions, editor, notice, started, marks };
}

beforeAll(async () => {
  await loadLanguage('ja');
  // The texts of this task are still in its fragment: read as their merge will write them.
  i18next.addResourceBundle('fr', 'translation', texts, true, false);
});

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('a French map presented in Japanese, half translated (task 13.29)', () => {
  it('is read by the Japanese voice for its Japanese sentences and by the French voice for the sentence left in French; no note of the workshop is said', async () => {
    const { said, captions } = await playIn([HARUKA, HORTENSE]);
    const by = (voice: string) => [...new Set(said.filter((one) => one.voice === voice).map((one) => one.text))];
    expect(by('Haruka')).toEqual(expect.arrayContaining([JA_CHECK, JA_ENTER]));
    expect(by('Haruka').filter((text) => text.includes(PAIN) || text.includes(FR_FILE))).toEqual([]);
    expect(by('Hortense')).toEqual([french()]);
    expect(said.filter((one) => NOTES.some((note) => one.text.includes(note)))).toEqual([]);
    // Every sentence has its voice: the subtitles, off, stay off.
    expect(captions).toEqual([]);
  });

  it('never gives the sentence left in French to the Japanese voice when the computer has no French voice: it is not said, and its subtitle alone is shown, in the words of the language shown', async () => {
    const { said, captions } = await playIn([HARUKA]);
    expect(new Set(said.map((one) => one.voice))).toEqual(new Set(['Haruka']));
    expect(said.filter((one) => one.text.includes(PAIN))).toEqual([]);
    expect(said.map((one) => one.text)).toEqual(expect.arrayContaining([JA_CHECK, JA_ENTER]));
    expect(captions).toEqual([{ text: written(), lang: null }]);
  });

  it('holds the clock for a sentence said and lets it run on the time to read a sentence no voice says', async () => {
    const { editor } = await playIn([HARUKA]);
    // The last sentence, in Japanese, is being said: the clock is held.
    expect(editor.presenter.getState().speaking).toBe(true);
  });
});

describe('what is written and what is said are two things (task 13.29, review M1)', () => {
  it('shows, the voice off, the subtitles of before the task: every one in the words of the language shown, the text left in French inside its Japanese sentence', async () => {
    const { said, captions, notice, marks } = await playIn([HARUKA, HORTENSE], false, READ);
    expect([said, notice, marks]).toEqual([[], null, []]);
    const ja = i18next.getFixedT('ja');
    // The subtitles of the story as the commit before the task wrote them, in their order.
    expect(captions.map((caption) => caption.text)).toEqual([
      ja('presenter.say.opening_count', { count: 5 }), ja('presenter.say.opening_actors', { count: 1 }), ja('presenter.say.opening_follow'),
      JA_CHECK, JA_ENTER, written(), ja('presenter.say.closing_end'),
    ]);
    expect(captions.filter((caption) => caption.text === french() || caption.lang !== null)).toEqual([]);
  });

  it('shows the same subtitles with the voice on and the French voice reading: the ear hears the French wording, the eye reads the Japanese one', async () => {
    const { said, captions } = await playIn([HARUKA, HORTENSE], false, { ...KEPT, 'app.presenterSubtitles': '1' });
    expect(said.filter((one) => one.voice === 'Hortense').map((one) => one.text)).toContain(french());
    expect(captions.map((caption) => caption.text)).toContain(written());
    expect(captions.filter((caption) => caption.text === french())).toEqual([]);
    expect(said.filter((one) => one.text === written())).toEqual([]);
  });
});

describe('the texts a story is made of (task 13.29, review m1)', () => {
  it('reads the texts of another language whatever the case of its code, and has none for a language without texts of its own', async () => {
    const texts = await otherTextsOf(['EN', 'xx']);
    expect([texts('en')?.('presenter.say.arrow'), texts('EN')?.('presenter.say.arrow'), texts('xx')]).toEqual([i18next.getFixedT('en')('presenter.say.arrow'), i18next.getFixedT('en')('presenter.say.arrow'), undefined]);
    expect(texts('en')?.('presenter.say.arrow')).not.toBe(i18next.getFixedT('fr')('presenter.say.arrow'));
  });

  it('knows the texts of the interface standing in for those of the language shown, and the default ones standing in for a language without its own', () => {
    expect([textsAre(i18next.getFixedT('ja'), 'ja'), textsAre(i18next.getFixedT('ja'), 'JA')]).toEqual([true, true]);
    // The texts of the interface, while those of the language shown are read; a language without a file of texts.
    expect([textsAre(i18next.getFixedT('fr'), 'ja'), textsAre(i18next.getFixedT('xx'), 'xx')]).toEqual([false, false]);
    // Texts that name no language (a fake of a test) are taken as given.
    expect(textsAre((key) => key, 'ja')).toBe(true);
  });
});

describe('what the stage tells the presenter of the sentences not read (task 13.29, second pass)', () => {
  it('tells before the story starts, with their numbers, the sentences said in another language and those not read, blocks nothing and goes as the story plays', async () => {
    const { notice, started, marks } = await playIn([HARUKA, HORTENSE]);
    // The pain point left in French is said by the French voice; the French comment of the same step, without a Japanese line, is not said.
    expect(notice).toEqual({
      other: '1 phrase sera dite dans une autre langue : son texte n’est pas traduit.', silent: '1 phrase ne sera pas lue.',
      detail: texts.presenter.unread.detail, role: 'status',
    });
    expect([started, marks]).toEqual([null, []]);
  });

  it('counts as not read the sentence left in a language this computer has no voice for, and marks it while it is shown, the subtitles off', async () => {
    const { notice, marks } = await playIn([HARUKA]);
    expect([notice?.other, notice?.silent]).toEqual([null, '2 phrases ne seront pas lues.']);
    expect(marks).toEqual([{ text: 'Cette phrase n’est pas lue.', under: written() }]);
  });

  it('tells nothing for a map wholly translated: no notice, no mark', async () => {
    const { notice, marks, captions, said } = await playIn([HARUKA], true);
    expect([notice, marks, captions]).toEqual([null, [], []]);
    expect(new Set(said.map((one) => one.voice))).toEqual(new Set(['Haruka']));
  });

  it('tells no number of sentences when this computer has no voice at all for the language shown: every one would be counted, and the voice says so already (second review, m1)', async () => {
    const { notice, marks, said } = await playIn([HORTENSE], true);
    expect([notice, marks, said]).toEqual([null, [], []]);
  });
});
