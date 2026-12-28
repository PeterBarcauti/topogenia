// chargeDifference.test.ts
// The difference of the charge (ADR 136, ADR 156 point 4): the gap of the two charges rounded once to the tenth on its size, a half away from zero as hoursText writes it, its year twelve times its month, its money the year times a usable rate; the four cases of completeness; no negative number nor negative zero, swept; the sums written by the formatter of a language for the currency chosen.

import { hoursText } from '../../model/valueStream.ts';
import { chargeDifference, type ChargeDifference, type ChargeSide, type IncompleteSide } from './chargeDifference.ts';

const complete = (hours: number): ChargeSide => ({ hours, complete: true });
const incomplete = (hours: number): ChargeSide => ({ hours, complete: false });

/** A sum as the sheet writes it: by the formatter of the language of the interface, for the currency chosen. */
const sum = (amount: number | null, language: string, currency: string): string =>
  amount === null ? '' : new Intl.NumberFormat(language, { style: 'currency', currency }).format(amount);
const hours = (value: number | null, language: string): string => (value === null ? '' : hoursText(value, language));

/** The numbers that leave the function. */
const figures = (difference: ChargeDifference): number[] =>
  [difference.monthHours, difference.yearHours, difference.money].filter((value): value is number => value !== null);

const notEstablished = (side: IncompleteSide): ChargeDifference =>
  ({ kind: 'not_established', incomplete: side, atLeast: false, monthHours: null, yearHours: null, money: null });

/** A language and a currency of it: the sums of the 3.5 in French and English, those of Japanese and Chinese. */
const SUMS: readonly (readonly [string, string])[] = [['fr', 'EUR'], ['en', 'EUR'], ['ja', 'JPY'], ['zh', 'CNY']];
const MINUS = /[-−]/;

describe('the difference of the charge (ADR 136)', () => {
  it('both charges complete give the exact gap by month and by year', () => {
    const difference = chargeDifference(complete(70.5), complete(45.2), null);
    expect(difference).toEqual({ kind: 'gain', incomplete: null, atLeast: false, monthHours: 25.3, yearHours: 303.6, money: null });
    expect([hours(difference.monthHours, 'fr'), hours(difference.yearHours, 'fr'), hours(difference.yearHours, 'en')]).toEqual(['25,3', '303,6', '303.6']);
  });

  it('a negative gap is an increase of workload and of cost, without minus sign nor the word gain', () => {
    const difference = chargeDifference(complete(45.2), complete(70.5), 45);
    expect(difference).toMatchObject({ kind: 'increase', incomplete: null, atLeast: false, monthHours: 25.3, yearHours: 303.6 });
    expect(figures(difference).every((value) => value > 0)).toBe(true);
    const texts = [hours(difference.monthHours, 'fr'), hours(difference.yearHours, 'fr'), ...SUMS.map(([language, currency]) => sum(difference.money, language, currency))];
    expect(texts.filter((text) => MINUS.test(text))).toEqual([]);
    expect([texts[2], texts[4]]).toEqual(['13\u202f662,00\u00a0€', '￥13,662']);
    // The words come with the case: an increase is never a gain.
    expect(difference.kind).not.toBe('gain');
  });

  it('an equal gap gives 0 h, and 0 in money only with a usable rate', () => {
    expect(chargeDifference(complete(12), complete(12), 45)).toEqual({ kind: 'equal', incomplete: null, atLeast: false, monthHours: 0, yearHours: 0, money: 0 });
    for (const rate of [null, 0, -45]) {
      expect(chargeDifference(complete(12), complete(12), rate)).toEqual({ kind: 'equal', incomplete: null, atLeast: false, monthHours: 0, yearHours: 0, money: null });
    }
  });

  it('two equal charges summed in another order are equal, both ways', () => {
    const summed = 0.1 + 0.2 + 0.3;
    const resummed = 0.1 + (0.2 + 0.3);
    expect(summed).not.toBe(resummed);
    for (const [before, after] of [[summed, resummed], [resummed, summed]] as const) {
      expect(chargeDifference(complete(before), complete(after), 45)).toEqual({ kind: 'equal', incomplete: null, atLeast: false, monthHours: 0, yearHours: 0, money: 0 });
      expect(chargeDifference(complete(before), complete(after), null).money).toBeNull();
    }
  });

  it('a gap of -0.04 h prints 0, ￥0 and 0,00 € with a no-break space', () => {
    const difference = chargeDifference(complete(10), complete(10.04), 45);
    expect(difference.kind).toBe('equal');
    expect([hours(difference.monthHours, 'fr'), hours(difference.yearHours, 'fr')]).toEqual(['0', '0']);
    expect([sum(difference.money, 'ja', 'JPY'), sum(difference.money, 'fr', 'EUR')]).toEqual(['￥0', '0,00\u00a0€']);
    expect(SUMS.map(([language, currency]) => sum(difference.money, language, currency)).filter((text) => MINUS.test(text))).toEqual([]);
  });

  it('a half prints 0.3 h for a gain and for an increase', () => {
    const gain = chargeDifference(complete(10.25), complete(10), null);
    const increase = chargeDifference(complete(10), complete(10.25), null);
    expect([gain.kind, increase.kind]).toEqual(['gain', 'increase']);
    expect([gain.monthHours, increase.monthHours, gain.yearHours, increase.yearHours]).toEqual([0.3, 0.3, 3.6, 3.6]);
    expect([hours(gain.monthHours, 'en'), hours(increase.monthHours, 'en'), hours(increase.monthHours, 'ja')]).toEqual(['0.3', '0.3', '0.3']);
  });
});

