// documents-37-gestures.spec.ts
// The gestures that link an image to a step, in a real browser (3.7, lot A, task A.11, journey P1): the chooser of the browser opened by the menu of a step and by Alt+I, a real file dropped on a cell of the strip and on a step, a screen capture pasted by Ctrl+V on one step alone, the image of a document linked in the sheet, the same image shown under one step more; the thumbnails drawn by the engine and kept by the host without what a file carries beside its picture; the strip hidden and shown by its button and by D; the refusals said in words; Ctrl+Z and Ctrl+Y.

import type { Page } from '@playwright/test';
import { bytesAt, carriedMarks, formatOf, layOut, output, shot, receive, watch, type Laid } from './support/documents.ts';
import { expect, openMap, openSheetOf, stepOf, test } from './support/journey.ts';
import { toasts } from './support/map-editing.ts';
import { cellOf, copyPicture, drawn, dropOn, expectThumbsDrawn, png, PNG_MARKS, showsHalves, strip, thumbsOf, type Picture } from './support/pictures.ts';
import { text } from './support/texts.ts';

const FORM = 'Formulaire de demande';

interface Scene extends Laid {
  readonly formId: string;
}

/** Three tasks, a decision and a parallel gateway; the first task produces a form that the second receives and uses. */
async function scene(api: Parameters<typeof layOut>[0]): Promise<Scene> {
  const laid = await layOut(api, 'DOC', 'Demandes', ['Saisir la demande', 'Contrôler la demande', 'Classer la demande', ['Demande complète ?', 'decision'], ['Traiter en parallèle', 'parallel']]);
  await api.flow(laid.mapId, laid.steps[0] ?? '', laid.steps[1] ?? '');
  const formId = await output(api, laid.steps[0] ?? '', FORM);
  await receive(api, laid.steps[1] ?? '', formId);
  return { ...laid, formId };
}

/** A click on nothing: the second lane, which holds no step. */
const clickNothing = (page: Page) => page.locator('.react-flow__pane').click({ position: { x: 700, y: 330 } });

/** The menu of a step, opened by the right click. */
async function stepMenu(page: Page, code: string) {
  await stepOf(page, code).click({ button: 'right' });
  const menu = page.getByTestId('menu-step');
  await expect(menu).toBeVisible();
  return menu;
}

/** Runs a gesture that opens the chooser of the browser, in the gesture itself, and gives it the file. */
async function choose(page: Page, gesture: () => Promise<void>, picture: Picture): Promise<void> {
  const chooser = page.waitForEvent('filechooser', { timeout: 5_000 });
  await gesture();
  await (await chooser).setFiles(picture);
}

const named = (images: readonly { name: string }[]) => images.map((image) => image.name).sort();

/** Ctrl+V of a capture: on one step chosen alone, never from a field, and never instead of a step just copied. */
async function pastes(page: Page, laid: Laid): Promise<void> {
  await test.step('Ctrl+V: nothing with no step chosen; with one step alone, the capture of the clipboard is linked to it', async () => {
    await copyPicture(page, png('image.png', 500, 300, 5));
    await clickNothing(page);
    await page.keyboard.press('Control+v');
    await stepOf(page, 'DOC-E004').click();
    await page.keyboard.press('Control+v');
    await expect(thumbsOf(page, 'DOC-E004')).toHaveCount(2);
    const capture = `${text('documents.link.screenshot')}.png`;
    // One capture only: the paste with no step chosen wrote none.
    expect(named(await laid.images())).toEqual(['classement.jpg', 'controle.webp', 'decision.png', 'demande.png', capture].sort());
  });

  await test.step('typed in the sheet or in the reading window, Ctrl+V writes nothing on the step chosen behind', async () => {
    await openSheetOf(page, 'DOC-E001');
    await page.locator('.side-dock').getByTestId('sheet-body').click({ position: { x: 20, y: 8 } });
    await page.keyboard.press('Control+v');
    await thumbsOf(page, 'DOC-E001').first().click();
    await expect(page.getByTestId('reading-window')).toBeVisible();
    await page.getByTestId('reading-view').click();
    await page.keyboard.press('Control+v');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('reading-window')).toHaveCount(0);
  });

  await test.step('a step copied wins over the older capture: Ctrl+C then Ctrl+V pastes the step', async () => {
    await stepOf(page, 'DOC-E001').click();
    await page.keyboard.press('Control+c');
    await page.keyboard.press('Control+v');
    await expect.poll(async () => (await laid.read()).steps.length).toBe(6);
    expect((await laid.images()).filter((image) => image.name.startsWith(text('documents.link.screenshot')))).toHaveLength(1);
  });
}

