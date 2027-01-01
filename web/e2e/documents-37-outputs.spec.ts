// documents-37-outputs.spec.ts
// What leaves the documents of the steps, in a real browser (3.7, lot A, task A.11, journeys P3, P6 and P8): the PNG and the image SVG of the map without the strip, the PDF of the project with its pages « Documents » (a large WebP written again by the engine, an image shown under two steps printed once), the Presenter and its key I, the three reference languages with a Japanese file name, and axe-core on the five new states.

import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { pdfOutline, pdfPages } from '../src/test/pdf.ts';
import type { Api } from './support/api.ts';
import { expectAccessible } from './support/axe.ts';
import { layOut, output, shot, type Laid } from './support/documents.ts';
import { fileEntry, runFromFileMenu } from './support/file-menu.ts';
import { expect, openMap, stepOf, test } from './support/journey.ts';
import { cellOf, drawn, join, png, pngOf, showsHalves, strip, thumbsOf } from './support/pictures.ts';
import { text, textIn } from './support/texts.ts';

/** Two tasks: a portrait PNG under the first and shown under the second too, a large WebP for a document of the second, one image of the map alone. */
async function scene(page: Page, api: Api): Promise<Laid> {
  const laid = await layOut(api, 'PDFD', 'Dossier client', ['Saisir le dossier', 'Contrôler le dossier'], 'fr', 'confidential');
  const [first, second] = [laid.steps[0] ?? '', laid.steps[1] ?? ''];
  const order = await output(api, second, 'Bon de commande');
  await api.flow(laid.mapId, first, second);
  await openMap(page, laid.mapId, 'PDFD-E001');
  const shared = await join(page, laid.mapId, png('formulaire.png', 600, 800, 3), { stepId: first });
  const version = (await laid.images()).find((image) => image.id === shared)?.version ?? 0;
  await api.send('POST', `/api/attachments/${shared}/also`, { step_id: second, document_id: null }, version);
  await join(page, laid.mapId, await drawn(page, 'tableau.webp', 'image/webp', 2800, 1600, 'board'), { stepId: second, documentId: order });
  await join(page, laid.mapId, png('plan-du-site.png', 800, 500, 9));
  await page.reload();
  await expect(stepOf(page, 'PDFD-E001')).toBeVisible();
  await expect.poll(async () => (await laid.images()).every((image) => image.has_thumbnail === true), { timeout: 30_000 }).toBe(true);
  return laid;
}

/** The language of the interface of the account of the journey, written in its profile. */
async function speak(api: Api, language: string): Promise<void> {
  const me = await api.get<{ version: number }>('/api/me');
  await api.send('PATCH', '/api/me', { language, first_visit_done: true }, me.version);
}

/** The size of a PNG, read from its header. */
const sizeOf = (bytes: Buffer): [number, number] => [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];

async function exported(page: Page, command: 'file.png' | 'file.svg'): Promise<Buffer> {
  const download = page.waitForEvent('download');
  await runFromFileMenu(page, command);
  if (command === 'file.svg') await page.getByRole('dialog', { name: 'Exporter en image SVG' }).getByRole('button', { name: 'Exporter', exact: true }).click();
  const file = readFileSync(await (await download).path());
  await expect(page.getByText(text('export.done')).last()).toBeVisible();
  return file;
}

test('P3: the PNG and the image SVG of the map are the same with the strip shown and hidden: nothing of the strip leaves with them', async ({ page, api }) => {
  await scene(page, api);
  await expect(strip(page)).toBeVisible();
  const [pictureWith, drawingWith] = [await exported(page, 'file.png'), (await exported(page, 'file.svg')).toString('utf-8')];
  await page.getByTestId('ribbon-documents').click();
  await expect(strip(page)).toHaveCount(0);
  const [pictureWithout, drawingWithout] = [await exported(page, 'file.png'), (await exported(page, 'file.svg')).toString('utf-8')];
  expect(sizeOf(pictureWith)).toEqual(sizeOf(pictureWithout));
  expect(drawingWith).toContain('PDFD-E001');
  for (const word of ['formulaire.png', 'tableau.webp', 'plan-du-site.png', 'document-strip']) expect(drawingWith).not.toContain(word);
  expect(drawingWith.length).toBe(drawingWithout.length);
});

