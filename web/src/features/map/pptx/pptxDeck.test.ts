// pptxDeck.test.ts
// The slides of a presentation (decision 158): the title, a slide per stop of the tour, revisited stops included, before and after where it is offered, the summary; the sentences of a scene whole, a comment in the language shown or the sentences of the product, a decision shown again by its exit; the notes and the next step; the opening; the bound of the video; the size by the width; the language of each portion; the twelve rows and the near-zero gap; the sentence of a contributor; the classification twice and the texts of replacement; played in French, in Japanese, and on a process shown in Chinese under a Japanese interface.

import type { Schema } from '../../../api/client.ts';
import en from '../../../shared/i18n/fragments/36-lot10-t5.en.json';
import fr from '../../../shared/i18n/fragments/36-lot10-t5.fr.json';
import ja from '../../../shared/i18n/fragments/36-lot10-t5.ja.json';
import again from '../../../shared/i18n/fragments/36-lot10-t7.fr.json';
import againEn from '../../../shared/i18n/fragments/36-lot10-t7.en.json';
import againJa from '../../../shared/i18n/fragments/36-lot10-t7.ja.json';
import { aside, factSeparator, listed } from '../../../shared/i18n/assembly.ts';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { flowOf, laneOf, mapOf, stepOf, streamOf } from '../../../test/maps.ts';
import { comparisonOf } from '../../../test/milestones.ts';
import { ONE_PIXEL_PNG, TAGS, TEST_LOOK, classificationProblems, expectedLanguages, nameOf, pptxProblems, readPptx, runsOf, shapesOf, slidesOf, titleProblems } from '../../../test/pptx.ts';
import { gapRowsOf } from '../../milestones/model/gap.ts';
import { layoutMap } from '../model/mapLayout.ts';
import { estimateMeasure } from '../model/textSize.ts';
import { sceneSentences, type CommentLine, type Scene } from '../presenter/model/script.ts';
import { chunksOf, widthOf } from '../presenter/model/subtitles.ts';
import { shownTexts } from '../state/shownTexts.ts';
import { buildVideoTimeline, scriptContextOf, truncatePainText } from '../video/videoTimeline.ts';
import { VIDEO_PAIN_CHAR_LIMIT } from '../video/videoTypes.ts';
import { deckOf, type DeckInput } from './pptxDeck.ts';
import { writePptx } from './pptxPackage.ts';
import type { PptxDeck, PptxPictures, PptxSlide } from './pptxParts.ts';
import type { PptxParagraph } from './pptxXml.ts';

type MapView = Schema<'MapView'>;
type StopSlide = Extract<PptxSlide, { kind: 'stop' }>;
type TableSlide = Extract<PptxSlide, { kind: 'table' }>;

beforeAll(async () => {
  for (const language of ['ja', 'zh', 'en']) await shownTexts(language);
  // The text of the step, as the language files will carry it once its fragments are merged.
  for (const [language, fragment] of [['fr', fr], ['en', en], ['ja', ja], ['fr', again], ['en', againEn], ['ja', againJa]] as const) i18next.addResourceBundle(language, 'translation', fragment, true, true);
});

/**
 * A request for leave (CONGES): a start, a check with a pain point whose form goes to the human resources (a handoff), a
 * decision shown again by its other exit, two ends; entered in French, translated into Japanese, and into Chinese but for
 * one end.
 */
