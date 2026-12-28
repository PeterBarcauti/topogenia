// sheetContent.ts
// The content of the summary sheet of an improvement by the before state (ADR 156 points 5 to 8): an origin or a milestone, its six blocks; a photo or a reference, what it keeps and the mentions of what it does not; none, the proposal, its theme, its situation in one column of the twelve indicators read by the role, its causes and countermeasures, nothing after. The band, each text with its language (B8). No figure of the core computed here but by chargeDifference and the counts of lines; nothing read by the person.

import type { Schema } from '../../../../api/client.ts';
import { isWrittenIn, localizedName } from '../../../../shared/i18n/localizedName.ts';
import type { MilestoneView, StateComparisonView, StateMapView } from '../../../milestones/api/milestonesApi.ts';
import { sideTitle } from '../../../milestones/model/gap.ts';
import { changeRowsOf, indicatorValuesOf, settledChangeOf, snapshotDate } from '../../model/snapshots.ts';
import type { StreamWriting } from '../../model/valueStream.ts';
import { chargeDifference, type ChargeDifference, type ChargeSide } from './chargeDifference.ts';
import { causesOf, measuresOf, nextStepsOf, painPointCounts, writtenHours, type SheetPainPoint, type SheetText } from './sheetPainPoints.ts';

type MapView = Schema<'MapView'>;
type IndicatorChange = Schema<'IndicatorChange'>;
type PainPointLine = Schema<'StatePainPointLine'>;

/** What every sheet is given: the project read, its milestones, the writing of the interface, the language the maps are shown in, the day, the rate and its currency, the qualitative effect typed. */
export interface SheetCommon {
  readonly project: Pick<Schema<'ProjectDetail'>, 'code' | 'name' | 'source_language' | 'name_translations' | 'description' | 'classification'>;
  /** The description of the project in the language shown when it is translated (lot 13); absent, the one of the project as it was written. */
  readonly description?: SheetText | null;
  readonly milestones: readonly MilestoneView[];
  readonly writing: StreamWriting;
  readonly shown: string;
  readonly date: Date;
  /** Hours to money: used only with a currency, and when chargeDifference retains it. */
  readonly rate: number | null;
  readonly currency: string | null;
  readonly qualitative: string;
}

/** The pain points now: the comparison of the current state with itself, without indicators (ADR 155 point 6), and the role it gives. */
type PresentReads = Pick<StateComparisonView, 'role' | 'after_pain_points'>;

/** An origin or a milestone: its comparison with now, indicators asked, and the root map of each side with its charge. */
export interface StateReads {
  readonly kind: 'state';
  readonly comparison: Pick<StateComparisonView, 'before' | 'after' | 'role' | 'difference' | 'indicators' | 'before_pain_points' | 'after_pain_points'>;
  readonly beforeMap: StateMapView;
  readonly afterMap: StateMapView;
}

/** A photo or the reference of a target state: what the role reads of it (never `changes`, read by the person), and the pain points now. */
export interface PhotoReads {
  readonly kind: 'photo';
  readonly photo: Pick<Schema<'SnapshotView'>, 'label' | 'origin' | 'created_at' | 'updated_at' | 'changes_by_role'>;
  readonly present: PresentReads;
}

/** None, the proposal: the indicators now read by the role (never `current`, read by the person), the pain points now, the root map now. */
export interface NoneReads {
  readonly kind: 'none';
  readonly snapshots: Pick<Schema<'SnapshotsView'>, 'current_by_role'>;
  readonly present: PresentReads;
  readonly currentMap: StateMapView;
}

/** What the sheet reads, by its before state (ADR 156 point 6). */
export type SheetReads = StateReads | PhotoReads | NoneReads;

/** The six blocks of the sheet, in their order. */
export type BlockKey = 'theme' | 'situation' | 'causes' | 'measures' | 'effect' | 'next';

/** A row of a table: its cells; a part of the lead time, set in under its name; what its gap says (unchanged, better, worse), or nothing. */
export interface SheetRow {
  readonly cells: readonly SheetText[];
  readonly part: boolean;
  readonly said: SheetText | null;
}

