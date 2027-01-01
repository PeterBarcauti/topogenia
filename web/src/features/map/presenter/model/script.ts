// script.ts
// What a presentation says (ADR 097): its scenes, and for each its sentences, one fact a sentence, in the language shown; only what the map does not already write (essai J2: the step and its actor are read in its box, its type in its shape, an exit on its arrow); a fact unknown leaves its sentence out; the figures are those of the core; the comment of presentation of a step said instead of its sentences, in its language (ADR 099); each sentence written in the words of the language shown, as before, and carrying beside them the language its texts of the map are really written in once a text not translated fell back on its own, with the same sentence worded in that language for the voice alone (3.6, lot 13, task 13.29: what is written and what is said are two things), so that no voice reads a language that is not its own and nothing shown or exported changes; never a note of a workshop.

import type { Schema } from '../../../../api/client.ts';
import type { Translate } from '../../../../shared/i18n/i18n.ts';
import { nameLanguage } from '../../../../shared/i18n/textLanguage.ts';
import { hasContent } from '../../model/stepFacts.ts';
import { casesText, percentText } from '../../model/valueStream.ts';
import { countersAt } from './counters.ts';
import { documentsNamed, documentsSaid, spokenLanguageOf } from './documentVoice.ts';
import { chunksOf } from './subtitles.ts';
import { entriesOf, type Tour } from './tour.ts';
import { spokenOf } from './voice.ts';

type MapView = Schema<'MapView'>;
type StepView = Schema<'StepView'>;

/** The names of the map in the language shown, as the layout writes them on the canvas. */
export interface Names {
  readonly step: (id: string) => { readonly label: string; readonly laneId: string; readonly code: string } | null;
  readonly lane: (id: string) => { readonly name: string; readonly tint: number } | null;
  readonly flow: (id: string) => { readonly text: string; readonly documents: readonly string[] } | null;
}

export interface ScriptContext {
  readonly map: MapView;
  readonly tour: Tour;
  readonly names: Names;
  /** The texts in the language shown. */
  readonly t: Translate;
  readonly language: string;
  /**
   * The lines of the comments of presentation of the map, by the step or the flow each comments (ADR 099 revised; the
   * flows since the lot J10); none read yet, the sentences of the steps and of the ways.
   */
  readonly comments?: Readonly<Record<string, readonly CommentLine[]>>;
  /**
   * The texts of another language than the one shown, when they were read (task 13.29): a sentence whose texts of the
   * map all fell back on that language is then worded in it for the voice of that language, its text shown unchanged.
   * Absent, or without the texts of that language, no voice reads such a sentence.
   */
  readonly texts?: (language: string) => Translate | undefined;
  /**
   * False when `t` does not hold the texts of the language shown (they are not read yet, or that language has no texts
   * of its own and the default ones stand in): the sentences made of them are then of no known language, and no voice
   * of the language shown reads them. Absent: they are those of the language shown.
   */
  readonly shownTexts?: boolean;
}

/** A line of a comment of presentation as the script reads it, of a step or of a flow: its text in a language. */
export type CommentLine = Pick<Schema<'PresentationCommentView'>, 'text' | 'language' | 'source' | 'version'>;

/**
 * Where a subtitle comes from: a sentence made from the facts of the map, or a line of a comment of presentation. Nothing
 * else is ever said: a note of a workshop is shown on the map, never read aloud (task 13.29, Q7 of the framing).
 */
export type SegmentSource = 'sentence' | 'comment';

/** The texts and the language a sentence is made in. */
export interface Wording {
  readonly t: Translate;
  readonly language: string;
}

/**
 * A sentence of a scene, whole (task 13.29). `text`: what is shown and exported, always in the words of the language
 * shown around the texts of the map as they are, a text not translated among them: the subtitle, the slide, the video
 * without a voice never change with the voices. `actualLanguage`: the language a voice must speak to say it, the one
 * its texts of the map are really written in once they fell back, not the language shown taken for granted; null when
 * no single voice can (texts of several languages, or of another language whose texts are not read): it is shown and
 * not said. `spoken`: the same sentence worded whole in `actualLanguage` when that is not the language shown, for the
 * voice alone, never shown. `t`: the texts of the language shown, those `text` was made in.
 */
export interface Sentence {
  readonly text: string;
  readonly spoken?: string;
  readonly actualLanguage: string | null;
  readonly source: SegmentSource;
  readonly t: Translate;
}

