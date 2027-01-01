// scriptLanguage.test.ts
// The language each sentence of a presentation is really written in (3.6, lot 13, task 13.29): a map entered in French and shown in Japanese, half translated; what is written stays in the words of the language shown, as before the task, whatever is said; a text left in French is never given to the Japanese voice, it is said in French by the French one when there is one, else shown in silence; the notes of a workshop are never part of what is said.

import i18next from 'i18next';
import { beforeAll, describe, expect, expectTypeOf, it } from 'vitest';
import type { Schema } from '../../../../api/client.ts';
import { loadLanguage } from '../../../../shared/i18n/i18n.ts';
import { flowOf, laneOf, mapOf, stepOf, streamOf } from '../../../../test/maps.ts';
import { spokenLanguageOf } from './documentVoice.ts';
import { commentsLeftOut, speechForecast, untranslatedSteps } from './forecast.ts';
import {
  otherLanguagesOf, scenesOf, sceneSentences, scriptOf, segmentsOf, sentenceOf, type CommentLine, type Names, type Script, type ScriptContext, type ScriptSegment, type SegmentSource,
} from './script.ts';
import { chunksOf } from './subtitles.ts';
import { tourOf } from './tour.ts';
import { readerIn, readersBy, type ReadersKnown, type VoiceOption } from './voice.ts';

type MapView = Schema<'MapView'>;

const PAIN = 'Double saisie';
const NOTES = ['Note atelier alpha', 'Note atelier beta', 'Note atelier gamma'];
const JA_CHECK = 'ここで依頼を確認します。';
const JA_ENTER = '担当者がデータを入力します。';
const FR_FILE = 'Ici on classe le dossier.';

/**
 * A map entered in French, shown in Japanese: two steps whose comment of presentation is translated, one step left in
 * French (its comment has no Japanese line, its pain point is never translated), a handoff between a lane translated and
 * a lane left in French, and three notes of a workshop the view of the map does not carry yet.
 */
function halfTranslated(notes: readonly string[] = NOTES): MapView {
  const map = mapOf({
    lanes: [laneOf('l1', 0, { name: 'Commercial', translations: { ja: '営業' } }), laneOf('l2', 1, { name: 'Comptabilité' })],
    steps: [
      stepOf('s1', 'l1', 0, { type: 'start', label: 'Demande reçue', translations: { ja: '依頼受付' } }),
      stepOf('s2', 'l1', 1, { label: 'Vérifier', translations: { ja: '確認する' } }),
      stepOf('s3', 'l1', 2, { label: 'Saisir', translations: { ja: '入力する' } }),
      stepOf('s4', 'l2', 3, {
        label: 'Classer',
        markers: { documents: [], pain_points: [{ pain_point_id: 'p1', code: 'VIS-I01', description: PAIN }], pain_point_languages: { p1: 'fr' } },
      }),
      stepOf('s5', 'l2', 4, { type: 'end', label: 'Fin', translations: { ja: '終了' } }),
    ],
    flows: [flowOf('f1', 's1', 's2'), flowOf('f2', 's2', 's3'), flowOf('f3', 's3', 's4'), flowOf('f4', 's4', 's5')],
    value_stream: streamOf({ handoffs: { flows: ['f3'], detailed_steps: {}, count: 1, per_case: null } }),
    languages: { origin: 'fr', total: 7, written: { fr: 7, ja: 5 } },
  });
  return Object.assign(map, { notes: notes.map((text, index) => ({ id: `n${String(index)}`, text, kind: 'workshop', step_id: 's2' })) });
}

const line = (text: string, language: string): CommentLine => ({ text, language, source: 'manual', version: 1 });

const COMMENTS: Readonly<Record<string, readonly CommentLine[]>> = {
  s2: [line('Ici on vérifie la demande.', 'fr'), line(JA_CHECK, 'ja')],
  s3: [line('Ici on saisit les données.', 'fr'), line(JA_ENTER, 'ja')],
  s4: [line(FR_FILE, 'fr')],
};