function leaveMap(overrides: Partial<MapView> = {}): MapView {
  const pain = { pain_point_id: 'p1', code: 'CONGES-I01', description: 'Saisie en double' };
  return mapOf({
    project_code: 'CONGES', name: 'Demande de congé', translations: { ja: '休暇の申請', zh: '休假申请' },
    lanes: [laneOf('l1', 0, { name: 'Salarié', translations: { ja: '社員', zh: '员工' } }), laneOf('l2', 1, { name: 'Ressources humaines', translations: { ja: '人事部', zh: '人力资源部' } })],
    steps: [
      stepOf('s1', 'l1', 0, { code: 'CONGES-E001', type: 'start', label: 'Demande reçue', translations: { ja: '申請の受付', zh: '收到申请' } }),
      stepOf('s2', 'l1', 1, { code: 'CONGES-E002', label: 'Vérifier la demande', translations: { ja: '申請の確認', zh: '核对申请' }, markers: { documents: [], pain_points: [pain] } }),
      stepOf('s3', 'l2', 2, { code: 'CONGES-E003', type: 'decision', label: 'Conforme ?', translations: { ja: '要件を満たすか', zh: '是否符合' } }),
      stepOf('s4', 'l2', 3, { code: 'CONGES-E004', type: 'end', label: 'Congé accordé', translations: { ja: '休暇の承認' } }),
      stepOf('s5', 'l1', 3, { code: 'CONGES-E005', type: 'end', label: 'Demande refusée', row: 1, translations: { ja: '申請の却下', zh: '申请被拒' } }),
    ],
    flows: [
      flowOf('f1', 's1', 's2'), flowOf('f2', 's2', 's3', { documents: ['Formulaire'] }),
      flowOf('f3', 's3', 's4', { label: 'oui', translations: { ja: 'はい', zh: '是' } }), flowOf('f4', 's3', 's5', { label: 'non', translations: { ja: 'いいえ', zh: '否' } }),
    ],
    value_stream: streamOf({
      flows: { f3: { flow_id: 'f3', share: 0.8, origin: 'entered' }, f4: { flow_id: 'f4', share: 0.2, origin: 'remainder' } },
      main_path: {
        steps: ['s1', 's2', 's3', 's4'], lead_hours: 23, lead_complete: true, work_minutes: 45, work_complete: true, work_ratio: 0.0326,
        segments: [{ step_id: 's2', lead_hours: 16, work_minutes: 15 }, { step_id: 's3', lead_hours: 7, work_minutes: 30 }],
      },
      handoffs: { flows: ['f2'], detailed_steps: {}, count: 1, per_case: null },
    }),
    languages: { origin: 'fr', total: 12, written: { fr: 12, ja: 12, zh: 11 } },
    ...overrides,
  });
}

const SLIDES = { resolution: '1080p', speed: 1, stepMessages: true, flowMessages: true } as const;
const said = (text: string, language: string): CommentLine => ({ text, language, source: 'manual', version: 1 });
const OFFERED = { offered: true, comparison: { indicators: comparisonOf().indicators ?? [], role: 'facilitator' as const } };

/** What deckOf reads, as the export reads it: the timeline of the slides, the comments, the classification in the interface. */
async function inputOf(shown: string, ui: string, options: Partial<Omit<DeckInput, 'timeline' | 'ui'>> & { readonly map?: MapView } = {}): Promise<DeckInput> {
  const map = options.map ?? leaveMap();
  const comments = options.comments ?? {};
  const timeline = buildVideoTimeline({ map, layout: layoutMap(map, shown, estimateMeasure), language: shown, t: await shownTexts(shown), settings: SLIDES, comments });
  const t = await shownTexts(ui);
  return {
    timeline, comments, classification: t('export.classification', { level: t('classification.internal') }), beforeAfter: options.beforeAfter ?? { offered: false, comparison: null },
    role: options.role ?? 'facilitator', ui: { language: ui, t }, codes: options.codes ?? false, look: TEST_LOOK,
  };
}

const textsOf = (paragraphs: readonly PptxParagraph[] | undefined): string[] => (paragraphs ?? []).map((paragraph) => paragraph.portions.map((each) => each.text).join(''));
const languagesOf = (paragraphs: readonly PptxParagraph[] | undefined): string[] => [...new Set((paragraphs ?? []).flatMap((paragraph) => paragraph.portions.map((each) => each.language)))];
const stopsOf = (deck: PptxDeck): StopSlide[] => deck.slides.filter((slide): slide is StopSlide => slide.kind === 'stop');
const tableOf = (deck: PptxDeck): TableSlide | undefined => deck.slides.find((slide): slide is TableSlide => slide.kind === 'table');
const stepScenes = (input: DeckInput): Scene[] => input.timeline.scenes.map((plan) => plan.scene).filter((scene) => scene.kind === 'step');
const sentencesOf = (input: DeckInput, scene: Scene): string[] => sceneSentences(scene, scriptContextOf(input.timeline, input.comments));
const picturesOf = (deck: PptxDeck): PptxPictures => ({ badge: ONE_PIXEL_PNG, stops: stopsOf(deck).map(() => ONE_PIXEL_PNG) });