/** A subtitle of a scene: its text as shown, what a voice says while it is shown, the language of that voice, where it comes from. */
export interface ScriptSegment {
  /** What is shown, in the words of the language shown; never changed by what is said. */
  readonly text: string;
  /**
   * What the voice of `actualLanguage` says while the subtitle is shown, never shown itself: the text with the arrow of
   * a handoff said as a word; for a sentence left in another language, its part of the sentence worded in that
   * language, which may be empty when the subtitle before it carried the whole of it.
   */
  readonly spoken: string;
  readonly actualLanguage: string | null;
  readonly source: SegmentSource;
  /** The subtitle after this one carries on the same sentence: the voice goes on to it as soon as this one is said (3.7). Absent otherwise. */
  readonly continued?: true;
  /**
   * What the voice says from this subtitle to the end of its sentence, as the sentence writes it: a local voice of the product
   * says it in one go while the subtitles follow (3.7). Present while words of the sentence are still to say after this subtitle.
   */
  readonly onward?: string;
}

/**
 * What a scene says: its sentences, cut into subtitles (`lines`), and the same subtitles each with its real language
 * (`segments`, one a line, in the same order). No banner: it repeated the box lit on the map (essai J2).
 */
export interface Script {
  readonly lines: readonly string[];
  readonly segments: readonly ScriptSegment[];
}

/** The script of a scene that says nothing. */
export const NO_SCRIPT: Script = { lines: [], segments: [] };

/** A script from its subtitles: its lines are their texts. */
export const scriptFrom = (segments: readonly ScriptSegment[]): Script => ({ lines: segments.map((segment) => segment.text), segments });

/**
 * The subtitles of a sentence: its text cut as any sentence, each piece with the language and the source of the whole.
 * A sentence worded in another language for the voice is cut the same way, and its pieces shared out in their order
 * among the subtitles, the first ones served first: every word of it is said once, while a subtitle of the sentence
 * is shown.
 */
export function segmentsOf(sentence: Sentence): ScriptSegment[] {
  const { actualLanguage, source } = sentence;
  const texts = chunksOf(sentence.text);
  if (sentence.spoken === undefined) {
    const shown = sentence.text.trim();
    const places = placesOf(shown, texts);
    return texts.map((text, index) => ({
      text, spoken: spokenOf(text, sentence.t), actualLanguage, source,
      ...(index < texts.length - 1 ? { continued: true as const, onward: spokenOf(shown.slice(places[index]?.start ?? 0), sentence.t) } : {}),
    }));
  }
  const whole = sentence.spoken.trim();
  const said = placesOf(whole, chunksOf(whole));
  // Fewer pieces said than subtitles: the first subtitles are served in a row, none is left empty between two that speak.
  const from = (index: number): number => (said.length < texts.length ? Math.min(index, said.length) : Math.ceil((index * said.length) / texts.length));
  return texts.map((text, index) => ({
    text, spoken: between(whole, said.slice(from(index), from(index + 1))), actualLanguage, source,
    // The sentence carries on while words of it are still to say after this subtitle.
    ...(from(index + 1) < said.length ? { continued: true as const, onward: between(whole, said.slice(from(index))) } : {}),
  }));
}

/** Where each piece cut from a text stands in it, in their order: its start and its end. */
function placesOf(whole: string, pieces: readonly string[]): { readonly start: number; readonly end: number }[] {
  let cursor = 0;
  return pieces.map((piece) => {
    const found = whole.indexOf(piece, cursor);
    const start = found < 0 ? cursor : found;
    cursor = start + piece.length;
    return { start, end: cursor };
  });
}

/**
 * The text from the first of the pieces given to the last, as the sentence writes it: what stood between two pieces
 * (a space in a writing with spaces, nothing in a writing without) is the sentence's own, never a sign of the code.
 */
const between = (whole: string, pieces: readonly { readonly start: number; readonly end: number }[]): string =>
  pieces.length === 0 ? '' : whole.slice(pieces[0]?.start ?? 0, pieces[pieces.length - 1]?.end ?? 0);

const sameLanguage = (one: string, other: string): boolean => one.toLowerCase() === other.toLowerCase();

/**
 * A sentence made of the words of the language shown alone: no text of the map in it. Of no known language while the
 * texts it is made of are not those of the language shown (`ScriptContext.shownTexts`).
 */
