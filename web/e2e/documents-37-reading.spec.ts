// documents-37-reading.spec.ts
// The reading window of the documents measured by a real layout engine (3.7, lot A, task A.11, journey P2), at 1 366 x 768: opened by a click on a thumbnail over half the width of the map at least, sized by the mouse and kept so, following the step clicked once and framing its lot in the strip; beside the sheet without one pixel over it; one Escape for one layer; the button « + » gone from a full cell; a step deleted leaves with its images and comes back with them; the view in BPMN 2.0 keeps the cells under its tasks.

import type { Locator, Page } from '@playwright/test';
import type { Api } from './support/api.ts';
import { layOut, shot, watch, type Laid } from './support/documents.ts';
import { expect, openMap, stepOf, test } from './support/journey.ts';
import { boxOf, canvas, firstLaneHead } from './support/map-editing.ts';
import { cellOf, join, png, strip, thumbsOf } from './support/pictures.ts';
import { text } from './support/texts.ts';

const reading = (page: Page): Locator => page.getByTestId('reading-window');
const lotOf = (page: Page, code: string): Locator => strip(page).locator(`[data-testid="document-lot"][data-step="${code}"]`);

/** The one refusal a catch-up may meet: an image joined by another client has no thumbnail yet, and the page asks before it makes one. */
const NO_THUMBNAIL = 'GET /api/attachments/{id}/thumbnail 404';

/** Four tasks: the first with three wide images (a full cell), the second with none, the third with one. */
async function scene(page: Page, api: Api): Promise<Laid> {
  const laid = await layOut(api, 'LEC', 'Lecture', ['Recevoir le dossier', 'Vérifier le dossier', 'Enregistrer le dossier', 'Archiver le dossier']);
  await openMap(page, laid.mapId, 'LEC-E001');
  for (const [rank, name] of ['accueil.png', 'bordereau.png', 'registre.png'].entries()) await join(page, laid.mapId, png(name, 1600, 900, rank + 1), { stepId: laid.steps[0] ?? '' });
  await join(page, laid.mapId, png('armoire.png', 1200, 800, 7), { stepId: laid.steps[2] ?? '' });
  await page.reload();
  await expect(stepOf(page, 'LEC-E001')).toBeVisible();
  await expect.poll(async () => (await laid.images()).every((image) => image.has_thumbnail === true), { timeout: 20_000 }).toBe(true);
  return laid;
}

test('P2: the reading window opens over half the map at least, is sized by the mouse, follows the step clicked once and frames its lot', async ({ page, api }, testInfo) => {
  const seen = watch(page);
  await scene(page, api);
  const stage = await boxOf(canvas(page));

  await test.step('a click on a thumbnail opens the window: half the width of the map at least, the whole picture drawn', async () => {
    await thumbsOf(page, 'LEC-E003').click();
    await expect(reading(page)).toBeVisible();
    await expect(page.getByTestId('reading-title')).toContainText('LEC-E003');
    await expect.poll(() => page.getByTestId('reading-image').evaluate((image) => (image as HTMLImageElement).naturalWidth)).toBe(1200);
    const box = await boxOf(reading(page));
    expect(box.width).toBeGreaterThanOrEqual(Math.floor(stage.width / 2));
    expect([box.x >= 0, box.x + box.width <= 1366, box.y >= 0, box.y + box.height <= 768]).toEqual([true, true, true, true]);
    await expect(lotOf(page, 'LEC-E003')).toHaveClass(/is-on/);
    await shot(page, testInfo, 'A-P2-fenetre-de-lecture');
  });

  await test.step('the corner dragged by the mouse sizes the window; closed and opened again, it keeps its size', async () => {
    const before = await boxOf(reading(page));
    const grip = await boxOf(page.getByTestId('reading-size'));
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
    await page.mouse.down();
    await page.mouse.move(grip.x + grip.width / 2 - 160, grip.y + grip.height / 2 - 120, { steps: 8 });
    await page.mouse.up();
    const sized = await boxOf(reading(page));
    expect([Math.round(before.width - sized.width), Math.round(before.height - sized.height)]).toEqual([160, 120]);
    await page.getByTestId('reading-close').click();
    await expect(reading(page)).toHaveCount(0);
    await thumbsOf(page, 'LEC-E003').click();
    const again = await boxOf(reading(page));
    expect([Math.round(again.width), Math.round(again.height)]).toEqual([Math.round(sized.width), Math.round(sized.height)]);
  });

  await test.step('one click on a step: the window follows it, its lot is framed, its images are turned', async () => {
    await stepOf(page, 'LEC-E001').click();
    await expect(page.getByTestId('reading-title')).toContainText('LEC-E001');
    await expect(page.getByTestId('reading-position')).toHaveText('1 / 3');
    await expect(lotOf(page, 'LEC-E001')).toHaveClass(/is-on/);
    await expect(lotOf(page, 'LEC-E003')).not.toHaveClass(/is-on/);
    await page.getByTestId('reading-next').click();
    await expect(page.getByTestId('reading-position')).toHaveText('2 / 3');
    await page.getByTestId('reading-view').hover();
    const zoom = await page.getByTestId('reading-zoom').textContent();
    await page.mouse.wheel(0, -300);
    await expect(page.getByTestId('reading-zoom')).not.toHaveText(zoom ?? '');
    await page.getByTestId('reading-fit').click();
    await expect(page.getByTestId('reading-zoom')).toHaveText(zoom ?? '');
  });

  await test.step('a step without image: the window says so and offers the image to link', async () => {
    await stepOf(page, 'LEC-E002').click();
    const empty = page.getByTestId('reading-empty');
    await expect(empty).toContainText(text('documents.reading.empty'));
    await expect(empty.getByRole('button', { name: text('documents.reading.add') })).toBeEnabled();
  });
  expect(seen.faults.filter((fault) => fault !== NO_THUMBNAIL)).toEqual([]);
});

