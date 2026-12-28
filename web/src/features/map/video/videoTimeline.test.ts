// videoTimeline.test.ts
// Unit tests for the deterministic presentation video timeline (ADR 131): pain point sentence/word truncation, speed scaling, step and flow message toggles, 30-minute ceiling, camera interpolation, subtitle progression, redrawKey deduplication, and WebVTT escaping (`<`, `&`, `-->`, newlines, timestamps > 60 s).

import { i18next } from '../../../shared/i18n/i18n.ts';
import { flowOf, laneOf, mapOf, sampleMap, stepOf, streamOf } from '../../../test/maps.ts';
import { layoutMap } from '../model/mapLayout.ts';
import { estimateMeasure } from '../model/textSize.ts';
import { shownTexts } from '../state/shownTexts.ts';
import { scriptOf } from '../presenter/model/script.ts';
import {
  boundedMapForVideo,
  buildVideoTimeline,
  buildWebVtt,
  formatVideoDuration,
  frameStateAt,
  scriptContextOf,
  truncatePainText,
} from './videoTimeline.ts';
import { VIDEO_FPS, VIDEO_MAX_DURATION_MS, VIDEO_PAIN_CHAR_LIMIT } from './videoTypes.ts';

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

describe('pain point bounding for video script (P1-4)', () => {
  it('cuts at sentence punctuation when available, otherwise at word boundary, and caps length cleanly', () => {
    const sentenceText = 'Premiere phrase complete suffisamment longue pour depasser la moitie de la borne prevue. Suite tres longue sans ponctuation finale qui continue bien au-dela de deux cent quarante caracteres pour verifier la coupure propre sur le point precedent sans jamais couper au milieu d un mot.';
    const cutSentence = truncatePainText(sentenceText, 140);
    expect(cutSentence.endsWith('.…')).toBe(true);
    expect(Array.from(cutSentence).length).toBeLessThanOrEqual(140);

    const wordOnly = 'mot '.repeat(80).trim();
    const cutWord = truncatePainText(wordOnly, 100);
    expect(cutWord.endsWith('…')).toBe(true);
    expect(cutWord.includes('mot…')).toBe(true);
    expect(Array.from(cutWord).length).toBeLessThanOrEqual(100);

    const giant = `${'Saisie ressaisie manuellement dans trois outils successifs. '.repeat(35)}Fin.`;
    const base = sampleMap();
    const withPain = {
      ...base,
      steps: base.steps.map((step) => (step.id === 's2'
        ? { ...step, markers: { ...step.markers, pain_points: [{ pain_point_id: 'pp-s2', code: 'VIS-P01', description: giant }] } }
        : step)),
    };
    const bounded = boundedMapForVideo(withPain);
    const boundedDesc = bounded.steps.find((step) => step.id === 's2')?.markers.pain_points[0]?.description ?? '';
    expect(Array.from(boundedDesc).length).toBeLessThanOrEqual(VIDEO_PAIN_CHAR_LIMIT);
  });
});