describe('the charge incomplete, the rate (ADR 136, points 3 and 4)', () => {
  it('a before incomplete gives at least a positive gap, else not established', () => {
    expect(chargeDifference(incomplete(40), complete(25), 45)).toEqual({ kind: 'gain', incomplete: 'before', atLeast: true, monthHours: 15, yearHours: 180, money: 8100 });
    // A minimum bounds no increase, nor an equal gap, nor a gap that rounds to zero.
    for (const after of [55, 40, 39.96, 40.04]) expect(chargeDifference(incomplete(40), complete(after), 45)).toEqual(notEstablished('before'));
  });

  it('an after incomplete is never established', () => {
    for (const after of [10, 40, 39.96, 70]) {
      expect(chargeDifference(complete(40), incomplete(after), 45)).toEqual(notEstablished('after'));
      expect(chargeDifference(incomplete(40), incomplete(after), 45)).toEqual(notEstablished('both'));
    }
  });

  it('an after charge of zero and incomplete prints no gain', () => {
    expect(chargeDifference(complete(40), incomplete(0), 45)).toEqual(notEstablished('after'));
    expect(chargeDifference(incomplete(40), incomplete(0), 45)).toEqual(notEstablished('both'));
  });

  it('a rate empty, zero, negative or not finite is not used and no sum is written', () => {
    for (const rate of [null, 0, -0, -45, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(chargeDifference(complete(40), complete(25), rate)).toEqual({ kind: 'gain', incomplete: null, atLeast: false, monthHours: 15, yearHours: 180, money: null });
      expect(chargeDifference(complete(25), complete(40), rate).money).toBeNull();
    }
  });

  it('the money is the hours of the year times the rate, in yen without decimals and in euros', () => {
    const difference = chargeDifference(complete(70.5), complete(45.2), 45);
    expect(difference.money).toBe(303.6 * 45);
    expect([sum(difference.money, 'ja', 'JPY'), sum(difference.money, 'fr', 'EUR'), sum(difference.money, 'en', 'EUR')]).toEqual(['￥13,662', '13\u202f662,00\u00a0€', '€13,662.00']);
    const atLeast = chargeDifference(incomplete(70.5), complete(45.2), 37.5);
    expect([atLeast.atLeast, atLeast.money]).toEqual([true, 303.6 * 37.5]);
    expect([sum(atLeast.money, 'ja', 'JPY'), sum(atLeast.money, 'fr', 'EUR')]).toEqual(['￥11,385', '11\u202f385,00\u00a0€']);
  });
});

/** Gaps of a hundredth from -10 h to 10 h, on charges of nothing and of a large team (the subtraction then leaves its remainder), with halves of larger sizes. */
const SWEEP: readonly (readonly [number, number])[] = [0, 1234.567].flatMap((base) => [
  ...Array.from({ length: 2001 }, (_, index) => (index - 1000) / 100),
  0.15, -0.15, 1.05, -1.05, 2.675, 4.35, -4.35, 99999.95, -12345.65, 1e-16, -1e-16,
].map((gap) => [base + Math.max(gap, 0), base + Math.max(-gap, 0)] as const));

/** Each side complete or not. */
const COMPLETENESS = [[true, true], [false, true], [true, false], [false, false]] as const;

describe('the difference of the charge, swept (ADR 156 point 4)', () => {
  it('no negative number nor negative zero leaves the function', () => {
    const left = SWEEP.flatMap(([before, after]) => [45, null, 0.5].flatMap((rate) => COMPLETENESS.flatMap(([one, two]) =>
      figures(chargeDifference({ hours: before, complete: one }, { hours: after, complete: two }, rate)))));
    expect(left.length).toBeGreaterThan(15_000);
    expect(left.filter((value) => value < 0 || Object.is(value, -0))).toEqual([]);
  });

  it('the rounding writes the same text as hoursText', () => {
    // hoursText makes a formatter at each call: one sweep of two calls a gap, each language in turn.
    const differing = SWEEP.flatMap(([before, after], index) => {
      const language = ['fr', 'en', 'ja', 'zh'][index % 4] ?? 'fr';
      const month = hours(chargeDifference(complete(before), complete(after), null).monthHours, language);
      const expected = hoursText(Math.abs(before - after), language);
      return month === expected ? [] : [`${String(before)} ${String(after)} ${month} ${expected}`];
    });
    expect(SWEEP.length).toBeGreaterThan(4_000);
    expect(differing).toEqual([]);
  });
});