test('P2: the window stands beside the sheet without one pixel over it; one Escape closes one layer; a full cell has no « + »', async ({ page, api }, testInfo) => {
  await scene(page, api);

  await test.step('« + » where a cell has room, none in a full one; its pile opens the tray of the column', async () => {
    await cellOf(page, 2).hover();
    await expect(cellOf(page, 2).getByTestId('document-add')).toBeVisible();
    await cellOf(page, 0).hover();
    await expect(cellOf(page, 0).getByTestId('document-add')).toHaveCount(0);
    await expect(cellOf(page, 0).getByTestId('document-pile')).toHaveAccessibleName(text('documents.pile', { count: 3 }));
    await cellOf(page, 0).getByTestId('document-pile').click();
    await expect(page.getByTestId('document-tray').getByTestId('document-thumb')).toHaveCount(3);
    await shot(page, testInfo, 'A-P2-plateau-de-la-colonne');
    await page.getByTestId('document-tray').getByTestId('document-thumb').first().click();
    await expect(reading(page)).toBeVisible();
  });

  await test.step('the tray then the window: Escape closes the tray alone and gives the focus back to its pile, then the window', async () => {
    // The focus is in the window just opened: Escape closes the tray first, and the window keeps the focus.
    await expect(page.getByTestId('document-tray')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('document-tray')).toHaveCount(0);
    await expect(reading(page)).toBeVisible();
    // Opened again by its pile, the tray holds the focus: Escape gives it back to the pile.
    await cellOf(page, 0).getByTestId('document-pile').click();
    await expect(page.getByTestId('document-tray')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('document-tray')).toHaveCount(0);
    await expect(reading(page)).toBeVisible();
    await expect(cellOf(page, 0).getByTestId('document-pile')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(reading(page)).toHaveCount(0);
  });

  await test.step('the sheet opened at the right: the window ends where the sheet starts, both whole on the screen', async () => {
    await thumbsOf(page, 'LEC-E003').click();
    await expect(reading(page)).toBeVisible();
    await stepOf(page, 'LEC-E003').click();
    await page.keyboard.press('Enter');
    const dock = page.locator('.side-dock');
    await expect(dock.getByTestId('sheet-body')).toBeVisible();
    await expect.poll(async () => {
      const [window, sheet] = [await boxOf(reading(page)), await boxOf(dock)];
      return window.x + window.width <= sheet.x + 0.5;
    }).toBe(true);
    const [window, sheet] = [await boxOf(reading(page)), await boxOf(dock)];
    expect([window.x >= 0, window.width >= 360, sheet.x + sheet.width <= 1366.5]).toEqual([true, true, true]);
    await shot(page, testInfo, 'A-P2-lecture-a-cote-de-la-fiche');
  });

  await test.step('the sheet then the window: Escape closes the sheet alone, then the window', async () => {
    await page.locator('.side-dock').getByTestId('sheet-body').click({ position: { x: 20, y: 8 } });
    await page.keyboard.press('Escape');
    await expect(page.locator('.side-dock').getByTestId('sheet-body')).toHaveCount(0);
    await expect(reading(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(reading(page)).toHaveCount(0);
  });
});

test('P2: a step deleted leaves with its images and comes back with them by Ctrl+Z; the lanes slide under the strip, the cells stay under their steps', async ({ page, api }) => {
  const laid = await scene(page, api);
  const linkedTo = async () => (await laid.images()).filter((image) => image.step_id === laid.steps[0]).length;

  await test.step('Delete on the step read: its three images leave the strip with it, none falls among the images of the map', async () => {
    // Opened from the step itself: the window takes the other half of the map, and the step stays in reach.
    await thumbsOf(page, 'LEC-E001').first().click();
    await expect(page.getByTestId('reading-title')).toContainText('LEC-E001');
    await stepOf(page, 'LEC-E001').click();
    await page.keyboard.press('Delete');
    await expect(stepOf(page, 'LEC-E001')).toHaveCount(0);
    await expect(strip(page).getByTestId('document-map-lot')).toHaveCount(0);
    await expect(strip(page).getByTestId('document-count')).toHaveText(text('documents.count', { count: 1 }));
    expect((await laid.images()).map((image) => image.name)).toEqual(['armoire.png']);
  });

  await test.step('Ctrl+Z brings the step and its three images back under it; Ctrl+Y and Ctrl+Z again lose nothing', async () => {
    await page.keyboard.press('Control+z');
    await expect(stepOf(page, 'LEC-E001')).toBeVisible();
    await expect.poll(linkedTo).toBe(3);
    await page.keyboard.press('Control+y');
    await expect(stepOf(page, 'LEC-E001')).toHaveCount(0);
    await page.keyboard.press('Control+z');
    await expect(stepOf(page, 'LEC-E001')).toBeVisible();
    await expect.poll(linkedTo).toBe(3);
    await expect(cellOf(page, 0).getByTestId('document-pile')).toBeVisible();
  });

  await test.step('the map dragged sideways: each cell stays right under its step', async () => {
    await page.keyboard.press('Escape');
    const under = async (code: string, rank: number) => {
      const [step, cell] = [await boxOf(stepOf(page, code)), await boxOf(cellOf(page, rank))];
      return cell.x <= step.x + 0.5 && cell.x + cell.width >= step.x + step.width - 0.5;
    };
    expect([await under('LEC-E001', 0), await under('LEC-E003', 2)]).toEqual([true, true]);
    const before = (await boxOf(stepOf(page, 'LEC-E003'))).x;
    await strip(page).hover();
    await page.mouse.wheel(120, 0);
    await expect.poll(async () => Math.round((await boxOf(stepOf(page, 'LEC-E003'))).x - before)).not.toBe(0);
    await expect.poll(() => under('LEC-E003', 2)).toBe(true);
  });
});

test('P2: in the view BPMN 2.0 the cells stand under the tasks, the window follows the task clicked, beside its sheet that only reads', async ({ page, api }, testInfo) => {
  await scene(page, api);
  await thumbsOf(page, 'LEC-E003').click();
  await expect(reading(page)).toBeVisible();
  // The map glides for a quarter of a second to put the step read, and the one before it, beside the window: the other view is asked once it is there, as by a person who looked at the window first. Asked during the glide, it opens where the map was then, the task before partly under the window.
  await expect.poll(async () => {
    const [window, before] = [await boxOf(reading(page)), await boxOf(stepOf(page, 'LEC-E002'))];
    return before.x >= window.x + window.width - 0.5;
  }).toBe(true);
  await page.getByTestId('ribbon-bpmn').click();
  const diagram = page.getByTestId('bpmn-drawing');
  await expect(diagram).toBeVisible();
  const task = (label: string) => diagram.getByTestId('bpmn-node').filter({ hasText: label }).first();
  await expect(task('Vérifier le dossier')).toBeVisible();
  await expect(strip(page).getByTestId('document-thumb').first()).toBeVisible();
  await expect.poll(async () => {
    const [shape, thumb] = [await boxOf(task('Enregistrer le dossier')), await boxOf(thumbsOf(page, 'LEC-E003'))];
    return thumb.x + thumb.width / 2 >= shape.x - 1 && thumb.x + thumb.width / 2 <= shape.x + shape.width + 1;
  }).toBe(true);
  await task('Vérifier le dossier').click();
  await expect(page.getByTestId('reading-title')).toContainText('LEC-E002');
  const empty = page.getByTestId('reading-empty');
  await expect(empty).toContainText(text('documents.reading.empty'));
  // The sheet beside it only reads in this view, and the window ends where it starts.
  const dock = page.locator('.side-dock');
  await expect(dock.getByTestId('sheet-read')).toBeVisible();
  await expect.poll(async () => {
    const [window, sheet] = [await boxOf(reading(page)), await boxOf(dock)];
    return window.x + window.width <= sheet.x + 0.5;
  }).toBe(true);
  await shot(page, testInfo, 'A-P2-vue-bpmn');
});

test('P2: a view that takes the place is led beside the window: the step read, left under it, comes out in the view BPMN 2.0; back on the map, left under the headers of the lanes, it comes out again (review 1526)', async ({ page, api }) => {
  await scene(page, api);
  await thumbsOf(page, 'LEC-E003').click();
  await expect(reading(page)).toBeVisible();
  const beside = async (step: Locator): Promise<boolean> => {
    const [window, box] = [await boxOf(reading(page)), await boxOf(step)];
    return box.x >= window.x + window.width - 1 || box.x + box.width <= window.x + 1;
  };
  await expect.poll(() => beside(stepOf(page, 'LEC-E002'))).toBe(true);
  // Back to the start of the map, by hand: the view is the person's to move, and the step read goes partly under the window.
  await page.getByTestId('map-back-to-start').click();
  await expect.poll(() => beside(stepOf(page, 'LEC-E003'))).toBe(false);
  await page.waitForTimeout(400);
  expect(await beside(stepOf(page, 'LEC-E003'))).toBe(false);

  // The other view opens where the map stood, then glides: the task read comes out, and the one before it with it.
  await page.getByTestId('ribbon-bpmn').click();
  const diagram = page.getByTestId('bpmn-drawing');
  const task = (label: string) => diagram.getByTestId('bpmn-node').filter({ hasText: label }).first();
  await expect(task('Enregistrer le dossier')).toBeVisible();
  await expect.poll(() => beside(task('Enregistrer le dossier'))).toBe(true);
  await expect.poll(() => beside(task('Vérifier le dossier'))).toBe(true);

  // The window put at the right, the drawing moved by hand so that the task read stands at the far left, where the map keeps the headers of its lanes.
  await page.getByTestId('reading-side').click();
  await expect.poll(async () => (await boxOf(reading(page))).x).toBeGreaterThan(600);
  await expect.poll(() => beside(task('Enregistrer le dossier'))).toBe(true);
  await page.waitForTimeout(400);
  const canvasBox = await boxOf(page.getByTestId('bpmn-canvas'));
  await page.mouse.move(canvasBox.x + 300, canvasBox.y + canvasBox.height - 60);
  // The wheel moves the view by a share of its turn: turned until the task is there.
  await expect.poll(async () => {
    const { x } = await boxOf(task('Enregistrer le dossier'));
    if (x >= 60) await page.mouse.wheel(x - 40, 0);
    return x;
  }).toBeLessThan(60);

  // Back on the map: the step read comes right of the headers of the lanes, still beside the window.
  await page.getByTestId('bpmn-close').click();
  await expect(stepOf(page, 'LEC-E003')).toBeVisible();
  const headers = await boxOf(firstLaneHead(page));
  await expect.poll(async () => (await boxOf(stepOf(page, 'LEC-E003'))).x).toBeGreaterThanOrEqual(headers.x + headers.width);
  await expect.poll(() => beside(stepOf(page, 'LEC-E003'))).toBe(true);
});
