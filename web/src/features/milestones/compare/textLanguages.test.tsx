// textLanguages.test.tsx
// The language each line of a comparison declares (B8): the text of a line takes the language of origin of its side, only when it differs from the page.

import { act, render, screen } from '@testing-library/react';
import { i18next } from '../../../shared/i18n/i18n.ts';
import type { StateChange, StateDifference } from '../api/milestonesApi.ts';
import { changeLinesOf } from '../model/differences.ts';
import { comparisonOf, differenceOf } from '../../../test/milestones.ts';
import { ChangeList } from './ChangeList.tsx';
import { ComparisonPanel } from './ComparisonPanel.tsx';

const side = (text: string) => ({ code: 'VIS-E001', text, step: 1, map: null, target_code: null }) as unknown as NonNullable<StateChange['before']>;

/** A step added (written on the after side) and a step removed (written on the before side). */
const difference = (before: string, after: string): StateDifference => ({
  changes: [
    { object: 'step', nature: 'added', key: { number: 1, target: null }, fields: [], before: null, after: side('Ajout') },
    { object: 'step', nature: 'removed', key: { number: 2, target: null }, fields: [], before: side('Retrait'), after: null },
  ] as unknown as StateChange[],
  counts: [{ object: 'step', nature: 'added', count: 1 }, { object: 'step', nature: 'removed', count: 1 }], truncated: false, texts_not_compared: 0,
  before_language: before, after_language: after, is_empty: false,
});

const texts = () => [...document.querySelectorAll('.comparison-line-text')].map((text) => text.getAttribute('lang'));

describe('a line of a comparison', () => {
  it('takes the origin language of its side', async () => {
    await i18next.changeLanguage('fr');
    const view = difference('ja', 'en');
    render(<ChangeList groups={changeLinesOf(view)} languages={{ before: view.before_language, after: view.after_language }} onShow={() => undefined} />);
    expect(screen.getAllByTestId(/^comparison-line-/)).toHaveLength(2);
    // The first line is the one added, written on the after side; the second the one removed, on the before side.
    expect(texts()).toEqual(['en', 'ja']);
  });

  it('declares nothing for the language of the page', async () => {
    await i18next.changeLanguage('fr');
    const view = difference('FR', 'fr');
    render(<ChangeList groups={changeLinesOf(view)} languages={{ before: view.before_language, after: view.after_language }} onShow={() => undefined} />);
    expect(texts()).toEqual([null, null]);
  });
});

describe('the panel of a comparison', () => {
  const writing = { language: 'fr', workdayHours: 7, t: (key: string) => key };
  const unfoldAll = () => {
    for (const group of document.querySelectorAll<HTMLDetailsElement>('details.comparison-group')) {
      act(() => {
        group.open = true;
        group.dispatchEvent(new Event('toggle'));
      });
    }
  };

  it('the comparison panel passes the languages to its lists', async () => {
    await i18next.changeLanguage('fr');
    const view = comparisonOf({ difference: differenceOf({ before_language: 'ja', after_language: 'en' }) });
    render(<ComparisonPanel comparison={{ state: 'ready', value: view }} waiting={false} writing={writing} onShow={() => undefined} />);
    unfoldAll();
    const lines = [...document.querySelectorAll('.comparison-line')].map((line) => [line.classList.contains('comparison-line--removed'), line.querySelector('.comparison-line-text')?.getAttribute('lang')]);
    // A line removed is written on the before side, a line added on the after side, a line changed on the after side.
    expect(lines.filter(([removed]) => removed === true).every(([, language]) => language === 'ja')).toBe(true);
    expect(lines.filter(([removed]) => removed === false).every(([, language]) => language === 'en')).toBe(true);
    expect(lines.length).toBeGreaterThan(2);
  });

  it('a panel whose sides speak the language of the page declares nothing', async () => {
    await i18next.changeLanguage('fr');
    render(<ComparisonPanel comparison={{ state: 'ready', value: comparisonOf() }} waiting={false} writing={writing} onShow={() => undefined} />);
    unfoldAll();
    expect(document.querySelectorAll('.comparison-line').length).toBeGreaterThan(2);
    expect(document.querySelector('.comparison-list [lang]')).toBeNull();
  });
});
