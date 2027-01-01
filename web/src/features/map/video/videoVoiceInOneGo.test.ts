// videoVoiceInOneGo.test.ts
// A long sentence cut into several subtitles in a video with the voice (3.7): asked of the voice whole and placed once, at its first subtitle; each next subtitle shown when the voice reaches it, the pause after the last; read on its reading times when the voice gave no sound.

import { i18next } from '../../../shared/i18n/i18n.ts';
import { sampleMap } from '../../../test/maps.ts';
import { layoutMap } from '../model/mapLayout.ts';
import { estimateMeasure } from '../model/textSize.ts';
import { chunksOf, widthOf } from '../presenter/model/subtitles.ts';
import { lineMs } from '../presenter/model/timing.ts';
import { turnsOf } from '../presenter/sentenceChain.ts';
import { shownTexts } from '../state/shownTexts.ts';
import { placementsOf } from './videoSound.ts';
import type { SpokenSound } from './videoSpeech.ts';
import { buildVideoTimeline } from './videoTimeline.ts';
import { VIDEO_VOICE_PAUSE_MS } from './videoTypes.ts';
import { mainVoiceSpoke, sentencesToSay } from './videoVoice.ts';

const LONG = 'Une phrase assez longue pour rester plusieurs secondes devant la salle qui écoute le présentateur.';
const SHORT = 'Puis une phrase courte.';
const PIECES = chunksOf(LONG);
const COMMENTS = { s2: [{ text: `${LONG}\n${SHORT}`, language: 'fr', source: 'manual' as const, version: 1 }] };
const SAID_MS = 5000;

async function inputOf() {
  const t = await shownTexts('fr');
  const map = sampleMap();
  return { map, layout: layoutMap(map, 'fr', estimateMeasure), language: 'fr', t, comments: COMMENTS, settings: { resolution: '720p' as const, speed: 1, stepMessages: true, flowMessages: true } };
}

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

/** A second long sentence that starts as the first one does, its first subtitle the same; and a step whose only sentence is the second subtitle of the first. */
const TWIN = `${PIECES[0] ?? ''} autre fin de la phrase.`;

describe('two sentences of a video written alike (3.7, review M1)', () => {
  it('never share a sound: two long sentences with the same first subtitle are asked each whole, under its own key, and timed each on its own sound', async () => {
    expect(chunksOf(TWIN)[0]).toBe(PIECES[0]);
    const input = { ...(await inputOf()), comments: { s2: [{ text: `${LONG}\n${TWIN}`, language: 'fr', source: 'manual' as const, version: 1 }] } };
    const asked = sentencesToSay(buildVideoTimeline(input), { name: 'Voice' });
    expect(asked.filter((one) => one.text === LONG || one.text === TWIN).map((one) => [one.key, one.text])).toEqual([[LONG, LONG], [TWIN, TWIN]]);
    const voiced = buildVideoTimeline({ ...input, voiceMs: new Map([[LONG, 5000], [TWIN, 3000]]) });
    const ends = voiced.scenes.find((scene) => scene.lines.includes(PIECES[1] ?? ''))?.lineEndsMs ?? [];
    expect([ends[1], ends[3]]).toEqual([5000 + VIDEO_VOICE_PAUSE_MS, 5000 + 3000 + 2 * VIDEO_VOICE_PAUSE_MS]);
  });

  it('never lay a second sound over a sentence said in one go: its second subtitle bears none, even when a short sentence of the video is written as it is', async () => {
    const input = { ...(await inputOf()), comments: { s2: [{ text: `${LONG}\n${PIECES[1] ?? ''}`, language: 'fr', source: 'manual' as const, version: 1 }] } };
    const voiced = buildVideoTimeline({ ...input, voiceMs: new Map([[LONG, 5000], [PIECES[1] ?? '', 800]]) });
    const sound = (frames: number): SpokenSound => ({ frames } as SpokenSound);
    const sounds = new Map([[LONG, sound(10)], [PIECES[1] ?? '', sound(20)]]);
    expect(placementsOf(voiced, sounds).map((one) => one.sound.frames)).toEqual([10, 20]);
    expect(mainVoiceSpoke(voiced, new Map([[PIECES[1] ?? '', sound(20)]]))).toBe(true);
    expect(mainVoiceSpoke(voiced, new Map([[PIECES[0] ?? '', sound(20)]]))).toBe(false);
  });
});

describe('a long sentence in a video with the voice (3.7)', () => {
  it('is asked of the voice whole, under the key of the whole sentence; its next subtitle asks nothing, the sentence after is asked as before', async () => {
    expect(PIECES.length).toBe(2);
    const silent = buildVideoTimeline(await inputOf());
    const asked = sentencesToSay(silent, { name: 'Voice' });
    expect(asked.filter((one) => one.key === LONG).map((one) => one.text)).toEqual([LONG]);
    expect(asked.some((one) => one.key === PIECES[0] || one.key === PIECES[1] || one.text === PIECES[0] || one.text === PIECES[1])).toBe(false);
    expect(asked.filter((one) => one.key === SHORT).map((one) => one.text)).toEqual([SHORT]);
  });

  it('shows its next subtitle when the voice reaches it and the sentence after once it is said and the pause passed; its sound is placed once, at the start of its first subtitle', async () => {
    const input = await inputOf();
    const voiced = buildVideoTimeline({ ...input, voiceMs: new Map([[LONG, SAID_MS], [SHORT, 900]]) });
    const plan = voiced.scenes.find((scene) => scene.lines.includes(SHORT));
    expect(plan?.lines).toEqual([...PIECES, SHORT]);
    const [turn] = turnsOf(SAID_MS / 1000, PIECES.map(widthOf));
    const afterLong = SAID_MS + VIDEO_VOICE_PAUSE_MS;
    expect(plan?.lineEndsMs).toEqual([turn, afterLong, afterLong + Math.max(Math.round(lineMs(SHORT)), 900 + VIDEO_VOICE_PAUSE_MS)]);
    expect(turn).toBeLessThan(SAID_MS);
    const sound = (frames: number): SpokenSound => ({ frames } as SpokenSound);
    const placed = placementsOf(voiced, new Map([[LONG, sound(10)], [SHORT, sound(20)]]));
    const perMs = (placed[1]?.startFrame ?? 0) / ((plan?.startMs ?? 0) + afterLong);
    expect(placed.map((one) => [one.sound.frames, Math.round(one.startFrame / perMs)])).toEqual([[10, plan?.startMs], [20, (plan?.startMs ?? 0) + afterLong]]);
  });

  it('is read on the reading time of each subtitle when the voice gave it no sound', async () => {
    const input = await inputOf();
    const voiced = buildVideoTimeline({ ...input, voiceMs: new Map([[SHORT, 900]]) });
    const plan = voiced.scenes.find((scene) => scene.lines.includes(SHORT));
    const first = Math.round(lineMs(PIECES[0] ?? ''));
    expect(plan?.lineEndsMs?.slice(0, 2)).toEqual([first, first + Math.round(lineMs(PIECES[1] ?? ''))]);
  });
});