/** What the host kept of the five images: a thumbnail each, small, and nothing a file carries beside its picture. */
async function keptClean(page: Page, laid: Laid): Promise<void> {
  await test.step('the five thumbnails are drawn from true pictures; the host kept them, and nothing a file carries beside its picture', async () => {
    await expectThumbsDrawn(page, 5);
    const images = await laid.images();
    expect(images.map((image) => image.has_thumbnail)).toEqual([true, true, true, true, true]);
    for (const image of images) {
      const thumb = await bytesAt(page, `/api/attachments/${image.id}/thumbnail`);
      expect([thumb.status, thumb.bytes.length <= 65_536, ['jpeg', 'webp'].includes(formatOf(thumb.bytes) ?? ''), carriedMarks(thumb.bytes)], image.name).toEqual([200, true, true, []]);
    }
    const first = images.find((image) => image.name === 'demande.png');
    const content = await bytesAt(page, `/api/attachments/${first?.id ?? ''}/content`);
    expect([content.status, formatOf(content.bytes), carriedMarks(content.bytes), content.bytes.includes(Buffer.from(PNG_MARKS.text, 'latin1'))]).toEqual([200, 'png', [], false]);
  });
}

test('P1: an image is linked by the menu of a step, by a real file dropped, by Alt+I and by Ctrl+V; the strip shows each under its step, drawn by the engine', async ({ page, api, context }, testInfo) => {
  const laid = await scene(api);
  const seen = watch(page);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openMap(page, laid.mapId, 'DOC-E001');
  await expect(strip(page)).toBeVisible();
  await expect(strip(page)).toHaveAccessibleName(text('documents.strip'));

  await test.step('the menu of a step opens the chooser at once; a gateway that joins is not offered the image', async () => {
    const menu = await stepMenu(page, 'DOC-E001');
    await choose(page, () => menu.getByTestId('menu-step-image.associate').click(), png('demande.png', 1200, 900, 1, true));
    await expect(toasts(page)).toContainText(text('documents.link.done.associated', { count: 1, code: 'DOC-E001' }));
    await expect(thumbsOf(page, 'DOC-E001')).toHaveCount(1);
    const gateway = await stepMenu(page, 'DOC-E005');
    await expect(gateway.getByTestId('menu-step-image.associate')).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(gateway).toHaveCount(0);
  });

  await test.step('a real WebP dropped on the cell of the strip, a real JPEG dropped on a step of the map', async () => {
    await dropOn(page, cellOf(page, 1), await drawn(page, 'controle.webp', 'image/webp', 800, 600, 'plain', 2));
    await expect(thumbsOf(page, 'DOC-E002')).toHaveCount(1);
    await dropOn(page, stepOf(page, 'DOC-E003'), await drawn(page, 'classement.jpg', 'image/jpeg', 900, 600, 'plain', 3));
    await expect(thumbsOf(page, 'DOC-E003')).toHaveCount(1);
  });

  await test.step('Ctrl+Z takes the last image back, Ctrl+Y brings it again', async () => {
    await clickNothing(page);
    await page.keyboard.press('Control+z');
    await expect(thumbsOf(page, 'DOC-E003')).toHaveCount(0);
    expect(named(await laid.images())).toEqual(['controle.webp', 'demande.png']);
    await page.keyboard.press('Control+y');
    await expect(thumbsOf(page, 'DOC-E003')).toHaveCount(1);
  });

  await test.step('Alt+I with no step chosen asks the step by its number, then opens the chooser in the same gesture', async () => {
    await clickNothing(page);
    await page.keyboard.press('Alt+i');
    await expect(page.getByTestId('link-step')).toBeVisible();
    await expect(page.getByTestId('link-step-input')).toBeFocused();
    await page.keyboard.type('E004');
    await expect(page.getByTestId('link-step-hint')).toContainText('DOC-E004');
    await choose(page, () => page.keyboard.press('Enter'), png('decision.png', 640, 480, 4));
    await expect(thumbsOf(page, 'DOC-E004')).toHaveCount(1);
  });

  await pastes(page, laid);
  await keptClean(page, laid);
  await shot(page, testInfo, 'A-P1-bandeau-gestes');
  expect(seen.faults).toEqual([]);
});

