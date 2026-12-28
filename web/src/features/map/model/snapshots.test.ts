// snapshots.test.ts
// The indicators compared in words and the near-zero gap (ADR 136 point 5, ADR 156 point 3): a gain whose written digits are all the zero of the formatter of its language, or the true zero changeRowsOf writes, is that true zero, unsigned and unchanged, in every numbering system the browser knows; a gain with another digit, a gain without any digit, a row without a gain keep what they carry, a row of the milestones panel its state and its share; changeRowsOf keeps its reading of the 3.5.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Schema } from '../../../api/client.ts';
import { comparisonOf } from '../../../test/milestones.ts';
import { gapRowsOf } from '../../milestones/model/gap.ts';
import { changeRowsOf, indicatorValuesOf, settledChangeOf, type ChangeRow } from './snapshots.ts';
import type { StreamWriting } from './valueStream.ts';

type IndicatorChange = Schema<'IndicatorChange'>;

/** A translation that gives back the key: a unit is its key, which carries no digit. */
const t = (key: string): string => key;
const writingIn = (language: string): StreamWriting => ({ language, workdayHours: 7, t });

/** French and English, whose writing of the 3.5 stays; Japanese and Chinese, of the same family as any other language. */
const LANGUAGES = ['fr', 'en', 'ja', 'zh'];

/** A change as the core gives it (`IndicatorComparison.Of`): the gain is after minus before, its share relative to before. */
const change = (indicator: string, before: number | null, after: number | null, better: boolean | null): IndicatorChange => {
  const gain = before === null || after === null ? null : after - before;
  return { indicator, before, after, gain, gain_share: gain === null || before === null || before === 0 ? null : gain / Math.abs(before), better };
};

const rowOf = (indicatorChange: IndicatorChange, language: string): ChangeRow => {
  const [row] = changeRowsOf([indicatorChange], writingIn(language));
  if (row === undefined) throw new Error(`no row for ${indicatorChange.indicator}`);
  return row;
};

/** Three pain points of 0,1, 0,2 and 0,3 h passed into a detailed map: the same hours, summed in another order. */
const SUMMED = 0.1 + 0.2 + 0.3;
const RESUMMED = 0.1 + (0.2 + 0.3);

/** Changes whose gain the 3.5 writes with zeros only: the remainder of the sum, both ways; 0,04 h; 0,04 %; 0,04 min. */
const NEAR_ZERO: readonly IndicatorChange[] = [
  change('lost_hours_per_month', SUMMED, RESUMMED, true),
  change('lost_hours_per_month', RESUMMED, SUMMED, false),
  change('lost_hours_per_month', 12, 11.96, true),
  change('value_added_share', 0.5, 0.5004, true),
  change('work_minutes', 20, 20.04, false),
];

/** The language of the runtime written in each numbering system the browser knows: no code of a language here. */
const BASE = new Intl.NumberFormat().resolvedOptions().locale;
const SYSTEMS = Intl.supportedValuesOf('numberingSystem').map((system) => new Intl.Locale(BASE, { numberingSystem: system }).toString());
const zeroOf = (language: string): string => new Intl.NumberFormat(language).format(0);
/** The languages whose formatter writes its zero with a digit (Unicode category Nd) other than the Latin one. */
const OTHER_DIGITS = SYSTEMS.filter((language) => /^\p{Nd}$/u.test(zeroOf(language)) && zeroOf(language) !== '0');
/** The languages whose formatter writes no digit of the category Nd at all. */
const NO_DIGIT = SYSTEMS.filter((language) => !/\p{Nd}/u.test(zeroOf(language)));

