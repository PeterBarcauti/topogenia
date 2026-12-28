// PresenterLocalVoice.test.tsx
// The local voices of the product in a presentation (3.6, lot 12): offered first in desktop mode, the voice by default of their language, their sentences asked of the host and played by the page, the clock held until they are said; put aside when the host cannot say a sentence; never asked in server mode.

import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { memoryStorage, showEditorWith } from '../../../test/editor.tsx';
import { sampleMap } from '../../../test/maps.ts';
import { fakeSpeech } from '../../../test/speech.ts';
import type { SentenceAsked, SentenceSource, SoundPlayer } from './localVoices.ts';
import type { ReaderVoice } from './model/voice.ts';

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const key = (name: string) => {
  act(() => {
    fireEvent.keyDown(window, { key: name });
  });
};

const settle = () => act(async () => {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
});

/** The voice kept on by the browser, its question answered: the voice of the last session. */
const KEPT = { 'app.presenterVoice': '1', 'app.presenterVoiceAsked': '1', 'app.presenterSubtitles': '0' };

const PRODUCT: ReaderVoice = { name: 'Local voice of the product (fr)', lang: 'fr-FR', localService: true, host: true };

/** A host that says every sentence, and a player the test ends by hand. */
function fakeHost(answer: (asked: SentenceAsked) => Promise<ArrayBuffer> = () => Promise.resolve(new ArrayBuffer(8))) {
  const asked: SentenceAsked[] = [];
  const playing: { ended: (failed: boolean) => void; stopped: boolean }[] = [];
  const sentence: SentenceSource = (_mapId, one) => {
    asked.push(one);
    return answer(one);
  };
  const player: SoundPlayer = (_wav, ended) => {
    const sound = { ended, stopped: false };
    playing.push(sound);
    return {
      stop: () => {
        sound.stopped = true;
      },
    };
  };
  return { asked, playing, sentence, player };
}

const start = async () => {
  key('F5');
  key(' ');
  await settle();
};

describe('a local voice of the product (3.6, lot 12)', () => {
  it('reads by default before the voices of the browser: its sentence asked of the host at the speed shown, the clock held until it is said', async () => {
    const spoken = fakeSpeech({ online: false });
    const host = fakeHost();
    const { editor } = await showEditorWith({ desktop: true, localVoices: () => Promise.resolve([PRODUCT]), sentence: host.sentence, player: host.player, storage: memoryStorage(KEPT) }, sampleMap());
    await start();
    expect(spoken.length).toBe(0);
    expect(host.asked[0]).toMatchObject({ voice: PRODUCT.name, rate: 1 });
    expect(host.asked[0]?.text).not.toBe('');
    expect([host.playing.length, editor.presenter.getState().speaking]).toEqual([1, true]);
    act(() => {
      host.playing[0]?.ended(false);
    });
    expect(editor.presenter.getState().speaking).toBe(false);
  });

  it('is shown first in the settings, under the name of the product', async () => {
    fakeSpeech({ online: false });
    const host = fakeHost();
    await showEditorWith({ desktop: true, localVoices: () => Promise.resolve([PRODUCT]), sentence: host.sentence, player: host.player, storage: memoryStorage(KEPT) }, sampleMap());
    await start();
    act(() => {
      screen.getByTestId('presenter-voice-settings').click();
    });
    expect(within(screen.getByTestId('presenter-voice-choice')).getAllByRole('option').map((option) => option.textContent)).toEqual([`${i18next.t('app.name')} (sur le poste)`, 'Hortense (sur le poste)']);
  });

  it('reads a language the browser has no voice for', async () => {
    const spoken = fakeSpeech({ voices: [{ name: 'Zira', lang: 'en-US', localService: true }] });
    const host = fakeHost();
    await showEditorWith({ desktop: true, localVoices: () => Promise.resolve([PRODUCT]), sentence: host.sentence, player: host.player, storage: memoryStorage(KEPT) }, sampleMap());
    await start();
    expect([spoken.length, host.playing.length]).toEqual([0, 1]);
    expect(screen.queryByTestId('presenter-voice-none')).toBeNull();
  });

  it('is left aside for another language: the voice of the browser reads', async () => {
    const spoken = fakeSpeech({ online: false });
    const host = fakeHost();
    await showEditorWith({ desktop: true, localVoices: () => Promise.resolve([{ ...PRODUCT, name: 'Local voice of the product (ja)', lang: 'ja-JP' }]), sentence: host.sentence, player: host.player, storage: memoryStorage(KEPT) }, sampleMap());
    await start();
    expect([spoken.map(({ voice }) => voice), host.asked]).toEqual([['Hortense'], []]);
  });

});

