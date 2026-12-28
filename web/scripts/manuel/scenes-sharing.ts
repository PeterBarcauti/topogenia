// scenes-sharing.ts
// The captures of the 3.5 on the project in a shared file (ADR 129), in Chromium, the pickers of the system replaced as in the journey of the shared file: the button of the home page, the group of the File menu of a project linked, its bar, the conflict, the preview of a reload, the opening of a shared project (58 to 63).

import type { Page } from '@playwright/test';
import type { Api } from '../../e2e/support/api.ts';
import { fileEntry } from '../../e2e/support/file-menu.ts';
import { expect, openMap, stepOf } from '../../e2e/support/journey.ts';
import { projectOf } from './scenes-milestones.ts';
import { shortName } from '../../src/shared/download.ts';
import { capture, shot } from './shots.ts';
import { code, fileOfStatus, label, PRODUCT, SAMPLE, TEXTS } from './texts.ts';

/**
 * The pickers of the system cannot be driven: before any script of the page, both are replaced by functions that give
 * a handle of the private file system of the origin, the same interface as the handle of a file chosen; the file given
 * is the one named in `window.__sharedPick`, else the name suggested. In this script only, never in the code shipped.
 */
async function replacePickers(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const handleOf = async (name: string) => (await navigator.storage.getDirectory()).getFileHandle(name, { create: true });
    const picked = () => (window as unknown as { __sharedPick?: string }).__sharedPick;
    Object.assign(window, {
      showOpenFilePicker: async () => [await handleOf(picked() ?? 'shared')],
      showSaveFilePicker: async (options?: { suggestedName?: string }) => handleOf(picked() ?? options?.suggestedName ?? 'shared'),
    });
  });
}

/** Names the file the next picker gives. */
async function pick(page: Page, name: string): Promise<void> {
  await page.evaluate((file) => {
    (window as unknown as { __sharedPick?: string }).__sharedPick = file;
  }, name);
}

/** The export of a project as the shared file writes it (without the people, with the milestones), into a file of the private file system. */
async function writeExportInto(page: Page, projectId: string, name: string): Promise<void> {
  await page.evaluate(async ({ id, file }) => {
    const reply = await fetch(`/api/projects/${id}/export`, {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ without_people: true, with_milestones: true }),
    });
    if (!reply.ok) throw new Error(`export: ${String(reply.status)}`);
    const handle = await (await navigator.storage.getDirectory()).getFileHandle(file, { create: true });
    const writer = await handle.createWritable();
    await writer.write(await reply.blob());
    await writer.close();
  }, { id: projectId, file: name });
}

/** The bytes of one file of the private file system written over another, as a colleague saving the shared file would. */
async function copyFile(page: Page, from: string, to: string): Promise<void> {
  await page.evaluate(async ({ source, target }) => {
    const root = await navigator.storage.getDirectory();
    const bytes = await (await (await root.getFileHandle(source)).getFile()).arrayBuffer();
    const writer = await (await root.getFileHandle(target)).createWritable();
    await writer.write(bytes);
    await writer.close();
  }, { source: from, target: to });
}

/** The label of a step of the sample changed on the host, as another tab would; the label it had before. */
async function relabel(api: Api, mapId: string, stepCode: string, text: string): Promise<string> {
  const step = (await api.map(mapId)).steps.find((candidate) => candidate.code === stepCode);
  if (step === undefined) throw new Error(`No step ${stepCode}.`);
  await api.send('PATCH', `/api/steps/${step.id}`, { label: text }, step.version);
  return step.label;
}