/** The names of the map as its layout writes them in the language shown: the translation, else the text entered. */
function namesIn(map: MapView, language: string): Names {
  return {
    step: (id) => {
      const step = map.steps.find((candidate) => candidate.id === id);
      return step === undefined ? null : { label: step.translations[language] ?? step.label, laneId: step.lane_id, code: step.code };
    },
    lane: (id) => {
      const index = map.lanes.findIndex((lane) => lane.id === id);
      const lane = map.lanes[index];
      return lane === undefined ? null : { name: lane.translations[language] ?? lane.name, tint: index + 1 };
    },
    flow: (id) => {
      const flow = map.flows.find((candidate) => candidate.id === id);
      return flow === undefined ? null : { text: flow.translations[language] ?? flow.label ?? '', documents: flow.documents };
    },
  };
}

function contextIn(map: MapView, language: string, read: readonly string[] = ['fr']): ScriptContext {
  return {
    map, tour: tourOf(map, null), names: namesIn(map, language), t: i18next.getFixedT(language), language, comments: COMMENTS,
    texts: (other) => (read.includes(other) ? i18next.getFixedT(other) : undefined),
  };
}

const scriptsOf = (context: ScriptContext): Script[] => scenesOf(context.tour).map((scene) => scriptOf(scene, context));
const segmentsIn = (context: ScriptContext): ScriptSegment[] => scriptsOf(context).flatMap((script) => script.segments);

const HARUKA: VoiceOption = { name: 'Haruka', lang: 'ja-JP', localService: true };
const HORTENSE: VoiceOption = { name: 'Hortense', lang: 'fr-FR', localService: true };
const knownOf = (...whole: VoiceOption[]): ReadersKnown<VoiceOption> => ({ whole, aside: [], online: false, picked: {}, project: [], kept: null });

beforeAll(async () => {
  await loadLanguage('ja');
});

/** The pain point left in French as the French voice says it, and as the subtitle writes it: in the words of the language shown. */
const french = () => i18next.getFixedT('fr')('presenter.say.pain', { text: PAIN });
const written = () => i18next.getFixedT('ja')('presenter.say.pain', { text: PAIN });