/** A part of a block: the thumbnail of a root map, a table, pain points as a list or a table, a heading, a text, a note. */
export type SheetPart =
  | { readonly kind: 'thumbnail'; readonly map: MapView }
  | { readonly kind: 'table'; readonly head: readonly SheetText[]; readonly rows: readonly SheetRow[] }
  | { readonly kind: 'pain_points'; readonly layout: 'list' | 'table'; readonly items: readonly SheetPainPoint[] }
  | { readonly kind: 'heading' | 'text' | 'note'; readonly text: SheetText };

/** A block: its key, its title, its parts. */
export interface SheetBlock {
  readonly key: BlockKey;
  readonly title: SheetText;
  readonly parts: readonly SheetPart[];
}

/** The band: « CODE - name », the two sides or the banner of a proposal, the day, the classification, the last milestone or none. */
export interface SheetBand {
  readonly project: SheetText;
  readonly sides: readonly SheetText[];
  readonly date: SheetText;
  readonly classification: SheetText;
  readonly milestone: SheetText | null;
}

/** The content of the sheet: its band and its blocks. */
export interface ImprovementSheetContent {
  readonly band: SheetBand;
  readonly blocks: readonly SheetBlock[];
}

/** The titles of the blocks: literal keys, so that the check of the keys reads them. */
const TITLES: Readonly<Record<BlockKey, string>> = {
  theme: 'improvement_sheet.blocks.theme', situation: 'improvement_sheet.blocks.situation', causes: 'improvement_sheet.blocks.causes',
  measures: 'improvement_sheet.blocks.measures', effect: 'improvement_sheet.blocks.effect', next: 'improvement_sheet.blocks.next',
};

/** The sentence of a gap not established, by the side whose charge is incomplete (ADR 136 point 3). */
const NOT_ESTABLISHED = {
  before: 'improvement_sheet.not_established.before', after: 'improvement_sheet.not_established.after', both: 'improvement_sheet.not_established.both',
} as const;

/** The writing of one sheet: the interface, then each text with the language it is written in. */
class Writer {
  readonly language: string;

  constructor(readonly common: SheetCommon) {
    this.language = common.writing.language;
  }

  /** A text of the interface: a key translated, in the language of the interface. */
  say(key: string, options?: Record<string, unknown>): SheetText {
    return { text: this.common.writing.t(key, options), language: this.language };
  }

  /** A text typed or computed, written in the language of the interface. */
  plain(text: string): SheetText {
    return { text, language: this.language };
  }

  /** A count, in the digits of the language of the interface. */
  count(value: number): string {
    return new Intl.NumberFormat(this.language).format(value);
  }

  /** The name of the project in the language shown: its translation when there is one, else its name in its language of origin. */
  projectName(): SheetText {
    const { project, shown } = this.common;
    return { text: localizedName(project, shown), language: isWrittenIn(project, shown) ? shown : project.source_language };
  }

  block(key: BlockKey, parts: readonly SheetPart[]): SheetBlock {
    return { key, title: this.say(TITLES[key]), parts };
  }
}

/** The theme: the description of the project in the language shown, else in its language of origin; without one, its name in the language shown. */
function themeOf(writer: Writer): SheetBlock {
  const { project, description } = writer.common;
  const text = description ?? (project.description === null ? writer.projectName() : { text: project.description, language: project.source_language });
  return writer.block('theme', [{ kind: 'text', text }]);
}

/** The table of one state (ADR 156 point 6): an indicator and its value, an unknown value by the word unknown, never a figure; no gap. */
function valueTable(writer: Writer, rows: readonly { readonly name: string; readonly part: boolean; readonly value: string | null }[]): SheetPart {
  const unknown = writer.say('comparison.gap.unknown');
  return {
    kind: 'table', head: [writer.say('snapshots.indicator'), writer.say('export.stream.value')],
    rows: rows.map((row) => ({ cells: [writer.plain(row.name), row.value === null ? unknown : writer.plain(row.value)], part: row.part, said: null })),
  };
}

/** The values before of the indicators of a comparison, one column: the situation of a milestone or a photo. */
function beforeTable(writer: Writer, changes: readonly IndicatorChange[]): SheetPart {
  return valueTable(writer, changeRowsOf(changes, writer.common.writing).map((row) => ({ name: row.name, part: row.part, value: row.before })));
}