describe('timeline speed, step/flow mute toggles, camera travel and 30-minute ceiling', () => {
  it('scales durations with speed, mutes step or flow lines independently, interpolates camera, and flags >30 min', async () => {
    const t = await shownTexts('fr');
    const map = sampleMap();
    const layout = layoutMap(map, 'fr', estimateMeasure);
    const normal = buildVideoTimeline({
      map, layout, language: 'fr', t,
      settings: { resolution: '1080p', speed: 1, stepMessages: true, flowMessages: true },
      comments: { s1: [{ text: 'Premiere phrase un peu longue.\nSeconde phrase distincte pour tester la suite.', language: 'fr', source: 'manual', version: 1 }] },
    });
    expect(normal.withinLimit).toBe(true);
    expect(normal.totalFrames).toBe(Math.ceil((normal.totalDurationMs / 1000) * VIDEO_FPS));

    const mutedSteps = buildVideoTimeline({
      map, layout, language: 'fr', t,
      settings: { resolution: '1080p', speed: 1, stepMessages: false, flowMessages: true },
    });
    expect(mutedSteps.scenes.filter((plan) => plan.scene.kind === 'step').every((plan) => plan.lines.length === 0)).toBe(true);

    const mutedFlows = buildVideoTimeline({
      map, layout, language: 'fr', t,
      settings: { resolution: '720p', speed: 1.25, stepMessages: true, flowMessages: false },
    });
    expect(mutedFlows.totalDurationMs).toBeLessThan(normal.totalDurationMs);
    expect(mutedFlows.scenes.filter((plan) => plan.scene.kind === 'passage').every((plan) => plan.lines.length === 0)).toBe(true);

    const movingPlan = normal.scenes.find((plan) => plan.travelDurationMs > 0 && (plan.fromView.x !== plan.toView.x || plan.fromView.zoom !== plan.toView.zoom));
    expect(movingPlan).toBeDefined();
    if (movingPlan !== undefined) {
      const startFrame = Math.ceil((movingPlan.startMs / 1000) * VIDEO_FPS);
      const midFrame = Math.floor(((movingPlan.startMs + movingPlan.travelDurationMs * 0.5) / 1000) * VIDEO_FPS);
      const endFrame = Math.min(normal.totalFrames - 1, Math.ceil(((movingPlan.startMs + movingPlan.travelDurationMs) / 1000) * VIDEO_FPS));
      expect(frameStateAt(normal, midFrame).view).not.toEqual(frameStateAt(normal, startFrame).view);
      expect(frameStateAt(normal, endFrame).view).toEqual(movingPlan.toView);
    }

    const hugeSteps = Array.from({ length: 420 }, (_, idx) =>
      stepOf(`s${String(idx)}`, 'l1', idx, {
        label: `Step ${String(idx)}`,
        markers: {
          documents: [],
          pain_points: [
            { pain_point_id: `pp-${String(idx)}-a`, code: `P-${String(idx)}-A`, description: 'Premier blocage long sur le poste de controle qui ralentit chaque dossier entrant.' },
            { pain_point_id: `pp-${String(idx)}-b`, code: `P-${String(idx)}-B`, description: 'Second blocage long avec double verification manuelle avant validation finale.' },
          ],
        },
      }));
    const hugeFlows = Array.from({ length: 419 }, (_, idx) => flowOf(`f${String(idx)}`, `s${String(idx)}`, `s${String(idx + 1)}`));
    const hugeMap = mapOf({ lanes: [laneOf('l1', 0)], steps: hugeSteps, flows: hugeFlows });
    const overLimit = buildVideoTimeline({
      map: hugeMap, layout: layoutMap(hugeMap, 'fr', estimateMeasure), language: 'fr', t,
      settings: { resolution: '1080p', speed: 0.75, stepMessages: true, flowMessages: true },
    });
    expect([overLimit.totalDurationMs > VIDEO_MAX_DURATION_MS, overLimit.withinLimit]).toEqual([true, false]);
  });
});

describe('WebVTT escaping, timestamps beyond 60 s, multi-line subtitles and redrawKey', () => {
  it('escapes `<` and `&`, strips newlines and `-->` in cues and NOTE, advances subtitles, and formats >60 s cues', async () => {
    const t = await shownTexts('fr');
    const steps = Array.from({ length: 28 }, (_, idx) =>
      stepOf(`s${String(idx)}`, 'l1', idx, { type: idx === 0 ? 'start' : idx === 27 ? 'end' : 'task', label: `Etape ${String(idx)}` }));
    const flows = Array.from({ length: 27 }, (_, idx) => flowOf(`f${String(idx)}`, `s${String(idx)}`, `s${String(idx + 1)}`));
    const base = mapOf({
      lanes: [laneOf('l1', 0)],
      steps,
      flows,
      value_stream: streamOf({
        steps: {
          s1: {
            step_id: 's1', throughput: 10, entry: null, entry_volume: null, inflows: [], opened_by: null, executions: 1,
            basis: 'per_case', work_minutes: 25, work_origin: 'sheet', lead_hours: 4, lead_origin: 'sheet',
            expected_lead_hours: 4, work_per_case_minutes: 25, charge_hours: 4, fte: 0.1, human: true, from_draft: false,
          },
        },
      }),
    });
    const timeline = buildVideoTimeline({
      map: base, layout: layoutMap(base, 'fr', estimateMeasure), language: 'fr', t,
      settings: { resolution: '1080p', speed: 1, stepMessages: true, flowMessages: true },
      comments: {
        s1: [
          { text: 'R&D < 5 et <Client>\nsuite --> cible', language: 'fr', source: 'manual', version: 1 },
          { text: 'Deuxieme phrase de la meme scene.', language: 'fr', source: 'manual', version: 1 },
        ],
      },
    });
    expect(timeline.totalDurationMs).toBeGreaterThan(62_000);

    const step1Plan = timeline.scenes.find((plan) => plan.lines.length === 2);
    expect(step1Plan).toBeDefined();
    if (step1Plan !== undefined) {
      const fFirst = frameStateAt(timeline, Math.ceil(((step1Plan.startMs + 50) / 1000) * VIDEO_FPS));
      const fSecond = frameStateAt(timeline, Math.floor(((step1Plan.endMs - 80) / 1000) * VIDEO_FPS));
      expect(fFirst.subtitle).not.toBe(fSecond.subtitle);
      expect(fFirst.redrawKey).not.toBe(fSecond.redrawKey);
    }

    const vtt = buildWebVtt(timeline, 'Classification --> Confidentiel\nLigne 2');
    expect(vtt.startsWith('WEBVTT\n\nNOTE Classification -> Confidentiel Ligne 2\n')).toBe(true);
    expect(vtt).toContain('R&amp;D &lt; 5 et &lt;Client>');
    expect(vtt).toContain('suite -> cible');
    expect(vtt).not.toContain('<Client>');
    const rawMultiline = { ...timeline, scenes: timeline.scenes.map((p, idx) => (idx === 0 ? { ...p, lines: ['Ligne A\nLigne B & <C> --> D'] } : p)) };
    expect(buildWebVtt(rawMultiline, 'Interne')).toContain('Ligne A Ligne B &amp; &lt;C> -> D');
    const cueLines = vtt.split('\n').filter((line) => line.includes('-->'));
    expect(cueLines.some((line) => line.includes('00:01:'))).toBe(true);
    for (const cue of cueLines) {
      const match = /^(\d{2}):(\d{2}):(\d{2})\.\d{3} --> (\d{2}):(\d{2}):(\d{2})\.\d{3}$/.exec(cue);
      expect(match).not.toBeNull();
      expect(Number(match?.[3] ?? 99)).toBeLessThan(60);
      expect(Number(match?.[6] ?? 99)).toBeLessThan(60);
    }
    const lastCue = cueLines.at(-1) ?? '';
    const lastPlan = timeline.scenes.at(-1);
    expect(lastPlan).toBeDefined();
    expect(lastCue.endsWith(`${formatVideoDuration(lastPlan?.endMs ?? 0).padStart(5, '0').slice(-2)}.`)).toBe(false);
    expect(formatVideoDuration(125_000)).toBe('2:05');
  });
});

