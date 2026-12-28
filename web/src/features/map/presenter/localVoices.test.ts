// localVoices.test.ts
// The reading of the sentences of a presentation by a local voice of the product (3.6, lot 12): a sentence asked once and kept, the next one asked ahead, a sentence cut telling nothing, a failure told and asked again, everything cancelled when the reading is closed; the time left to the host to make a text, by the rule of the host.

import { describe, expect, it } from 'vitest';
import { ApiError } from '../../../api/errors.ts';
import { createSentenceReading, hostBoundOf, makingWithin, whileBusy, type SentenceAsked, type SoundPlayer } from './localVoices.ts';

const one = (text: string): SentenceAsked => ({ text, voice: 'Local voice of the product (ja)', rate: 1 });

const wait = async () => {
  for (let turn = 0; turn < 5; turn++) await Promise.resolve();
};

function fakes(fail: (text: string) => boolean = () => false) {
  const asked: string[] = [];
  const signals: AbortSignal[] = [];
  const played: { bytes: number; ended: (failed: boolean) => void; stopped: boolean }[] = [];
  const source = (_mapId: string, sentence: SentenceAsked, signal: AbortSignal) => {
    asked.push(sentence.text);
    signals.push(signal);
    return fail(sentence.text) ? Promise.reject(new Error('refused')) : Promise.resolve(new ArrayBuffer(sentence.text.length));
  };
  const player: SoundPlayer = (wav, ended) => {
    const sound = { bytes: wav.byteLength, ended, stopped: false };
    played.push(sound);
    return {
      stop: () => {
        sound.stopped = true;
      },
    };
  };
  return { asked, signals, played, reading: createSentenceReading('map', source, player) };
}

describe('the reading of sentences by a local voice of the product (3.6, lot 12)', () => {
  it('asks a sentence once: prepared ahead, then said, then said again', async () => {
    const { asked, played, reading } = fakes();
    reading.prepare(one('次へ'));
    const ends: boolean[] = [];
    reading.say(one('次へ'), (failed) => ends.push(failed));
    await wait();
    played[0]?.ended(false);
    reading.say(one('次へ'), (failed) => ends.push(failed));
    await wait();
    expect([asked, played.map((sound) => sound.bytes), ends]).toEqual([['次へ'], [2, 2], [false]]);
  });

  it('tells nothing of a sentence that was cut, before its sound or during it', async () => {
    const { played, reading } = fakes();
    const ends: boolean[] = [];
    reading.say(one('一'), (failed) => ends.push(failed))();
    await wait();
    const cut = reading.say(one('二'), (failed) => ends.push(failed));
    await wait();
    cut();
    played[0]?.ended(false);
    expect([played.length, played[0]?.stopped, ends]).toEqual([1, true, []]);
  });

  it('tells a sentence the host could not say, and asks it again the next time', async () => {
    const { asked, reading } = fakes((text) => text === '三');
    const ends: boolean[] = [];
    reading.prepare(one('三'));
    await wait();
    reading.say(one('三'), (failed) => ends.push(failed));
    await wait();
    expect([asked, ends]).toEqual([['三', '三'], [true]]);
  });

});

describe('the sentences asked of the host by a local voice of the product (3.6, lot 12)', () => {
  it('gives up what the host still makes for another sentence when a sentence is said, and a sentence cut before its sound', async () => {
    const asked: string[] = [];
    const signals = new Map<string, AbortSignal>();
    const reading = createSentenceReading('map', (_mapId, sentence, signal) => {
      asked.push(sentence.text);
      signals.set(sentence.text, signal);
      return new Promise<ArrayBuffer>(() => undefined);
    }, () => ({ stop: () => undefined }));
    reading.prepare(one('五'));
    const cut = reading.say(one('六'), () => undefined);
    await wait();
    expect([signals.get('五')?.aborted, signals.get('六')?.aborted]).toEqual([true, false]);
    cut();
    expect(signals.get('六')?.aborted).toBe(true);
    reading.say(one('六'), () => undefined);
    expect(asked).toEqual(['五', '六', '六']);
  });

  it('asks the sentence that follows once the sentence said is obtained, and asks again a sentence asked ahead that the host then refused', async () => {
    const asked: string[] = [];
    let refuse = true;
    const reading = createSentenceReading('map', (_mapId, sentence) => {
      asked.push(sentence.text);
      if (sentence.text === '八' && refuse) {
        refuse = false;
        return Promise.reject(new Error('bound passed'));
      }
      return Promise.resolve(new ArrayBuffer(4));
    }, (_wav, ended) => {
      ended(false);
      return { stop: () => undefined };
    });
    const ends: boolean[] = [];
    reading.say(one('七'), (failed) => ends.push(failed), one('八'));
    expect(asked).toEqual(['七']);
    await wait();
    expect(asked).toEqual(['七', '八']);
    reading.prepare(one('八'));
    reading.say(one('八'), (failed) => ends.push(failed));
    await wait();
    await wait();
    expect([asked, ends]).toEqual([['七', '八', '八'], [false, false]]);
  });

  it('cancels what it asked when it is closed', () => {
    const { signals, reading } = fakes();
    reading.prepare(one('四'));
    reading.close();
    expect(signals.map((signal) => signal.aborted)).toEqual([true]);
  });
});

describe('a host busy with another reading (3.6, lot 12)', () => {
  const busy = () => new ApiError(429, 'VOIX_INDISPONIBLE', 'busy', { reason: 'busy' });

  it('is asked again until it answers: a wait is no failure of the voice', async () => {
    let asked = 0;
    const wav = await whileBusy(() => {
      asked += 1;
      return asked < 3 ? Promise.reject(busy()) : Promise.resolve(new ArrayBuffer(4));
    }, new AbortController().signal);
    expect([asked, wav.byteLength]).toEqual([3, 4]);
  });

  it('is not asked again once the demand is given up, nor when the voice itself fails', async () => {
    const control = new AbortController();
    let asked = 0;
    const given = whileBusy(() => {
      asked += 1;
      control.abort();
      return Promise.reject(busy());
    }, control.signal);
    await expect(given).rejects.toBeInstanceOf(ApiError);
    const failed = whileBusy(() => Promise.reject(new ApiError(503, 'VOIX_INDISPONIBLE', 'failed')), new AbortController().signal);
    await expect(failed).rejects.toMatchObject({ status: 503 });
    expect(asked).toBe(1);
  });
});

describe('the time left to the host to make a text (3.6, lot 12)', () => {
  it('is the bound of the host: 30 seconds for the shortest, 45 milliseconds more a character, never beyond 120 seconds', () => {
    expect([0, 1, 100, 800, 2000, 100000].map((length) => hostBoundOf('あ'.repeat(length)))).toEqual([30000, 30045, 34500, 66000, 120000, 120000]);
  });

  it('is waited by the page for the time of the gate of the host more, so that the host answers first', () => {
    expect([0, 100, 2000].map((length) => makingWithin('a'.repeat(length)))).toEqual([40000, 44500, 130000]);
  });
});