describe('a French map shown in Japanese, half translated (task 13.29)', () => {

  it('gives each subtitle the language it is really written in: Japanese for the two steps translated, French for the step left in French', () => {
    const segments = segmentsIn(contextIn(halfTranslated(), 'ja'));
    const of = (text: string) => segments.filter((segment) => segment.text === text).map((segment) => [segment.actualLanguage, segment.source]);
    expect([of(JA_CHECK), of(JA_ENTER)]).toEqual([[['ja', 'comment']], [['ja', 'comment']]]);
    // The step left in French: its French comment is not said in place of a Japanese one (ADR 099); its pain point is written in the
    // words of the language shown, as ever, and said in French, whole.
    expect(of(written())).toEqual([['fr', 'sentence']]);
    expect(segments.find((segment) => segment.text === written())?.spoken).toBe(french());
    expect(segments.some((segment) => segment.text.includes(FR_FILE))).toBe(false);
    // No subtitle that holds the French text is told Japanese, and none is written in the French wording.
    expect(segments.filter((segment) => segment.text.includes(PAIN)).map((segment) => segment.actualLanguage)).toEqual(['fr']);
    expect(segments.filter((segment) => segment.text === french())).toEqual([]);
  });

  it('writes the same subtitles and the same sentences of slides whether the texts of the other language are read or not: what is said never changes what is written', () => {
    const map = halfTranslated();
    const read = contextIn(map, 'ja');
    const bare: ScriptContext = { map, tour: read.tour, names: read.names, t: read.t, language: read.language, comments: COMMENTS };
    for (const other of [contextIn(map, 'ja', []), bare]) {
      expect(scriptsOf(read).map((script) => script.lines)).toEqual(scriptsOf(other).map((script) => script.lines));
      expect(scenesOf(read.tour).map((scene) => sceneSentences(scene, read))).toEqual(scenesOf(other.tour).map((scene) => sceneSentences(scene, other)));
    }
  });

  it('calls the Japanese voice for the two Japanese steps and never for the step left in French, which the French voice reads', () => {
    const segments = segmentsIn(contextIn(halfTranslated(), 'ja'));
    const known = knownOf(HARUKA, HORTENSE);
    const voiceOf = (text: string) => readerIn(known, segments.find((segment) => segment.text === text)?.actualLanguage ?? null)?.name;
    expect([voiceOf(JA_CHECK), voiceOf(JA_ENTER), voiceOf(written())]).toEqual(['Haruka', 'Haruka', 'Hortense']);
    const byHaruka = segments.filter((segment) => readerIn(known, segment.actualLanguage)?.name === 'Haruka');
    expect(byHaruka.length).toBeGreaterThan(4);
    expect(byHaruka.filter((segment) => segment.text.includes(PAIN) || segment.actualLanguage !== 'ja')).toEqual([]);
  });

  it('leaves the French sentence unsaid when the computer has no French voice: never the Japanese one in its place', () => {
    const segments = segmentsIn(contextIn(halfTranslated(), 'ja'));
    const known = knownOf(HARUKA);
    const left = segments.filter((segment) => segment.text.includes(PAIN));
    expect(left.map((segment) => readerIn(known, segment.actualLanguage))).toEqual([null]);
    // A French voice online is not taken while the online voices are not offered: the text would leave the computer.
    const online = { ...knownOf(HARUKA, { name: 'Denise Online', lang: 'fr-FR', localService: false }) };
    expect(readerIn(online, 'fr')).toBeNull();
    expect(readerIn({ ...online, online: true }, 'fr')?.name).toBe('Denise Online');
  });

  it('keeps the words of the language shown and tells no language when the texts of the other language are not read: no voice reads the mix', () => {
    const segments = segmentsIn(contextIn(halfTranslated(), 'ja', []));
    const mixed = segments.filter((segment) => segment.text.includes(PAIN));
    expect(mixed.map((segment) => segment.actualLanguage)).toEqual([null]);
    expect([mixed[0]?.text, mixed[0]?.spoken]).toEqual([written(), written()]);
    expect(readerIn(knownOf(HARUKA, HORTENSE), null)).toBeNull();
  });

  it('tells no language for a handoff between a lane translated and a lane left in French, and French for one between two lanes left in French', () => {
    const map = halfTranslated();
    const relay = segmentsIn(contextIn(map, 'ja')).filter((segment) => segment.text.includes('Comptabilité'));
    expect(relay.map((segment) => [segment.actualLanguage, segment.text.includes('営業')])).toEqual([[null, true]]);
    const bare = { ...map, lanes: map.lanes.map((lane) => ({ ...lane, translations: {} })) };
    const whole = segmentsIn(contextIn(bare, 'ja')).filter((segment) => segment.text.includes('Comptabilité'));
    // Written in the words of the language shown around the two names left in French, said in French with its arrow as a word.
    expect(whole.map((segment) => [segment.actualLanguage, segment.text, segment.spoken])).toEqual([
      ['fr', i18next.getFixedT('ja')('presenter.say.relay', { from: 'Commercial', to: 'Comptabilité' }), 'Relais : Commercial vers Comptabilité.'],
    ]);
  });
});