/** The twelve indicators compared (ADR 156 point 3): before, after, the gap settled; an unknown value or gap by the word unknown. */
function changeTable(writer: Writer, changes: readonly IndicatorChange[]): SheetPart {
  const unknown = writer.say('comparison.gap.unknown');
  const cell = (text: string | null): SheetText => (text === null ? unknown : writer.plain(text));
  const rows = changeRowsOf(changes, writer.common.writing).map((row): SheetRow => {
    const settled = settledChangeOf(row, writer.language);
    const said = settled.unchanged ? 'comparison.gap.unchanged' : settled.better === null ? null : settled.better ? 'snapshots.better' : 'snapshots.worse';
    return { cells: [writer.plain(row.name), cell(row.before), cell(row.after), cell(settled.gain)], part: row.part, said: said === null ? null : writer.say(said) };
  });
  return {
    kind: 'table', head: [writer.say('snapshots.indicator'), writer.say('comparison.before'), writer.say('comparison.after'), writer.say('snapshots.gain')], rows,
  };
}

/** A charge in hours, marked a minimum when one of its steps has no workload. */
function chargeText(writer: Writer, side: ChargeSide): string {
  const hours = writtenHours(side.hours, writer.common.writing);
  return side.complete ? hours : writer.common.writing.t('stream.minimum', { value: hours });
}

/** A sum of money in the currency chosen, written by the formatter of the language of the interface. */
const moneyText = (writer: Writer, value: number, currency: string): string => new Intl.NumberFormat(writer.language, { style: 'currency', currency }).format(value);

/** The sentences of the hours and the money of an established gap (ADR 136 points 2 to 4). */
function savedTexts(writer: Writer, difference: ChargeDifference): SheetPart[] {
  const { rate, currency, writing } = writer.common;
  if (difference.monthHours === null || difference.yearHours === null) return [];
  const [hours, money] = difference.kind === 'increase' ? ['improvement_sheet.charge_increase', 'improvement_sheet.cost_increase']
    : difference.atLeast ? ['improvement_sheet.hours_saved_at_least', 'improvement_sheet.money_saved_at_least'] : ['improvement_sheet.hours_saved', 'improvement_sheet.money_saved'];
  const parts: SheetPart[] = [{ kind: 'text', text: writer.say(hours, { month: writtenHours(difference.monthHours, writing), year: writtenHours(difference.yearHours, writing) }) }];
  if (difference.money !== null && currency !== null && rate !== null) {
    parts.push({ kind: 'text', text: writer.say(money, { amount: moneyText(writer, difference.money, currency), rate: moneyText(writer, rate, currency) }) });
  }
  return parts;
}

/** The two charges with their mark, then the hours saved or the increase and their money, or why the gap is not established. */
function chargeParts(writer: Writer, reads: StateReads): SheetPart[] {
  const sideOf = (map: StateMapView): ChargeSide => ({ hours: map.view.value_stream.totals.charge_hours, complete: map.view.value_stream.totals.charge_complete });
  const [before, after] = [sideOf(reads.beforeMap), sideOf(reads.afterMap)];
  const { rate, currency } = writer.common;
  const difference = chargeDifference(before, after, currency === null ? null : rate);
  const charge: SheetPart = { kind: 'text', text: writer.say('improvement_sheet.charge', { before: chargeText(writer, before), after: chargeText(writer, after) }) };
  if (difference.kind === 'not_established') return [charge, { kind: 'text', text: writer.say(NOT_ESTABLISHED[difference.incomplete ?? 'both']) }];
  return [charge, ...savedTexts(writer, difference)];
}

/** The steps removed, added and changed, read in the counts of the comparison. */
function stepCounts(writer: Writer, counts: StateComparisonView['difference']['counts']): SheetPart {
  const of = (nature: Schema<'ChangeNature'>) => writer.count(counts.find((count) => count.object === 'step' && count.nature === nature)?.count ?? 0);
  return { kind: 'text', text: writer.say('improvement_sheet.steps', { removed: of('removed'), added: of('added'), changed: of('changed') }) };
}

