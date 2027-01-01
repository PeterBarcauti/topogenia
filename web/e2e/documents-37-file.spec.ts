// documents-37-file.spec.ts
// The images of the steps and the shared file of a project, with the true storage of Chromium (3.7, lot A, task A.11, journey P4; desktop mode only, ADR 129): the thumbnails the page makes after the file was written do not mark the project as changed, Ctrl+S has nothing to save; the file closed and opened again as on another desk brings every image back under its step, byte for byte, and opening it alone marks nothing as changed.

import { createHash } from 'node:crypto';
import type { Page } from '@playwright/test';
import { bytesAt, imagesOf, layOut } from './support/documents.ts';
import { fileEntry } from './support/file-menu.ts';
import { expect, openMap, stepOf, test } from './support/journey.ts';
import { MODE } from './support/run.ts';
import { drawn, join, png, strip, thumbsOf } from './support/pictures.ts';

/** The shared file is neither shown nor used in server mode, which shares a project by its base (ADR 129 point 1). */
const DESKTOP_ONLY = 'The shared file belongs to the desktop mode only (ADR 129 point 1).';

/** The pickers of the system replaced by handles of the private file system of the origin, as `shared-file.spec.ts` does. */
async function replacePickers(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const handleOf = async (name: string) => (await navigator.storage.getDirectory()).getFileHandle(name, { create: true });
    const named = () => (window as unknown as { __sharedPick?: string }).__sharedPick;
    Object.assign(window, {
      showOpenFilePicker: async () => [await handleOf(named() ?? 'shared')],
      showSaveFilePicker: async (options?: { suggestedName?: string }) => handleOf(named() ?? options?.suggestedName ?? 'shared'),
    });
  });
}

const status = (page: Page) => page.getByTestId('sharing-status');
const digest = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');

