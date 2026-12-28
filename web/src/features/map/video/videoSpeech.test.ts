// videoSpeech.test.ts
// The voice of the video asked of the host by the client of the contract: the route, the body, the guards, the bytes, the refusal and the cancellation; the page waits for a sentence as long as the host computes it, the bound being the host's alone.

import { Blob as NodeBlob } from 'node:buffer';

import { ANTI_CSRF_HEADER } from '../../../api/request.ts';
import { isApiError } from '../../../api/errors.ts';
import { callsTo, fakeApi } from '../../../test/fakeApi.ts';
import { makingWithin } from '../presenter/localVoices.ts';
import { createSpeechCache, hostSpeech, obtainSounds, type SpeechSource } from './videoSpeech.ts';

const ROUTE = '/api/maps/map-7/speech';
const request = { text: 'Bonjour le monde', voice: 'Hortense', rate: 1.5 };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('hostSpeech', () => {
  it('asks the voice of a sentence by the client of the contract: POST on the route of the map, the sentence, the voice and the speed in its JSON body, the anti-CSRF header, and gives the bytes of the WAV', async () => {
    // The body of a Response is read as a Blob of Node; the window of the tests has its own, so the two are made one.
    vi.stubGlobal('Blob', NodeBlob);
    const wav = new Uint8Array([82, 73, 70, 70, 1, 2, 3, 4]);
    const sent = fakeApi({ [`POST ${ROUTE}`]: { blob: new Blob([wav], { type: 'audio/wav' }) } });

    const bytes = await hostSpeech('map-7', request, new AbortController().signal);

    const calls = callsTo(sent, 'POST', ROUTE);
    expect(calls).toHaveLength(1);
    expect(sent).toHaveLength(1);
    expect(calls[0]?.body).toEqual({ text: 'Bonjour le monde', voice: 'Hortense', rate: 1.5 });
    expect(calls[0]?.headers.get('Content-Type')).toContain('application/json');
    expect(calls[0]?.headers.get(ANTI_CSRF_HEADER[0])).toBe(ANTI_CSRF_HEADER[1]);
    expect(new Uint8Array(bytes)).toEqual(wav);
  });

  it('a refusal of the host is thrown with its code', async () => {
    fakeApi({ [`POST ${ROUTE}`]: { refused: 409, code: 'VOIX_INDISPONIBLE', message: 'No such voice.' } });

    const failure = await hostSpeech('map-7', request, new AbortController().signal).catch((error: unknown) => error);

    expect(isApiError(failure)).toBe(true);
    expect(failure).toMatchObject({ status: 409, code: 'VOIX_INDISPONIBLE' });
  });

  it('a cancellation stops the call', async () => {
    let received: AbortSignal | null | undefined;
    vi.stubGlobal('fetch', vi.fn((_url: string, init: RequestInit) => {
      received = init.signal;
      return new Promise<Response>((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => { reject(new DOMException('Aborted.', 'AbortError')); });
      });
    }));
    const controller = new AbortController();

    const call = hostSpeech('map-7', request, controller.signal);
    controller.abort();
    const failure = await call.catch((error: unknown) => error);

    expect(received).toBeInstanceOf(AbortSignal);
    expect(failure).toBeInstanceOf(DOMException);
    expect(failure).toMatchObject({ name: 'AbortError' });
  });
});

describe('obtainSounds', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('waits for a sentence of the video as long as the host computes it, with no clock of its own: a long Japanese sentence of VOICEVOX Nemo, answered past the clock of the presentation, is obtained', async () => {
    vi.useFakeTimers();
    const line = 'あ'.repeat(400);
    const answerMs = 185_000;
    expect(answerMs).toBeGreaterThan(makingWithin(line));
    const speech: SpeechSource = () => new Promise((resolve) => {
      setTimeout(() => {
        resolve(new ArrayBuffer(8));
      }, answerMs - 1);
    });
    const obtained = obtainSounds({
      mapId: 'map-7', speed: 1, sentences: [{ key: line, text: line, voice: 'VOICEVOX Nemo (女声1)' }], speech,
      decode: () => Promise.resolve(new Float32Array(24_000)), cache: createSpeechCache(), signal: new AbortController().signal,
    });

    await vi.advanceTimersByTimeAsync(answerMs);
    const sounds = await obtained;

    expect(sounds?.get(line)?.frames).toBe(24_000);
  });
});