test('P3: the PDF of the project takes the pages « Documents » when their box is ticked, unticked by default: one page for an image shown twice, the large WebP on a page in landscape', async ({ page, api }, testInfo) => {
  await scene(page, api);
  await page.getByTestId('header-file').click();
  await (await fileEntry(page, 'file.project-pdf')).click();
  const dialog = page.getByTestId('project-pdf');
  const box = dialog.getByTestId('project-pdf-documents');
  await expect(dialog.getByText(text('project_pdf.with_documents'))).toBeVisible();
  await expect(box).not.toBeChecked();
  await box.check();
  await shot(page, testInfo, 'A-P3-pdf-du-projet-case-documents');
  const download = page.waitForEvent('download');
  await dialog.getByTestId('project-pdf-confirm').click();
  const pdf = readFileSync(await (await download).path()).toString('latin1');
  await expect(page.getByTestId('project-pdf')).toHaveCount(0);

  expect(pdf.startsWith('%PDF-')).toBe(true);
  expect(pdfOutline(pdf).map((bookmark) => bookmark.title)).toContain(text('project_pdf.documents'));
  const pages = pdfPages(pdf);
  const words = (index: number): string => (pages[index]?.texts ?? []).map((item) => item.text).join(' ');
  const holding = (word: string): number[] => pages.map((_, index) => index).filter((index) => words(index).includes(word));
  // Each image has its page; the one shown under two steps is printed once and names both.
  expect(holding('formulaire.png')).toHaveLength(1);
  expect(words(holding('formulaire.png')[0] ?? -1)).toContain('PDFD-E001');
  expect(words(holding('formulaire.png')[0] ?? -1)).toContain('PDFD-E002');
  // The WebP of 2 800 px is written again by the engine as a JPEG the PDF takes, on a page in landscape.
  const wide = pages[holding('tableau.webp')[0] ?? -1];
  expect([Math.round(wide?.width ?? 0), Math.round(wide?.height ?? 0)]).toEqual([297, 210]);
  expect(wide?.images.map((image) => image.filter)).toEqual(['DCTDecode']);
  expect(words(holding('tableau.webp')[0] ?? -1)).toContain('Bon de commande');
  expect(words(holding('plan-du-site.png')[0] ?? -1)).toContain(text('project_pdf.map_image'));
  for (const name of ['formulaire.png', 'tableau.webp', 'plan-du-site.png']) expect(words(holding(name)[0] ?? -1)).toContain('Confidentiel');
  expect(pdf).not.toContain(text('project_pdf.image_unreadable'));
  testInfo.annotations.push({ type: 'pdf', description: `${String(pages.length)} pages, ${String(Math.round(pdf.length / 1024))} Kio` });

  // Asked again, the dialog offers the box unticked: the documents are a choice of each export.
  await page.getByTestId('header-file').click();
  await (await fileEntry(page, 'file.project-pdf')).click();
  await expect(page.getByTestId('project-pdf').getByTestId('project-pdf-documents')).not.toBeChecked();
});