describe('the speed of a local voice of the product (3.6, lot 12)', () => {
  it('follows the speed shown: the speed changed, the sentence is cut and asked of the host again at the new speed, and so is the next one', async () => {
    fakeSpeech({ online: false });
    const host = fakeHost();
    await showEditorWith({ desktop: true, localVoices: () => Promise.resolve([PRODUCT]), sentence: host.sentence, player: host.player, storage: memoryStorage(KEPT) }, sampleMap());
    await start();
    const first = host.asked[0]?.text;
    expect(host.asked.map((one) => one.rate)).toEqual([1, 1]);
    key('+');
    await settle();
    // The sentence being said at the old speed is cut, and said again at the new one: the same text, made anew by the host.
    expect(host.playing.map((sound) => sound.stopped)).toEqual([true, false]);
    expect(host.asked.slice(2).map((one) => [one.text === first, one.rate])).toEqual([[true, 1.1], [false, 1.1]]);
    key('-');
    key('-');
    key('-');
    await settle();
    expect(host.asked.at(-1)?.rate).toBe(0.75);
    key('+');
    key('+');
    key('+');
    key('+');
    await settle();
    expect(host.asked.at(-1)?.rate).toBe(1.25);
    expect(host.asked.every((one) => one.voice === PRODUCT.name)).toBe(true);
  });
});

describe('a local voice of the product that fails, waits or is cut (3.6, lot 12)', () => {
  it('is asked a refused sentence once more, then put aside for the session: the voice of the browser says that sentence', async () => {
    const spoken = fakeSpeech({ online: false });
    const host = fakeHost(() => Promise.reject(new Error('VOIX_INDISPONIBLE')));
    await showEditorWith({ desktop: true, localVoices: () => Promise.resolve([PRODUCT]), sentence: host.sentence, player: host.player, storage: memoryStorage(KEPT) }, sampleMap());
    await start();
    await settle();
    await settle();
    expect([host.playing.length, host.asked.length, spoken.map(({ voice }) => voice)]).toEqual([0, 2, ['Hortense']]);
  });

  it('is cut before the clock is freed when its sound hangs: the sentence is never heard over the next one', async () => {
    fakeSpeech({ online: false });
    const host = fakeHost();
    const { editor } = await showEditorWith({ desktop: true, localVoices: () => Promise.resolve([PRODUCT]), sentence: host.sentence, player: host.player, storage: memoryStorage(KEPT) }, sampleMap());
    vi.useFakeTimers();
    try {
      key('F5');
      key(' ');
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10);
      });
      expect([host.playing.length, host.playing[0]?.stopped, editor.presenter.getState().speaking]).toEqual([1, false, true]);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(60000);
      });
      expect(host.playing[0]?.stopped).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('holds the clock until the host has told its voices, so that the first sentence is said whole by the voice that reads', async () => {
    const spoken = fakeSpeech({ online: false });
    const host = fakeHost();
    let tell: (voices: readonly ReaderVoice[]) => void = () => undefined;
    const { editor } = await showEditorWith({ desktop: true, localVoices: () => new Promise((resolve) => { tell = resolve; }), sentence: host.sentence, player: host.player, storage: memoryStorage(KEPT) }, sampleMap());
    await start();
    expect([spoken.length, host.asked.length, editor.presenter.getState().speaking]).toEqual([0, 0, true]);
    await act(async () => {
      tell([PRODUCT]);
      await Promise.resolve();
    });
    await settle();
    expect([spoken.length, host.playing.length]).toEqual([0, 1]);
  });

  it('is cut when the voice is turned off, and tells nothing after', async () => {
    fakeSpeech({ online: false });
    const host = fakeHost();
    const { editor } = await showEditorWith({ desktop: true, localVoices: () => Promise.resolve([PRODUCT]), sentence: host.sentence, player: host.player, storage: memoryStorage(KEPT) }, sampleMap());
    await start();
    key('v');
    expect([host.playing[0]?.stopped, editor.presenter.getState().speaking]).toEqual([true, false]);
  });

  it('is never asked in server mode', async () => {
    const spoken = fakeSpeech({ online: false });
    const host = fakeHost();
    let listed = 0;
    await showEditorWith({ localVoices: () => { listed++; return Promise.resolve([PRODUCT]); }, sentence: host.sentence, player: host.player, storage: memoryStorage(KEPT) }, sampleMap());
    await start();
    expect([listed, host.asked, spoken.map(({ voice }) => voice)]).toEqual([0, [], ['Hortense']]);
  });
});