describe('the slides and their order (decision 158, point 1)', () => {
  it('a title slide, one slide per stop in the order of tourOf, revisited stops included, then the summary', async () => {
    const input = await inputOf('fr', 'fr');
    const deck = deckOf(input);
    const { stops } = input.timeline.tour;
    expect(stops.map((stop) => [stop.stepId, stop.again === true])).toEqual([['s1', false], ['s2', false], ['s3', false], ['s5', false], ['s3', true], ['s4', false]]);
    expect(deck.slides.map((slide) => slide.kind)).toEqual(['title', 'stop', 'stop', 'stop', 'stop', 'stop', 'stop', 'text']);
    expect(stopsOf(deck).map((slide) => textsOf(slide.title))).toEqual([['Demande reçue'], ['Vérifier la demande'], ['Conforme ?'], ['Demande refusée'], ['Conforme ? (2)'], ['Congé accordé']]);
    expect([deck.title, textsOf(deck.slides[0]?.title), textsOf(deck.slides.at(-1)?.title)]).toEqual(['CONGES - Demande de congé', ['CONGES - Demande de congé'], ['Bilan']]);
    expect([deck.classification, deck.look]).toEqual([{ text: 'Classification : Interne', language: 'fr' }, TEST_LOOK]);
    // The map that shows its codes: the code before the name, joined as the facts of the language shown.
    const coded = stopsOf(deckOf({ ...input, codes: true }));
    expect(coded.map((slide) => slide.title[0]?.portions.map((each) => each.text))[0]).toEqual([`CONGES-E001${factSeparator(input.timeline.t)}`, 'Demande reçue']);
    // A map without a step has no stop: no deck.
    expect(() => deckOf({ ...input, timeline: { ...input.timeline, scenes: [] } })).toThrow(/stop/);
  });
});

describe('the title of a stop passed again (decision 158, amendment of 20/12/2026)', () => {
  /** The decision of the request of leave given a third exit, so that the tour comes back to it three times. */
  const threeExits = (): MapView => {
    const base = leaveMap();
    return leaveMap({
      steps: [...base.steps, stepOf('s6', 'l2', 3, { code: 'CONGES-E006', type: 'end', label: 'Congé différé', row: 2, translations: { ja: '休暇の延期' } })],
      flows: [...base.flows, flowOf('f5', 's3', 's6', { label: 'peut-être', translations: { ja: 'たぶん' } })],
    });
  };
  const passesOf = (deck: PptxDeck, input: DeckInput): StopSlide[] => stopsOf(deck).filter((_, index) => input.timeline.tour.stops[index]?.stepId === 's3');

  it('the first passage keeps its title, the next ones carry their number: a decision of three exits gives (2) then (3), the suffix in the language shown and in the portion of the title', async () => {
    for (const [shown, first, second, third] of [['fr', 'Conforme ?', 'Conforme ? (2)', 'Conforme ? (3)'], ['ja', '要件を満たすか', '要件を満たすか（2）', '要件を満たすか（3）']] as const) {
      const input = await inputOf(shown, 'fr', { map: threeExits() });
      const deck = deckOf(input);
      expect(passesOf(deck, input).map((slide) => textsOf(slide.title))).toEqual([[first], [second], [third]]);
      expect(passesOf(deck, input).map((slide) => slide.title[0]?.portions.length)).toEqual([1, 1, 1]);
      expect(languagesOf(passesOf(deck, input)[2]?.title)).toEqual([shown]);
      // Every title of the file is its own: the stops, the title slide and the summary.
      const titles = deck.slides.map((slide) => textsOf(slide.title).join(''));
      expect(new Set(titles).size).toBe(titles.length);
      // The map that shows its codes: the number goes with the name, the code stays apart.
      const coded = stopsOf(deckOf({ ...input, codes: true }));
      expect(passesOf(deckOf({ ...input, codes: true }), input).map((slide) => slide.title[0]?.portions.map((each) => each.text).at(-1))).toEqual([first, second, third]);
      expect(coded.every((slide) => slide.title[0]?.portions.length === 2)).toBe(true);
    }
  });
});