describe('the near-zero gap, read on the written text (ADR 136 point 5)', () => {
  it('a gap whose written magnitude has no digit but the zero of its formatter prints 0 and is unchanged', () => {
    expect(SUMMED).not.toBe(RESUMMED);
    for (const language of LANGUAGES) {
      const rows = changeRowsOf(NEAR_ZERO, writingIn(language));
      // Written signed by the 3.5, a sign before zeros only.
      expect(rows.map((row) => [row.gain?.charAt(0), row.gain?.match(/\p{Nd}/gu)])).toEqual([['−', ['0']], ['+', ['0']], ['−', ['0']], ['+', ['0']], ['+', ['0']]]);
      expect(rows.map((row) => settledChangeOf(row, language))).toEqual(rows.map((row) => ({ ...row, gain: '0', better: null, unchanged: true })));
    }
  });

  it('a gain written with zeros only is 0, unsigned, and its indicator unchanged, whatever the core says of it', () => {
    for (const language of LANGUAGES) {
      // An hour (the « −0 h » of the 3.5, replayed), a share, a count by case; the core says better, then worse.
      for (const better of [true, false]) {
        const rows = [change('lost_hours_per_month', SUMMED, RESUMMED, better), change('coverage', 0.8, 0.8004, better), change('handoffs_per_case', 2, 2.04, better)]
          .map((item) => rowOf(item, language));
        expect(rows.map((row) => row.gain?.replace(/\P{Nd}/gu, ''))).toEqual(['0', '0', '0']);
        expect(rows.map((row) => settledChangeOf(row, language))).toEqual(rows.map((row) => ({ ...row, gain: '0', better: null, unchanged: true })));
      }
    }
  });

  it('an unchanged indicator is neither better nor worse even when the host says so', () => {
    const said = [change('lost_hours_per_month', SUMMED, RESUMMED, true), change('lost_hours_per_month', RESUMMED, SUMMED, false), change('handoffs', 3, 3, true)];
    for (const language of LANGUAGES) {
      const rows = said.map((item) => rowOf(item, language));
      expect(rows.map((row) => row.better)).toEqual([true, false, true]);
      expect(rows.map((row) => settledChangeOf(row, language)).map((row) => [row.better, row.unchanged])).toEqual([[null, true], [null, true], [null, true]]);
    }
  });

  it('a gain with a digit other than zero keeps its sign and its state', () => {
    // 0.1 h; 0.4 min, which its one decimal writes with a 4; one relay; 0.1 %.
    const moved = [change('lost_hours_per_month', 12, 11.9, true), change('work_minutes', 20, 20.4, false), change('handoffs', 5, 4, true), change('value_added_share', 0.5, 0.501, true)];
    for (const language of LANGUAGES) {
      const rows = moved.map((item) => rowOf(item, language));
      expect(rows.map((row) => row.gain?.charAt(0))).toEqual(['−', '+', '−', '+']);
      expect(rows.map((row) => settledChangeOf(row, language))).toEqual(rows.map((row) => ({ ...row, unchanged: false })));
    }
  });
});

describe('the near-zero gap in every numbering system of the browser (ADR 156 point 3)', () => {
  it('reads the zero of the numbering system of the language, never a list of digits', () => {
    expect(OTHER_DIGITS.length).toBeGreaterThan(10);
    for (const language of OTHER_DIGITS) {
      const near = rowOf(change('lost_hours_per_month', 12, 11.96, true), language);
      const five = rowOf(change('lost_hours_per_month', 12, 7, true), language);
      // Written in the digits of its language: its zero, then a digit other than zero.
      expect([near.gain?.match(/\p{Nd}/gu), five.gain?.includes(zeroOf(language))]).toEqual([[zeroOf(language)], false]);
      expect(settledChangeOf(near, language)).toEqual({ ...near, gain: '0', better: null, unchanged: true });
      expect(settledChangeOf(five, language)).toEqual({ ...five, unchanged: false });
      // The same text read with the zero of another numbering system: that zero is not among its digits.
      expect(settledChangeOf(near, 'fr')).toEqual({ ...near, unchanged: false });
    }
  });

  it('a true zero stays unchanged in a language whose digits are not Latin', () => {
    expect(OTHER_DIGITS.length).toBeGreaterThan(10);
    for (const language of OTHER_DIGITS) {
      const row = rowOf(change('handoffs', 3, 3, null), language);
      // changeRowsOf writes the true zero of the core the same in every language, whatever zero its formatter writes.
      expect([row.gain, zeroOf(language) === row.gain]).toEqual(['0', false]);
      expect(settledChangeOf(row, language)).toEqual({ ...row, gain: '0', better: null, unchanged: true });
    }
  });

  it('a gain written without any Nd digit keeps its sign and its state', () => {
    expect(NO_DIGIT.length).toBeGreaterThan(0);
    for (const language of NO_DIGIT) {
      const rows = [change('lost_hours_per_month', SUMMED, RESUMMED, true), change('lost_hours_per_month', 12, 11.96, true), change('handoffs', 5, 4, true)]
        .map((item) => rowOf(item, language));
      // Its zero and its other figures are no digit of the category Nd: nothing to read, the row stays as the 3.5 writes it.
      expect(rows.map((row) => [row.gain?.charAt(0), /\p{Nd}/u.test(row.gain ?? '')])).toEqual([['−', false], ['−', false], ['−', false]]);
      expect(rows.map((row) => settledChangeOf(row, language))).toEqual(rows.map((row) => ({ ...row, unchanged: false })));
    }
  });

});

describe('the rows the near-zero gap reads (ADR 156 point 3)', () => {
  it('leaves a row without a gain as it is', () => {
    const unknown = [change('rolled_complete_accurate', null, 0.72, null), change('rolled_complete_accurate', 0.72, null, null), change('coverage', null, null, null)];
    for (const language of [...LANGUAGES, ...NO_DIGIT]) {
      const rows = unknown.map((item) => rowOf(item, language));
      expect(rows.map((row) => row.gain)).toEqual([null, null, null]);
      expect(rows.map((row) => settledChangeOf(row, language))).toEqual(rows.map((row) => ({ ...row, unchanged: false })));
    }
  });

  it('settles a row of gapRowsOf as a row of changeRowsOf, its other members kept', () => {
    const changes = [change('lost_hours_per_month', SUMMED, RESUMMED, true), change('handoffs', 7, 5, true), change('handoffs', 3, 3, null)];
    for (const language of LANGUAGES) {
      const gaps = gapRowsOf(changes, writingIn(language));
      const rows = changeRowsOf(changes, writingIn(language));
      // The panel of the milestones reads the remainder as a change; the row settled keeps that state and its share.
      expect(gaps.map((gap) => gap.state)).toEqual(['changed', 'changed', 'unchanged']);
      gaps.forEach((gap, index) => {
        const row = rows[index];
        if (row === undefined) throw new Error('a row of changeRowsOf is missing');
        expect(settledChangeOf(gap, language)).toEqual({ ...settledChangeOf(row, language), state: gap.state, share: gap.share });
      });
      expect(gaps.map((gap) => settledChangeOf(gap, language).unchanged)).toEqual([true, false, true]);
    }
  });
});