/** The qualitative effect typed, under its heading; nothing when none is typed. */
function qualitativeParts(writer: Writer): SheetPart[] {
  const typed = writer.common.qualitative.trim();
  return typed === '' ? [] : [{ kind: 'heading', text: writer.say('improvement_sheet.qualitative') }, { kind: 'text', text: writer.plain(typed) }];
}

/** The pain points as a list (causes, next steps) or a table (countermeasures). */
const painPoints = (layout: 'list' | 'table', items: readonly SheetPainPoint[]): SheetPart => ({ kind: 'pain_points', layout, items });

/** An origin or a milestone (ADR 156 point 6): the six blocks, the thumbnail of the root map before, the charge, the counts. */
function stateBlocks(writer: Writer, reads: StateReads): SheetBlock[] {
  const { comparison } = reads;
  const { writing } = writer.common;
  const before: readonly PainPointLine[] = comparison.before_pain_points ?? [];
  const after: readonly PainPointLine[] = comparison.after_pain_points ?? [];
  const changes = comparison.indicators ?? [];
  const counts = painPointCounts(before, after);
  const painPointLine: SheetPart = {
    kind: 'text',
    text: writer.say('improvement_sheet.pain_points', {
      closed: writer.count(counts.closed), reopened: writer.count(counts.reopened), added: writer.count(counts.added), open: writer.count(counts.stillOpen),
    }),
  };
  return [
    themeOf(writer),
    writer.block('situation', [{ kind: 'thumbnail', map: reads.beforeMap.view }, ...(comparison.indicators === null ? [] : [beforeTable(writer, changes)])]),
    writer.block('causes', [painPoints('list', causesOf(before, writing))]),
    writer.block('measures', [painPoints('table', measuresOf(before, after, writing))]),
    writer.block('effect', [
      { kind: 'heading', text: writer.say('improvement_sheet.quantitative') }, ...(comparison.indicators === null ? [] : [changeTable(writer, changes)]),
      ...chargeParts(writer, reads), painPointLine, stepCounts(writer, comparison.difference.counts), ...qualitativeParts(writer),
    ]),
    writer.block('next', [painPoints('list', nextStepsOf(after, writing))]),
  ];
}

/** The mentions of a photo (ADR 156 point 7): no map before; the regard of the facilitator, or the day a reference was refreshed. */
function photoNotes(writer: Writer, reads: PhotoReads): SheetPart[] {
  const { photo, present } = reads;
  const notes: SheetPart[] = [{ kind: 'note', text: writer.say('improvement_sheet.no_map_photo') }];
  if (photo.origin === 'baseline' && photo.updated_at !== null) {
    notes.push({ kind: 'note', text: writer.say('improvement_sheet.reference_refreshed', { date: snapshotDate(photo.updated_at, writer.language) }) });
  } else if (present.role !== 'facilitator') {
    notes.push({ kind: 'note', text: writer.say('improvement_sheet.photo_regard') });
  }
  return notes;
}

/** The open pain points a photo keeps, their count and their hours, from the values before of the comparison by the role: the plural chosen on the number, the count written in the digits of the language. */
function photoCauses(writer: Writer, changes: readonly IndicatorChange[]): SheetPart[] {
  const count = changes.find((change) => change.indicator === 'open_pain_points')?.before;
  const hours = changes.find((change) => change.indicator === 'lost_hours_per_month')?.before;
  if (count === undefined || count === null || hours === undefined || hours === null) return [];
  const replace = { count: writer.count(count), hours: writtenHours(hours, writer.common.writing) };
  return [{ kind: 'text', text: writer.say('improvement_sheet.causes_photo', { count, replace }) }];
}

