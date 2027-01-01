// documents-37-volume.spec.ts
// The strip of the documents at its ceiling, measured in a real browser (3.7, lot A, task A.11, journey P7): a map of 60 steps and 60 images joined without thumbnail, the time the page takes to make them all, the time the strip takes to be drawn when it is shown (the bound of the plan: under half a second), the cells kept under their steps while the map is moved and zoomed, and the 61st image refused in words. Each time is measured in the page itself and written in the annotations of the journey, never bounded by what was seen.

import type { Page } from '@playwright/test';
import { layOut, shot, watch } from './support/documents.ts';
import { expect, openMap, stepOf, test } from './support/journey.ts';
import { boxOf, toasts } from './support/map-editing.ts';
import { dropOn, join, png, strip } from './support/pictures.ts';

const COUNT = 60;

/** The bound of the plan for the strip shown, in milliseconds. */
const BOUND = 500;

interface Shown {
  /** From just before the key to the first frame where every thumbnail seen is drawn, in milliseconds; null when ten seconds did not do. */
  readonly ms: number | null;
  /** The thumbnails seen on the screen, those of them drawn, and the thumbnails of the whole strip drawn at that frame. */
  readonly seen: number;
  readonly drawn: number;
  readonly all: number;
}

/**
 * The time from a press of D to the strip drawn, measured in the page: from the moment before the key is sent (the page
 * keeps its own keys from the other listeners, so the clock starts just before; the time read is a little longer than
 * the true one, never shorter) to the first frame where the strip is there and every thumbnail seen on the screen has its
 * picture decoded. Ten seconds without it give the count of what was drawn, for the journey to fail on it.
 */