test('P3: in the Presenter, I shows the documents of the step presented, the arrows of the view turn them, Escape closes the view then the Presenter', async ({ page, api }, testInfo) => {
  await scene(page, api);
  await page.getByTestId('ribbon-present').click();
  await expect(page.locator('.presenter')).toBeVisible();
  const presented = page.locator('.presenter-flow .react-flow__node.is-presented');
  await page.keyboard.press('ArrowRight');
  await expect(presented).toContainText('PDFD-E001');
  await page.keyboard.press('ArrowRight');
  await expect(presented).toContainText('PDFD-E002');
  await page.keyboard.press('i');
  const view = page.getByTestId('presenter-document');
  await expect(view).toBeVisible();
  await expect(view).toBeFocused();
  await expect(view).toHaveAccessibleName(text('presenter.document.region', { code: 'PDFD-E002', label: 'Contrôler le dossier' }));
  await expect.poll(() => view.getByTestId('presenter-document-image').evaluate((image) => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await expect(view).toContainText(text('presenter.document.position', { current: 1, total: 2 }));
  await shot(page, testInfo, 'A-P3-presentateur-document');
  await view.getByTestId('presenter-document-next').click();
  await expect(view).toContainText(text('presenter.document.position', { current: 2, total: 2 }));
  await expectAccessible(page, 'the document of the step in the Presenter');
  await page.keyboard.press('Escape');
  await expect(view).toHaveCount(0);
  await expect(page.locator('.presenter')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.presenter')).toHaveCount(0);
});

for (const language of ['fr', 'en', 'ja'] as const) {
  test(`P6 (${language}): the strip, its menu and the reading window speak the language of the interface, no key left bare; a Japanese file name is kept as it is`, async ({ page, api }, testInfo) => {
    const laid = await layOut(api, 'KYU', '休暇申請', ['申請を入力', '申請を承認'], 'ja');
    await speak(api, language);
    await openMap(page, laid.mapId, 'KYU-E001');
    await expect(page.locator('html')).toHaveAttribute('lang', language);
    const say = (key: string, values: Record<string, string | number> = {}) => textIn(language, key, values);

    await stepOf(page, 'KYU-E001').click({ button: 'right' });
    const line = page.getByTestId('menu-step-image.associate');
    await expect(line).toContainText(say('documents.link.associate'));
    const chooser = page.waitForEvent('filechooser');
    await line.click();
    await (await chooser).setFiles({ name: '休暇申請書.png', mimeType: 'image/png', buffer: pngOf(900, 600, 5) });
    await expect(thumbsOf(page, 'KYU-E001')).toHaveCount(1);
    await expect.poll(async () => (await laid.images()).map((image) => image.name)).toEqual(['休暇申請書.png']);

    await expect(strip(page)).toHaveAccessibleName(say('documents.strip'));
    await expect(strip(page).getByTestId('document-count')).toHaveText(say('documents.count', { count: 1 }));
    await expect(page.getByTestId('ribbon-documents')).toHaveAccessibleName(new RegExp(say('ribbon.documents')));
    await thumbsOf(page, 'KYU-E001').click();
    const window = page.getByTestId('reading-window');
    await expect(window).toHaveAccessibleName(/休暇申請書\.png/);
    await expect(window.getByTestId('reading-close')).toHaveAccessibleName(say('documents.reading.close'));
    await expect(window.getByTestId('reading-fit')).toHaveAccessibleName(say('documents.reading.fit'));
    await thumbsOf(page, 'KYU-E001').click({ button: 'right' });
    await expect(page.getByTestId('menu-image')).toHaveAccessibleName(say('documents.link.menu', { name: '休暇申請書.png' }));
    // No key of a text shown bare: a key reads « documents.reading.close ».
    const shown = `${await strip(page).innerText()} ${await window.innerText()} ${await page.getByTestId('menu-image').innerText()}`;
    expect(shown).not.toMatch(/\b[a-z_]+\.[a-z_]+\.[a-z_.]+\b(?<!\.png)/);
    await shot(page, testInfo, `A-P6-bandeau-${language}`);
  });
}

test('P6: the PDF of a Japanese project takes its pages of documents, the Japanese name of the image written with its own face', async ({ page, api }) => {
  const laid = await layOut(api, 'KYU', '休暇申請', ['申請を入力', '申請を承認'], 'ja');
  await speak(api, 'ja');
  await openMap(page, laid.mapId, 'KYU-E001');
  await join(page, laid.mapId, png('休暇申請書.png', 900, 600, 5), { stepId: laid.steps[0] ?? '' });
  await page.reload();
  await expect(thumbsOf(page, 'KYU-E001')).toHaveCount(1);
  await page.getByTestId('header-file').click();
  await (await fileEntry(page, 'file.project-pdf')).click();
  const dialog = page.getByTestId('project-pdf');
  await expect(dialog.getByText(textIn('ja', 'project_pdf.with_documents'))).toBeVisible();
  await dialog.getByTestId('project-pdf-documents').check();
  const download = page.waitForEvent('download');
  await dialog.getByTestId('project-pdf-confirm').click();
  const pdf = readFileSync(await (await download).path()).toString('latin1');
  await expect(page.getByTestId('project-pdf')).toHaveCount(0);
  expect(pdf.startsWith('%PDF-')).toBe(true);
  expect(pdfOutline(pdf).map((bookmark) => bookmark.title)).toContain(textIn('ja', 'project_pdf.documents'));
  // The page the bookmark of the documents opens holds the image; its Japanese texts are written with the reduced face of the language.
  const opened = pdfOutline(pdf).find((bookmark) => bookmark.title === textIn('ja', 'project_pdf.documents'))?.page ?? 0;
  expect(pdfPages(pdf)[opened - 1]?.images).toHaveLength(1);
  expect(pdf).not.toContain(textIn('ja', 'project_pdf.image_unreadable'));
});

test('P8: axe-core finds no violation on the strip at rest, its tray open, the reading window beside the sheet, and the field of the step', async ({ page, api }) => {
  const laid = await layOut(api, 'AXE', 'Accessibilité', ['Recevoir le dossier', 'Vérifier le dossier', 'Classer le dossier']);
  await openMap(page, laid.mapId, 'AXE-E001');
  for (const [rank, name] of ['un.png', 'deux.png', 'trois.png'].entries()) await join(page, laid.mapId, png(name, 1600, 900, rank + 2), { stepId: laid.steps[0] ?? '' });
  await join(page, laid.mapId, png('seul.png', 900, 1200, 8), { stepId: laid.steps[1] ?? '' });
  await page.reload();
  await expect(cellOf(page, 0).getByTestId('document-pile')).toBeVisible();
  await expect.poll(async () => (await laid.images()).every((image) => image.has_thumbnail === true), { timeout: 20_000 }).toBe(true);
  await cellOf(page, 1).hover();
  await expect(cellOf(page, 1).getByTestId('document-add')).toBeVisible();
  await expectAccessible(page, 'the strip at rest');
  await cellOf(page, 0).getByTestId('document-pile').click();
  await expect(page.getByTestId('document-tray')).toBeVisible();
  await expectAccessible(page, 'the tray of a column');
  await page.keyboard.press('Escape');
  await thumbsOf(page, 'AXE-E002').click();
  await stepOf(page, 'AXE-E002').click();
  await page.keyboard.press('Enter');
  await expect(page.locator('.side-dock').getByTestId('sheet-body')).toBeVisible();
  await expect(page.getByTestId('reading-window')).toBeVisible();
  await expectAccessible(page, 'the reading window beside the sheet');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.getByTestId('map-canvas').click({ position: { x: 700, y: 330 } });
  await page.keyboard.press('Alt+i');
  await expect(page.getByTestId('link-step')).toBeVisible();
  await expectAccessible(page, 'the field that names the step');
});

/** The JPEG pictures a PDF holds, each as its bytes. */
function jpegsOf(pdf: string): Buffer[] {
  const found: Buffer[] = [];
  for (const match of pdf.matchAll(/\/Filter \/DCTDecode[^]*?stream\r?\n/g)) {
    const start = match.index + match[0].length;
    const end = pdf.indexOf('endstream', start);
    if (end > start) found.push(Buffer.from(pdf.slice(start, end), 'latin1'));
  }
  return found;
}

/** How many points of a picture, read on a grid of four pixels, are the red of the scene `halves`. */
async function redPoints(page: Page, bytes: Buffer, mimeType: string): Promise<number> {
  return page.evaluate(async ([base64, type]) => {
    const raw = Uint8Array.from(atob(base64), (sign) => sign.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([raw], { type }));
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d');
    if (context === null) throw new Error('No 2d context.');
    context.drawImage(bitmap, 0, 0);
    const data = context.getImageData(0, 0, bitmap.width, bitmap.height).data;
    let count = 0;
    for (let y = 0; y < bitmap.height; y += 4) {
      for (let x = 0; x < bitmap.width; x += 4) {
        const at = (y * bitmap.width + x) * 4;
        if ((data[at] ?? 0) > 170 && (data[at + 1] ?? 255) < 70 && (data[at + 2] ?? 255) < 70) count += 1;
      }
    }
    return count;
  }, [bytes.toString('base64'), mimeType] as const);
}

/** One task with an image of two plain colours under it: its red is nowhere else on the screen. A WebP is one the PDF of the project cannot take as it is. */
async function redScene(page: Page, api: Api, kind: 'jpeg' | 'webp' = 'jpeg'): Promise<Laid> {
  const laid = await layOut(api, 'ROU', 'Rouge', ['Recevoir le dossier', 'Classer le dossier']);
  await openMap(page, laid.mapId, 'ROU-E001');
  await join(page, laid.mapId, await drawn(page, kind === 'jpeg' ? 'deux-couleurs.jpg' : 'deux-couleurs.webp', `image/${kind}`, 1600, 1200, 'halves'), { stepId: laid.steps[0] ?? '' });
  await page.reload();
  await expect(thumbsOf(page, 'ROU-E001')).toHaveCount(1);
  await expect.poll(async () => (await laid.images()).every((image) => image.has_thumbnail === true), { timeout: 20_000 }).toBe(true);
  await expect.poll(() => thumbsOf(page, 'ROU-E001').locator('img').evaluate((image) => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  return laid;
}

test('the PNG and the PDF of the map, taken with the strip on the screen, hold no pixel of it: the red of its thumbnail is on the screen and in neither file', async ({ page, api }) => {
  await redScene(page, api);
  // The control: the screen itself shows the red of the thumbnail.
  expect(await redPoints(page, await page.screenshot(), 'image/png')).toBeGreaterThan(50);
  const picture = await exported(page, 'file.png');
  expect(await redPoints(page, picture, 'image/png')).toBe(0);
  const download = page.waitForEvent('download');
  await runFromFileMenu(page, 'file.pdf');
  const pdf = readFileSync(await (await download).path()).toString('latin1');
  await expect(page.getByText(text('export.done')).last()).toBeVisible();
  const sheet = pdfPages(pdf)[0];
  expect([pdfPages(pdf).length, sheet?.images.length]).toEqual([1, 1]);
  // The picture of the map in the PDF: decoded when it is a JPEG, and in every case as wide and as high as with the strip hidden.
  for (const jpeg of jpegsOf(pdf)) expect(await redPoints(page, jpeg, 'image/jpeg')).toBe(0);
  await page.getByTestId('ribbon-documents').click();
  await expect(strip(page)).toHaveCount(0);
  const again = page.waitForEvent('download');
  await runFromFileMenu(page, 'file.pdf');
  const without = pdfPages(readFileSync(await (await again).path()).toString('latin1'))[0];
  expect([sheet?.width, sheet?.height, sheet?.images[0]?.width, sheet?.images[0]?.height].map((size) => Math.round(size ?? 0)))
    .toEqual([without?.width, without?.height, without?.images[0]?.width, without?.images[0]?.height].map((size) => Math.round(size ?? 0)));
  expect([pdf.includes('deux-couleurs'), jpegsOf(pdf).length + (sheet?.images.length ?? 0) > 0]).toEqual([false, true]);
});

test('the image printed in the pages « Documents » of the PDF of the project is a true picture, written again by the engine from a WebP: its two colours, each at its place', async ({ page, api }) => {
  await redScene(page, api, 'webp');
  await page.getByTestId('header-file').click();
  await (await fileEntry(page, 'file.project-pdf')).click();
  const dialog = page.getByTestId('project-pdf');
  await dialog.getByTestId('project-pdf-documents').check();
  const download = page.waitForEvent('download');
  await dialog.getByTestId('project-pdf-confirm').click();
  const pdf = readFileSync(await (await download).path()).toString('latin1');
  await expect(page.getByTestId('project-pdf')).toHaveCount(0);
  const pictures = jpegsOf(pdf);
  const halves = [];
  for (const picture of pictures) halves.push(await showsHalves(page, picture, 'image/jpeg'));
  expect(halves.filter(Boolean)).toHaveLength(1);
});