const plain = (context: ScriptContext, text: string): Sentence =>
  ({ text, actualLanguage: context.shownTexts === false ? null : context.language, source: 'sentence', t: context.t });

/**
 * A sentence that holds texts of the map (task 13.29), `written` the language each one is really written in. Its text
 * is always made in the words of the language shown, as it was before the voices followed the languages: what is
 * shown and exported does not depend on them. All its texts of the map in the language shown: the voice of that
 * language says it. All in one other language (texts not translated, fallen back on the language they were entered
 * in): when the texts of that language are read, the sentence is worded whole in it for the voice of that language,
 * which says it, never the one of the language shown. Otherwise no single voice can say it: it is of no language.
 */
export function sentenceOf(context: ScriptContext, written: readonly string[], make: (wording: Wording) => string): Sentence {
  const text = make({ t: context.t, language: context.language });
  const others = written.filter((language) => !sameLanguage(language, context.language));
  if (others.length === 0) return plain(context, text);
  const [other = context.language] = others;
  const own = others.length === written.length && others.every((language) => sameLanguage(language, other)) ? context.texts?.(other) : undefined;
  if (own === undefined) return { text, actualLanguage: null, source: 'sentence', t: context.t };
  return { text, spoken: spokenOf(make({ t: own, language: other }), own), actualLanguage: other, source: 'sentence', t: context.t };
}

/**
 * The languages, other than the one shown, a text said of a map may be written in: those its lanes and its steps were
 * entered in, and those its documents and its pain points are left in once the map is turned towards the language shown
 * (`mapInLanguage`, lot 13). Their texts are read before the script is made (`ScriptContext.texts`).
 */
export function otherLanguagesOf(map: MapView, shown: string): string[] {
  const entered = [
    map.source_language, ...map.lanes.map((lane) => lane.source_language),
    ...map.steps.flatMap((step) => [
      step.source_language, ...Object.values(step.markers.pain_point_languages ?? {}),
      ...step.markers.documents.flatMap((document) => (typeof document.language === 'string' ? [document.language] : [])),
    ]),
  ];
  const kept = new Map(entered.filter((language) => language.trim() !== '' && !sameLanguage(language, shown)).map((language) => [language.toLowerCase(), language]));
  return [...kept.values()].sort();
}

/** A scene: the whole map before and after, a stop of the tour, the passage from a stop to the next. */
export type Scene = { readonly kind: 'opening' } | { readonly kind: 'step'; readonly stop: number } | { readonly kind: 'passage'; readonly stop: number } | { readonly kind: 'closing' };

/** The scenes of a tour: the opening, each stop and the passage after it, the closing; none for an empty tour. */
export function scenesOf(tour: Tour): Scene[] {
  if (tour.stops.length === 0) return [];
  const middle = tour.stops.flatMap((stop, index): Scene[] => (stop.next === null ? [{ kind: 'step', stop: index }] : [{ kind: 'step', stop: index }, { kind: 'passage', stop: index }]));
  return [{ kind: 'opening' }, ...middle, { kind: 'closing' }];
}

/** A quantity in words in the language shown (« 15 minutes », « 2,3 jours »): the unit long, its plural given by the browser. */
function quantity(value: number, unit: 'minute' | 'hour' | 'day', language: string): string {
  return new Intl.NumberFormat(language, { style: 'unit', unit, unitDisplay: 'long', maximumFractionDigits: value >= 10 ? 0 : 1 }).format(value);
}

/** A work: in minutes under an hour, else in hours. */
const workOf = (minutes: number, language: string): string => (minutes < 60 ? quantity(minutes, 'minute', language) : quantity(minutes / 60, 'hour', language));

/** A lead time in working hours: in minutes under an hour, in hours under a working day, else in working days (spec 14.5). */
function leadOf(hours: number, map: MapView, language: string): string {
  const workday = map.value_stream.work_time.workday_hours;
  if (hours < 1) return quantity(hours * 60, 'minute', language);
  return hours < workday ? quantity(hours, 'hour', language) : quantity(hours / workday, 'day', language);
}

/** How many names a sentence says before it counts the others. */
const NAMED_MAX = 3;