async function shownIn(page: Page): Promise<Shown> {
  await page.evaluate(() => {
    const scope = window as unknown as { stripShown?: Promise<unknown> };
    scope.stripShown = new Promise((resolve) => {
      const start = performance.now();
      const look = () => {
        const thumbs = [...document.querySelectorAll<HTMLElement>('[data-testid="document-strip"] [data-testid="document-thumb"]')];
        const done = (thumb: HTMLElement) => { const picture = thumb.querySelector('img'); return picture !== null && picture.complete && picture.naturalWidth > 0; };
        const seen = thumbs.filter((thumb) => { const box = thumb.getBoundingClientRect(); return box.width > 0 && box.right > 0 && box.left < window.innerWidth; });
        const drawn = seen.filter(done).length;
        const elapsed = performance.now() - start;
        const whole = seen.length > 0 && drawn === seen.length;
        if (whole || elapsed > 10_000) resolve({ ms: whole ? elapsed : null, seen: seen.length, drawn, all: thumbs.filter(done).length });
        else requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
  });
  await page.keyboard.press('d');
  return page.evaluate(() => (window as unknown as { stripShown: Promise<Shown> }).stripShown);
}

/** The intervals between the frames of the page while a gesture runs, in milliseconds: the 95th centile of them. */
async function framesDuring(page: Page, gesture: () => Promise<void>): Promise<number> {
  await page.evaluate(() => {
    const scope = window as unknown as { frames: number[]; counting: boolean };
    scope.frames = [];
    scope.counting = true;
    let last = performance.now();
    const tick = (now: number) => {
      scope.frames.push(now - last);
      last = now;
      if (scope.counting) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await gesture();
  const frames = await page.evaluate(() => {
    const scope = window as unknown as { frames: number[]; counting: boolean };
    scope.counting = false;
    return scope.frames;
  });
  const sorted = [...frames].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] ?? 0;
}

/** Every cell of the strip seen on the screen stands under the step of its column. */
async function cellsUnderSteps(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const thumbs = [...document.querySelectorAll<HTMLElement>('[data-testid="document-strip"] [data-testid="document-thumb"][data-step]')];
    const seen = thumbs.filter((thumb) => { const box = thumb.getBoundingClientRect(); return box.left > 200 && box.right < window.innerWidth; });
    return seen.length > 0 && seen.every((thumb) => {
      const step = document.querySelector<HTMLElement>(`[data-testid="step-${thumb.dataset.step ?? ''}"]`)?.getBoundingClientRect();
      const box = thumb.getBoundingClientRect();
      const middle = box.left + box.width / 2;
      return step !== undefined && middle >= step.left - 1 && middle <= step.right + 1;
    });
  });
}

test('P7: 60 steps and 60 images: the thumbnails are all made, the strip is shown under half a second, the cells follow the map, the 61st image is refused in words', async ({ page, api }, testInfo) => {
  test.setTimeout(300_000);
  const note = (type: string, description: string) => { testInfo.annotations.push({ type, description }); };
  const laid = await layOut(api, 'VOL', 'Volume', Array.from({ length: COUNT }, (_, index) => `Traiter le dossier ${String(index + 1)}`));
  await openMap(page, laid.mapId, 'VOL-E001');
  await page.getByTestId('ribbon-documents').click();
  await expect(strip(page)).toHaveCount(0);
  for (const [index, stepId] of laid.steps.entries()) await join(page, laid.mapId, png(`piece-${String(index + 1)}.png`, 150 + index, 120, index), { stepId });
  expect((await laid.images()).filter((image) => image.has_thumbnail === true)).toHaveLength(0);
  // The page reads the map again, the strip still hidden (its choice is kept by the browser): no thumbnail is made yet.
  await page.reload();
  await expect(stepOf(page, 'VOL-E001')).toBeVisible();
  await expect(strip(page)).toHaveCount(0);
  const seen = watch(page);

  await test.step('the strip shown for the first time: the page makes the 60 thumbnails, one after the other, and the host keeps them', async () => {
    const start = Date.now();
    await page.keyboard.press('d');
    await expect(strip(page)).toBeVisible();
    await expect.poll(async () => (await laid.images()).filter((image) => image.has_thumbnail === true).length, { timeout: 120_000, intervals: [250] }).toBe(COUNT);
    note('catch-up of 60 thumbnails', `${String(Date.now() - start)} ms`);
  });

  await test.step('the strip hidden then shown: drawn with its thumbnails under half a second', async () => {
    const rounds: Shown[] = [];
    for (let round = 0; round < 5; round += 1) {
      await page.keyboard.press('d');
      await expect(strip(page)).toHaveCount(0);
      rounds.push(await shownIn(page));
    }
    note('strip shown, five times (ms)', rounds.map((shown) => `${shown.ms === null ? 'not drawn' : String(Math.round(shown.ms))} (${String(shown.drawn)}/${String(shown.seen)} seen, ${String(shown.all)} in all)`).join(' ; '));
    expect(rounds.map((shown) => shown.drawn === shown.seen)).toEqual([true, true, true, true, true]);
    expect(Math.max(...rounds.map((shown) => shown.ms ?? Infinity))).toBeLessThan(BOUND);
  });

  await test.step('the map opened again, its thumbnails read from the host: the strip is drawn under half a second after the map', async () => {
    await page.reload();
    await expect(stepOf(page, 'VOL-E001')).toBeVisible();
    await page.keyboard.press('d');
    await expect(strip(page)).toHaveCount(0);
    const cold = await shownIn(page);
    note('strip shown after a reload (ms)', `${cold.ms === null ? 'not drawn' : String(Math.round(cold.ms))} (${String(cold.drawn)}/${String(cold.seen)} seen, ${String(cold.all)} in all)`);
    expect(cold.drawn).toBe(cold.seen);
    expect(cold.ms ?? Infinity).toBeLessThan(BOUND);
    await shot(page, testInfo, 'A-P7-bandeau-60-images');
  });

  await test.step('ten moves and six zooms of the map with the strip shown: every cell seen stays under its step', async () => {
    const canvas = await boxOf(page.getByTestId('map-canvas'));
    await page.mouse.move(canvas.x + canvas.width / 2, canvas.y + canvas.height / 3);
    const moved = await framesDuring(page, async () => {
      for (let move = 0; move < 10; move += 1) {
        await page.mouse.wheel(move < 7 ? 260 : -180, 0);
        await expect.poll(() => cellsUnderSteps(page)).toBe(true);
      }
    });
    const zoomed = await framesDuring(page, async () => {
      for (let zoom = 0; zoom < 6; zoom += 1) {
        await page.keyboard.down('Control');
        await page.mouse.wheel(0, zoom < 3 ? 120 : -120);
        await page.keyboard.up('Control');
        await expect.poll(() => cellsUnderSteps(page)).toBe(true);
      }
    });
    note('95th centile of the frames (ms)', `moves ${String(Math.round(moved))}, zooms ${String(Math.round(zoomed))}`);
  });

  await test.step('a 61st image: refused with the words of the host, the 60 others as they were', async () => {
    const target = strip(page).locator('[data-testid="document-cell"]').first();
    await dropOn(page, target, png('de-trop.png', 300, 200, 4));
    await expect(toasts(page).getByRole('alert')).toContainText('Ce projet a déjà 60 pièces jointes. Retirez-en une pour en joindre une autre.');
    expect((await laid.images()).map((image) => image.name)).not.toContain('de-trop.png');
    expect(await laid.images()).toHaveLength(COUNT);
    await shot(page, testInfo, 'A-P7-refus-61e-image');
  });
  // The one refusal expected is the 61st image; nothing else failed while 60 thumbnails were made and read.
  expect(seen.faults.filter((fault) => !fault.endsWith('/thumbnail 404'))).toEqual(['POST /api/maps/{id}/attachments 409']);
  note('thumbnails asked before they were made', String(seen.faults.filter((fault) => fault.endsWith('/thumbnail 404')).length));
});
