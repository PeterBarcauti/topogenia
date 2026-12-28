// sheetContent.test.ts
// The content of the summary sheet by the before state (ADR 156 points 5 to 8): the six blocks of an origin or a milestone; a photo or a reference with what it keeps and the mentions of what it does not; none, the proposal, its situation in one column of the twelve indicators read by the role, its causes and countermeasures, nothing after; the four cases of the charge and the rate; the language of each text; nothing read by the person.

import type { Schema } from '../../../../api/client.ts';
import { AFTER_WORKSHOP, BEFORE_WORKSHOP, ORIGIN } from '../../../../test/milestones.ts';
import {
  AFTER_PAIN_POINTS, BEFORE_PAIN_POINTS, CURRENT_BY_ROLE, PHOTO_INDICATORS, SHEET_MILESTONES, SHEET_PROJECT, changesOf, milestoneComparison, photoOf,
  presentComparison, referenceOf, sheetSideMap, sideOf, snapshotsOf,
} from '../../../../test/improvementSheet.ts';
import { changeRowsOf, snapshotDate } from '../../model/snapshots.ts';
import type { StreamWriting } from '../../model/valueStream.ts';
import {
  sheetContent, type BlockKey, type NoneReads, type PhotoReads, type SheetBlock, type SheetCommon, type ImprovementSheetContent, type SheetPart, type StateReads,
} from './sheetContent.ts';

type MemberRole = Schema<'MemberRole'>;

/** A translation that writes the key and its values, so that each text says where it comes from. */
const t = (key: string, options?: Record<string, unknown>): string => (options === undefined ? key : `${key} ${JSON.stringify(options)}`);
const writingIn = (language: string): StreamWriting => ({ language, workdayHours: 7, t });
const plain = (text: string): string => text.replace(/[\u00a0\u202f]/g, ' ');

const common = (overrides: Partial<SheetCommon> = {}): SheetCommon => ({
  project: SHEET_PROJECT, milestones: SHEET_MILESTONES, date: new Date('2026-12-18T10:00:00Z'), shown: 'fr',
  writing: writingIn('fr'), rate: null, currency: null, qualitative: '', ...overrides,
});

const stateReads = (before: readonly [number, boolean] = [120.5, true], after: readonly [number, boolean] = [98.25, true], comparison = milestoneComparison()): StateReads => ({
  kind: 'state', comparison, beforeMap: sheetSideMap(comparison.before, ...before), afterMap: sheetSideMap(comparison.after, ...after),
});
const photoReads = (photo = photoOf(), role: MemberRole = 'facilitator'): PhotoReads => ({ kind: 'photo', photo, present: presentComparison(role) });
const noneReads = (snapshots: NoneReads['snapshots'] = snapshotsOf()): NoneReads => ({
  kind: 'none', snapshots, present: presentComparison(), currentMap: sheetSideMap(sideOf(null), 98.25, true),
});

const blockOf = (content: ImprovementSheetContent, key: BlockKey): SheetBlock => {
  const found = content.blocks.find((block) => block.key === key);
  if (found === undefined) throw new Error(`no block ${key}`);
  return found;
};

/** A part in words: the map of a thumbnail, the head then each row of a table (a part set in), the codes of pain points, a text by its kind. */
function partTexts(part: SheetPart): string[] {
  if (part.kind === 'thumbnail') return [`thumbnail ${part.map.name}`];
  if (part.kind === 'table') {
    const row = (cells: readonly { readonly text: string }[]) => plain(cells.map((cell) => cell.text).join(' | '));
    return [row(part.head), ...part.rows.map((line) => `${line.part ? '> ' : ''}${row(line.cells)}${line.said === null ? '' : ` (${line.said.text})`}`)];
  }
  if (part.kind === 'pain_points') return [`${part.layout} ${part.items.map((item) => item.code.text).join(' ')}`];
  return [plain(`${part.kind} ${part.text.text}`)];
}
const textsOf = (block: SheetBlock): string[] => block.parts.flatMap(partTexts);

