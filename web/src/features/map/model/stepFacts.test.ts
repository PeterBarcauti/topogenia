// stepFacts.test.ts
// What a step shows besides its label: readable duration, sheet gauge, tint of its lane, detailed step, warnings (annex B 2.10, spec 9.4).

import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { i18next, loadLanguage } from '../../../shared/i18n/i18n.ts';
import { LANE_TINTS } from '../../../shared/theme/laneTints.ts';
import { gaugeOf, isMacro, readableDuration, tintNumber, warningsByStep } from './stepFacts.ts';

describe('the readable duration (B-2.10-10)', () => {
  it('writes « 45 min », « 2 h », « 1 h 30 »', () => {
    const t = i18next.getFixedT('fr');
    expect([45, 120, 90, 65, 59.6].map((minutes) => readableDuration(minutes, t))).toEqual(['45 min', '2 h', '1 h 30', '1 h 05', '1 h']);
  });

  it('writes the units of the language: minutes and hours in Japanese, never « min » nor « h »', async () => {
    await loadLanguage('ja');
    const t = i18next.getFixedT('ja');
    expect([45, 120, 90, 65].map((minutes) => readableDuration(minutes, t))).toEqual(['45 分', '2 時間', '1 時間 30 分', '1 時間 5 分']);
  });

  it('holds in every language of the interface: its forms filled, the minutes after the hours on the digits the language says', async () => {
    const codes = readdirSync(join(import.meta.dirname, '..', '..', '..', 'shared', 'i18n', 'locales')).filter((name) => name.endsWith('.json')).map((name) => name.slice(0, -'.json'.length));
    expect(codes.length).toBeGreaterThanOrEqual(18);
    for (const code of codes) {
      await loadLanguage(code);
      const t = i18next.getFixedT(code);
      const digits = t('stream.units.minutes_digits');
      expect([code, digits]).toEqual([code, expect.stringMatching(/^[12]$/)]);
      const written = [45, 120, 90, 65].map((minutes) => readableDuration(minutes, t));
      // No variable left unfilled, no number that is not one, no key shown for want of its text.
      expect([code, written.filter((text) => /[{}]|NaN|stream\.units/.test(text))]).toEqual([code, []]);
      // 65 minutes are one hour and five minutes: « 05 » on two digits, a « 5 » that stands alone on one.
      const mixed = written[3] ?? '';
      expect([code, mixed, digits === '2' ? mixed.includes('05') : /(^|[^0-9])5([^0-9]|$)/.test(mixed)]).toEqual([code, mixed, true]);
      expect([code, mixed.startsWith('1')]).toEqual([code, true]);
    }
  });
});

describe('the gauge of the sheet (B-2.10-21 to B-2.10-25, spec 9.4)', () => {
  it('is absent for an empty sheet', () => {
    expect(gaugeOf({ status: 'empty', completeness: 0 })).toBeNull();
  });

  it('is as wide as the completeness, 4 % at least, 100 % at most', () => {
    expect(gaugeOf({ status: 'draft', completeness: 55 })).toEqual({ status: 'draft', width: 55 });
    expect(gaugeOf({ status: 'draft', completeness: 1 })?.width).toBe(4);
    expect(gaugeOf({ status: 'validated', completeness: 130 })?.width).toBe(100);
  });

  it('keeps the state of the sheet as its code: draft, validated, needs_review (the 1.x classes missed two)', () => {
    expect(['draft', 'validated', 'needs_review'].map((status) => gaugeOf({ status: status as 'draft', completeness: 50 })?.status)).toEqual(['draft', 'validated', 'needs_review']);
  });
});

describe('the tint of a lane (spec 9.2)', () => {
  it('is the number of the tint whose pastel the colour is, whatever its case', () => {
    expect(LANE_TINTS.map((tint) => tintNumber(tint.pastel))).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(tintNumber(LANE_TINTS[2]?.pastel.toLowerCase() ?? '')).toBe(3);
  });

  it('is the nearest tint for another colour, the first one for an unreadable colour', () => {
    const nearSky = `#${['D8', 'E8', 'FB'].join('')}`;
    expect(tintNumber(nearSky)).toBe(3);
    expect(tintNumber('blue')).toBe(1);
  });
});

describe('a detailed step and the warnings', () => {
  it('a step is detailed when its sub-map holds steps', () => {
    expect([isMacro({ sub_map_id: 'm', sub_map_empty: false }), isMacro({ sub_map_id: 'm', sub_map_empty: true }), isMacro({ sub_map_id: null, sub_map_empty: true })]).toEqual([true, false, false]);
  });

  it('the warnings of the layout are grouped by step in their order (B-2.10-16)', () => {
    const byStep = warningsByStep([{ step_id: 'a', code: 'ETAPE_ISOLEE' }, { step_id: 'b', code: 'DEBUT_LIEN_ENTRANT' }, { step_id: 'a', code: 'FIN_LIEN_SORTANT' }]);
    expect([...byStep]).toEqual([['a', ['ETAPE_ISOLEE', 'FIN_LIEN_SORTANT']], ['b', ['DEBUT_LIEN_ENTRANT']]]);
  });
});
