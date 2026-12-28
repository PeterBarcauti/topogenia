// shots.ts
// What every scenario of the captures of the manual shares: the folder of the images, the captures that failed, a capture taken once the page is still, a capture whose failure is noted while the run goes on, a dialog shown whole, the zoom of the map.

import { join } from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { expect } from '../../e2e/support/journey.ts';

export const FOLDER = process.env.MANUEL_CAPTURES ?? '';
export const failures: string[] = [];

export async function settled(page: Page): Promise<void> {
  await page.evaluate(() => Promise.all(document.getAnimations()
    .filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity)
    .map((animation) => animation.finished.catch(() => undefined))));
}

/** The pointer put away on the upper edge of the page, over no button of the header. */
export async function restPointer(page: Page): Promise<void> {
  await page.mouse.move(700, 1);
}

export type Zone = { x: number; y: number; width: number; height: number };

/** A capture of the page, of one element, or of a zone of the page, once the notifications are gone and the pointer is put away. */
export async function shot(page: Page, name: string, element?: Locator, keepPointer = false, zone?: Zone): Promise<void> {
  if (!keepPointer) await restPointer(page);
  await expect(page.getByTestId('toasts').getByRole('status')).toHaveCount(0, { timeout: 15_000 });
  await settled(page);
  await page.waitForTimeout(250);
  if (element !== undefined) await element.screenshot({ path: join(FOLDER, `${name}.png`) });
  else await page.screenshot({ path: join(FOLDER, `${name}.png`), ...(zone === undefined ? {} : { clip: zone }) });
}

/** The colours of a terminal message (the escape sign, a bracket, numbers, m); the folder where the screen at a failure is kept, outside the manual. */
const COLOURS = new RegExp(`${String.fromCodePoint(27)}\\[[0-9;]*m`, 'g');
const FAILURES = process.env.MANUEL_FAILURES;

/** One capture and the gestures before it: a failure is noted, the menus and dialogs are closed, and the run goes on. */
export async function capture(page: Page, name: string, gestures: () => Promise<void>): Promise<void> {
  try {
    await gestures();
  } catch (error) {
    const lines = (error instanceof Error ? error.message : String(error)).replace(COLOURS, '').split('\n');
    failures.push(`${name}: ${[lines[0], lines.find((line) => line.startsWith('Locator:'))].filter(Boolean).join(' ')}`);
    if (FAILURES !== undefined) await page.screenshot({ path: join(FAILURES, `${name}.png`) }).catch(() => undefined);
    for (let index = 0; index < 3; index++) await page.keyboard.press('Escape').catch(() => undefined);
  }
}

/**
 * A capture of a dialog, or of the panel of a sheet, whose body scrolls: the body from its first line, the window higher until nothing of it is left to
 * scroll, or until the element given is in sight, for a dialog too long to be read whole on a page of the manual. The window
 * grows for this capture only: it gets its size back even when the capture fails, for the next scene.
 */
export async function wholeDialog(page: Page, dialog: Locator, take: () => Promise<void>, last?: Locator): Promise<void> {
  const before = page.viewportSize();
  if (before === null) throw new Error('The page has no size of its own.');
  /** Puts the body back at its first line; says whether something of it is still hidden further down: a field, a box, a warning. */
  const cut = async (): Promise<boolean> => dialog.evaluate((element, end) => {
    const body = element.closest('.dialog')?.querySelector('.dialog-body') ?? element.querySelector('.dialog-body') ?? element.closest('.side-panel') ?? element;
    body.scrollTop = 0;
    if (end === null) return body.scrollHeight - body.clientHeight > 1;
    // The foot of a side panel stays in sight over its lines.
    const bottom = body.querySelector('.side-panel-foot')?.getBoundingClientRect().top ?? body.getBoundingClientRect().bottom;
    return end.getBoundingClientRect().bottom > bottom;
  }, last === undefined ? null : await last.elementHandle());
  try {
    for (let height = before.height; height < before.height + 16 * 80 && await cut(); height += 80) await page.setViewportSize({ width: before.width, height: height + 80 });
    await take();
  } finally {
    await page.setViewportSize(before);
  }
}

export async function zoomOut(page: Page, steps: number): Promise<void> {
  for (let step = 0; step < steps; step++) await page.locator('.react-flow__controls-zoomout').click();
}

export async function zoomIn(page: Page, steps: number): Promise<void> {
  for (let step = 0; step < steps; step++) await page.locator('.react-flow__controls-zoomin').click();
}

/** The identifier of the map shown, read in the address of the page. */
export function mapIdOf(page: Page): string {
  return /\/maps\/([^/?#]+)/.exec(page.url())?.[1] ?? '';
}