/** Names or documents in a list of the language of a sentence, three at most and the number of the others. */
function listOf(items: readonly string[], wording: Wording): string {
  const shown = items.length > NAMED_MAX ? [...items.slice(0, NAMED_MAX), wording.t('presenter.say.more', { count: items.length - NAMED_MAX })] : [...items];
  return new Intl.ListFormat(wording.language, { style: 'long', type: 'conjunction' }).format(shown);
}

/** What takes the place of a list to read the sign that follows it in its sentence: a sign of private use, never in a text. */
const MARK = String.fromCodePoint(0xe000);

/** The signs of the writings without spaces between their words: the kana and the ideographs, their marks of repetition and of length included. */
const CLOSE = '\\p{Script_Extensions=Han}\\p{Script_Extensions=Hiragana}\\p{Script_Extensions=Katakana}';

/** A list that ends with a sign of half width: a letter or a digit of a writing with spaces, a bracket, a quote, a point; never a sign of full width. */
const NARROW_END = new RegExp(`(?![\\uff00-\\uffef])(?![${CLOSE}])[\\p{L}\\p{Nd}!-~]$`, 'u');

/** A letter of a writing without spaces between its words, a kana or an ideograph; not a sign of punctuation. */
const CLOSE_WRITING = new RegExp(`^(?=\\p{L})[${CLOSE}]`, 'u');

/**
 * The sentence of a key that holds a list, in the language shown (task 2.22): the list as it is, but a space put back
 * between a list that ends with a sign of half width and the kana or the ideograph its sentence puts after it, as a
 * writing without spaces between its words sets a word of another script apart; a list that ends with a sign of full
 * width keeps none, and a sentence that already writes a space, or a sign, after its list is left as it is.
 */
export function withList(key: string, list: string, t: Translate): string {
  const probe = t(key, { list: MARK });
  const at = probe.indexOf(MARK);
  const after = at < 0 ? '' : probe.slice(at + MARK.length);
  return t(key, { list: NARROW_END.test(list) && CLOSE_WRITING.test(after) ? `${list} ` : list });
}

const stepOf = (map: MapView, id: string): StepView | undefined => map.steps.find((step) => step.id === id);

/** The language the name of a lane is really written in when the map is shown in a language: that one, else the one it was entered in; the one of the map for a lane not found, never the language shown taken for granted. */
function laneLanguage(context: ScriptContext, laneId: string): string {
  const lane = context.map.lanes.find((candidate) => candidate.id === laneId);
  return nameLanguage(context.language, lane?.source_language, lane?.translations) ?? context.map.source_language;
}

/** The language the label of a flow is really written in: the one shown, else the one of its source step (ADR 100), the one of the map without it. */
function flowLanguage(context: ScriptContext, flow: Schema<'FlowView'>): string {
  return nameLanguage(context.language, stepOf(context.map, flow.source_step_id)?.source_language, flow.translations) ?? context.map.source_language;
}

/**
 * The language a pain point is written in: the one the map given says (the language shown once its description is
 * translated, `mapInLanguage`, lot 13; else the one it was entered in), else the one of its step.
 */
const painLanguage = (step: StepView, painPointId: string): string => step.markers.pain_point_languages?.[painPointId] ?? step.source_language;

/** A flow back: its target in a column before its source, as the routing draws a loop. */
const isBack = (map: MapView, flow: Schema<'FlowView'>): boolean =>
  (stepOf(map, flow.target_step_id)?.column ?? 0) < (stepOf(map, flow.source_step_id)?.column ?? 0);

/** The work its box shows already, in its picto of duration: the same figure to a tenth of a minute. */
const boxedWork = (step: StepView, work: number): boolean => Math.abs((step.sheet.duration_minutes ?? 0) - work) < 0.05;