describe('every title of a file its own (decision 158, amendment of 20/12/2026, lot 10 r1)', () => {
  type Names = Readonly<Record<string, { readonly label: string; readonly ja: string }>>;
  /** The request of leave, some of its steps named again in French and in Japanese. */
  const renamed = (names: Names): MapView => {
    const base = leaveMap();
    return leaveMap({ steps: base.steps.map((step) => { const name = names[step.id]; return name === undefined ? step : { ...step, label: name.label, translations: { ...step.translations, ja: name.ja } }; }) });
  };
  const titlesOf = (deck: PptxDeck): string[] => deck.slides.map((slide) => textsOf(slide.title).join('\n'));
  const GRANTED = { label: 'Congé accordé', ja: '休暇の承認' };
  const SECOND = { label: 'Conforme ? (2)', ja: '要件を満たすか（2）' };

  it('a title already taken takes the first free number by pptx.title_again, the first keeping its own: two steps of one name, a step named as a numbered passage before or after it, a step named as the summary', async () => {
    const cases: readonly (readonly [string, Names, readonly string[]])[] = [
      // Two steps of one name, the codes hidden: the end reached first keeps it, the other takes (2), in the language shown.
      ['fr', { s5: GRANTED }, ['CONGES - Demande de congé', 'Demande reçue', 'Vérifier la demande', 'Conforme ?', 'Congé accordé', 'Conforme ? (2)', 'Congé accordé (2)', 'Bilan']],
      ['ja', { s5: GRANTED }, ['CONGES - 休暇の申請', '申請の受付', '申請の確認', '要件を満たすか', '休暇の承認', '要件を満たすか（2）', '休暇の承認（2）', 'Bilan']],
      // A step named as the second passage of the decision, before it, then after it: the passage takes the next free number.
      ['fr', { s5: SECOND }, ['CONGES - Demande de congé', 'Demande reçue', 'Vérifier la demande', 'Conforme ?', 'Conforme ? (2)', 'Conforme ? (3)', 'Congé accordé', 'Bilan']],
      ['fr', { s4: SECOND }, ['CONGES - Demande de congé', 'Demande reçue', 'Vérifier la demande', 'Conforme ?', 'Demande refusée', 'Conforme ? (3)', 'Conforme ? (2)', 'Bilan']],
      // A step shown under the name of the summary: the step comes first; the summary, a fixed title, takes its number in the language of the interface.
      ['ja', { s1: { label: 'Demande reçue', ja: 'Bilan' } }, ['CONGES - 休暇の申請', 'Bilan', '申請の確認', '要件を満たすか', '申請の却下', '要件を満たすか（2）', '休暇の承認', 'Bilan (2)']],
    ];
    for (const [shown, names, titles] of cases) {
      const input = await inputOf(shown, 'fr', { map: renamed(names) });
      const deck = deckOf(input);
      expect([shown, titlesOf(deck)]).toEqual([shown, titles]);
      // The file written: the strict reader finds no two slides of one title.
      expect(titleProblems(readPptx(await writePptx(deck, picturesOf(deck))))).toEqual([]);
    }
    // The codes shown tell two steps of one name apart: neither takes a number.
    const coded = await inputOf('fr', 'fr', { map: renamed({ s5: GRANTED }), codes: true });
    const separator = factSeparator(coded.timeline.t);
    expect(titlesOf(deckOf(coded)).filter((title) => title.endsWith('Congé accordé'))).toEqual([`CONGES-E005${separator}Congé accordé`, `CONGES-E004${separator}Congé accordé`]);
  });
});

describe('the text of a stop (decision 158, points 2 and 3)', () => {
  it('a stop says its comment in the shown language, else the sentences written by the product, each whole', async () => {
    const long: Readonly<Record<string, string>> = {
      fr: 'Le salarié remplit le formulaire de congé, le fait signer par son responsable, puis le dépose aux ressources humaines avant la fin du mois.',
      ja: '社員は休暇の申請書に記入し、上司の署名をもらってから、月末までに人事部へ提出し、控えを手元に保管します。',
      zh: '员工填写休假申请表，请主管签字后，在月底之前交给人力资源部，并自己保留一份副本以备查询。',
    };
    for (const [shown, sentence] of Object.entries(long)) {
      expect(chunksOf(sentence).length).toBeGreaterThan(1);
      const comments = { s1: [said(`${sentence}\n${shown === 'fr' ? 'Il en garde une copie.' : '以上。'}`, shown), said('The employee fills the form.', 'en')] };
      const input = await inputOf(shown, 'fr', { comments });
      const stops = stopsOf(deckOf(input));
      expect(textsOf(stops[0]?.text)).toEqual([sentence, shown === 'fr' ? 'Il en garde une copie.' : '以上。']);
      // The other stops: the sentences the product writes for their scene, before they are cut into subtitles.
      expect(stops.slice(1).map((slide) => textsOf(slide.text))).toEqual(stepScenes(input).slice(1).map((scene) => sentencesOf(input, scene)));
      expect(textsOf(stops[1]?.text)).toContain(input.timeline.t('presenter.say.pain', { text: 'Saisie en double' }));
    }
    const english = stopsOf(deckOf(await inputOf('en', 'fr', { comments: { s1: [said(long.fr ?? '', 'fr'), said('The employee fills the form.', 'en')] } })));
    expect(textsOf(english[0]?.text)).toEqual(['The employee fills the form.']);
  });

  it('a decision shown again says the exit it takes, never its comment', async () => {
    const input = await inputOf('fr', 'fr', { comments: { s3: [said('Le contrôle porte sur le solde de congés.', 'fr')] } });
    const stops = stopsOf(deckOf(input));
    expect(textsOf(stops[2]?.text)).toEqual(['Le contrôle porte sur le solde de congés.']);
    expect(textsOf(stops[4]?.text)).toEqual([input.timeline.t('presenter.say.decision_followed', { label: 'oui' })]);
    expect(JSON.stringify(stops[4])).not.toContain('solde');
  });

  it('a stop without any sentence has no text box', async () => {
    const input = await inputOf('fr', 'fr');
    const deck = deckOf(input);
    const silent = stepScenes(input).map((scene) => sentencesOf(input, scene).length === 0);
    // The start without a volume and the two ends say nothing.
    expect(silent).toEqual([true, false, false, true, false, true]);
    expect(stopsOf(deck).map((slide) => slide.text === undefined)).toEqual(silent);
    const pkg = readPptx(await writePptx(deck, picturesOf(deck)));
    const named = slidesOf(pkg).slice(1, 7).map((slide) => shapesOf(pkg.xml(slide.part)).some((shape) => nameOf(shape).name === 'Text'));
    expect(named).toEqual(silent.map((none) => !none));
  });

});

