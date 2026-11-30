// shots.ts
// What every scenario of the captures of the manual shares: the folder of the images, the captures that failed, a capture taken once the page is still, a capture whose failure is noted while the run goes on, the zoom of the map.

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

export type Zone = { x: number; y: number; width: number; height: number };

/** A capture of the page, of one element, or of a zone of the page, once the notifications are gone and the pointer is put away. */
export async function shot(page: Page, name: string, element?: Locator, keepPointer = false, zone?: Zone): Promise<void> {
  if (!keepPointer) await page.mouse.move(700, 12);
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