/** The figures of a step: lead time by execution from the core, its work unless its box shows it, its value class, its documents, its pain points, its break of medium. */
function factsOf(step: StepView, context: ScriptContext): Sentence[] {
  const { map, t, language } = context;
  const stream = map.value_stream.steps[step.id];
  const lead = stream?.lead_hours ?? null;
  // A step done by sessions: its work by case, the one its counter adds, differs from the one of a session its box shows.
  const perCase = stream?.work_per_case_minutes ?? null;
  const known = stream?.work_minutes ?? null;
  const sessions = known !== null && perCase !== null && workOf(perCase, language) !== workOf(known, language);
  const work = known !== null && !boxedWork(step, known) ? known : null;
  const lines: Sentence[] = [];
  const say = (text: string) => lines.push(plain(context, text));
  if (work !== null && lead !== null) say(t('presenter.say.work_lead', { work: workOf(work, language), lead: leadOf(lead, map, language) }));
  else if (work !== null) say(t('presenter.say.work', { work: workOf(work, language) }));
  else if (lead !== null) say(t('presenter.say.lead', { lead: leadOf(lead, map, language) }));
  if (sessions) say(t('presenter.say.per_case', { work: workOf(perCase, language) }));
  if (step.value_class !== undefined && step.value_class !== null) say(t('presenter.say.value', { value: t(`menu.value.${step.value_class}`) }));
  // A document is said by its type and what it holds, never by its name as a file is named (ADR 101). What is said of its
  // name is in the language the map given says: the one shown once translated, else the one it was entered in (lot 13: `spokenLanguageOf`).
  for (const [direction, key] of [['input', 'presenter.say.inputs'], ['output', 'presenter.say.outputs']] as const) {
    const documents = step.markers.documents.filter((document) => document.direction === direction);
    const written = documentsNamed(documents, t, NAMED_MAX).flatMap((document) => spokenLanguageOf(document, step.source_language) ?? []);
    if (documents.length > 0) lines.push(sentenceOf(context, written, (wording) => withList(key, listOf(documentsSaid(documents, wording.t), wording), wording.t)));
  }
  const pains = step.markers.pain_points;
  for (const pain of pains.slice(0, 2)) {
    lines.push(sentenceOf(context, [painLanguage(step, pain.pain_point_id)], (wording) => wording.t('presenter.say.pain', { text: pain.description })));
  }
  if (pains.length > 2) say(t('presenter.say.more_pains', { count: pains.length - 2 }));
  const change = map.value_stream.media_breaks.steps.find((broken) => broken.step_id === step.id)?.changes[0];
  if (change !== undefined) say(t('presenter.say.media', { from: t(`sheet.document.media.${change.from}`), to: t(`sheet.document.media.${change.to}`) }));
  return lines;
}

/** The exits of a step, the stronger share of the core first, then in the order of the map: the order they are said and numbered in. */
export function exitsOf(map: MapView, stepId: string): Schema<'FlowView'>[] {
  const share = (flowId: string) => map.value_stream.flows[flowId]?.share ?? -1;
  return map.flows.filter((flow) => flow.source_step_id === stepId).sort((a, b) => share(b.id) - share(a.id));
}

/**
 * A decision: its exits with their share of the cases from the core (the stronger first, three at most), then the one
 * the story takes from this stop; an exit without a share is read on its arrow. Shown again for its next exit (lot J10),
 * it says that exit only.
 */
function decisionOf(step: StepView, stop: number, context: ScriptContext): Sentence[] {
  const { map, names } = context;
  const share = (flowId: string) => map.value_stream.flows[flowId]?.share ?? null;
  const exits = exitsOf(map, step.id);
  const lines: Sentence[] = [];
  for (const exit of context.tour.stops[stop]?.again === true ? [] : exits.slice(0, 3)) {
    const label = names.flow(exit.id)?.text ?? '';
    const part = share(exit.id);
    if (label !== '' && part !== null) {
      lines.push(sentenceOf(context, [flowLanguage(context, exit)], (wording) => wording.t('presenter.say.decision_exit', { label, share: percentText(part, wording.language) })));
    }
  }
  return [...lines, ...takenOf(step, stop, context)];
}

/** The exit a decision or an inclusive gateway takes from this stop, said when it has several and this one is named on its arrow. */
function takenOf(step: StepView, stop: number, context: ScriptContext): Sentence[] {
  const taken = context.tour.stops[stop]?.next?.flows[0];
  const flow = context.map.flows.find((candidate) => candidate.id === taken && candidate.source_step_id === step.id);
  const label = flow === undefined ? '' : context.names.flow(flow.id)?.text ?? '';
  if (flow === undefined || label === '' || exitsOf(context.map, step.id).length <= 1) return [];
  return [sentenceOf(context, [flowLanguage(context, flow)], (wording) => wording.t('presenter.say.decision_followed', { label }))];
}