describe('a local voice of the product that fails where online voices are allowed (3.6, lot 12)', () => {
  /** The online voices allowed by the person in an older session, for a project that allows them. */
  const ONLINE = { ...KEPT, 'app.presenterOnlineVoices': '1' };
  const refusing = () => fakeHost(() => Promise.reject(new Error('VOIX_INDISPONIBLE')));
  const fail = async () => {
    await start();
    await settle();
    await settle();
  };

  it('is never replaced on its own by an online voice: only online voices left, the sentence is shown and not said, until the person picks one', async () => {
    const spoken = fakeSpeech({ voices: [{ name: 'Denise Online', lang: 'fr-FR', localService: false }] });
    const host = refusing();
    const { editor } = await showEditorWith({ desktop: true, localVoices: () => Promise.resolve([PRODUCT]), sentence: host.sentence, player: host.player, storage: memoryStorage({ ...ONLINE, 'app.presenterVoiceName': 'Denise Online' }) }, sampleMap());
    await fail();
    expect([host.asked.length, spoken.length, editor.presenter.getState().speaking]).toEqual([2, 0, false]);
    // The sentence is read on the screen, though the subtitles were kept hidden.
    expect(screen.queryByTestId('presenter-line')).not.toBeNull();
    // The online voice is still offered, none shown as chosen: the person picks it, and only then it reads.
    act(() => {
      screen.getByTestId('presenter-voice-settings').click();
    });
    const choice = screen.getByTestId<HTMLSelectElement>('presenter-voice-choice');
    expect([choice.value, within(choice).getAllByRole('option').map((option) => option.textContent)]).toEqual(['', ['Denise Online (en ligne)']]);
    fireEvent.change(choice, { target: { value: 'Denise Online' } });
    expect(spoken.map(({ voice, local }) => [voice, local])).toEqual([['Denise Online', false]]);
  });

  it('is replaced by a voice of the computer, before an online one the browser kept', async () => {
    const spoken = fakeSpeech();
    const host = refusing();
    await showEditorWith({ desktop: true, localVoices: () => Promise.resolve([PRODUCT]), sentence: host.sentence, player: host.player, storage: memoryStorage({ ...ONLINE, 'app.presenterVoiceName': 'Denise Online' }) }, sampleMap());
    await fail();
    expect(spoken.map(({ voice, local }) => [voice, local])).toEqual([['Hortense', true]]);
  });

  it('leaves the sentence shown and not said when the browser has no voice at all', async () => {
    const spoken = fakeSpeech({ voices: [] });
    const host = refusing();
    const { editor } = await showEditorWith({ desktop: true, localVoices: () => Promise.resolve([PRODUCT]), sentence: host.sentence, player: host.player, storage: memoryStorage(ONLINE) }, sampleMap());
    await fail();
    expect([host.asked.length, spoken.length, editor.presenter.getState().speaking]).toEqual([2, 0, false]);
    // A browser that tells no voice is known to have none a moment later: the sentence is then read on the screen.
    await waitFor(() => {
      expect(screen.queryByTestId('presenter-line')).not.toBeNull();
    }, { timeout: 4000 });
    expect(spoken.length).toBe(0);
  });
});

describe('a voice of the browser that says nothing (3.6, lot 12)', () => {
  it('is never replaced on its own by an online voice when it is the last of the computer: the sentence is shown and not said', async () => {
    const spoken = fakeSpeech({ voices: [{ name: 'Mute', lang: 'fr-FR', localService: true }, { name: 'Denise Online', lang: 'fr-FR', localService: false }] });
    await showEditorWith({ storage: memoryStorage({ ...KEPT, 'app.presenterOnlineVoices': '1' }) }, sampleMap());
    vi.useFakeTimers();
    try {
      key('F5');
      key(' ');
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10);
      });
      expect(spoken.map(({ voice }) => voice)).toEqual(['Mute']);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(7000);
      });
      expect(spoken.map(({ voice }) => voice)).toEqual(['Mute']);
      expect(screen.queryByTestId('presenter-line')).not.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });


  it('is cut and put aside for the session when it never begins: the next voice offered reads', async () => {
    const spoken = fakeSpeech({ voices: [{ name: 'Mute', lang: 'fr-FR', localService: true }, { name: 'Hortense', lang: 'fr-FR', localService: true }] });
    await showEditorWith({ storage: memoryStorage(KEPT) }, sampleMap());
    vi.useFakeTimers();
    try {
      key('F5');
      key(' ');
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10);
      });
      expect(spoken.map(({ voice }) => voice)).toEqual(['Mute']);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(7000);
      });
      expect(spoken.cancels()).toBeGreaterThan(0);
      expect(spoken.at(-1)?.voice).toBe('Hortense');
    } finally {
      vi.useRealTimers();
    }
  });
});