describe('the seams of the language of a sentence (task 13.29, review m1, m3, m4)', () => {
  it('takes the name of a lane the map does not hold as written in the language of the map, never in the language shown (review, m3)', () => {
    const map = halfTranslated();
    const context = contextIn(map, 'ja');
    const ghost: ScriptContext = { ...context, map: { ...map, lanes: [] } };
    const relay = segmentsIn(ghost).filter((segment) => segment.text.includes('Comptabilité'));
    expect(relay.map((segment) => segment.actualLanguage)).toEqual(['fr']);
  });

  it('finds the comment of the language shown whatever the case of its code (review, m4)', () => {
    const map = halfTranslated();
    const upper: ScriptContext = { ...contextIn(map, 'ja'), comments: { s2: [line(JA_CHECK, 'JA')] } };
    expect(segmentsIn(upper).filter((segment) => segment.text === JA_CHECK).map((segment) => segment.source)).toEqual(['comment']);
    expect(commentsLeftOut(upper.tour, upper.comments, 'ja', { stepMessages: true, flowMessages: true })).toBe(0);
  });

  it('tells no language for the sentences of the product while their texts are not those of the language shown: no voice of that language reads them (review, m1)', () => {
    const stray: ScriptContext = { ...contextIn(halfTranslated(), 'ja'), shownTexts: false };
    const segments = segmentsIn(stray);
    // The comments, written by their author in the language shown, keep it; the pain point keeps the voice of its own language.
    expect(segments.filter((segment) => segment.actualLanguage === 'ja').map((segment) => segment.source)).toEqual(['comment', 'comment']);
    expect(segments.filter((segment) => segment.source === 'sentence' && segment.actualLanguage !== null).map((segment) => segment.text)).toEqual([written()]);
  });

  it('shares out a long sentence worded in another language among its subtitles: every word said once, in order, the subtitles as written', () => {
    const long = Array.from({ length: 30 }, (_, index) => `mot${String(index)}`).join(' ');
    const sentence = sentenceOf(contextIn(halfTranslated(), 'ja'), ['fr'], (wording) => wording.t('presenter.say.pain', { text: long }));
    const segments = segmentsOf(sentence);
    expect(segments.length).toBeGreaterThan(1);
    const asWritten = segmentsOf({ text: sentence.text, actualLanguage: 'ja', source: 'sentence', t: sentence.t });
    expect(segments.map((segment) => segment.text)).toEqual(asWritten.map((segment) => segment.text));
    expect(segments.map((segment) => segment.spoken).filter((part) => part !== '').join(' ')).toBe(i18next.getFixedT('fr')('presenter.say.pain', { text: long }));
    expect(segments.every((segment) => segment.actualLanguage === 'fr')).toBe(true);
  });

  it('joins the pieces said under one subtitle as their sentence writes them: no space put into a sentence of a writing without spaces', () => {
    const shown = Array.from({ length: 30 }, (_, index) => `mot${String(index)}`).join(' ');
    const said = Array.from({ length: 24 }, () => '注文書を確認して担当者に渡します。').join('');
    const segments = segmentsOf({ text: shown, spoken: said, actualLanguage: 'ja', source: 'sentence', t: i18next.getFixedT('fr') });
    expect(segments.length).toBeGreaterThan(1);
    expect(chunksOf(said).length).toBeGreaterThan(segments.length);
    expect(segments.map((segment) => segment.spoken).join('')).toBe(said);
    expect(segments.some((segment) => segment.spoken.includes(' '))).toBe(false);
  });

  it('says in French, by its own rules, the map shown in the language it was entered in: nothing changes there', () => {
    const segments = segmentsIn(contextIn(halfTranslated(), 'fr'));
    expect(new Set(segments.map((segment) => segment.actualLanguage))).toEqual(new Set(['fr']));
    expect(segments.some((segment) => segment.text === FR_FILE)).toBe(true);
  });

  it('keeps one subtitle a line, in the same order, and the sentences of the slides the same texts', () => {
    const context = contextIn(halfTranslated(), 'ja');
    for (const [index, script] of scriptsOf(context).entries()) {
      expect(script.segments.map((segment) => segment.text)).toEqual(script.lines);
      const scene = scenesOf(context.tour)[index];
      if (scene !== undefined) expect(sceneSentences(scene, context).join('')).toBe(script.lines.join(''));
    }
  });
});

describe('the documents of a sentence (lot 13, second pass)', () => {
  /** What is said of the documents a step gives, each with the language its name is written in. */
  function outputsSaid(...named: readonly (readonly [name: string, language: string])[]): ScriptSegment[] {
    const documents = named.map(([name, language], index) => ({ document_id: `d${String(index)}`, name, direction: 'output' as const, language, translations: {} }));
    const map = halfTranslated();
    const steps = map.steps.map((step) => (step.id === 's2' ? { ...step, markers: { ...step.markers, documents } } : step));
    return segmentsIn({ ...contextIn({ ...map, steps }, 'ja'), comments: {} }).filter((segment) => segment.text.includes(named[0]?.[0] ?? ''));
  }

  it('takes its language from the documents it names: a fourth one left in French, only counted, does not take the voice away', () => {
    const said = outputsSaid(['申請書', 'ja'], ['注文書', 'ja'], ['請求書', 'ja'], ['Bon de livraison', 'fr']);
    expect(said.map((segment) => [segment.actualLanguage, segment.text.includes('Bon de livraison')])).toEqual([['ja', false]]);
  });

  it('counts once two documents said the same way, by the first of them', () => {
    expect(outputsSaid(['ISO', 'ja'], ['ISO', 'fr']).map((segment) => segment.actualLanguage)).toEqual(['ja']);
  });

  it('still tells no language when a document it names is left in French', () => {
    expect(outputsSaid(['申請書', 'ja'], ['Bon de livraison', 'fr']).map((segment) => segment.actualLanguage)).toEqual([null]);
  });
});