/** What a stop says by the type of its step, never its type the shape tells (a start, an end, a join, a wait); the facts of a step with content. */
function stepLines(step: StepView, stop: number, context: ScriptContext): Sentence[] {
  const { map, t } = context;
  const said = (text: string) => plain(context, text);
  const forward = (flows: Schema<'FlowView'>[]) => flows.filter((flow) => !isBack(map, flow)).length;
  const exits = forward(map.flows.filter((flow) => flow.source_step_id === step.id));
  switch (step.type) {
    case 'start': {
      const volume = map.value_stream.steps[step.id]?.entry_volume ?? null;
      return volume === null ? [] : [said(t('presenter.say.start_volume', { value: casesText(volume, context.language) }))];
    }
    case 'end':
      return [];
    case 'decision':
      return decisionOf(step, stop, context);
    // The rule of a gateway that splits, which its sign does not tell a room: all the branches, or some of them.
    case 'parallel':
      return exits > 1 ? [said(t('presenter.say.split', { count: exits }))] : [];
    // Shown again for its next exit, it says that exit only, as a decision does (lot J10, independent review, M2).
    case 'inclusive':
      return [...(exits > 1 && context.tour.stops[stop]?.again !== true ? [said(t('presenter.say.inclusive'))] : []), ...takenOf(step, stop, context)];
    default:
      // Several exits without a gateway: the core counts them as a parallel split, and every branch is told (lot J10).
      return [...(hasContent(step.type) ? factsOf(step, context) : []), ...(exits > 1 ? [said(t('presenter.say.split', { count: exits }))] : [])];
  }
}

/**
 * What a passage says, flow after flow among those it lights, in their order (the exits of a split leave together, lot
 * J10): the comment of presentation of the flow in the language shown when it has one (lot J10, asked by the project
 * owner: a text of one's own on a handoff, as on a step), else the handoff the core counts there. The way back is seen
 * as the light goes back, what it carries flies beside the light.
 */
function passageLines(stop: number, context: ScriptContext): Sentence[] {
  const { map, names } = context;
  const lit = context.tour.stops[stop]?.next?.flows ?? [];
  const laneIdOf = (stepId: string) => names.step(stepId)?.laneId ?? '';
  const laneOf = (stepId: string) => names.lane(laneIdOf(stepId))?.name ?? '';
  const lines: Sentence[] = [];
  for (const id of lit) {
    const typed = commentIn(id, context);
    const flow = typed === null && map.value_stream.handoffs.flows.includes(id) ? map.flows.find((candidate) => candidate.id === id) : undefined;
    const relay = flow === undefined ? null : sentenceOf(
      context, [laneLanguage(context, laneIdOf(flow.source_step_id)), laneLanguage(context, laneIdOf(flow.target_step_id))],
      (wording) => wording.t('presenter.say.relay', { from: laneOf(flow.source_step_id), to: laneOf(flow.target_step_id) }),
    );
    // Two flows lit together between the same two actors are one handoff said (independent review, M3).
    if (typed !== null) lines.push(...typed);
    else if (relay !== null && !lines.some((line) => line.text === relay.text)) lines.push(relay);
  }
  return lines;
}

/**
 * The opening: the steps told (each one once, a decision shown again counts for none), the entries of the map when the
 * tour tells several (lot J10), the actors met, the lead time end to end when the core knows it whole.
 */
function openingLines(context: ScriptContext): string[] {
  const { map, t, tour, language } = context;
  const told = new Set(tour.stops.map((stop) => stop.stepId));
  const actors = new Set([...told].map((id) => stepOf(map, id)?.lane_id));
  const entries = entriesOf(map).filter((id) => told.has(id)).length;
  const path = map.value_stream.main_path;
  return [
    t('presenter.say.opening_count', { count: told.size }), ...(entries > 1 ? [t('presenter.say.opening_entries', { count: entries })] : []),
    t('presenter.say.opening_actors', { count: actors.size }),
    ...(path?.lead_complete === true ? [t('presenter.say.opening_lead', { lead: leadOf(path.lead_hours, map, language) })] : []),
    t('presenter.say.opening_follow'),
  ];
}

/**
 * The lead time for the work: of the tour shown, the figures of its counters, when it is not the main path (a presentation
 * from a step, a branch chosen) and knows all its figures; of the main path end to end, when it knows them.
 */
