// pptxDeck.ts
// The slides of a presentation as a model (decision 158), written from what the presentation and the video read already: the title of the map, a slide per stop of the tour (its name, its sentences whole, their size by their width, its notes and the next step), before and after where it is offered, the summary; every title of the file its own; each text in the language it is written in, the classification in the language of the interface.

import type { Schema } from '../../../api/client.ts';
import { aside, factSeparator, listed } from '../../../shared/i18n/assembly.ts';
import type { Translate } from '../../../shared/i18n/i18n.ts';
import { isWrittenIn, localizedName } from '../../../shared/i18n/localizedName.ts';
import { gapRowsOf, type GapRow } from '../../milestones/model/gap.ts';
import { stepLabel } from '../model/mapLayout.ts';
import { settledChangeOf, type SettledRow } from '../model/snapshots.ts';
import { sceneSentences, type CommentLine, type Scene, type ScriptContext } from '../presenter/model/script.ts';
import { widthOf } from '../presenter/model/subtitles.ts';
import { scriptContextOf, type VideoTimeline } from '../video/videoTimeline.ts';
import type { PptxDeck, PptxLook, PptxSlide } from './pptxParts.ts';
import type { PptxParagraph, PptxPortion } from './pptxXml.ts';

/** A language and its texts. */
export interface DeckLanguage {
  readonly language: string;
  readonly t: Translate;
}

/** Before and after as the presentation offers it (listMilestones), and the comparison read when it is offered (compareStates); none read else. */
export interface DeckBeforeAfter {
  readonly offered: boolean;
  readonly comparison: { readonly indicators: readonly Schema<'IndicatorChange'>[]; readonly role: Schema<'MemberRole'> } | null;
}

/**
 * What the slides are written from, all of it read already: the timeline of the video (its map bounded, its layout and
 * its tour in the language shown, one scene per stop), the comments read strictly, the classification written in the
 * language of the interface, before and after, the role of the reader in the project, the codes shown or not, the colours.
 */
export interface DeckInput {
  readonly timeline: Pick<VideoTimeline, 'map' | 'layout' | 'tour' | 't' | 'language' | 'scenes'>;
  readonly comments: Readonly<Record<string, readonly CommentLine[]>>;
  readonly classification: string;
  readonly beforeAfter: DeckBeforeAfter;
  readonly role: Schema<'MemberRole'>;
  readonly ui: DeckLanguage;
  readonly codes: boolean;
  readonly look: PptxLook;
}

type StepScene = Extract<Scene, { kind: 'step' }>;

const paragraph = (text: string, language: string, size?: number): PptxParagraph => ({ portions: [size === undefined ? { text, language } : { text, language, size }] });
const paragraphs = (sentences: readonly string[], language: string, size?: number): PptxParagraph[] => sentences.map((sentence) => paragraph(sentence, language, size));

/** The size of the text of a stop by its width in columns (a wide sign two): 16 points up to 350, 14 up to 600, 12 beyond (point 3). */
function sizeOf(sentences: readonly string[]): number {
  const width = sentences.reduce((sum, sentence) => sum + widthOf(sentence), 0);
  return width <= 350 ? 1600 : width <= 600 ? 1400 : 1200;
}

/** The title slide: the code of the project and the name of the map, in the language the name is written in; the opening in its notes. */
function titleSlide(input: DeckInput, context: ScriptContext): { readonly title: string; readonly slide: PptxSlide } {
  const { map, language } = input.timeline;
  const named = { name: map.name, source_language: map.source_language, name_translations: map.translations };
  const title = `${map.project_code} - ${localizedName(named, language)}`;
  const opening = sceneSentences({ kind: 'opening' }, context);
  const slide: PptxSlide = { kind: 'title', title: [paragraph(title, isWrittenIn(named, language) ? language : map.source_language)], ...(opening.length > 0 ? { notes: paragraphs(opening, language) } : {}) };
  return { title, slide };
}