describe('the notes, the opening, the bound and the size of a stop (decision 158, points 2 and 3)', () => {
  it('the notes of a stop: its text, then Next step and the passage; nothing after the last stop', async () => {
    const input = await inputOf('fr', 'fr', { comments: { s2: [said('Le responsable vérifie le solde.', 'fr')] } });
    const stops = stopsOf(deckOf(input));
    const relay = input.timeline.t('presenter.say.relay', { from: 'Salarié', to: 'Ressources humaines' });
    expect(textsOf(stops[1]?.notes)).toEqual(['Le responsable vérifie le solde.', 'Étape suivante', relay]);
    const scenes = stepScenes(input);
    stops.slice(0, -1).forEach((slide, index) => {
      const scene = scenes[index];
      const passage: Scene = { kind: 'passage', stop: scene?.kind === 'step' ? scene.stop : -1 };
      expect(textsOf(slide.notes)).toEqual([...(scene === undefined ? [] : sentencesOf(input, scene)), 'Étape suivante', ...sentencesOf(input, passage)]);
    });
    // The last stop, an end that says nothing: no next step, no notes.
    expect(stops.at(-1)?.notes).toBeUndefined();
    const lastSaying = stopsOf(deckOf(await inputOf('fr', 'fr', { comments: { s4: [said('Le congé est accordé.', 'fr')] } }))).at(-1);
    expect(textsOf(lastSaying?.notes)).toEqual(['Le congé est accordé.']);
  });

  it('the sentences of the opening are the notes of the title slide', async () => {
    for (const shown of ['fr', 'ja', 'zh']) {
      const input = await inputOf(shown, 'fr');
      const title = deckOf(input).slides[0];
      expect(textsOf(title?.notes)).toEqual(sentencesOf(input, { kind: 'opening' }));
      expect(textsOf(title?.notes)[0]).toBe(input.timeline.t('presenter.say.opening_count', { count: 5 }));
      expect(languagesOf(title?.notes)).toEqual([shown]);
    }
  });

  it('the description of a pain point is bounded to 240 characters, as in the video', async () => {
    const french = `${'Le formulaire est ressaisi dans deux outils successifs. '.repeat(30)}Fin.`;
    const japanese = `${'申請書を二つのシステムに重ねて入力しています。'.repeat(60)}以上。`;
    const base = leaveMap();
    const pains = [{ pain_point_id: 'p1', code: 'CONGES-I01', description: french }, { pain_point_id: 'p2', code: 'CONGES-I02', description: japanese }];
    const map = { ...base, steps: base.steps.map((step) => (step.id === 's2' ? { ...step, markers: { ...step.markers, pain_points: pains } } : step)) };
    const input = await inputOf('fr', 'fr', { map });
    const slide = stopsOf(deckOf(input))[1];
    const bounded = [truncatePainText(french), truncatePainText(japanese)];
    expect(bounded.map((text) => Array.from(text).length <= VIDEO_PAIN_CHAR_LIMIT)).toEqual([true, true]);
    expect(textsOf(slide?.text)).toEqual(bounded.map((text) => input.timeline.t('presenter.say.pain', { text })));
    expect(JSON.stringify(slide)).not.toContain(french.slice(0, 400));
    expect(JSON.stringify(slide)).not.toContain(japanese.slice(0, 300));
  });

  it('the size of the text of a stop follows its width, by three steps', async () => {
    const cases: readonly (readonly [string, readonly string[], number])[] = [
      ['fr', ['a'.repeat(350)], 1600], ['fr', ['a'.repeat(351)], 1400], ['fr', ['a'.repeat(200), 'b'.repeat(200)], 1400], ['fr', ['a'.repeat(600)], 1400], ['fr', ['a'.repeat(601)], 1200],
      // A wide sign takes two columns: 176 signs are 352 columns.
      ['ja', ['申'.repeat(175)], 1600], ['ja', ['申'.repeat(176)], 1400], ['ja', ['申'.repeat(301)], 1200], ['zh', ['审'.repeat(175)], 1600], ['zh', ['审'.repeat(300)], 1400],
    ];
    const inputs = new Map<string, DeckInput>();
    for (const shown of ['fr', 'ja', 'zh']) inputs.set(shown, await inputOf(shown, 'fr'));
    const sizes = cases.map(([shown, lines]) => {
      const input = inputs.get(shown) as DeckInput;
      const slide = stopsOf(deckOf({ ...input, comments: { s1: [said(lines.join('\n'), shown)] } }))[0];
      expect([textsOf(slide?.text), lines.reduce((sum, line) => sum + widthOf(line), 0) > 0]).toEqual([lines, true]);
      // The notes keep the size of their master.
      expect((slide?.notes ?? []).flatMap((paragraph) => paragraph.portions.map((each) => each.size))).toEqual(slide?.notes?.map(() => undefined));
      return [...new Set(slide?.text?.flatMap((paragraph) => paragraph.portions.map((each) => each.size)))];
    });
    expect(sizes).toEqual(cases.map(([, , size]) => [size]));
  });
});

