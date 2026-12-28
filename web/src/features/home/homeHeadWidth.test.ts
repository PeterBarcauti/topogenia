// homeHeadWidth.test.ts
// The head of the column of the projects holds in its column at 1366 px (NF02): its style sheet lets it wrap and keeps the grid in the window; measured as estimates, its first row (title, count, filter, « Whiteboard photo », « Describe with the AI », « New project ») and its row of the ways to bring a project in each fit the column, in French and in English. The real layout is the journey screens.spec.ts.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { estimateMeasure } from '../map/model/textSize.ts';
import { i18next, loadLanguage } from '../../shared/i18n/i18n.ts';

const CSS = readFileSync(join(import.meta.dirname, '../../styles/pages.css'), 'utf8');
const rule = (selector: string) => new RegExp(`(^|\\n)${selector.replace(/\./g, '\\.')} \\{([^}]*)\\}`).exec(CSS)?.[2] ?? '';

/** The column of the projects at 1366 px: the page less its padding (2 x 40) and the gap of the grid (28), two thirds of it. */
const COLUMN = ((1366 - 80 - 28) * 2) / 3;
const GAP = 10;
const BUTTON_FONT = { size: 13, weight: 500 };
/** A button of the head: its label, its icon of 15 px and the gap of 6, its padding of 10 on each side, its border. */
const button = (label: string, chevron = false) => estimateMeasure(label, BUTTON_FONT) + 15 + 6 + 20 + 2 + (chevron ? 14 + 6 : 0);
const row = (widths: readonly number[]) => widths.reduce((sum, width) => sum + width, 0) + GAP * (widths.length - 1);

beforeAll(() => loadLanguage('en'));

describe('the head of the column of the projects at 1366 px (NF02)', () => {
  it('wraps, its ways to bring a project in on a row of their own at the right, and never widens the grid', () => {
    expect(rule('.home-col-head')).toMatch(/flex-wrap: wrap;/);
    expect(rule('.home-col-actions')).toMatch(/display: flex;.*flex-wrap: wrap;.*justify-content: flex-end;.*margin-left: auto;/s);
    expect(rule('.home-projects')).toMatch(/min-width: 0;/);
  });

  it.each(['fr', 'en'])('in %s, the first row and the row of the ways to bring a project in each fit the column, not the two together', async (language) => {
    await i18next.changeLanguage(language);
    const t = (key: string) => i18next.t(key);
    const first = row([estimateMeasure(t('home.projects'), { size: 15, weight: 600 }), estimateMeasure('12', { size: 12, weight: 500 }), 200, button(t('home.capture')), button(t('assistant.panel.describe_button')), button(t('home.new_project'), true)]);
    const others = row([t('files.open'), t('package.import'), t('sharing.command.open')].map((label) => button(label)));
    expect([first < COLUMN, others < COLUMN, first + GAP + others > COLUMN]).toEqual([true, true, true]);
  });
});