/** The sample saved in a shared file and changed: the button of the home page, the File menu, the bar, the conflict and the reload. */
async function linkedSample(page: Page, api: Api): Promise<void> {
  const status = page.getByTestId('sharing-status');
  let file = '';
  let sample = { id: '', root_map_id: '' };
  // The label of the first step of the sample before its change, put back as it was read.
  let original = '';
  await capture(page, '58-fichier-partage-menu', async () => {
    sample = await projectOf(api, SAMPLE);
    await openMap(page, sample.root_map_id, code(1));
    await page.getByTestId('header-file').click();
    await (await fileEntry(page, 'file.sharing_save_as')).click();
    await expect(status).toBeVisible();
    // The name the save gave, that of shortName, read on the model of sharing.status_saved in the language of the captures.
    file = fileOfStatus(label('sharing.status_saved'), (await page.getByTestId('sharing-status-saved').textContent()) ?? '');
    await page.getByTestId('header-file').click();
    await expect(await fileEntry(page, 'file.sharing_save')).toBeVisible();
    await shot(page, '58-fichier-partage-menu', undefined, true);
    await page.keyboard.press('Escape');
  });

  // A change after the saving: the bar says the name of the file, the time of its saving and « modifié ».
  await capture(page, '61-fichier-partage-bandeau', async () => {
    original = await relabel(api, sample.root_map_id, code(1), TEXTS.shared_label);
    await page.reload();
    await expect(page.getByTestId('sharing-status-modified')).toBeVisible();
    await shot(page, '61-fichier-partage-bandeau', page.getByTestId('app-header'));
  });

  // A colleague saves the file in between: Ctrl+S finds it changed, nothing is written; Annuler holds the focus.
  const conflict = page.getByTestId('sharing-conflict');
  await capture(page, '62-fichier-partage-conflit', async () => {
    const colleague = 'colleague.bin';
    await writeExportInto(page, sample.id, colleague);
    if (original === '') throw new Error(`The label of ${code(1)} was not read before its change.`);
    await relabel(api, sample.root_map_id, code(1), original);
    await copyFile(page, colleague, file);
    await page.reload();
    await expect(stepOf(page, code(1))).toBeVisible();
    // The link of the project is read again from the storage of the browser after the page: until the bar says « modifié », Ctrl+S has nothing to save (as the journey of the shared file waits).
    await expect(page.getByTestId('sharing-status-modified')).toBeVisible();
    await page.keyboard.press('Control+s');
    await expect(conflict).toBeVisible();
    await expect(conflict.getByTestId('sharing-conflict-cancel')).toBeFocused();
    await shot(page, '62-fichier-partage-conflit');
  });

  // The preview of « Recharger la version du fichier », given up: the sample stays as it is.
  await capture(page, '63-fichier-partage-recharger', async () => {
    await conflict.getByTestId('sharing-reload').click();
    const preview = page.getByTestId('sharing-reload-preview');
    await expect(preview.getByTestId('sharing-reload-effects')).toBeVisible();
    await shot(page, '63-fichier-partage-recharger');
    await preview.getByTestId('sharing-reload-preview-cancel').click();
    await expect(preview).toHaveCount(0);
  });
}

/**
 * The shared file of the 3.5 (captures 58 to 63): last, since it links the sample to a file and takes the small project
 * of purchases away to open it again from its file, its code then free on this computer.
 */
export async function sharedFile(page: Page, api: Api, purchase: string): Promise<void> {
  await replacePickers(page);
  await capture(page, '59-fichier-partage-accueil', async () => {
    await page.goto('/');
    const button = page.getByTestId('home-open-shared');
    await button.hover();
    await shot(page, '59-fichier-partage-accueil', undefined, true);
  });

  await linkedSample(page, api);

  await capture(page, '60-fichier-partage-ouvrir', async () => {
    const project = await projectOf(api, purchase);
    const name = `${shortName(purchase, TEXTS.purchase.name)}.${PRODUCT}`;
    await page.goto('/');
    await writeExportInto(page, project.id, name);
    const detail = await api.get<{ version: number }>(`/api/projects/${project.id}`);
    await api.send('DELETE', `/api/projects/${project.id}?confirmation=${purchase}`, undefined, detail.version);
    await api.send('DELETE', `/api/trash/${project.id}`);
    await page.reload();
    await pick(page, name);
    await page.getByTestId('home-open-shared').click();
    const dialog = page.getByTestId('sharing-open');
    await expect(dialog.getByTestId('package-preview')).toContainText(purchase);
    await expect(dialog).toContainText(name);
    await shot(page, '60-fichier-partage-ouvrir');
    await dialog.getByTestId('sharing-open-cancel').click();
    await expect(dialog).toHaveCount(0);
  });
}