describe('the content of an origin or a milestone (ADR 156 point 6)', () => {
  it('an origin or a milestone gives the six blocks, the thumbnail of the root map before and the counts of steps of the comparison', () => {
    for (const milestone of [ORIGIN, BEFORE_WORKSHOP]) {
      const reads = stateReads(undefined, undefined, milestoneComparison({ before: sideOf(milestone) }));
      const content = sheetContent(reads, common());
      expect(content.blocks.map((block) => [block.key, block.title.text])).toEqual([
        ['theme', 'improvement_sheet.blocks.theme'], ['situation', 'improvement_sheet.blocks.situation'], ['causes', 'improvement_sheet.blocks.causes'],
        ['measures', 'improvement_sheet.blocks.measures'], ['effect', 'improvement_sheet.blocks.effect'], ['next', 'improvement_sheet.blocks.next'],
      ]);
      const situation = blockOf(content, 'situation');
      expect(situation.parts[0]).toEqual({ kind: 'thumbnail', map: reads.beforeMap.view });
      expect(textsOf(situation)).toHaveLength(1 + 1 + 12);
      expect(textsOf(blockOf(content, 'effect'))).toContain('text improvement_sheet.steps {"removed":"1","added":"2","changed":"3"}');
      expect(content.band.sides.map((side) => side.text)).toEqual([
        `comparison.side_title {"side":"comparison.before","name":"comparison.side_milestone {\\"name\\":\\"${milestone.name}\\",\\"date\\":\\"${snapshotDate(milestone.created_at, 'fr')}\\"}"}`,
        'comparison.side_title {"side":"comparison.after","name":"comparison.current"}',
      ]);
    }
  });

  it('the situation is the indicators before, the effect the twelve rows of the comparison settled, the pain points of both sides', () => {
    const content = sheetContent(stateReads(), common({ qualitative: 'Moins de relances.' }));
    expect(textsOf(blockOf(content, 'theme'))).toEqual(['text Demander, valider et archiver un congé.']);
    expect(textsOf(blockOf(content, 'situation')).slice(1, 4)).toEqual([
      'snapshots.indicator | export.stream.value', 'export.stream.totals.expected_lead | 4,5 stream.units.days', '> export.stream.totals.lead_handoff_wait | 1,7 stream.units.days',
    ]);
    const effect = textsOf(blockOf(content, 'effect'));
    expect(effect.slice(0, 2)).toEqual(['heading improvement_sheet.quantitative', 'snapshots.indicator | comparison.before | comparison.after | snapshots.gain']);
    // The remainder of the other waits and the true zeros are unchanged, written 0; an unknown value is said unknown.
    expect(effect.filter((text) => text.includes('(comparison.gap.unchanged)'))).toEqual([
      '> export.stream.totals.lead_other_wait | 36 stream.units.minutes | 36 stream.units.minutes | 0 (comparison.gap.unchanged)',
      'export.stream.totals.media_breaks | 3 | 3 | 0 (comparison.gap.unchanged)', 'snapshots.open_pain_points | 4 | 4 | 0 (comparison.gap.unchanged)',
    ]);
    expect(effect).toContain('export.stream.totals.rolled | comparison.gap.unknown | 72 % | comparison.gap.unknown');
    expect(effect).toContain('export.stream.totals.work_per_case | 1,6 stream.units.hours | 1,8 stream.units.hours | +15 stream.units.minutes (snapshots.worse)');
    expect(effect).toContain('text improvement_sheet.pain_points {"closed":"2","reopened":"1","added":"2","open":"2"}');
    expect(effect.slice(-2)).toEqual(['heading improvement_sheet.qualitative', 'text Moins de relances.']);
    expect(textsOf(blockOf(content, 'causes'))).toEqual(['list CONGES-I002 CONGES-I001 CONGES-I006 CONGES-I003']);
    expect(textsOf(blockOf(content, 'measures'))).toEqual(['table CONGES-I002 CONGES-I003 CONGES-I004 CONGES-I006 CONGES-I008 CONGES-I009 CONGES-I001 CONGES-I005']);
    expect(textsOf(blockOf(content, 'next'))).toEqual(['list CONGES-I002 CONGES-I004 CONGES-I006 CONGES-I008']);
  });
});

