// gap.test.ts
// The gap of the indicators of a comparison (contract 1.7, 4.4): the state read by the gain and never by better, the share relative to before, the title of a side.

import type { Schema } from '../../../api/client.ts';
import { BEFORE_WORKSHOP, comparisonOf, ORIGIN } from '../../../test/milestones.ts';
import { gapRowsOf, sideTitle } from './gap.ts';

const t = (key: string, options?: Record<string, unknown>): string => (options === undefined ? key : `${key} ${JSON.stringify(options)}`);
const writing = { language: 'fr', workdayHours: 7, t };
const change = (overrides: Partial<Schema<'IndicatorChange'>>): Schema<'IndicatorChange'> =>
  ({ indicator: 'handoffs', before: 7, after: 5, gain: -2, gain_share: -0.2857, better: true, ...overrides });

describe('the gap of the indicators', () => {
  it('reads the state by the gain, never by better', () => {
    const rows = gapRowsOf([
      change({ before: 3, after: 3, gain: 0, gain_share: 0, better: null }),
      change({ before: 7, after: 5, gain: -2, gain_share: -0.2857, better: true }),
      change({ before: null, after: 0.72, gain: null, gain_share: null, better: null }),
      change({ before: null, after: null, gain: null, gain_share: null, better: null }),
      // A gain of zero said better by mistake is still unchanged.
      change({ before: 3, after: 3, gain: 0, gain_share: 0, better: true }),
    ], writing);
    expect(rows.map((row) => row.state)).toEqual(['unchanged', 'changed', 'not_comparable', 'unknown', 'unchanged']);
    const open = gapRowsOf(comparisonOf().indicators ?? [], writing).find((row) => row.code === 'open_pain_points');
    // From 0 to 2: a gain without share, never unknown.
    expect(open).toMatchObject({ state: 'changed', gain: '+2', share: null, better: false });
    const states = gapRowsOf(comparisonOf().indicators ?? [], writing).map((row) => [row.code, row.state]);
    expect(Object.fromEntries(states)).toMatchObject({
      other_wait_hours: 'unchanged', media_breaks: 'unchanged', rolled_complete_accurate: 'not_comparable', lead_hours: 'changed',
    });
  });

  it('writes the share relative to before, none when before is 0', () => {
    const [up, down, fromZero, still] = gapRowsOf([
      change({ before: 10, after: 20, gain: 10, gain_share: 1, better: false }),
      change({ before: 20, after: 10, gain: -10, gain_share: -0.5, better: true }),
      change({ before: 0, after: 2, gain: 2, gain_share: null, better: false }),
      change({ before: 3, after: 3, gain: 0, gain_share: 0, better: null }),
    ], writing);
    expect(up?.share?.replace(/\s/g, ' ')).toBe('+100 %');
    expect(down?.share?.replace(/\s/g, ' ')).toBe('−50 %');
    expect(fromZero?.share).toBeNull();
    expect(still?.share).toBeNull();
    expect(gapRowsOf([change({ gain_share: 0.15789 })], { ...writing, language: 'en' })[0]?.share).toBe('+16%');
  });
});

describe('the title of a side', () => {
  it('titles a side by the name and the date of its milestone, the current state else', () => {
    const milestone = { state: 'milestone' as const, milestone: BEFORE_WORKSHOP, project_code: 'ACH', source_language: 'fr' };
    const origin = { ...milestone, milestone: ORIGIN };
    const current = { state: 'current' as const, milestone: null, project_code: 'ACH', source_language: 'fr' };
    expect(sideTitle(milestone, 'fr', t)).toBe('comparison.side_milestone {"name":"Avant l’atelier","date":"26 nov. 2026"}');
    expect(sideTitle(origin, 'fr', t)).toBe('comparison.side_milestone {"name":"État d’origine","date":"20 nov. 2026"}');
    expect(sideTitle(current, 'fr', t)).toBe('comparison.current');
  });
});
