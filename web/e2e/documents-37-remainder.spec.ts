// documents-37-remainder.spec.ts
// The images of the steps where another panel takes the stage, in a real browser (3.7, lot A, sections 5 and 9 of its grid): the image of a document left in the remainder of a detail brought back (the head of the strip, its short menu, the reading window beside the panel of the remainder, its page of the PDF of the project, then its place under the step its document is given to); in the Presenter, the document of the step and the comment never shown together, and no document in « Avant et après ».

import { readFileSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import { pdfPages } from '../src/test/pdf.ts';
import type { Api } from './support/api.ts';
import { layOut, output, receive, shot, type Laid } from './support/documents.ts';
import { fileEntry } from './support/file-menu.ts';
import { expect, openMap, stepOf, test } from './support/journey.ts';
import { join, png, strip, thumbsOf } from './support/pictures.ts';
import { text } from './support/texts.ts';

/**
 * Extraction -> Saisie -> Envoi; Saisie detailed (Début -> Préparer -> Vérifier -> Fin), an image under Préparer; Saisie
 * produces « Fiche navette », which Envoi receives, and an image is linked to that document.
 */
async function detailedScene(page: Page, api: Api): Promise<Laid> {
  const laid = await layOut(api, 'REL', 'Reliquat', ['Extraction', 'Saisie', 'Envoi']);
  const [extraction, entry, sending] = [laid.steps[0] ?? '', laid.steps[1] ?? '', laid.steps[2] ?? ''];
  await api.flow(laid.mapId, extraction, entry);
  await api.flow(laid.mapId, entry, sending);
  const version = (await laid.read()).steps.find((step) => step.id === entry)?.version;
  const below = (await api.send<{ id: string | null }>('POST', `/api/steps/${entry}/detail`, undefined, version)).id ?? '';
  const lane = (await api.map(below)).lanes[0]?.id ?? '';
  const inner = [await api.step(below, lane, 0, 'Début', 'start'), await api.step(below, lane, 1, 'Préparer'), await api.step(below, lane, 2, 'Vérifier'), await api.step(below, lane, 3, 'Fin', 'end')];
  for (let index = 0; index + 1 < inner.length; index++) await api.flow(below, inner[index] ?? '', inner[index + 1] ?? '');
  const slip = await output(api, entry, 'Fiche navette');
  await receive(api, sending, slip);
  await openMap(page, laid.mapId, 'REL-E002');
  await join(page, below, png('gabarit.png', 800, 600, 4), { stepId: inner[1] ?? '' });
  await join(page, laid.mapId, png('fiche-navette.png', 600, 800, 7), { stepId: entry, documentId: slip });
  await page.reload();
  await expect(thumbsOf(page, 'REL-E002')).toHaveCount(1);
  return laid;
}

const head = (page: Page): Locator => strip(page).getByTestId('document-map-lot').getByTestId('document-thumb');

const remainder = (page: Page): Locator => page.getByRole('complementary', { name: new RegExp('^Reliquat de REL-E002') });

/** The lines of the menu of an image, as they are read. */
const menuLines = (page: Page): Promise<string[]> => page.getByTestId('menu-image').getByRole('menuitem').evaluateAll((lines) => lines.map((line) => line.textContent.trim()));

test('a detail brought back leaves the image of its document to put away: at the head of the strip with a short menu, read beside the panel of the remainder, printed as such, then under the step its document is given to', async ({ page, api }, testInfo) => {
  const laid = await detailedScene(page, api);

  await test.step('dissolved: the steps come up with their image; the image of the document waits at the head of the strip and under its line of the remainder', async () => {
    await stepOf(page, 'REL-E002').click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Dissocier le sous-processus' }).click();
    await expect(stepOf(page, 'REL-E002')).toHaveCount(0);
    await expect(thumbsOf(page, 'REL-E005')).toHaveCount(1);
    await expect(head(page)).toHaveCount(1);
    await expect(head(page)).toHaveAccessibleName(text('documents.thumb_held', { name: 'fiche-navette.png' }));
    await page.getByTestId('dissolution-frame').getByTestId('dissolution-label').click();
    await expect(remainder(page)).toBeVisible();
    await expect(remainder(page).getByTestId('remainder-image')).toHaveCount(1);
    const held = (await laid.images()).find((image) => image.name === 'fiche-navette.png');
    expect([held?.step_id ?? null, typeof held?.document_id]).toEqual([null, 'string']);
  });

  await test.step('its menu offers to open it and to remove it, nothing else; opened, it is read beside the panel, said « document à ranger »', async () => {
    await head(page).click({ button: 'right' });
    await expect(page.getByTestId('menu-image')).toBeVisible();
    expect(await menuLines(page)).toEqual([text('documents.link.open'), text('documents.link.remove')]);
    await page.keyboard.press('Escape');
    await head(page).click();
    const reading = page.getByTestId('reading-window');
    await expect(reading).toBeVisible();
    await expect(reading).toContainText(text('documents.reading.held'));
    await expect(reading).not.toContainText(text('documents.reading.of_map'));
    await expect.poll(() => page.getByTestId('reading-image').evaluate((image) => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    const [window, panel] = [await reading.boundingBox(), await remainder(page).boundingBox()];
    expect((window?.x ?? Infinity) + (window?.width ?? 0)).toBeLessThanOrEqual((panel?.x ?? -Infinity) + 0.5);
    await shot(page, testInfo, 'A-reliquat-image-d-un-document-a-ranger');
    await page.getByTestId('reading-close').click();
    await expect(reading).toHaveCount(0);
    await expect(remainder(page)).toBeVisible();
  });

  await test.step('the PDF of the project prints it on a page said « Image d’un document à ranger », never as an image of the map', async () => {
    await page.getByTestId('header-file').click();
    await (await fileEntry(page, 'file.project-pdf')).click();
    const dialog = page.getByTestId('project-pdf');
    await dialog.getByTestId('project-pdf-documents').check();
    const download = page.waitForEvent('download');
    await dialog.getByTestId('project-pdf-confirm').click();
    const pdf = readFileSync(await (await download).path()).toString('latin1');
    await expect(page.getByTestId('project-pdf')).toHaveCount(0);
    const pages = pdfPages(pdf).map((sheet) => sheet.texts.map((item) => item.text).join(' '));
    const held = pages.filter((words) => words.includes('fiche-navette.png'));
    expect(held).toHaveLength(1);
    expect(held[0]).toContain(text('project_pdf.held_image'));
    expect(held[0]).not.toContain(text('project_pdf.map_image'));
    expect(pages.filter((words) => words.includes('gabarit.png'))).toHaveLength(1);
  });

  await test.step('its document given to a step brought back: the image leaves the head of the strip for the column of that step, its whole menu back', async () => {
    // The dialog of the PDF took the place of the panel: it is opened again from the label of the frame.
    await page.getByTestId('dissolution-frame').getByTestId('dissolution-label').click();
    await remainder(page).getByRole('combobox', { name: 'Affecter « Fiche navette »' }).selectOption({ label: 'REL-E006 · Vérifier' });
    await expect(head(page)).toHaveCount(0);
    await expect(thumbsOf(page, 'REL-E006')).toHaveCount(1);
    await expect(thumbsOf(page, 'REL-E006')).toHaveAccessibleName(text('documents.thumb', { name: 'fiche-navette.png', code: 'REL-E006', label: 'Vérifier' }));
    await thumbsOf(page, 'REL-E006').click({ button: 'right' });
    await expect(page.getByTestId('menu-image')).toBeVisible();
    const lines = await menuLines(page);
    expect(lines).toContain(text('documents.link.move'));
    expect(lines).toContain(text('documents.link.also'));
    await page.keyboard.press('Escape');
    const placed = (await laid.images()).find((image) => image.name === 'fiche-navette.png');
    const verify = (await laid.read()).steps.find((step) => step.code === 'REL-E006');
    expect(placed?.step_id).toBe(verify?.id);
  });
});

/** Two tasks in a chain, two images under the second; the map opened. */
async function presentedScene(page: Page, api: Api, mapId: string, code: string): Promise<void> {
  await openMap(page, mapId, `${code}-E001`);
  const second = (await api.map(mapId)).steps.find((step) => step.code === `${code}-E002`)?.id ?? '';
  await join(page, mapId, png('formulaire.png', 600, 800, 3), { stepId: second });
  await join(page, mapId, png('plan.png', 800, 500, 9), { stepId: second });
  await page.reload();
  await expect(thumbsOf(page, `${code}-E002`)).toHaveCount(2);
}

/** The Presenter started and brought to the second step. */
async function present(page: Page, code: string): Promise<void> {
  await page.getByTestId('ribbon-present').click();
  await expect(page.locator('.presenter')).toBeVisible();
  const presented = page.locator('.presenter-flow .react-flow__node.is-presented');
  await page.keyboard.press('ArrowRight');
  await expect(presented).toContainText(`${code}-E001`);
  await page.keyboard.press('ArrowRight');
  await expect(presented).toContainText(`${code}-E002`);
}

test('in the Presenter the document of the step and its comment are never shown together: the comment and « Lecture » close the document, and I opens nothing while a comment is written', async ({ page, api }, testInfo) => {
  const laid = await layOut(api, 'EXC', 'Exclusion', ['Saisir le dossier', 'Contrôler le dossier']);
  await api.flow(laid.mapId, laid.steps[0] ?? '', laid.steps[1] ?? '');
  await presentedScene(page, api, laid.mapId, 'EXC');
  await present(page, 'EXC');
  const view = page.getByTestId('presenter-document');
  const field = page.getByTestId('presenter-comment-field');

  await page.keyboard.press('i');
  await expect(view).toBeVisible();
  await expect(page.getByTestId('presenter-document-button')).toHaveAttribute('aria-pressed', 'true');
  // The comment asked from the bar, the document open: the document goes, the field of the comment takes the stage.
  await page.getByTestId('presenter-comment').click();
  await expect(field).toBeFocused();
  await expect(view).toHaveCount(0);
  await shot(page, testInfo, 'A-presentateur-commentaire-sans-document');
  // While the comment is written, I is a letter of its text and opens nothing.
  await page.keyboard.press('i');
  await expect(field).toHaveValue('i');
  await expect(view).toHaveCount(0);
  await field.fill('');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('presenter-comment-editor')).toHaveCount(0);
  await expect(page.locator('.presenter')).toBeVisible();

  // The document again, then the key of the comment: the same exclusion from the keyboard.
  await page.keyboard.press('i');
  await expect(view).toBeVisible();
  await page.keyboard.press('t');
  // The key is the document's while it is open: no comment opens behind it, and the document stays.
  await expect(page.getByTestId('presenter-comment-editor')).toHaveCount(0);
  await expect(view).toBeVisible();
  // The story played closes the document as well.
  await page.getByTestId('presenter-play').click();
  await expect(view).toHaveCount(0);
  await page.keyboard.press('i');
  await expect(view).toBeVisible();
  // One Escape closes the document alone, the next one the Presenter.
  await page.keyboard.press('Escape');
  await expect(view).toHaveCount(0);
  await expect(page.locator('.presenter')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.presenter')).toHaveCount(0);
});

test('in « Avant et après » the Presenter offers no document of the step: its button is gone and I opens nothing; back to the story, both are there again', async ({ page, api }, testInfo) => {
  const laid = await layOut(api, 'AVA', 'Avant', ['Saisir le dossier', 'Contrôler le dossier']);
  await api.flow(laid.mapId, laid.steps[0] ?? '', laid.steps[1] ?? '');
  // The target state of the project: a project of its own, with the milestone of its origin, which « Avant et après » compares it to.
  const target = await api.send<{ id: string }>('POST', `/api/projects/${laid.projectId}/target`, { code: 'APRES', name: 'Après', label: text('files.target_origin_label') });
  const mapId = (await api.get<{ root_map_id: string }>(`/api/projects/${target.id}`)).root_map_id;
  await presentedScene(page, api, mapId, 'APRES');
  await present(page, 'APRES');
  const view = page.getByTestId('presenter-document');
  const button = page.getByTestId('presenter-document-button');
  const compare = page.getByTestId('presenter-before-after');

  await expect(button).toBeVisible();
  await expect(button).not.toHaveAttribute('aria-disabled', 'true');
  await expect(compare).toHaveAccessibleName(new RegExp(text('presenter.before_after.button')));
  await page.keyboard.press('i');
  await expect(view).toBeVisible();
  // Asked with the document open: the comparison takes the stage, the document and its button go.
  await compare.click();
  await expect(compare).toHaveAttribute('aria-pressed', 'true');
  await expect(view).toHaveCount(0);
  await expect(button).toHaveCount(0);
  await page.keyboard.press('i');
  await expect(view).toHaveCount(0);
  await shot(page, testInfo, 'A-presentateur-avant-et-apres-sans-document');
  await compare.click();
  await expect(compare).toHaveAttribute('aria-pressed', 'false');
  await expect(button).toBeVisible();
});