describe('the language of each text (decision 158, point 5)', () => {
  it('each portion declares its language: a name in the language it is shown in, the text of a stop and the summary in the shown language, the fixed titles and the classification in the language of the interface', async () => {
    const input = await inputOf('zh', 'ja', { comments: { s2: [said('经理核对假期余额。', 'zh')] }, codes: true, beforeAfter: OFFERED });
    const deck = deckOf(input);
    const [title, ...rest] = deck.slides;
    // The name of the map and of each step in the language shown; the end not translated into Chinese in its own, French.
    expect([textsOf(title?.title), languagesOf(title?.title)]).toEqual([['CONGES - 休假申请'], ['zh']]);
    const stops = stopsOf(deck);
    expect(stops.map((slide) => slide.title[0]?.portions.map((each) => [each.text, each.language]))).toEqual([
      [[`CONGES-E001${factSeparator(input.timeline.t)}`, 'zh'], ['收到申请', 'zh']], [[`CONGES-E002${factSeparator(input.timeline.t)}`, 'zh'], ['核对申请', 'zh']],
      [[`CONGES-E003${factSeparator(input.timeline.t)}`, 'zh'], ['是否符合', 'zh']], [[`CONGES-E005${factSeparator(input.timeline.t)}`, 'zh'], ['申请被拒', 'zh']],
      [[`CONGES-E003${factSeparator(input.timeline.t)}`, 'zh'], ['是否符合（2）', 'zh']], [[`CONGES-E004${factSeparator(input.timeline.t)}`, 'zh'], ['Congé accordé', 'fr']],
    ]);
    // The text of a stop and the sentences of its notes in the language shown, the next step in the language of the interface.
    expect(stops.flatMap((slide) => languagesOf(slide.text))).toEqual(stops.filter((slide) => slide.text !== undefined).map(() => 'zh'));
    const next = input.ui.t('presenter.bar.next');
    const notes = stops.flatMap((slide) => slide.notes ?? []);
    expect([...new Set(notes.filter((paragraph) => textsOf([paragraph])[0] === next).flatMap((paragraph) => paragraph.portions.map((each) => each.language)))]).toEqual(['ja']);
    expect(languagesOf(notes.filter((paragraph) => textsOf([paragraph])[0] !== next))).toEqual(['zh']);
    // The summary: its title fixed, in the interface; its sentences in the language shown.
    const summary = rest.at(-1);
    expect([textsOf(summary?.title), languagesOf(summary?.title), languagesOf(summary?.kind === 'text' ? summary.text : []), languagesOf(summary?.notes)])
      .toEqual([[input.ui.t('presenter.bar.summary')], ['ja'], ['zh'], ['zh']]);
    const table = tableOf(deck);
    expect([textsOf(table?.title), languagesOf(table?.title), languagesOf(table?.table.rows[0]?.flat())]).toEqual([[input.ui.t('comparison.before_after_title')], ['ja'], ['ja']]);
    expect(deck.classification).toEqual({ text: input.classification, language: 'ja' });
    // Read back in the file, each run in the language and region of its portion, the classification in Japanese.
    const pkg = readPptx(await writePptx(deck, picturesOf(deck)));
    expect(pptxProblems(pkg, { text: input.classification, language: 'ja-JP' }, expectedLanguages(deck)).languages).toEqual([]);
    expect([...new Set(runsOf(pkg).map((run) => run.lang))].sort()).toEqual(['fr-FR', 'ja-JP', 'zh-CN']);
  });
});

