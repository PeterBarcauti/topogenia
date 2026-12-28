// chargeDifference.ts
// The difference of the charge on the summary sheet of an improvement (ADR 136, ADR 156 point 4), the only operations of the sheet on figures of the core: the gap of the two charges rounded once to the tenth on its size, a half away from zero as hoursText writes it, its sense kept apart; its year twelve times its month; its money the year times a usable rate; the four cases of completeness. No negative number nor negative zero leaves it: the sense is told by the case, never by a sign.

/** The charge of a side in hours a month (`value_stream.totals.charge_hours`), and whether every step of it has its workload (`charge_complete`). */
export interface ChargeSide {
  readonly hours: number;
  readonly complete: boolean;
}

/** What the gap says: hours saved, a workload increase, nothing moved, or not established (ADR 136, point 3). */
export type ChargeCase = 'gain' | 'increase' | 'equal' | 'not_established';

/** The side whose charge is incomplete, a minimum: before, after, or both. */
export type IncompleteSide = 'before' | 'after' | 'both';

/**
 * The difference of two charges: its case; the incomplete side, if any; « at least » when the charge before is a minimum;
 * the hours a month and a year, and the money a year, never negative, null when the gap is not established (the money
 * also without a usable rate). The currency is no part of it: the sum is written by the formatter of the language.
 */
export interface ChargeDifference {
  readonly kind: ChargeCase;
  readonly incomplete: IncompleteSide | null;
  readonly atLeast: boolean;
  readonly monthHours: number | null;
  readonly yearHours: number | null;
  readonly money: number | null;
}

const incompleteOf = (before: ChargeSide, after: ChargeSide): IncompleteSide | null => {
  if (before.complete) return after.complete ? null : 'after';
  return after.complete ? 'before' : 'both';
};

/**
 * A size in tenths, rounded once, a half away from zero, on the shortest decimal writing of the number: the formatter of
 * hoursText reads that writing (0.15 gives 0.2 there, as 0.25 gives 0.3), so that the hours given are the hours it writes. The
 * size is never negative: no negative zero comes out.
 */
function tenthsOf(size: number): number {
  const [digits = '0', exponent = '0'] = String(size).split('e');
  return Math.round(Number(`${digits}e${Number(exponent) + 1}`));
}

/** A rate is used when it is a finite number above zero; empty, zero, negative or not finite, it is not (ADR 136, point 4). */
const usedRate = (rate: number | null): number | null => (rate !== null && Number.isFinite(rate) && rate > 0 ? rate : null);

/**
 * The difference of the charge before and the charge after (before minus after: a lower charge is a gain), and the money
 * of a year at the rate of the person. Read after the rounding: both sides complete, the exact gap; the charge before
 * incomplete, « at least » a gain, else not established (a minimum bounds no increase); the charge after incomplete, not
 * established (a step added without workload would make a gain that does not exist).
 */
export function chargeDifference(before: ChargeSide, after: ChargeSide, rate: number | null): ChargeDifference {
  const incomplete = incompleteOf(before, after);
  const gap = before.hours - after.hours;
  const tenths = tenthsOf(Math.abs(gap));
  const kind: ChargeCase = tenths === 0 ? 'equal' : gap > 0 ? 'gain' : 'increase';
  const atLeast = !before.complete;
  if (!after.complete || (atLeast && kind !== 'gain')) {
    return { kind: 'not_established', incomplete, atLeast: false, monthHours: null, yearHours: null, money: null };
  }
  const yearHours = (tenths * 12) / 10;
  const used = usedRate(rate);
  return { kind, incomplete, atLeast, monthHours: tenths / 10, yearHours, money: used === null ? null : yearHours * used };
}