function leadWorkLines(context: ScriptContext): string[] {
  const { map, tour, t, language } = context;
  const path = map.value_stream.main_path;
  const whole = path !== null && path.lead_complete && path.work_complete;
  const shown = countersAt(map, tour, tour.stops.length - 1);
  const figures = (lead: number, work: number) => ({ lead: leadOf(lead, map, language), work: workOf(work, language) });
  const said = (key: string, lead: number, work: number) => t(key, figures(lead, work));
  // The same figures as said: the tour is the main path, said once.
  const same = whole && JSON.stringify(figures(shown.leadHours, shown.workMinutes)) === JSON.stringify(figures(path.lead_hours, path.work_minutes));
  if (same) return [said('presenter.say.closing_lead_work', path.lead_hours, path.work_minutes)];
  return [
    ...(shown.complete ? [said('presenter.say.closing_tour_lead_work', shown.leadHours, shown.workMinutes)] : []),
    ...(whole ? [said('presenter.say.closing_path_lead_work', path.lead_hours, path.work_minutes)] : []),
  ];
}

/** The closing: the lead time for the work and the share of the work, the handoffs, the open pain points and the time they lose. */
function closingLines(context: ScriptContext): string[] {
  const { map, t, language } = context;
  const path = map.value_stream.main_path;
  const whole = path !== null && path.lead_complete && path.work_complete;
  const { totals, handoffs } = map.value_stream;
  return [
    t('presenter.say.closing_end'),
    ...leadWorkLines(context),
    ...(whole && path.work_ratio !== undefined && path.work_ratio !== null ? [t('presenter.say.closing_ratio', { share: percentText(path.work_ratio, language) })] : []),
    ...(handoffs.count > 0 ? [t('presenter.say.closing_relays', { count: handoffs.count })] : []),
    ...(totals.open_pain_points > 0 ? [t('presenter.say.closing_pains', { count: totals.open_pain_points })] : []),
    ...(totals.lost_hours_per_month > 0 ? [t('presenter.say.closing_lost', { lost: quantity(totals.lost_hours_per_month, 'hour', language) })] : []),
  ];
}

/** The lines of a comment of presentation as said: one a line written, the empty ones left out (ADR 099). */
export function commentLines(text: string): string[] {
  return text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line !== '');
}

/**
 * The comment of presentation of a step in the language shown (ADR 099 revised), its original or its translation: what
 * the presenter wrote is said instead of the sentences of the step; without a line in that language, the sentences of
 * the step are said.
 */
function commentOf(step: StepView, context: ScriptContext): Sentence[] | null {
  return commentIn(step.id, context);
}

/**
 * The comment of a step or of a flow in the language shown, as said; null without a line in that language (ADR 099,
 * point 4: the subject then keeps its own sentences, a line of another language is never said in its place). Each
 * sentence is of the language of its line.
 */
function commentIn(subjectId: string, context: ScriptContext): Sentence[] | null {
  const comment = context.comments?.[subjectId]?.find((line) => sameLanguage(line.language, context.language));
  return comment === undefined ? null : commentLines(comment.text).map((text) => ({ text, actualLanguage: comment.language, source: 'comment', t: context.t }));
}

/**
 * The sentences of a scene before they are cut into subtitles, each with the language it is really written in (task
 * 13.29): one fact a sentence, a comment one line written a sentence, each whole. Made from the facts of the map and
 * the comments of presentation alone (`SegmentSource`).
 */
export function sceneSaid(scene: Scene, context: ScriptContext): Sentence[] {
  if (scene.kind === 'opening') return openingLines(context).map((text) => plain(context, text));
  if (scene.kind === 'closing') return closingLines(context).map((text) => plain(context, text));
  if (scene.kind === 'passage') return passageLines(scene.stop, context);
  const shown = context.tour.stops[scene.stop];
  const step = stepOf(context.map, shown?.stepId ?? '');
  // A decision shown again says the exit it now takes, not its comment a second time (lot J10).
  return step === undefined ? [] : (shown?.again === true ? null : commentOf(step, context)) ?? stepLines(step, scene.stop, context);
}

/** The texts of the sentences of a scene (lot 10): what a slide writes, one sentence a paragraph. */
export function sceneSentences(scene: Scene, context: ScriptContext): string[] {
  return sceneSaid(scene, context).map((sentence) => sentence.text);
}

/** The sentences of a scene, cut into subtitles, each with its real language. */
export function scriptOf(scene: Scene, context: ScriptContext): Script {
  return scriptFrom(sceneSaid(scene, context).flatMap(segmentsOf));
}