describe('the content of a photo (ADR 156 points 6 and 7)', () => {
  it('a photo gives no thumbnail, its mentions and the twelve indicators of changes_by_role, no hours saved nor money', () => {
    const photo = photoOf();
    const content = sheetContent(photoReads(photo), common({ rate: 45, currency: 'EUR' }));
    const byRole = changeRowsOf(photo.changes_by_role ?? [], writingIn('fr'));
    const situation = textsOf(blockOf(content, 'situation'));
    expect(situation.some((text) => text.startsWith('thumbnail'))).toBe(false);
    expect(situation.slice(0, 2)).toEqual(['note improvement_sheet.no_map_photo', 'snapshots.indicator | export.stream.value']);
    expect(situation.slice(2)).toEqual(byRole.map((row) => plain(`${row.part ? '> ' : ''}${row.name} | ${row.before ?? ''}`)));
    // The after column is the figures now read by the role: six relays, seven open pain points, never those of the person.
    const effect = textsOf(blockOf(content, 'effect'));
    expect(effect.filter((text) => /^(export\.stream\.totals\.handoffs|snapshots\.open_pain_points) \|/.test(text))).toEqual([
      'export.stream.totals.handoffs | 7 | 6 | −1 (snapshots.better)', 'snapshots.open_pain_points | 5 | 7 | +2 (snapshots.worse)',
    ]);
    expect(effect.filter((text) => text.startsWith('text') || text.startsWith('note'))).toEqual(['note improvement_sheet.effect_photo']);
    expect(textsOf(blockOf(content, 'causes'))).toEqual(['text improvement_sheet.causes_photo {"count":5,"replace":{"count":"5","hours":"18,5 stream.units.hours"}}']);
    expect(textsOf(blockOf(content, 'measures'))).toEqual(['table CONGES-I002 CONGES-I003 CONGES-I004 CONGES-I006 CONGES-I008 CONGES-I009', 'note improvement_sheet.measures_photo']);
    expect(textsOf(blockOf(content, 'next'))).toEqual(['list CONGES-I002 CONGES-I004 CONGES-I006 CONGES-I008']);
    expect(content.band.sides[0]?.text).toBe(`comparison.side_title {"side":"comparison.before","name":"improvement_sheet.photo_side {\\"label\\":\\"Avant l’atelier\\",\\"date\\":\\"${snapshotDate(photo.created_at, 'fr')}\\"}"}`);
  });

  it('the count of the open pain points of a photo is written in the digits of the language, its plural chosen on the number', () => {
    const many = photoOf({ changes_by_role: changesOf({ ...PHOTO_INDICATORS, open_pain_points: 1234 }, CURRENT_BY_ROLE) });
    const causes = textsOf(blockOf(sheetContent(photoReads(many), common()), 'causes'));
    expect(causes).toEqual(['text improvement_sheet.causes_photo {"count":1234,"replace":{"count":"1 234","hours":"18,5 stream.units.hours"}}']);
  });

  it('a photo asked by a contributor or a reader carries the regard of the facilitator, by a facilitator it does not', () => {
    const notes = (role: MemberRole) => textsOf(blockOf(sheetContent(photoReads(photoOf(), role), common()), 'situation')).filter((text) => text.startsWith('note'));
    expect(notes('contributor')).toEqual(['note improvement_sheet.no_map_photo', 'note improvement_sheet.photo_regard']);
    expect(notes('reader')).toEqual(['note improvement_sheet.no_map_photo', 'note improvement_sheet.photo_regard']);
    expect(notes('facilitator')).toEqual(['note improvement_sheet.no_map_photo']);
  });

  it('a reference never refreshed follows the rule of a photo', () => {
    const reference = referenceOf(null);
    const notes = (role: MemberRole) => textsOf(blockOf(sheetContent(photoReads(reference, role), common()), 'situation')).filter((text) => text.startsWith('note'));
    expect(notes('contributor')).toEqual(['note improvement_sheet.no_map_photo', 'note improvement_sheet.photo_regard']);
    expect(notes('reader')).toEqual(['note improvement_sheet.no_map_photo', 'note improvement_sheet.photo_regard']);
    expect(notes('facilitator')).toEqual(['note improvement_sheet.no_map_photo']);
    const side = sheetContent(photoReads(reference), common()).band.sides[0]?.text;
    expect(side).toBe(`comparison.side_title {"side":"comparison.before","name":"target.reference {\\"label\\":\\"État de la source\\",\\"date\\":\\"${snapshotDate(reference.created_at, 'fr')}\\"}"}`);
  });

  it('a refreshed reference carries its date for every role and never the regard', () => {
    const reference = referenceOf('2026-12-01T08:00:00Z');
    for (const role of ['facilitator', 'contributor', 'reader'] as const) {
      const notes = textsOf(blockOf(sheetContent(photoReads(reference, role), common()), 'situation')).filter((text) => text.startsWith('note'));
      expect(notes).toEqual(['note improvement_sheet.no_map_photo', `note improvement_sheet.reference_refreshed {"date":"${snapshotDate('2026-12-01T08:00:00Z', 'fr')}"}`]);
    }
  });
});