describe('the indicators compared in words (plan 3.1)', () => {
  it('changeRowsOf keeps its reading', () => {
    // The space before a percent sign, whichever one the version of ICU writes, as a plain space.
    const plain = (rows: readonly ChangeRow[]) => rows.map((row) => [row.gain?.replace(/[\u00a0\u202f]/g, ' '), row.better]);
    const rows = (language: string) => changeRowsOf([...NEAR_ZERO, change('handoffs', 3, 3, null), change('lost_hours_per_month', 12, 11.9, true)], writingIn(language));
    expect(plain(rows('fr'))).toEqual([
      ['−0 stream.units.hours', true], ['+0 stream.units.hours', false], ['−0 stream.units.hours', true], ['+0 %', true],
      ['+0 stream.units.minutes', false], ['0', null], ['−0,1 stream.units.hours', true],
    ]);
    expect(plain(rows('en'))).toEqual([
      ['−0 stream.units.hours', true], ['+0 stream.units.hours', false], ['−0 stream.units.hours', true], ['+0%', true],
      ['+0 stream.units.minutes', false], ['0', null], ['−0.1 stream.units.hours', true],
    ]);
    expect(rows('fr').every((row) => !('unchanged' in row))).toBe(true);
  });
});

describe('the indicators of one state in words (ADR 156 point 6)', () => {
  it('indicatorValuesOf writes the twelve indicators in the order of the core, each in its unit, without gain nor better', () => {
    const indicators: Schema<'StreamIndicators'> = {
      open_pain_points: 7, lost_hours_per_month: 13.5, rolled_complete_accurate: null, media_breaks: 3, handoffs_per_case: 1.2, handoffs: 6,
      coverage: 0.8, value_added_share: 0.5, work_minutes: 110, other_wait_hours: SUMMED, handoff_wait_hours: 8, lead_hours: 24,
    };
    const core = (comparisonOf().indicators ?? []).map((indicatorChange) => indicatorChange.indicator);
    expect(core).toHaveLength(12);
    for (const language of LANGUAGES) {
      const rows = indicatorValuesOf(indicators, writingIn(language));
      // The order of the core, not the order of the members of the reply.
      expect(rows?.map((row) => row.code)).toEqual(core);
      // Each value written as changeRowsOf writes the value before, in the unit of its indicator; an unknown value null.
      const compared = changeRowsOf(core.map((code) => change(code, indicators[code as keyof typeof indicators], null, null)), writingIn(language));
      expect(rows).toEqual(compared.map((row) => ({ code: row.code, name: row.name, part: row.part, value: row.before })));
      expect(rows?.find((row) => row.code === 'rolled_complete_accurate')?.value).toBeNull();
      expect(rows?.filter((row) => row.part).map((row) => row.code)).toEqual(['handoff_wait_hours', 'other_wait_hours']);
    }
    expect(indicatorValuesOf(indicators, writingIn('fr'))?.map((row) => row.value?.replace(/[\u00a0\u202f]/g, ' ') ?? null)).toEqual([
      '3,4 stream.units.days', '1,1 stream.units.days', '36 stream.units.minutes', '1,8 stream.units.hours', '50 %', '80 %', '6', '1,2', '3', null,
      '13,5 stream.units.hours', '7',
    ]);
    // A member missing is no value: no row at all, nothing invented.
    const lacking = Object.fromEntries(Object.entries(indicators).filter(([key]) => key !== 'media_breaks')) as unknown as Schema<'StreamIndicators'>;
    expect(indicatorValuesOf(lacking, writingIn('fr'))).toBeNull();
  });

  it('the order of indicatorValuesOf is the order of the core, read in IndicatorComparison.Indicators', () => {
    const source = readFileSync(join(import.meta.dirname, '../../../../../src/Topogenia.Domain/ValueStreams/StreamIndicators.cs'), 'utf8');
    const list = /Indicators \{ get; \} =\s*\[([^\]]*)\];/.exec(source)?.[1] ?? '';
    const core = [...list.matchAll(/\("(\w+)", (?:true|false)\)/g)].map((match) => match[1] ?? '');
    expect(core).toHaveLength(12);
    // The members given in the reverse order of the core: the rows keep the order of the core.
    const reversed = Object.fromEntries([...core].reverse().map((code, rank) => [code, rank])) as unknown as Schema<'StreamIndicators'>;
    expect(indicatorValuesOf(reversed, writingIn('fr'))?.map((row) => row.code)).toEqual(core);
  });
});