/** The name of the step of a stop as the map shows it (its layout figure), and the language it is written in: the language shown, else its own. */
function nameOf(input: DeckInput, stepId: string): { readonly label: string; readonly language: string; readonly code: string } {
  const { map, layout, language } = input.timeline;
  const figure = layout.steps.find((each) => each.step.id === stepId);
  const step = figure?.step ?? map.steps.find((each) => each.id === stepId);
  if (step === undefined) throw new Error(`a stop without its step: ${stepId}`);
  const label = figure?.label ?? stepLabel(step, language);
  const untranslated = figure?.untranslated ?? !isWrittenIn({ name: step.label, source_language: step.source_language, name_translations: step.translations }, language);
  return label === '' ? { label: step.code, language, code: step.code } : { label, language: untranslated ? step.source_language : language, code: step.code };
}

/** A stop: its name (its code before it when the map shows codes), its picture described, its sentences whole; its notes, then the next step and the passage. */
function stopSlide(input: DeckInput, context: ScriptContext, scene: StepScene, passage: Scene | undefined): PptxSlide {
  const { timeline, ui } = input;
  const shown = timeline.language;
  const stepId = timeline.tour.stops[scene.stop]?.stepId ?? '';
  const name = nameOf(input, stepId);
  const title: PptxPortion[] = input.codes && name.code !== '' && name.label !== name.code
    ? [{ text: `${name.code}${factSeparator(timeline.t)}`, language: shown }, { text: name.label, language: name.language }]
    : [{ text: name.label, language: name.language }];
  const sentences = sceneSentences(scene, context);
  const next = passage === undefined ? [] : [paragraph(ui.t('presenter.bar.next'), ui.language), ...paragraphs(sceneSentences(passage, context), shown)];
  const notes = [...paragraphs(sentences, shown), ...next];
  return {
    kind: 'stop', title: [{ portions: title }], description: ui.t('pptx.image_alt', { name: name.label, classification: input.classification }),
    ...(sentences.length > 0 ? { text: paragraphs(sentences, shown, sizeOf(sentences)) } : {}), ...(notes.length > 0 ? { notes } : {}),
  };
}

/** A mark no translation carries, to read where the main text goes in a sentence of the interface. */
const MAIN = '\uE002';

/** The text of the title of a slide, as a reader of the file reads it. */
const titleText = (slide: PptxSlide): string => slide.title.map((each) => each.portions.map((portion) => portion.text).join('')).join('\n').trim();

/** A slide whose title carries the number given by `pptx.title_again`, in the portion of its last words (the name; the code stays apart). */
function numbered(slide: PptxSlide, t: Translate, number: number): PptxSlide {
  const last = slide.title.at(-1);
  const portion = last?.portions.at(-1);
  if (last === undefined || portion === undefined) return slide;
  const text = t('pptx.title_again', { title: MAIN, number }).replace(MAIN, () => portion.text);
  return { ...slide, title: [...slide.title.slice(0, -1), { ...last, portions: [...last.portions.slice(0, -1), { ...portion, text }] }] };
}

/**
 * Every title of a file its own (decision 158, amendment of 20/12/2026): a title already taken by an earlier slide takes the
 * first free number, one no slide of the file carries, the first keeping its own; the number in the texts of the title, those
 * of the interface for a fixed title.
 */
function ownTitles(slides: readonly PptxSlide[], textsOf: (slide: PptxSlide) => Translate): PptxSlide[] {
  const taken = new Set(slides.map(titleText));
  const kept = new Set<string>();
  return slides.map((slide) => {
    const text = titleText(slide);
    if (text === '' || !kept.has(text)) {
      kept.add(text);
      return slide;
    }
    // Some number in as many tries as there are titles taken is free, unless the text of the number writes no number.
    for (let number = 2; number <= taken.size + 2; number += 1) {
      const again = numbered(slide, textsOf(slide), number);
      if (!taken.has(titleText(again))) {
        taken.add(titleText(again));
        return again;
      }
    }
    throw new Error(`a title that cannot be made its own: ${text}`);
  });
}

/**
 * The gap of a row, in the order of the screen, whole in the language shown: the gain, its share and its way; else the
 * word of its state. A slide is read by the audience of the map: no line of the table mixes two languages.
 */