/** The twelve values of CURRENT_BY_ROLE, written in French in the unit of each indicator, the two unknown by the word unknown. */
const NONE_ROWS = [
  'export.stream.totals.expected_lead | 3,4 stream.units.days', '> export.stream.totals.lead_handoff_wait | 1,1 stream.units.days',
  '> export.stream.totals.lead_other_wait | comparison.gap.unknown', 'export.stream.totals.work_per_case | 1,8 stream.units.hours',
  'export.stream.totals.value_added_share | 50 %', 'export.stream.totals.value_coverage | comparison.gap.unknown', 'export.stream.totals.handoffs | 6',
  'export.stream.totals.handoffs_per_case | 1,2', 'export.stream.totals.media_breaks | 3', 'export.stream.totals.rolled | 72 %',
  'export.stream.totals.lost | 13,5 stream.units.hours', 'snapshots.open_pain_points | 7',
];

describe('the content of none, the proposal of an improvement (ADR 156 point 6)', () => {
  it('none gives the theme, the situation of the current map with the twelve indicators of current_by_role in one column, the causes and the measures, nothing after', () => {
    const reads = noneReads();
    const content = sheetContent(reads, common({ qualitative: 'Ignoré sans état d’avant.' }));
    expect(content.blocks.map((block) => block.key)).toEqual(['theme', 'situation', 'causes', 'measures']);
    const situation = blockOf(content, 'situation');
    expect(situation.parts[0]).toEqual({ kind: 'thumbnail', map: reads.currentMap.view });
    expect(textsOf(situation)).toEqual(['thumbnail Congés', 'snapshots.indicator | export.stream.value', ...NONE_ROWS]);
  });

  it('none prints twelve lines of an indicator and its value, and no gap', () => {
    const [table] = blockOf(sheetContent(noneReads(), common()), 'situation').parts.filter((part) => part.kind === 'table');
    if (table?.kind !== 'table') throw new Error('no table');
    expect(table.head.map((cell) => cell.text)).toEqual(['snapshots.indicator', 'export.stream.value']);
    expect(table.rows).toHaveLength(12);
    expect(table.rows.map((row) => [row.cells.length, row.said])).toEqual(Array.from({ length: 12 }, () => [2, null]));
    // A part of the lead time is set in under its name, never a line of its own more.
    expect(table.rows.map((row) => row.part)).toEqual([false, true, true, false, false, false, false, false, false, false, false, false]);
  });

  it('none prints the twelve values of current_by_role with no sign and no mark of better or worse', () => {
    const texts = textsOf(blockOf(sheetContent(noneReads(), common()), 'situation')).slice(2);
    expect(texts).toEqual(NONE_ROWS);
    expect(texts.filter((text) => /[+−-]|snapshots\.(better|worse)|comparison\.gap\.unchanged/.test(text.replace('export.stream.totals.', '')))).toEqual([]);
  });

  it('none prints the twelve values of current_by_role and has neither an effect block nor a next steps block, nor an empty before column', () => {
    const content = sheetContent(noneReads(), common({ rate: 45, currency: 'EUR', qualitative: 'Ignoré.' }));
    const all = content.blocks.flatMap(textsOf);
    expect(all.filter((text) => NONE_ROWS.includes(text))).toEqual(NONE_ROWS);
    expect(content.blocks.some((block) => block.key === 'effect' || block.key === 'next')).toBe(false);
    expect(all.filter((text) => /comparison\.(before|after)|snapshots\.gain|improvement_sheet\.(quantitative|qualitative|hours|money|charge)|Ignoré/.test(text))).toEqual([]);
  });

  it('none carries the banner of the proposal in place of the two sides, and neither before nor after', () => {
    const content = sheetContent(noneReads(), common());
    expect(content.band.sides).toEqual([{ text: 'improvement_sheet.none', language: 'fr' }]);
    expect(JSON.stringify(content)).not.toMatch(/comparison\.(before|after|side_title|current)/);
  });

  it('none reads its causes and measures in after_pain_points', () => {
    // The comparison of now with itself gives the same lines on both sides; a before list that differs is never read.
    const present = { ...presentComparison(), before_pain_points: BEFORE_PAIN_POINTS };
    const reads: NoneReads = { ...noneReads(), present };
    const content = sheetContent(reads, common());
    expect(CURRENT_BY_ROLE.open_pain_points).not.toBe(AFTER_PAIN_POINTS.filter((line) => line.open).length);
    expect(textsOf(blockOf(content, 'causes'))).toEqual(['list CONGES-I006 CONGES-I002 CONGES-I004 CONGES-I008']);
    expect(textsOf(blockOf(content, 'measures'))).toEqual(['table CONGES-I002 CONGES-I003 CONGES-I004 CONGES-I006 CONGES-I008 CONGES-I009']);
    expect(blockOf(content, 'measures').parts.flatMap((part) => (part.kind === 'pain_points' ? part.items : [])).some((item) => item.removed)).toBe(false);
  });

  it('none without indicators prints no table, no title and no blank line', () => {
    const lacking = Object.fromEntries(Object.entries(CURRENT_BY_ROLE).filter(([key]) => key !== 'coverage')) as unknown as Schema<'StreamIndicators'>;
    const cases: NoneReads['snapshots'][] = [{}, { current_by_role: null }, { current_by_role: lacking }];
    for (const snapshots of cases) {
      const content = sheetContent(noneReads(snapshots), common());
      expect(content.band.sides.map((side) => side.text)).toEqual(['improvement_sheet.none']);
      expect(textsOf(blockOf(content, 'situation'))).toEqual(['thumbnail Congés']);
      expect(content.blocks.map((block) => [block.key, textsOf(block).length])).toEqual([['theme', 1], ['situation', 1], ['causes', 1], ['measures', 1]]);
    }
  });

  it('none prints an unknown indicator by its name and the word unknown, never a figure', () => {
    const texts = textsOf(blockOf(sheetContent(noneReads(), common()), 'situation'));
    expect(texts.filter((text) => text.endsWith('comparison.gap.unknown'))).toEqual([
      '> export.stream.totals.lead_other_wait | comparison.gap.unknown', 'export.stream.totals.value_coverage | comparison.gap.unknown',
    ]);
    // Every other value is unknown too: twelve names, twelve times the word.
    const blank = Object.fromEntries(Object.keys(CURRENT_BY_ROLE).map((key) => [key, null])) as unknown as Schema<'StreamIndicators'>;
    const unknown = textsOf(blockOf(sheetContent(noneReads({ current_by_role: blank }), common()), 'situation')).slice(2);
    expect(unknown).toEqual(NONE_ROWS.map((row) => `${row.slice(0, row.indexOf(' | '))} | comparison.gap.unknown`));
  });
});