test('P1: the image of a document is linked in the sheet and follows the document to the step that receives it; the same image is shown under one step more, once', async ({ page, api }, testInfo) => {
  const laid = await scene(api);
  await openMap(page, laid.mapId, 'DOC-E001');
  const menu = await stepMenu(page, 'DOC-E001');
  await choose(page, () => menu.getByTestId('menu-step-image.associate').click(), png('formulaire.png', 800, 1000, 1));
  await expect(thumbsOf(page, 'DOC-E001')).toHaveCount(1);
  await dropOn(page, cellOf(page, 1), await drawn(page, 'controle.webp', 'image/webp', 800, 600, 'plain', 2));
  await expect(thumbsOf(page, 'DOC-E002')).toHaveCount(1);

  await test.step('in the sheet of the step that produces the form, « Lier une image » offers the image of the step', async () => {
    await openSheetOf(page, 'DOC-E001');
    await page.getByTestId(`sheet-image-link-${laid.formId}`).click();
    await page.getByTestId('sheet-image-choices').getByTestId('sheet-image-choice').click();
    await expect.poll(async () => (await laid.images()).find((image) => image.name === 'formulaire.png')?.document_id).toBe(laid.formId);
    // The step that receives the form shows its image too, beside its own.
    await expect(thumbsOf(page, 'DOC-E002')).toHaveCount(2);
    await expect(page.getByTestId('document-images').getByTestId('sheet-image')).toHaveCount(1);
    await shot(page, testInfo, 'A-P1-fiche-image-du-document');
    await page.keyboard.press('Escape');
  });

  await test.step('« Aussi à une autre étape… » shows the WebP under a third step; the step that already shows it is refused in words', async () => {
    const webp = strip(page).locator('[data-testid="document-thumb"][title="controle.webp"]');
    await webp.click({ button: 'right' });
    await page.getByTestId('menu-image').getByTestId('menu-image-also').click();
    await page.getByTestId('link-step-input').fill('E003');
    await page.getByTestId('link-step-confirm').click();
    await expect(toasts(page)).toContainText(text('documents.link.done.also', { code: 'DOC-E003' }));
    await expect(thumbsOf(page, 'DOC-E003')).toHaveCount(1);
    await webp.first().click({ button: 'right' });
    await page.getByTestId('menu-image').getByTestId('menu-image-also').click();
    await page.getByTestId('link-step-input').fill('E002');
    await expect(page.getByTestId('link-step-hint')).toHaveText(text('documents.link.already'));
    await expect(page.getByTestId('link-step-confirm')).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('link-step')).toHaveCount(0);
  });
  const images = await laid.images();
  expect(images.map((image) => [image.name, laid.steps.indexOf(image.step_id ?? '')]).sort()).toEqual([['controle.webp', 1], ['controle.webp', 2], ['formulaire.png', 0]]);
});

test('the strip is hidden and shown by its button and by D, for this browser; the lanes keep the room it leaves', async ({ page, api }) => {
  const laid = await scene(api);
  await openMap(page, laid.mapId, 'DOC-E001');
  const button = page.getByTestId('ribbon-documents');
  await expect(strip(page)).toBeVisible();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  const withStrip = await page.getByTestId('map-canvas').boundingBox();
  await button.click();
  await expect(strip(page)).toHaveCount(0);
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  const without = await page.getByTestId('map-canvas').boundingBox();
  expect((without?.height ?? 0) - (withStrip?.height ?? 0)).toBeGreaterThan(60);
  await clickNothing(page);
  await page.keyboard.press('d');
  await expect(strip(page)).toBeVisible();
  await page.keyboard.press('d');
  await expect(strip(page)).toHaveCount(0);
  // The choice is of this browser: it is kept through a reload.
  await page.reload();
  await expect(stepOf(page, 'DOC-E001')).toBeVisible();
  await expect(strip(page)).toHaveCount(0);
  await page.keyboard.press('d');
  await expect(strip(page)).toBeVisible();
});

test('a file that is no picture, a picture too large: each refusal is said in words and nothing is joined', async ({ page, api }) => {
  const laid = await scene(api);
  await openMap(page, laid.mapId, 'DOC-E001');
  const megabytes = 10;
  await dropOn(page, cellOf(page, 0), { name: 'notes.gif', mimeType: 'image/gif', buffer: Buffer.from('GIF89a\u0001\u0000\u0001\u0000\u0000\u0000\u0000;', 'latin1') });
  await expect(toasts(page).getByRole('alert')).toContainText(text('capture.direct.file.format', { name: 'notes.gif' }));
  await dropOn(page, cellOf(page, 0), png('frise.png', 32_769, 20));
  await expect(toasts(page)).toContainText(text('capture.direct.file.too_large', { name: 'frise.png', megabytes, side: 32_768, megapixels: 100 }));
  expect(await laid.images()).toEqual([]);
  await expect(strip(page).getByTestId('document-thumb')).toHaveCount(0);
});

test('an image linked is a true picture: what the host keeps of it, and its thumbnail, show the two colours of the file chosen, each at its place', async ({ page, api }) => {
  const laid = await scene(api);
  await openMap(page, laid.mapId, 'DOC-E001');
  const menu = await stepMenu(page, 'DOC-E001');
  await choose(page, () => menu.getByTestId('menu-step-image.associate').click(), await drawn(page, 'deux-couleurs.jpg', 'image/jpeg', 1600, 1200, 'halves'));
  await expect(thumbsOf(page, 'DOC-E001')).toHaveCount(1);
  await expect.poll(async () => (await laid.images()).map((image) => image.has_thumbnail)).toEqual([true]);
  const id = (await laid.images())[0]?.id ?? '';
  const content = await bytesAt(page, `/api/attachments/${id}/content`);
  expect([content.status, await showsHalves(page, content.bytes, content.type)]).toEqual([200, true]);
  const thumbnail = await bytesAt(page, `/api/attachments/${id}/thumbnail`);
  expect([thumbnail.status, await showsHalves(page, thumbnail.bytes, thumbnail.type)]).toEqual([200, true]);
  // What the strip draws is that thumbnail: its picture on the screen has the two colours too.
  const shown = await thumbsOf(page, 'DOC-E001').locator('img').screenshot();
  expect(await showsHalves(page, shown, 'image/png')).toBe(true);
});
