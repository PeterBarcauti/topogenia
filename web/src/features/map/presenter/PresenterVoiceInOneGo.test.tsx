// PresenterVoiceInOneGo.test.tsx
// A long sentence cut into several subtitles, read by a local voice of the product (3.7): asked of the host whole and said in one go, the next subtitle shown when the voice reaches it without the sound being cut; cut by a move of the presenter or a pause, and then said from the subtitle shown to the end.

import { act, fireEvent } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { memoryComments, memoryStorage, showEditorWith } from '../../../test/editor.tsx';
import { sampleMap } from '../../../test/maps.ts';
import { fakeSpeech } from '../../../test/speech.ts';
import type { SentenceAsked, SentenceSource, SoundPlayer } from './localVoices.ts';
import { chunksOf } from './model/subtitles.ts';
import { lineAt } from './model/timing.ts';
import type { ReaderVoice } from './model/voice.ts';
import { turnsOf } from './sentenceChain.ts';

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const key = (name: string) => {
  act(() => {
    fireEvent.keyDown(window, { key: name });
  });
};

const settle = () => act(async () => {
  for (let turn = 0; turn < 8; turn++) await Promise.resolve();
});

const pass = (ms: number) => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};

const KEPT = { 'app.presenterVoice': '1', 'app.presenterVoiceAsked': '1' };
const PRODUCT: ReaderVoice = { name: 'Local voice of the product (fr)', lang: 'fr-FR', localService: true, host: true };

const LONG = 'Une phrase assez longue pour rester plusieurs secondes devant la salle qui écoute le présentateur.';
const PIECES = chunksOf(LONG);
const SECONDS = 5;

/** A host that says every sentence, and a player that tells each sound lasts five seconds and is ended by hand. */
function fakeHost() {
  const asked: SentenceAsked[] = [];
  const playing: { ended: (failed: boolean) => void; stopped: boolean }[] = [];
  const sentence: SentenceSource = (_mapId, one) => {
    asked.push(one);
    return Promise.resolve(new ArrayBuffer(8));
  };
  const player: SoundPlayer = (_wav, ended, started) => {
    const sound = { ended, stopped: false };
    playing.push(sound);
    started?.(SECONDS);
    return {
      stop: () => {
        sound.stopped = true;
      },
    };
  };
  return { asked, playing, sentence, player };
}

/** The presentation of the sample map playing on its second step, whose comment is one long sentence, read by the local voice until that sentence is asked. */
const sayingTheLongSentence = async () => {
  fakeSpeech({ online: false });
  const host = fakeHost();
  const comments = memoryComments([{ step_id: 's2', text: LONG, language: 'fr', source: 'manual', version: 1 }]);
  const { editor } = await showEditorWith({
    desktop: true, localVoices: () => Promise.resolve([PRODUCT]), sentence: host.sentence, player: host.player, comments: comments.source, storage: memoryStorage(KEPT),
  }, sampleMap());
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
  key('F5');
  await settle();
  key('ArrowRight');
  key('ArrowRight');
  key(' ');
  await settle();
  const shown = () => {
    const { player } = editor.presenter.getState();
    return lineAt(PIECES, player.elapsed);
  };
  return { editor, host, shown };
};

describe('a long sentence read by a local voice of the product (3.7)', () => {
  it('is asked of the host whole, once, and played as one sound while its first subtitle is shown', async () => {
    expect(PIECES.length).toBe(2);
    const { editor, host, shown } = await sayingTheLongSentence();
    expect(host.asked.map((one) => one.text)).toContain(LONG);
    expect(host.asked.map((one) => one.text).filter((text) => PIECES.includes(text))).toEqual([]);
    expect([host.playing.length, shown(), editor.presenter.getState().speaking]).toEqual([1, 0, true]);
  });

  it('shows the next subtitle when the voice reaches it, the sound never cut nor asked again, the clock held until the sentence is said', async () => {
    const { editor, host, shown } = await sayingTheLongSentence();
    const [turn] = turnsOf(SECONDS, PIECES.map((piece) => piece.length));
    const asked = host.asked.length;
    pass((turn ?? 0) - 1);
    expect(shown()).toBe(0);
    pass(1);
    await settle();
    expect([shown(), host.playing.length, host.playing[0]?.stopped, host.asked.length, editor.presenter.getState().speaking]).toEqual([1, 1, false, asked, true]);
    act(() => {
      host.playing[0]?.ended(false);
    });
    expect([shown(), editor.presenter.getState().speaking]).toEqual([1, false]);
  });

  it('is cut by a step back to its first subtitle, and said again whole', async () => {
    const { host, shown } = await sayingTheLongSentence();
    pass(SECONDS * 1000 - 500);
    await settle();
    expect(shown()).toBe(1);
    key('PageUp');
    await settle();
    expect([shown(), host.playing.length, host.playing[0]?.stopped, host.playing[1]?.stopped]).toEqual([0, 2, true, false]);
  });

  it('is cut by a pause; played again under its second subtitle, only what is left of the sentence is said', async () => {
    const { host, shown } = await sayingTheLongSentence();
    pass(SECONDS * 1000 - 500);
    await settle();
    key(' ');
    await settle();
    expect([shown(), host.playing[0]?.stopped]).toEqual([1, true]);
    key(' ');
    await settle();
    expect([host.asked.at(-1)?.text, host.playing.length]).toEqual([PIECES[1], 2]);
  });

  it('is given up when the host cannot say it, twice refused: the local voice is put aside and the voice of the computer reads its first subtitle', async () => {
    const spoken = fakeSpeech({ online: false });
    const comments = memoryComments([{ step_id: 's2', text: LONG, language: 'fr', source: 'manual', version: 1 }]);
    const refusing: SentenceSource = () => Promise.reject(new Error('refused'));
    const host = fakeHost();
    await showEditorWith({
      desktop: true, localVoices: () => Promise.resolve([PRODUCT]), sentence: refusing, player: host.player, comments: comments.source, storage: memoryStorage(KEPT),
    }, sampleMap());
    key('F5');
    await settle();
    key('ArrowRight');
    key('ArrowRight');
    key(' ');
    await settle();
    await settle();
    expect([host.playing.length, spoken.at(-1)?.text, spoken.at(-1)?.voice]).toEqual([0, PIECES[0], 'Hortense']);
  });
});

describe('when each next subtitle of a sentence said in one go is shown (3.7)', () => {
  it('follows the share of the characters said before it, within the time the words take; none for a single subtitle', () => {
    expect(turnsOf(5, [50, 50])).toEqual([2375]);
    expect(turnsOf(5, [60, 20, 20])).toEqual([2810, 3680]);
    expect(turnsOf(5, [80])).toEqual([]);
    expect(turnsOf(0.3, [10, 10])).toEqual([200]);
  });
});