describe('before and after (decision 158, points 8 and 9)', () => {
  it('before and after only where the presentation offers it: twelve rows, the headers in the interface, the rows whole in the shown language, words of the gap included', async () => {
    const input = await inputOf('zh', 'ja', { beforeAfter: OFFERED });
    const deck = deckOf(input);
    expect(deck.slides.map((slide) => slide.kind)).toEqual(['title', 'stop', 'stop', 'stop', 'stop', 'stop', 'stop', 'table', 'text']);
    const rows = tableOf(deck)?.table.rows ?? [];
    expect(rows).toHaveLength(13);
    const ui = input.ui.t;
    expect(rows[0]?.map((cell) => [textsOf(cell), languagesOf(cell)])).toEqual(['snapshots.indicator', 'comparison.before', 'comparison.after', 'snapshots.gain'].map((key) => [[ui(key)], ['ja']]));
    const written = gapRowsOf(OFFERED.comparison.indicators, { language: 'zh', workdayHours: 7, t: input.timeline.t });
    const byCode = new Map(written.map((row, index) => [row.code, rows[index + 1] ?? []]));
    // The names and the values in the language shown, a value unknown too.
    const said = input.timeline.t;
    expect(rows.slice(1).map((row) => [textsOf(row[0]), languagesOf(row[0])])).toEqual(written.map((row) => [[row.name], ['zh']]));
    expect(byCode.get('rolled_complete_accurate')?.slice(1, 3).map((cell) => [textsOf(cell), languagesOf(cell)])).toEqual([[[said('comparison.gap.unknown')], ['zh']], [[written[9]?.after], ['zh']]]);
    // A gain: its figure, its share and its way in the language shown, each a portion, in the order of the screen: no line mixes two languages.
    const lead = written[0];
    const share = said('comparison.gap.share', { share: lead?.share });
    expect(byCode.get('lead_hours')?.[3]?.[0]?.portions.map((each) => [each.text, each.language])).toEqual([
      [lead?.gain, 'zh'], [aside('', share, said), 'zh'], [listed(['', said('snapshots.better')], said), 'zh'],
    ]);
    expect(textsOf(byCode.get('lead_hours')?.[3])).toEqual([`${aside(lead?.gain ?? '', share, said)}${listed(['', said('snapshots.better')], said)}`]);
    expect([byCode.get('open_pain_points'), byCode.get('other_wait_hours'), byCode.get('rolled_complete_accurate')].map((row) => [textsOf(row?.[3]), languagesOf(row?.[3])]))
      .toEqual([[[`${written[11]?.gain ?? ''}${listed(['', said('snapshots.worse')], said)}`], ['zh']], [[said('comparison.gap.unchanged')], ['zh']], [[said('comparison.gap.not_comparable')], ['zh']]]);
    // Not offered: no slide, even with a comparison handed by mistake. Offered without its comparison: refused, never a
    // slide left out in silence (point 7: a reading that fails stops the export).
    expect(tableOf(deckOf({ ...input, beforeAfter: { ...OFFERED, offered: false } }))).toBeUndefined();
    expect(() => deckOf({ ...input, beforeAfter: { offered: true, comparison: null } })).toThrow('before and after offered without its comparison');
  });

  it('a near-zero gap is written 0 and unchanged, with no share nor better', async () => {
    const indicators = OFFERED.comparison.indicators.map((row) => (row.indicator === 'lost_hours_per_month' ? { ...row, after: 39.996, gain: -0.004, gain_share: -0.0001, better: true } : row));
    for (const shown of ['fr', 'ja', 'zh']) {
      const input = await inputOf(shown, 'fr', { beforeAfter: { offered: true, comparison: { indicators, role: 'facilitator' } } });
      const written = gapRowsOf(indicators, { language: shown, workdayHours: 7, t: input.timeline.t });
      const index = written.findIndex((row) => row.code === 'lost_hours_per_month');
      // The core says it moved, and the panel would write a signed zero.
      expect([written[index]?.state, /^−[^1-9]*$/.test(written[index]?.gain ?? '')]).toEqual(['changed', true]);
      const rows = tableOf(deckOf(input))?.table.rows ?? [];
      expect(rows[index + 1]?.[3]?.map((paragraph) => paragraph.portions)).toEqual([[{ text: input.timeline.t('comparison.gap.unchanged'), language: shown }]]);
      if (shown === 'ja') expect(input.timeline.t('comparison.gap.unchanged')).toBe('変化なし');
      // A gain that moved keeps its share and its way.
      expect(rows[1]?.[3]?.[0]?.portions).toHaveLength(3);
    }
  });

  it('a contributor reads the sentence of the screen under the table', async () => {
    const input = await inputOf('ja', 'fr', { beforeAfter: OFFERED });
    const contributor = [{ portions: [{ text: input.timeline.t('comparison.contributor'), language: 'ja' }] }];
    const captions = [
      deckOf(input), deckOf({ ...input, role: 'reader' }), deckOf({ ...input, role: 'contributor' }),
      deckOf({ ...input, beforeAfter: { offered: true, comparison: { ...OFFERED.comparison, role: 'contributor' } } }),
    ].map((deck) => tableOf(deck)?.caption);
    expect(captions).toEqual([undefined, undefined, contributor, contributor]);
  });
});