test('P4: the thumbnails made after the file was written mark nothing as changed; the file opened again elsewhere brings each image back under its step, and opening it marks nothing either', async ({ page, api }) => {
  test.skip(MODE !== 'desktop', DESKTOP_ONLY);
  test.setTimeout(120_000);
  await replacePickers(page);
  const laid = await layOut(api, 'PART', 'Partage', ['Recevoir le colis', 'Ranger le colis']);
  await openMap(page, laid.mapId, 'PART-E001');
  // The strip hidden: the images joined by the host wait without thumbnail until it is shown.
  await page.getByTestId('ribbon-documents').click();
  await expect(strip(page)).toHaveCount(0);
  const first = await join(page, laid.mapId, png('bon-de-livraison.png', 900, 1200, 2), { stepId: laid.steps[0] ?? '' });
  const second = await join(page, laid.mapId, png('etagere.png', 1200, 800, 6), { stepId: laid.steps[1] ?? '' });
  const contents = [digest((await bytesAt(page, `/api/attachments/${first}/content`)).bytes), digest((await bytesAt(page, `/api/attachments/${second}/content`)).bytes)];
  await page.reload();
  await expect(stepOf(page, 'PART-E001')).toBeVisible();

  let fileName = '';
  await test.step('saved as a shared file, the two images in it, no thumbnail made yet', async () => {
    await page.getByTestId('header-file').click();
    await (await fileEntry(page, 'file.sharing_save_as')).click();
    await expect(page.getByText(/Enregistré dans PART_Partage/)).toBeVisible();
    fileName = (await status(page).textContent())?.split(' · ')[0] ?? '';
    await expect(status(page)).not.toContainText('modifié');
    expect((await laid.images()).map((image) => image.has_thumbnail === true)).toEqual([false, false]);
  });

  await test.step('the strip shown: the page makes the two thumbnails, and the project is not said changed; Ctrl+S has nothing to save', async () => {
    const before = (await api.get<{ version: number }>(`/api/projects/${laid.projectId}`)).version;
    await page.keyboard.press('d');
    await expect(thumbsOf(page, 'PART-E001')).toHaveCount(1);
    await expect.poll(async () => (await laid.images()).every((image) => image.has_thumbnail === true), { timeout: 20_000 }).toBe(true);
    expect((await api.get<{ version: number }>(`/api/projects/${laid.projectId}`)).version).toBe(before);
    await expect(status(page)).not.toContainText('modifié');
    await page.keyboard.press('Control+s');
    await expect(page.getByText(`Rien à enregistrer : ${fileName} est à jour.`)).toBeVisible();
    await page.reload();
    await expect(stepOf(page, 'PART-E001')).toBeVisible();
    await expect(status(page)).toContainText(fileName);
    await expect(status(page)).not.toContainText('modifié');
    await expect(page.getByRole('dialog', { name: 'Le fichier a changé' })).toHaveCount(0);
  });

  await test.step('the project gone from this desk, its file opened from the home page: each image is back under its step, its bytes the same', async () => {
    await api.clearProjects();
    await page.goto('/');
    await page.evaluate((file) => { (window as unknown as { __sharedPick?: string }).__sharedPick = file; }, fileName);
    await page.getByTestId('home-open-shared').click();
    const dialog = page.getByRole('dialog', { name: 'Ouvrir un projet partagé' });
    await expect(dialog.getByTestId('package-preview')).toContainText('PART');
    await dialog.getByTestId('sharing-open-confirm').click();
    await expect(stepOf(page, 'PART-E001')).toBeVisible();
    await expect(status(page)).toContainText(fileName);
    const mapId = /\/maps\/([^/?#]+)/.exec(page.url())?.[1] ?? '';
    const map = await api.map(mapId);
    const codeOf = (stepId: string | null | undefined) => map.steps.find((step) => step.id === stepId)?.code ?? null;
    const images = imagesOf(map);
    expect(images.map((image) => [image.name, codeOf(image.step_id)]).sort()).toEqual([['bon-de-livraison.png', 'PART-E001'], ['etagere.png', 'PART-E002']]);
    const read = [];
    for (const image of [...images].sort((a, b) => (a.name < b.name ? -1 : 1))) read.push(digest((await bytesAt(page, `/api/attachments/${image.id}/content`)).bytes));
    expect(read).toEqual(contents);
    // The strip is shown here as it was left; its thumbnails are made again (the file holds none), and nothing is said changed.
    if (await strip(page).count() === 0) await page.keyboard.press('d');
    await expect(thumbsOf(page, 'PART-E001')).toHaveCount(1);
    await expect(thumbsOf(page, 'PART-E002')).toHaveCount(1);
    await expect.poll(async () => imagesOf(await api.map(mapId)).every((image) => image.has_thumbnail === true), { timeout: 20_000 }).toBe(true);
    await expect(status(page)).not.toContainText('modifié');
    await page.keyboard.press('Control+s');
    await expect(page.getByText(`Rien à enregistrer : ${fileName} est à jour.`)).toBeVisible();
  });
});

test('a detail written from a photo marks the shared file as changed, where reading the photo and its preview do not; Ctrl+S then writes it', async ({ page, api }) => {
  test.skip(MODE !== 'desktop', DESKTOP_ONLY);
  await replacePickers(page);
  const settings = await api.get<{ version: number }>('/api/admin/assistant');
  await api.send('PUT', '/api/admin/assistant', { connector: 'anthropic', model: null, secret: 'sk-ant-fictive-file-0000', allowed_classifications: ['internal'] }, settings.version);
  const laid = await layOut(api, 'PHF', 'Photo', ['Recevoir le colis', 'Ranger le colis']);
  await openMap(page, laid.mapId, 'PHF-E001');
  await page.getByTestId('header-file').click();
  await (await fileEntry(page, 'file.sharing_save_as')).click();
  await expect(page.getByText(/Enregistré dans PHF_Photo/)).toBeVisible();
  const fileName = (await status(page).textContent())?.split(' · ')[0] ?? '';
  await expect(status(page)).not.toContainText('modifié');

  await stepOf(page, 'PHF-E001').click();
  await page.getByTestId('ribbon-photo').click();
  const dialog = page.getByTestId('photo-detail');
  await dialog.getByTestId('capture-direct-file').setInputFiles(await drawn(page, 'tableau.jpg', 'image/jpeg', 2000, 1500, 'board'));
  await dialog.getByTestId('capture-direct-send').click();
  await expect(dialog.getByTestId('photo-detail-preview')).toBeVisible();
  // The photo was read and previewed: nothing of the project changed yet.
  await expect(status(page)).not.toContainText('modifié');
  await dialog.getByTestId('photo-detail-confirm').click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('Recevoir le colis').first()).toBeVisible();
  await expect(status(page)).toContainText('modifié');
  await page.keyboard.press('Control+s');
  await expect(page.getByText(`Enregistré dans ${fileName}.`)).toBeVisible();
  await expect(status(page)).not.toContainText('modifié');
});
