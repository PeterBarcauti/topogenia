// indicatorGap.test.tsx
// The gap of an indicator and its share relative to before, by the language of the screen (task 2.22, reprise b): the share between parentheses after the gain; the French as the 3.5 wrote it, the Japanese between full-width parentheses without a space, the Chinese in the English form until its own.

import { render } from '@testing-library/react';
import { i18next, loadLanguage } from '../../../shared/i18n/i18n.ts';
import type { GapRow } from '../model/gap.ts';
import { GapCell } from './IndicatorGap.tsx';

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

const ROW: GapRow = { code: 'lead_hours', name: 'Délai', part: false, before: '4 j', after: '2 j', gain: '−2 j', better: true, state: 'changed', share: '−50 %' };

/** The words of the gap of a row, the way said to a screen reader set apart. */
function gapOf(row: GapRow): string {
  const { container } = render(<table><tbody><tr><GapCell row={row} /></tr></tbody></table>);
  const cell = container.querySelector('td') as HTMLTableCellElement;
  return [...cell.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE).map((node) => node.textContent).join('');
}

describe('the gap of an indicator in French, as the 3.5 wrote it', () => {
  it('writes the share between parentheses after the gain, the gain alone without a share', () => {
    expect(gapOf(ROW)).toBe('−2 j (−50 % par rapport à l’avant)');
    expect(gapOf({ ...ROW, share: null })).toBe('−2 j');
  });
});

describe('the gap of an indicator in Japanese and in Chinese', () => {
  afterEach(async () => {
    await i18next.changeLanguage('fr');
  });

  it('writes the share between full-width parentheses without a space in Japanese, in the English form in Chinese', async () => {
    await loadLanguage('ja');
    await i18next.changeLanguage('ja');
    expect(gapOf(ROW)).toBe('−2 j（前と比べて −50 %）');
    await loadLanguage('zh');
    await i18next.changeLanguage('zh');
    expect(gapOf(ROW)).toBe('−2 j (相比之前 −50 %)');
  });
});