describe('the classification and the images (decision 158, point 4)', () => {
  it('the classification on every slide, as a text and in an image; the image of a stop is described by its step and the classification, the badge alone by the classification only', async () => {
    for (const [shown, ui] of [['fr', 'fr'], ['ja', 'ja'], ['zh', 'ja']] as const) {
      const input = await inputOf(shown, ui, { beforeAfter: OFFERED });
      const deck = deckOf(input);
      const pkg = readPptx(await writePptx(deck, picturesOf(deck)));
      expect(classificationProblems(pkg, input.classification, TAGS[ui] ?? '')).toEqual([]);
      const described = slidesOf(pkg).map((slide) => shapesOf(pkg.xml(slide.part)).filter((shape) => shape.tagName === 'p:pic').map((shape) => nameOf(shape).descr));
      const names = input.timeline.tour.stops.map((stop) => input.timeline.layout.steps.find((figure) => figure.step.id === stop.stepId)?.label ?? '');
      let stop = 0;
      expect(described).toEqual(deck.slides.map((slide) => [slide.kind === 'stop' ? input.ui.t('pptx.image_alt', { name: names[stop++], classification: input.classification }) : input.classification]));
      expect(described.flat().filter((text) => text !== input.classification).every((text) => text.includes(input.classification) && names.some((name) => text.includes(name)))).toBe(true);
    }
    const french = stopsOf(deckOf(await inputOf('fr', 'fr')));
    expect(french[0]?.description).toBe('Étape Demande reçue. Classification : Interne');
  });
});

describe('three plays (decision 158, « Vérification »)', () => {
  it('played in French, in Japanese, and on a process shown in Chinese under a Japanese interface', async () => {
    const plays = [['fr', 'fr', 'Le responsable vérifie le solde.', ['fr-FR']], ['ja', 'ja', '上司が残日数を確認します。', ['ja-JP']], ['zh', 'ja', '经理核对假期余额。', ['fr-FR', 'ja-JP', 'zh-CN']]] as const;
    for (const [shown, ui, comment, languages] of plays) {
      const input = await inputOf(shown, ui, { beforeAfter: OFFERED, comments: { s2: [said(comment, shown)] }, codes: true });
      const deck = deckOf(input);
      const pkg = readPptx(await writePptx(deck, picturesOf(deck)));
      const none = { structure: [], notes: [], order: [], coordinates: [], characters: [], classification: [], reading: [], titles: [], languages: [], fonts: [] };
      expect(pptxProblems(pkg, { text: input.classification, language: TAGS[ui] ?? '' }, expectedLanguages(deck))).toEqual(none);
      expect(slidesOf(pkg)).toHaveLength(9);
      expect([...new Set(runsOf(pkg).map((run) => run.lang))].sort()).toEqual(languages);
      expect(runsOf(pkg).some((run) => run.text === comment)).toBe(true);
    }
  });
});