/** A photo or a reference (ADR 156 points 6 and 7): the six blocks, its twelve indicators by the role, its mentions; no thumbnail, no hours saved nor money. */
function photoBlocks(writer: Writer, reads: PhotoReads): SheetBlock[] {
  const changes = reads.photo.changes_by_role;
  const after = reads.present.after_pain_points ?? [];
  const { writing } = writer.common;
  return [
    themeOf(writer),
    writer.block('situation', [...photoNotes(writer, reads), ...(changes === undefined ? [] : [beforeTable(writer, changes)])]),
    writer.block('causes', photoCauses(writer, changes ?? [])),
    writer.block('measures', [painPoints('table', measuresOf([], after, writing)), { kind: 'note', text: writer.say('improvement_sheet.measures_photo') }]),
    writer.block('effect', [
      { kind: 'heading', text: writer.say('improvement_sheet.quantitative') }, ...(changes === undefined ? [] : [changeTable(writer, changes)]),
      { kind: 'note', text: writer.say('improvement_sheet.effect_photo') }, ...qualitativeParts(writer),
    ]),
    writer.block('next', [painPoints('list', nextStepsOf(after, writing))]),
  ];
}

/**
 * None, the proposal (ADR 156 point 6): the theme; the situation now, its thumbnail and the twelve indicators of
 * current_by_role in one column, or no table at all when the member is missing, null or lacks one of the twelve; the
 * causes and the countermeasures of the pain points now; nothing after the countermeasures.
 */
function noneBlocks(writer: Writer, reads: NoneReads): SheetBlock[] {
  const indicators = reads.snapshots.current_by_role;
  const values = indicators === undefined || indicators === null ? null : indicatorValuesOf(indicators, writer.common.writing);
  const now = reads.present.after_pain_points ?? [];
  const { writing } = writer.common;
  return [
    themeOf(writer),
    writer.block('situation', [{ kind: 'thumbnail', map: reads.currentMap.view }, ...(values === null ? [] : [valueTable(writer, values)])]),
    writer.block('causes', [painPoints('list', causesOf(now, writing))]),
    writer.block('measures', [painPoints('table', measuresOf([], now, writing))]),
  ];
}

/** The name of the side before of a photo: a reference by its label and day, else a photo. */
function photoSide(writer: Writer, photo: PhotoReads['photo']): string {
  const options = { label: photo.label, date: snapshotDate(photo.created_at, writer.language) };
  return writer.common.writing.t(photo.origin === 'baseline' ? 'target.reference' : 'improvement_sheet.photo_side', options);
}

/** The sides of the band: before and after, each named; for none, the banner of the proposal in their place, neither before nor after. */
function sidesOf(writer: Writer, reads: SheetReads): SheetText[] {
  const { t } = writer.common.writing;
  const side = (key: 'comparison.before' | 'comparison.after', name: string) => writer.say('comparison.side_title', { side: t(key), name });
  if (reads.kind === 'none') return [writer.say('improvement_sheet.none')];
  if (reads.kind === 'photo') return [side('comparison.before', photoSide(writer, reads.photo)), side('comparison.after', t('comparison.current'))];
  const { before, after } = reads.comparison;
  return [side('comparison.before', sideTitle(before, writer.language, t)), side('comparison.after', sideTitle(after, writer.language, t))];
}

/** The band of the sheet: « CODE - name », the sides, the day and the classification as on the exports of a map, the last milestone. */
function bandOf(writer: Writer, reads: SheetReads): SheetBand {
  const { project, milestones, date, writing } = writer.common;
  const name = writer.projectName();
  // The latest by its moment read as a date, never as text: two forms of the same moment, an offset or a fraction of a second, compare as they are.
  const last = milestones.reduce<MilestoneView | null>((latest, milestone) => (latest === null || Date.parse(milestone.created_at) > Date.parse(latest.created_at) ? milestone : latest), null);
  return {
    project: { text: `${project.code} - ${name.text}`, language: name.language }, sides: sidesOf(writer, reads),
    date: writer.plain(new Intl.DateTimeFormat(writer.language, { dateStyle: 'long', timeStyle: 'short' }).format(date)),
    classification: writer.say('export.classification', { level: writing.t(`classification.${project.classification}`) }),
    milestone: last === null ? null : { text: last.name, language: project.source_language },
  };
}

/** The content of the sheet for the before state read (ADR 156 points 5 to 8). */
export function sheetContent(reads: SheetReads, common: SheetCommon): ImprovementSheetContent {
  const writer = new Writer(common);
  const blocks = reads.kind === 'state' ? stateBlocks(writer, reads) : reads.kind === 'photo' ? photoBlocks(writer, reads) : noneBlocks(writer, reads);
  return { band: bandOf(writer, reads), blocks };
}