/** A sum in euros, written in French as the formatter writes it, its spaces plain. */
const euros = (value: number): string => plain(new Intl.NumberFormat('fr', { style: 'currency', currency: 'EUR' }).format(value));
const hours = (value: string): string => `${value} stream.units.hours`;
const minimum = (value: string): string => t('stream.minimum', { value: hours(value) });

/** The lines of the charge, of the hours and of the money of the effect of a milestone, for two charges, a rate and a currency. */
function chargeTexts(before: readonly [number, boolean], after: readonly [number, boolean], rate: number | null, currency: string | null = 'EUR'): string[] {
  const effect = textsOf(blockOf(sheetContent(stateReads(before, after), common({ rate, currency })), 'effect'));
  return effect.filter((text) => /^text improvement_sheet\.(charge|hours_saved|money_saved|cost_increase|not_established)/.test(text));
}

describe('the effect and the languages of the sheet (ADR 136 points 3 and 4, plan 2077-2083)', () => {
  it('the effect follows the four cases of the charge and the rate', () => {
    const lines = (...texts: string[]) => texts.map((text) => plain(`text ${text}`));
    const charge = (before: string, after: string) => t('improvement_sheet.charge', { before, after });
    const year = euros(267.6 * 45);
    const rate = euros(45);
    // Both complete: the exact gap, its year, its money only with a currency and a usable rate.
    expect(chargeTexts([120.5, true], [98.25, true], 45)).toEqual(lines(
      charge(hours('120,5'), hours('98,3')), t('improvement_sheet.hours_saved', { month: hours('22,3'), year: hours('267,6') }),
      t('improvement_sheet.money_saved', { amount: year, rate }),
    ));
    for (const [unused, currency] of [[45, null], [null, 'EUR'], [0, 'EUR'], [-3, 'EUR']] as const) {
      expect(chargeTexts([120.5, true], [98.25, true], unused, currency)).toEqual(lines(
        charge(hours('120,5'), hours('98,3')), t('improvement_sheet.hours_saved', { month: hours('22,3'), year: hours('267,6') }),
      ));
    }
    expect(chargeTexts([98.25, true], [120.5, true], 45)).toEqual(lines(
      charge(hours('98,3'), hours('120,5')), t('improvement_sheet.charge_increase', { month: hours('22,3'), year: hours('267,6') }),
      t('improvement_sheet.cost_increase', { amount: year, rate }),
    ));
    // Equal, even from a remainder: 0 h, and 0 in money only with a usable rate.
    expect(chargeTexts([0.1 + 0.2 + 0.3, true], [0.1 + (0.2 + 0.3), true], 45)).toEqual(lines(
      charge(hours('0,6'), hours('0,6')), t('improvement_sheet.hours_saved', { month: hours('0'), year: hours('0') }),
      t('improvement_sheet.money_saved', { amount: euros(0), rate }),
    ));
    // The charge before incomplete: at least a gain, marked a minimum; never an increase.
    expect(chargeTexts([120.5, false], [98.25, true], 45)).toEqual(lines(
      charge(minimum('120,5'), hours('98,3')), t('improvement_sheet.hours_saved_at_least', { month: hours('22,3'), year: hours('267,6') }),
      t('improvement_sheet.money_saved_at_least', { amount: year, rate }),
    ));
    expect(chargeTexts([98.25, false], [120.5, true], 45)).toEqual(lines(charge(minimum('98,3'), hours('120,5')), 'improvement_sheet.not_established.before'));
    // The charge after incomplete, or both: not established, neither hours nor money.
    expect(chargeTexts([120.5, true], [98.25, false], 45)).toEqual(lines(charge(hours('120,5'), minimum('98,3')), 'improvement_sheet.not_established.after'));
    expect(chargeTexts([120.5, false], [98.25, false], 45)).toEqual(lines(charge(minimum('120,5'), minimum('98,3')), 'improvement_sheet.not_established.both'));
  });

  it('each text carries its language', () => {
    const content = sheetContent(stateReads(), common({ writing: writingIn('ja'), shown: 'en', qualitative: 'Moins de relances.' }));
    expect(content.band.project).toEqual({ text: 'CONGES - Leave', language: 'en' });
    expect(sheetContent(stateReads(), common({ writing: writingIn('ja'), shown: 'de' })).band.project).toEqual({ text: 'CONGES - Congés', language: 'fr' });
    expect(content.band.milestone).toEqual({ text: 'Après l’atelier', language: 'fr' });
    const interfaceTexts = [content.band.date, content.band.classification, ...content.band.sides, ...content.blocks.map((block) => block.title)];
    expect(interfaceTexts.filter((text) => text.language !== 'ja')).toEqual([]);
    // The description of the project in its language of origin; without one, the name of the project in the language shown.
    expect(blockOf(content, 'theme').parts).toEqual([{ kind: 'text', text: { text: SHEET_PROJECT.description, language: 'fr' } }]);
    const unnamed = sheetContent(stateReads(), common({ project: { ...SHEET_PROJECT, description: null }, writing: writingIn('ja'), shown: 'en' }));
    expect(blockOf(unnamed, 'theme').parts).toEqual([{ kind: 'text', text: { text: 'Leave', language: 'en' } }]);
    // A pain point in its own language, its step in the language of the step, the word detached in the language of the interface.
    const items = blockOf(content, 'measures').parts.flatMap((part) => (part.kind === 'pain_points' ? part.items : []));
    const item = (code: string) => items.find((candidate) => candidate.code.text === code);
    expect([item('CONGES-I008')?.description, item('CONGES-I008')?.action, item('CONGES-I008')?.owner, item('CONGES-I008')?.step]).toEqual([
      { text: 'Missing receipt', language: 'en' }, { text: 'Send it at once', language: 'en' }, { text: 'Front desk', language: 'en' }, { text: 'Send the receipt', language: 'en' },
    ]);
    expect([item('CONGES-I002')?.description, item('CONGES-I002')?.step]).toEqual([{ text: 'Saisie en double', language: 'fr' }, { text: '申請を入力', language: 'ja' }]);
    expect(item('CONGES-I006')?.step).toEqual({ text: 'improvement_sheet.detached', language: 'ja' });
    expect([item('CONGES-I001')?.state, item('CONGES-I001')?.due, item('CONGES-I002')?.hours?.language]).toEqual([
      { text: 'improvement_sheet.removed', language: 'ja' }, { text: '2027/01/15', language: 'ja' }, 'ja',
    ]);
    // Every cell of the tables, every heading, text and note of the effect: the language of the interface, the qualitative effect typed included.
    const parts = content.blocks.filter((block) => block.key !== 'theme').flatMap((block) => block.parts);
    const written = parts.flatMap((part) => {
      if (part.kind === 'table') return [...part.head, ...part.rows.flatMap((row) => [...row.cells, ...(row.said === null ? [] : [row.said])])];
      return part.kind === 'heading' || part.kind === 'text' || part.kind === 'note' ? [part.text] : [];
    });
    expect(written.length).toBeGreaterThan(40);
    expect(written.filter((text) => text.language !== 'ja')).toEqual([]);
  });
});