describe('the notes of a workshop (task 13.29, Q7 of the framing)', () => {
  it('are never part of what is said: the script is the same with and without them, and holds none of their words', () => {
    const withNotes = scriptsOf(contextIn(halfTranslated(), 'ja'));
    const without = scriptsOf(contextIn(halfTranslated([]), 'ja'));
    expect(withNotes).toEqual(without);
    const said = withNotes.flatMap((script) => script.segments.flatMap((segment) => [segment.text, segment.spoken]));
    expect(said.filter((text) => NOTES.some((note) => text.includes(note)))).toEqual([]);
  });

  it('are locked out by the shape of the script: a subtitle comes from a sentence of the facts of the map or from a comment of presentation, nothing else', () => {
    expectTypeOf<SegmentSource>().toEqualTypeOf<'sentence' | 'comment'>();
    expectTypeOf<ScriptSegment['source']>().toEqualTypeOf<SegmentSource>();
    expectTypeOf<keyof ScriptSegment>().toEqualTypeOf<'text' | 'spoken' | 'actualLanguage' | 'source' | 'continued' | 'onward'>();
    // The two marks of a sentence that carries on bear no text of their own: a flag, and words of the same sentence.
    expectTypeOf<ScriptSegment['continued']>().toEqualTypeOf<true | undefined>();
    expectTypeOf<ScriptSegment['onward']>().toEqualTypeOf<string | undefined>();
    const sources = new Set(segmentsIn(contextIn(halfTranslated(), 'ja')).map((segment) => segment.source));
    expect([...sources].sort()).toEqual(['comment', 'sentence']);
  });
});

describe('the language of the texts of a sentence (task 13.29)', () => {
  const context = () => contextIn(halfTranslated(), 'ja');
  const made = (written: readonly string[]) => sentenceOf(context(), written, (wording) => wording.language);

  it('is the language shown without a text of the map, or with texts all written in it', () => {
    expect([made([]).actualLanguage, made(['ja', 'JA']).actualLanguage, made(['ja']).text, made(['ja']).spoken]).toEqual(['ja', 'ja', 'ja', undefined]);
  });

  it('is the other language when every text fell back on it and its texts are read, none when languages are mixed or its texts are not read; the text always in the language shown', () => {
    // Written in the language shown, worded in the other one for the voice alone.
    expect([made(['fr', 'fr']).actualLanguage, made(['fr']).text, made(['fr']).spoken]).toEqual(['fr', 'ja', 'fr']);
    expect([made(['fr', 'ja']).actualLanguage, made(['fr', 'en']).actualLanguage, made(['de']).actualLanguage, made(['de']).text]).toEqual([null, null, null, 'ja']);
    expect([made(['fr', 'ja']).spoken, made(['de']).spoken]).toEqual([undefined, undefined]);
  });

  it('lists the languages a map is written in beside the one shown, each once', () => {
    const map = halfTranslated();
    expect([otherLanguagesOf(map, 'ja'), otherLanguagesOf(map, 'fr'), otherLanguagesOf(map, 'FR')]).toEqual([['fr'], [], []]);
  });

  it('takes what is said of the name of a document in the language it was entered in, else in the one of its step; no language when its type alone is said', () => {
    expect([
      spokenLanguageOf({ name: 'Bon de commande', language: 'en' }, 'fr'), spokenLanguageOf({ name: 'Bon de commande' }, 'fr'),
      spokenLanguageOf({ name: 'Bon de commande', language: null }, 'fr'), spokenLanguageOf({ name: '2024-03.pdf', language: 'en' }, 'fr'),
    ]).toEqual(['en', 'fr', 'fr', null]);
  });
});