describe('the context the story of a timeline is said in (lot 10)', () => {
  it('the script context of a timeline is the one its scenes were said with', async () => {
    const giant = `${'Saisie ressaisie manuellement dans trois outils successifs. '.repeat(10)}Fin.`;
    const said: Readonly<Record<string, string>> = { fr: 'Le dossier arrive.\nIl est enregistré.', ja: '申請が届きます。\n受付で登録します。', zh: '申请已经收到。\n前台进行登记。' };
    for (const [language, comment] of Object.entries(said)) {
      const t = await shownTexts(language);
      const base = sampleMap();
      const map = { ...base, steps: base.steps.map((step) => (step.id === 's2' ? { ...step, markers: { ...step.markers, pain_points: [{ pain_point_id: 'pp', code: 'VIS-P01', description: giant }] } } : step)) };
      const comments = { s1: [{ text: comment, language, source: 'manual' as const, version: 1 }] };
      const layout = layoutMap(map, language, estimateMeasure);
      const timeline = buildVideoTimeline({ map, layout, language, t, settings: { resolution: '1080p', speed: 1, stepMessages: true, flowMessages: true }, comments });
      const context = scriptContextOf(timeline, comments);
      expect(timeline.scenes.map((plan) => scriptOf(plan.scene, context).lines)).toEqual(timeline.scenes.map((plan) => plan.lines));
      // The bounded map, its tour, the names of its layout, its texts, its language and the comments read.
      expect([context.map, context.tour, context.t, context.language, context.comments]).toEqual([timeline.map, timeline.tour, timeline.t, language, comments]);
      expect(Array.from(context.map.steps.find((step) => step.id === 's2')?.markers.pain_points[0]?.description ?? '').length).toBeLessThanOrEqual(VIDEO_PAIN_CHAR_LIMIT);
      expect(layout.steps.map((figure) => context.names.step(figure.step.id)?.label)).toEqual(layout.steps.map((figure) => figure.label));
      expect(timeline.scenes.flatMap((plan) => plan.lines)).toContain(comment.split('\n')[0]);
    }
    // Without comments read, the context has none: the sentences of the steps.
    const t = await shownTexts('fr');
    const timeline = buildVideoTimeline({ map: sampleMap(), layout: layoutMap(sampleMap(), 'fr', estimateMeasure), language: 'fr', t, settings: { resolution: '1080p', speed: 1, stepMessages: true, flowMessages: true } });
    expect('comments' in scriptContextOf(timeline)).toBe(false);
  });
});