describe('the date and the last milestone of the band', () => {
  it('the date is written as the PDF of a map writes it, long with the hour, in the language of the interface', () => {
    const at = new Date('2026-12-18T10:00:00Z');
    for (const language of ['fr', 'en', 'ja']) {
      const band = sheetContent(stateReads(), common({ date: at, writing: writingIn(language) })).band;
      expect(band.date).toEqual({ text: at.toLocaleString(language, { dateStyle: 'long', timeStyle: 'short' }), language });
    }
  });

  it('the dates of the two milestones of the tests put « Après l’atelier » last, whatever the order of the list', () => {
    expect([BEFORE_WORKSHOP.name, AFTER_WORKSHOP.name]).toEqual(['Avant l’atelier', 'Après l’atelier']);
    expect(Date.parse(AFTER_WORKSHOP.created_at)).toBeGreaterThan(Date.parse(BEFORE_WORKSHOP.created_at));
    for (const milestones of [[BEFORE_WORKSHOP, AFTER_WORKSHOP], [AFTER_WORKSHOP, BEFORE_WORKSHOP]]) {
      expect(sheetContent(stateReads(), common({ milestones })).band.milestone).toEqual({ text: 'Après l’atelier', language: 'fr' });
    }
    expect(sheetContent(noneReads(), common({ milestones: [] })).band.milestone).toBeNull();
  });

  it('the last milestone is the latest by its date, whatever the form of its moment', () => {
    // Read as text, the later of each pair would come first: an offset of +02:00, then a fraction of a second.
    const pairs = [
      [{ ...AFTER_WORKSHOP, name: 'Plus tard', created_at: '2026-11-28T09:00:00Z' }, { ...AFTER_WORKSHOP, name: 'Plus tôt', created_at: '2026-11-28T10:30:00+02:00' }],
      [{ ...AFTER_WORKSHOP, name: 'Plus tard', created_at: '2026-11-28T09:00:00.500Z' }, { ...AFTER_WORKSHOP, name: 'Plus tôt', created_at: '2026-11-28T09:00:00Z' }],
    ];
    for (const [later, earlier] of pairs) {
      if (later === undefined || earlier === undefined) throw new Error('no pair');
      expect(Date.parse(later.created_at)).toBeGreaterThan(Date.parse(earlier.created_at));
      for (const milestones of [[later, earlier], [earlier, later]]) {
        expect(sheetContent(stateReads(), common({ milestones })).band.milestone?.text).toBe('Plus tard');
      }
    }
  });
});

describe('what the sheet reads (ADR 156 point 6)', () => {
  it('the content reads no member read by the person', () => {
    // The types of the reads do not carry them.
    expectTypeOf<PhotoReads['photo']>().not.toHaveProperty('changes');
    expectTypeOf<NoneReads['snapshots']>().not.toHaveProperty('current');
    expectTypeOf<StateReads['comparison']>().toHaveProperty('role');
    // Given anyway, they throw when read: the content never reads them.
    const poisoned = <Value extends object>(value: Value, member: string): Value => Object.defineProperty({ ...value }, member, {
      enumerable: false, get: () => { throw new Error(`${member} read`); },
    });
    const photo = sheetContent(photoReads(poisoned(photoOf(), 'changes')), common());
    expect(textsOf(blockOf(photo, 'effect'))).toContain('snapshots.open_pain_points | 5 | 7 | +2 (snapshots.worse)');
    const none = sheetContent(noneReads(poisoned(snapshotsOf(), 'current')), common());
    expect(textsOf(blockOf(none, 'situation'))).toContain('snapshots.open_pain_points | 7');
  });
});
