// ribbon-37.spec.ts
// The ribbon of a facilitator in a real layout engine (3.7, lot B, review of the tasks not read, 2.2): at 1 280 and 1 366 px wide, in each of the eighteen languages of the interface, the three layers on (which brings « Matrice »), it never scrolls, no button is narrower than 24 px, none is cut by the window nor by the bar. jsdom counts no pixel for a name: only an engine tells.

import type { Page } from '@playwright/test';
import type { Api } from './support/api.ts';
import { expect, openMap, stepOf, test } from './support/journey.ts';

const WIDTHS = [1280, 1366] as const;
/** The eighteen languages of the interface (`BUNDLED_LANGUAGES`): the names of the zones and of the choices differ in each. */
const LANGUAGES = ['cs', 'de', 'el', 'en', 'es', 'fr', 'hu', 'it', 'ja', 'nl', 'pl', 'pt', 'ro', 'ru', 'sv', 'tr', 'uk', 'zh'] as const;

/** The four buttons of the right margin, in their order. */
const MARGIN = ['ribbon-photo', 'ribbon-present', 'ribbon-assistant', 'ribbon-fold'] as const;

/** The three layers on in this browser, before the application reads its preferences. */
const LAYERS_ON = { 'app.showRaci': '1', 'app.showValueStream': '1', 'app.showAnalysis': '1' };

async function speak(api: Api, language: string): Promise<void> {
  const me = await api.get<{ version: number }>('/api/me');
  await api.send('PATCH', '/api/me', { language, first_visit_done: true }, me.version);
}

interface Measured {
  readonly scroll: number;
  readonly client: number;
  readonly buttons: number;
  /** The buttons in fault, each by its name: narrower than 24 px, or cut by the bar or by the window. */
  readonly narrow: string[];
  readonly cut: string[];
  /** The names of zones cut by an ellipsis: allowed by the style sheet, told with the measure. */
  readonly captionsCut: string[];
  /** The radio choices of the zones (shapes, gateways, tools): how many, and those narrower than 24 px. */
  readonly choices: number;
  /** The right side of each button of the margin, in pixels from the left of the window. */
  readonly margin: number[];
}

const measure = (page: Page): Promise<Measured> => page.getByTestId('ribbon').evaluate((ribbon) => {
  const bar = ribbon.getBoundingClientRect();
  const buttons = [...ribbon.querySelectorAll('button')].filter((button) => button.getClientRects().length > 0);
  const named = (button: Element) => button.getAttribute('data-testid') ?? button.getAttribute('aria-label') ?? button.textContent;
  const boxes = buttons.map((button) => ({ name: named(button), box: button.getBoundingClientRect() }));
  return {
    scroll: ribbon.scrollWidth, client: ribbon.clientWidth, buttons: buttons.length,
    narrow: boxes.filter(({ box }) => box.width < 24).map(({ name, box }) => `${name} ${String(box.width)}`),
    cut: boxes.filter(({ box }) => box.left < bar.left - 0.5 || box.right > bar.right + 0.5 || box.right > window.innerWidth + 0.5 || box.left < -0.5).map(({ name }) => name),
    captionsCut: [...ribbon.querySelectorAll('.toolbar-caption')].filter((caption) => caption.scrollWidth > caption.clientWidth).map((caption) => caption.textContent),
    choices: ribbon.querySelectorAll('[role="radio"]').length,
    margin: ['ribbon-photo', 'ribbon-present', 'ribbon-assistant', 'ribbon-fold'].map((id) => ribbon.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect().right ?? Infinity),
  };
});

for (const language of LANGUAGES) {
  test(`the ribbon in ${language}, the three layers on, fits 1 280 then 1 366 px: no scroll, no button under 24 px, none cut`, async ({ page, api }, testInfo) => {
    const { mapId } = await api.project('RUBAN', 'Ruban');
    const lane = (await api.map(mapId)).lanes[0]?.id ?? '';
    await api.step(mapId, lane, 0, 'Recevoir');
    await speak(api, language);
    await page.addInitScript((layers) => {
      for (const [key, value] of Object.entries(layers)) window.localStorage.setItem(key, value);
    }, LAYERS_ON);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 768 });
      await openMap(page, mapId, 'RUBAN-E001');
      await expect(page.locator('html')).toHaveAttribute('lang', language);
      // « Matrice » comes with the RACI layer: the bar is at its widest.
      await expect(page.getByTestId('ribbon-matrix')).toBeVisible();
      await expect(page.getByTestId('ribbon-photo')).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      const measured = await measure(page);
      testInfo.annotations.push({ type: 'ribbon', description: `${language} ${String(width)} px: ${String(measured.scroll)} of ${String(measured.client)} px, ${String(measured.buttons)} buttons, zones cut: ${String(measured.captionsCut.length)}` });
      expect(measured.buttons, `${language} ${String(width)}: the buttons of a facilitator, « Matrice » and the four of the margin`).toBe(38);
      expect(measured.scroll, `${language} ${String(width)}: the bar scrolls`).toBeLessThanOrEqual(measured.client);
      expect([measured.narrow, measured.cut], `${language} ${String(width)}: buttons narrow, buttons cut`).toEqual([[], []]);
      // The four buttons of the margin: whole in the window, in their order, and each one takes a click (nothing lies over it).
      expect(measured.choices, `${language} ${String(width)}: the radio choices of the zones`).toBeGreaterThanOrEqual(8);
      expect(measured.margin.every((right, index) => right <= width + 0.5 && (index === 0 || right > (measured.margin[index - 1] ?? 0))), `${language} ${String(width)}: the margin ${measured.margin.join(' ')}`).toBe(true);
      // « Détailler depuis une photo » is greyed until one step is chosen: the step chosen, the measures hold and the four take a click.
      await stepOf(page, 'RUBAN-E001').click();
      await expect(page.getByTestId('ribbon-photo')).not.toHaveAttribute('aria-disabled', 'true');
      const chosen = await measure(page);
      expect([chosen.scroll <= chosen.client, chosen.narrow, chosen.cut, chosen.margin], `${language} ${String(width)}: a step chosen`).toEqual([true, [], [], measured.margin]);
      for (const id of MARGIN) await page.getByTestId(id).click({ trial: true, timeout: 3000 });
      await page.screenshot({ path: testInfo.outputPath(`ruban-${language}-${String(width)}.png`), clip: { x: 0, y: 0, width, height: 190 } });
    }
  });
}