describe('the abridgement of a pain point in the subtitles', () => {
  it('stops at the end of a sentence, a full-width stop included', () => {
    const first = '最初の文は制限の半分を超える長さで、ここに書きます';
    const rest = 'その次の文は続きとして書かれ、さらに長く続くので、制限を大きく超えてしまいます';
    for (const stop of ['。', '！', '？', '．']) {
      expect(truncatePainText(`${first}${stop}${rest}`, 40)).toBe(`${first}${stop}…`);
    }
    expect(truncatePainText('申请已经收到，负责人检查内容，没有问题就发货。后面还有很长的一句话，会超过限制，所以要被截断，不会再保留任何内容了', 30)).toBe('申请已经收到，负责人检查内容，没有问题就发货。…');
    expect(truncatePainText('這句話很短。', 40)).toBe('這句話很短。');
  });

  it('keeps the rule of the other writings: a point inside a number is not a sentence end, nor one too early in the text', () => {
    const text = `Le coût passe de 3.5 à 4.2 millions pour la ligne ${'longue '.repeat(8)}et se termine.`;
    expect(truncatePainText(text, 60)).toBe('Le coût passe de 3.5 à 4.2 millions pour la ligne longue…');
    expect(truncatePainText('漢字。仮名仮名仮名仮名仮名仮名仮名仮名仮名仮名仮名仮名', 20)).toBe('漢字。仮名仮名仮名仮名仮名仮名仮名仮名…');
  });

  it('does not end a sentence on a point between two digits, whatever the width of the point', () => {
    const tail = 'であり、この説明は制限を大きく超えるので途中で切られて残りの文は出ない';
    const rule = '本日確認した歩留まりは';
    expect(truncatePainText(`${rule}3．5％${tail}`, 24)).toBe('本日確認した歩留まりは3．5％であり、この説明…');
    expect(truncatePainText(`${rule}３．５％${tail}`, 24)).toBe('本日確認した歩留まりは３．５％であり、この説明…');
    expect(truncatePainText(`${rule}3.5％${tail}`, 24)).toBe('本日確認した歩留まりは3.5％であり、この説明…');
    expect(truncatePainText('本日確認した歩留まりは3．5％であり、この説明は制限を大きく超えるので途中で切られて残りの文は出ない', 24)).not.toContain('3．…');
  });

  it('does not end a sentence on a point before a digit, whatever precedes it', () => {
    const tail = 'であり、この説明は制限を大きく超えるので途中で切られる';
    expect(truncatePainText(`提出日は令和５．９．25${tail}`, 14)).toBe('提出日は令和５．９．25で…');
    expect(truncatePainText(`所要は10．30分${tail}`, 10)).toBe('所要は10．30分…');
    expect(truncatePainText(`図面の版は昭.39.1.15${tail}`, 24)).toBe('図面の版は昭.39.1.15であり、この説明は…');
    expect(truncatePainText(`図面の版はVer.1.0${tail}`, 24)).toBe('図面の版はVer.1.0であり、この説明は制限…');
  });

  it('keeps the end of a sentence after a digit that follows a letter', () => {
    expect(truncatePainText('本日の歩留まりは3．次の文は制限を大きく超えるので途中で切られて残りの文は出ない', 16)).toBe('本日の歩留まりは3．…');
  });

  it('ends a sentence on a sign that is not a point, between two digits too', () => {
    expect(truncatePainText('対象はステップ1と2。3以降は別フローで説明するので制限を超える長い文が続く', 24)).toBe('対象はステップ1と2。…');
    expect(truncatePainText('本日の歩留まりは3。5であるが次の文は制限を大きく超えるので途中で切られる', 16)).toBe('本日の歩留まりは3。…');
    expect(truncatePainText('本日は3！5件の長い説明がここに書かれて制限を大きく超える', 8)).toBe('本日は3！…');
    expect(truncatePainText('本日は3？5件の長い説明がここに書かれて制限を大きく超える', 8)).toBe('本日は3？…');
  });

  it('does not end a sentence on the number of a list item', () => {
    const list = '手順を確認し、結果を記録して、次の担当者に渡すところまでをここに書く';
    expect(truncatePainText(`１．${list}`, 12)).toBe('１．手順を確認し、結果…');
    expect(truncatePainText(`１．${list}`, 4)).toBe('１．手…');
    expect(truncatePainText('主な問題点は次のとおり：１．手順を確認していない点が長く続く', 20)).toBe('主な問題点は次のとおり：１．手順を確認…');
    expect(truncatePainText('まず手順を確認します。２．結果を記録して次へ進みます長い説明の文', 20)).toBe('まず手順を確認します。…');
    expect(truncatePainText('これは最初の文です。A 3．Bという名前の長い項目の説明をここに書きます', 20)).toBe('これは最初の文です。…');
  });

  it('keeps for the Latin point the end before a space, after a number too', () => {
    expect(truncatePainText('Il en reste 3. Suite de la phrase qui est assez longue pour être coupée ici', 24)).toBe('Il en reste 3.…');
    expect(truncatePainText('Les pièces sont à vérifier avec 1. Étape une puis la suite de la phrase longue', 40)).toBe('Les pièces sont à vérifier avec 1.…');
  });
});