describe('what a presenter is told before the story and before a video (task 13.29, second pass)', () => {
  const ALL = { stepMessages: true, flowMessages: true };
  const forecast = (context: ScriptContext, ...voices: VoiceOption[]) => {
    const left = commentsLeftOut(context.tour, context.comments, context.language, ALL);
    return speechForecast(segmentsIn(context), context.language, readersBy(knownOf(...voices), ['ja', 'fr']), left);
  };

  it('counts the sentences said in another language and those not read: a mix of languages, a comment without a line in the language shown, no voice for their language', () => {
    const context = contextIn(halfTranslated(), 'ja');
    // With a French voice: the pain point is said in French; the handoff mixes two languages and the French comment has no Japanese line.
    expect(forecast(context, HARUKA, HORTENSE)).toEqual({ other: 1, unread: 2 });
    // Without one: the pain point is not read either.
    expect(forecast(context, HARUKA)).toEqual({ other: 0, unread: 3 });
    expect(commentsLeftOut(context.tour, context.comments, 'ja', { stepMessages: false, flowMessages: true })).toBe(0);
  });

  it('counts nothing for a map shown in the language it was entered in', () => {
    expect(forecast(contextIn(halfTranslated(), 'fr'), HORTENSE)).toEqual({ other: 0, unread: 0 });
  });

  const steps = (context: ScriptContext) => {
    const scenes = scenesOf(context.tour).map((scene) => ({ scene, segments: scriptOf(scene, context).segments }));
    return untranslatedSteps(scenes, context.tour, context.comments, context.language, { ...ALL, ...(context.shownTexts === undefined ? {} : { shownTexts: context.shownTexts }) });
  };

  it('counts the steps not translated once each: the step left in French, not the step translated its handoff leaves (second review, m2)', () => {
    expect([steps(contextIn(halfTranslated(), 'ja')), steps(contextIn(halfTranslated(), 'fr'))]).toEqual([1, 0]);
  });

  it('still tells a handoff that mixes two languages when no step at its ends is counted: one step, never none (second review, m2)', () => {
    const map = halfTranslated();
    const translated = { ...map, steps: map.steps.map((step) => (step.id === 's4' ? { ...step, translations: { ja: '整理する' }, markers: { documents: [], pain_points: [] } } : step)) };
    const context: ScriptContext = { ...contextIn(translated, 'ja'), comments: { ...COMMENTS, s4: [line(FR_FILE, 'fr'), line('書類を整理します。', 'ja')] } };
    expect(segmentsIn(context).filter((segment) => segment.actualLanguage !== 'ja').map((segment) => segment.actualLanguage)).toEqual([null]);
    expect(steps(context)).toBe(1);
  });

  it('counts no step for the sentences of no known language while the texts of the product are not those of the language shown (second review, m2)', () => {
    const stray: ScriptContext = { ...contextIn(halfTranslated(), 'fr'), shownTexts: false };
    expect(segmentsIn(stray).filter((segment) => segment.actualLanguage === null).length).toBeGreaterThan(1);
    expect(steps(stray)).toBe(0);
  });

  it('counts once a long sentence cut into two subtitles, the second with nothing left to say (second review, m3)', () => {
    const cut: ScriptSegment[] = [
      { text: '問題点：一つ目', spoken: 'Irritant : la phrase entière.', actualLanguage: 'fr', source: 'sentence' },
      { text: '二つ目。', spoken: '', actualLanguage: 'fr', source: 'sentence' },
    ];
    const told = (...voices: VoiceOption[]) => speechForecast(cut, 'ja', readersBy(knownOf(...voices), ['ja', 'fr']), 0);
    expect([told(HARUKA, HORTENSE), told(HARUKA)]).toEqual([{ other: 1, unread: 0 }, { other: 0, unread: 1 }]);
  });
});
