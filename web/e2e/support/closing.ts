// closing.ts
// The bounds of the journeys of the screens of 3.5: every gesture and navigation bounded to 10 s, and the page closed by the journey itself in a named step, so that a page that holds its closing (a question before unload, a screen still waiting) says it instead of the teardown of the context reaching the end of the test.

import type { Page } from '@playwright/test';
import { expect } from './journey.ts';

/** A gesture, a navigation or an event waited for: never longer than an expectation (10 s, `playwright.config.ts`). */
export const BOUNDED = { actionTimeout: 10_000, navigationTimeout: 10_000 } as const;

const CLOSING_MS = 10_000;

/**
 * Closes the page as a person closes the tab: nothing left waiting on the screen, its question before unload, if it has
 * one, recorded and accepted so that the page goes, then said; the closing itself within 10 s.
 */
export async function closePage(page: Page): Promise<void> {
  await expect(page.locator('[aria-busy="true"]'), 'nothing on the screen still waits for the host').toHaveCount(0);
  const asked: string[] = [];
  page.on('dialog', (dialog) => {
    asked.push(`${dialog.type()} « ${dialog.message()} »`);
    void dialog.accept();
  });
  const closed = page.waitForEvent('close', { timeout: CLOSING_MS });
  await page.close({ runBeforeUnload: true });
  await closed.catch((error: unknown) => {
    throw new Error(`The page did not close within ${String(CLOSING_MS / 1000)} s${asked.length > 0 ? `; it asked: ${asked.join(', ')}` : ''}.`, { cause: error });
  });
  expect(asked, 'the page closes without asking anything').toEqual([]);
}
