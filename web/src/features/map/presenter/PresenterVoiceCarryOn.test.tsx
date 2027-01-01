// PresenterVoiceCarryOn.test.tsx
// A long sentence cut into several subtitles, read aloud (3.7): once the voice has said a subtitle whose sentence carries on, the next one is said at once, the time left to read the first is not waited in silence; the end of a sentence still leaves its time to be read.

import { act, fireEvent } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { memoryComments, memoryStorage, showEditorWith } from '../../../test/editor.tsx';
import { sampleMap } from '../../../test/maps.ts';
import { fakeSpeech } from '../../../test/speech.ts';
import { chunksOf } from './model/subtitles.ts';

beforeEach(async () => {
  await i18next.changeLanguage('fr');
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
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
  for (let turn = 0; turn < 6; turn++) await Promise.resolve();
});

const pass = (ms: number) => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};

const LONG = 'Une phrase assez longue pour rester plusieurs secondes devant la salle qui écoute le présentateur.';
const PIECES = chunksOf(LONG);

/** The voice of the computer kept on, its question answered. */
const KEPT = { 'app.presenterVoice': '1', 'app.presenterVoiceAsked': '1' };

/** The presentation of the sample map playing on its second step, whose comment is one long sentence; the voice reads until the first piece of it is being said. */
const sayingFirstPiece = async () => {
  const spoken = fakeSpeech({ online: false });
  const comments = memoryComments([{ step_id: 's2', text: LONG, language: 'fr', source: 'manual', version: 1 }]);
  const { editor } = await showEditorWith({ comments: comments.source, storage: memoryStorage(KEPT) }, sampleMap());
  key('F5');
  await settle();
  key('ArrowRight');
  key('ArrowRight');
  key(' ');
  await settle();
  // The sentences of the step before its comment are said one after the other, each ended as soon as it is asked.
  for (let turn = 0; turn < 20 && spoken.at(-1)?.text !== PIECES[0]; turn++) {
    const saying = spoken.at(-1);
    act(() => {
      saying?.end();
    });
    pass(50);
  }
  return { editor, spoken };
};

describe('a long sentence read aloud over several subtitles (3.7)', () => {
  it('is cut into two subtitles, and its first piece is reached by the voice', async () => {
    expect(PIECES.length).toBe(2);
    const { spoken } = await sayingFirstPiece();
    expect(spoken.at(-1)?.text).toBe(PIECES[0]);
  });

  it('goes on to the next subtitle as soon as the voice has said the first: no time of the clock is waited', async () => {
    const { editor, spoken } = await sayingFirstPiece();
    const before = editor.presenter.getState().player;
    const count = spoken.length;
    act(() => {
      spoken.at(-1)?.end();
    });
    const after = editor.presenter.getState().player;
    expect([after.scene, after.playing, after.elapsed > before.elapsed]).toEqual([before.scene, true, true]);
    expect(spoken.slice(count).map(({ text }) => text)).toEqual([PIECES[1]]);
  });

  it('leaves the end of the sentence its time to be read: the clock does not jump after the last piece', async () => {
    const { editor, spoken } = await sayingFirstPiece();
    act(() => {
      spoken.at(-1)?.end();
    });
    const before = editor.presenter.getState().player;
    act(() => {
      spoken.at(-1)?.end();
    });
    expect(editor.presenter.getState().player).toEqual(before);
  });

  it('does not jump while paused: a subtitle said to its end under a pause stays shown', async () => {
    const { editor, spoken } = await sayingFirstPiece();
    const saying = spoken.at(-1);
    key(' ');
    const paused = editor.presenter.getState().player;
    act(() => {
      saying?.end();
    });
    expect(editor.presenter.getState().player).toEqual(paused);
  });
});