function gapParagraph(row: SettledRow<GapRow>, ui: DeckLanguage): PptxParagraph {
  const shown = ui.language;
  const word = (key: string): PptxParagraph => paragraph(ui.t(key), ui.language);
  if (row.unchanged || row.state === 'unchanged') return word('comparison.gap.unchanged');
  if (row.state === 'not_comparable') return word('comparison.gap.not_comparable');
  if (row.state === 'unknown') return word('comparison.gap.unknown');
  const [before = '', after = ''] = row.share === null ? ['', ''] : aside(MAIN, ui.t('comparison.gap.share', { share: row.share }), ui.t).split(MAIN);
  const way = row.better === null ? '' : listed(['', ui.t(row.better ? 'snapshots.better' : 'snapshots.worse')], ui.t);
  const portions = [[before, ui.language], [row.gain ?? '', shown], [after, ui.language], [way, ui.language]] as const;
  return { portions: portions.filter(([text], index) => text !== '' || index === 1).map(([text, language]) => ({ text, language })) };
}

/**
 * Before and after, only where the presentation offers it: the twelve indicators of the screen, settled as on the screen;
 * the sentence of a contributor under them. Offered without its comparison, the deck is refused, never written without
 * the slide (point 7: a reading that fails stops the export).
 */
function beforeAfterSlide(input: DeckInput): PptxSlide | null {
  const { offered, comparison } = input.beforeAfter;
  if (!offered) return null;
  if (comparison === null) throw new Error('before and after offered without its comparison');
  const { timeline, ui } = input;
  const shown = timeline.language;
  const writing = { language: shown, workdayHours: timeline.map.value_stream.work_time.workday_hours, t: timeline.t };
  // The rows speak the language shown, words of the gap included; the title and the headers stay with the interface.
  const body: DeckLanguage = { language: shown, t: timeline.t };
  const value = (text: string | null): PptxParagraph[] => [paragraph(text ?? body.t('comparison.gap.unknown'), shown)];
  const rows = gapRowsOf(comparison.indicators, writing).map((row) => settledChangeOf(row, shown))
    .map((row) => [[paragraph(row.name, shown)], value(row.before), value(row.after), [gapParagraph(row, body)]]);
  const header = ['snapshots.indicator', 'comparison.before', 'comparison.after', 'snapshots.gain'].map((key) => [paragraph(ui.t(key), ui.language)]);
  const contributor = input.role === 'contributor' || comparison.role === 'contributor';
  return {
    kind: 'table', title: [paragraph(ui.t('comparison.before_after_title'), ui.language)], table: { columns: [3, 2, 2, 3], rows: [header, ...rows] },
    ...(contributor ? { caption: [paragraph(body.t('comparison.contributor'), shown)] } : {}),
  };
}

/** The deck of a presentation: the title, a slide per stop of the tour in its order, before and after where offered, the summary. */
export function deckOf(input: DeckInput): PptxDeck {
  const { timeline, ui } = input;
  const context = scriptContextOf(timeline, input.comments);
  const scenes = timeline.scenes.map((plan) => plan.scene);
  const stops = scenes.flatMap((scene, index): PptxSlide[] => {
    if (scene.kind !== 'step') return [];
    const next = scenes[index + 1];
    return [stopSlide(input, context, scene, next?.kind === 'passage' && next.stop === scene.stop ? next : undefined)];
  });
  if (stops.length === 0) throw new Error('a presentation without a stop has no slides');
  const { title, slide } = titleSlide(input, context);
  const closing = sceneSentences({ kind: 'closing' }, context);
  // A summary without a sentence keeps its title alone: the writer draws no text box for an empty text.
  const summary: PptxSlide = {
    kind: 'text', title: [paragraph(ui.t('presenter.bar.summary'), ui.language)], text: paragraphs(closing, timeline.language),
    ...(closing.length > 0 ? { notes: paragraphs(closing, timeline.language) } : {}),
  };
  const table = beforeAfterSlide(input);
  // The titles of the map (its name, the names of its steps) in the texts of the language shown; the fixed titles in those of the interface.
  const slides = ownTitles([slide, ...stops, ...(table === null ? [] : [table]), summary], (each) => (each.kind === 'table' || each.kind === 'text' ? ui.t : timeline.t));
  return { title, classification: { text: input.classification, language: ui.language }, slides, look: input.look };
}
