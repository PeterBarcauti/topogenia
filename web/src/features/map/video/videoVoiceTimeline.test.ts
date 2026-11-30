// videoVoiceTimeline.test.ts
// The scenes of a video with the voice (lot 13, V3): each sentence shown the time it is said plus a short pause, at least its reading time; the scenes, the burned-in subtitles and the WebVTT file on the same times; a silent video as before.

import { i18next } from '../../../shared/i18n/i18n.ts';
import { sampleMap } from '../../../test/maps.ts';
import { layoutMap } from '../model/mapLayout.ts';
import { estimateMeasure } from '../model/textSize.ts';
import { lineMs } from '../presenter/model/timing.ts';
import { shownTexts } from '../state/shownTexts.ts';
import { buildVideoTimeline, buildWebVtt, frameStateAt, type VideoScenePlan } from './videoTimeline.ts';
import { VIDEO_FPS, VIDEO_VOICE_PAUSE_MS } from './videoTypes.ts';

const COMMENTS = {
  s2: [{ text: 'Premiere phrase dite.\nSeconde phrase un peu plus longue, dite lentement par la voix.', language: 'fr', source: 'manual' as const, version: 1 }],
};

/** The same presentation silent and with a voice that says the first sentence of a scene fast, and the others slower than they are read. */
async function timelines(speed: number) {
  const t = await shownTexts('fr');
  const map = sampleMap();
  const input = {
    map, layout: layoutMap(map, 'fr', estimateMeasure), language: 'fr', t, comments: COMMENTS,
    settings: { resolution: '720p' as const, speed, stepMessages: true, flowMessages: true },
  };
  const silent = buildVideoTimeline(input);
  const said = new Map(silent.scenes.flatMap((plan) => plan.lines.map((line, index) => [line, index === 0 ? 400 : Math.round((lineMs(line) / speed) * 1.6) + 250] as const)));
  return { silent, voiced: buildVideoTimeline({ ...input, voiceMs: said }), said };
}

const endsOf = (plan: VideoScenePlan): readonly number[] => plan.lineEndsMs ?? [];

/** The cues of a WebVTT file, each as its start and its end in milliseconds. */
function cuesOf(vtt: string): [number, number][] {
  const ms = (stamp: string) => {
    const [hours = 0, minutes = 0, seconds = 0] = stamp.split(':').map(Number);
    return Math.round(((hours * 60 + minutes) * 60 + seconds) * 1000);
  };
  return vtt.split('\n').filter((line) => line.includes(' --> ')).map((line) => {
    const [start = '', end = ''] = line.split(' --> ');
    return [ms(start), ms(end)];
  });
}

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

describe('the scenes follow the voice (lot 13, V3)', () => {
  it.each([1, 1.25])('gives each sentence at least the time it is said plus the pause, and its reading time, at the speed %s', async (speed) => {
    const { silent, voiced, said } = await timelines(speed);
    const spoken = voiced.scenes.filter((plan) => plan.lines.length > 0);
    expect(spoken.length).toBeGreaterThan(3);
    expect(spoken.some((plan) => plan.lines.length === 2)).toBe(true);
    for (const plan of spoken) {
      const ends = endsOf(plan);
      expect(ends).toHaveLength(plan.lines.length);
      plan.lines.forEach((line, index) => {
        const span = (ends[index] ?? 0) - (index === 0 ? 0 : (ends[index - 1] ?? 0));
        expect(span).toBeGreaterThanOrEqual((said.get(line) ?? Number.NaN) + VIDEO_VOICE_PAUSE_MS);
        expect(span).toBeGreaterThanOrEqual(Math.round(lineMs(line) / speed));
      });
      expect(plan.realDurationMs).toBeGreaterThanOrEqual(ends.at(-1) ?? 0);
      expect(plan.realDurationMs).toBeGreaterThanOrEqual(silent.scenes[plan.index]?.realDurationMs ?? Number.NaN);
    }
    voiced.scenes.forEach((plan, index) => {
      expect(plan.startMs).toBe(index === 0 ? 0 : voiced.scenes[index - 1]?.endMs);
      expect(plan.endMs - plan.startMs).toBe(plan.realDurationMs);
    });
    expect(voiced.totalDurationMs).toBeGreaterThan(silent.totalDurationMs);
    expect(voiced.totalFrames).toBe(Math.ceil((voiced.totalDurationMs / 1000) * VIDEO_FPS));
  });

  it('times the cues of the WebVTT file and the burned-in subtitles on the sentences said', async () => {
    const { voiced } = await timelines(1);
    const expected = voiced.scenes.flatMap((plan) => plan.lines.map((_, index): [number, number] => [
      plan.startMs + (index === 0 ? 0 : (endsOf(plan)[index - 1] ?? 0)),
      index === plan.lines.length - 1 ? plan.endMs : plan.startMs + (endsOf(plan)[index] ?? 0),
    ]));
    expect(cuesOf(buildWebVtt(voiced, 'Interne'))).toEqual(expected);

    const twice = voiced.scenes.find((plan) => plan.lines.length === 2);
    const firstEnd = (twice?.startMs ?? 0) + (twice === undefined ? 0 : (endsOf(twice)[0] ?? 0));
    const frameMs = 1000 / VIDEO_FPS;
    expect(frameStateAt(voiced, Math.floor((firstEnd - 1) / frameMs)).subtitle).toBe(twice?.lines[0]);
    expect(frameStateAt(voiced, Math.ceil(firstEnd / frameMs)).subtitle).toBe(twice?.lines[1]);
  });

  it('keeps a silent video as it was: no time of a voice in its scenes', async () => {
    const { silent } = await timelines(1);
    expect(silent.scenes.some((plan) => 'lineEndsMs' in plan)).toBe(false);
  });
});
