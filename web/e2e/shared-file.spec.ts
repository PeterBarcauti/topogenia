// shared-file.spec.ts
// Journeys of the project in a shared file (ADR 129) in Chromium, with the true storage of the browser and a true writing: the pickers of the system replaced by handles of the private file system of the origin (same interface), nothing hooked in the code shipped.

import type { Page } from '@playwright/test';
import type { Api } from './support/api.ts';
import { fileEntry } from './support/file-menu.ts';
import { expect, openMap, stepOf, test } from './support/journey.ts';
import { MODE } from './support/run.ts';

/** The shared file is neither shown nor used in server mode, which shares a project by its base (ADR 129 point 1). */
const DESKTOP_ONLY = 'The shared file belongs to the desktop mode only (ADR 129 point 1).';

/**
 * The pickers of the system cannot be driven: before any script of the page, both are replaced by functions that give a
 * handle of the private file system of the origin (`navigator.storage.getDirectory()`), the same interface as the handle
 * of a file chosen. The file given is the one the journey names in `window.__sharedPick`, else the name suggested.
 */
async function replacePickers(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const named = (window as unknown as { __sharedPick?: string }).__sharedPick;
    const handleOf = async (name: string) => (await navigator.storage.getDirectory()).getFileHandle(name, { create: true });
    Object.assign(window, {
      showOpenFilePicker: async () => [await handleOf((window as unknown as { __sharedPick?: string }).__sharedPick ?? named ?? 'shared')],
      showSaveFilePicker: async (options?: { suggestedName?: string }) => handleOf((window as unknown as { __sharedPick?: string }).__sharedPick ?? options?.suggestedName ?? 'shared'),
    });
  });
}

/** Names the file the next picker gives. */
async function pick(page: Page, name: string): Promise<void> {
  await page.evaluate((file) => {
    (window as unknown as { __sharedPick?: string }).__sharedPick = file;
  }, name);
}

/** The export of a project as the shared file writes it (without the people, with the milestones), written into a file of the private file system. */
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

/** The label of a step changed on the host, as a colleague or another tab would. */
async function relabel(api: Api, mapId: string, code: string, label: string): Promise<void> {
  const step = (await api.map(mapId)).steps.find((candidate) => candidate.code === code);
  await api.send('PATCH', `/api/steps/${step?.id ?? ''}`, { label }, step?.version);
}

const status = (page: Page) => page.getByTestId('sharing-status');

test('save as, change, Ctrl+S, nothing to save, a change written elsewhere, the conflict, reload, the root map', async ({ page, api }) => {
  test.skip(MODE !== 'desktop', DESKTOP_ONLY);
  await replacePickers(page);
  const { id: projectId, mapId } = await api.project('ESSAI', 'Essai');
  const lane = (await api.map(mapId)).lanes[0]?.id ?? '';
  await api.step(mapId, lane, 0, 'Recevoir la demande');
  await openMap(page, mapId, 'ESSAI-E001');

  // Save as: the file is written in the folder, the project is linked to it.
  await page.getByTestId('header-file').click();
  await (await fileEntry(page, 'file.sharing_save_as')).click();
  await expect(page.getByText(/Enregistré dans ESSAI_Essai/)).toBeVisible();
  await expect(status(page)).toContainText('ESSAI_Essai');
  const fileName = (await status(page).textContent())?.split(' · ')[0] ?? '';

  // A change, then Ctrl+S: written; Ctrl+S again: nothing to save.
  await relabel(api, mapId, 'ESSAI-E001', 'Recevoir la demande de congé');
  await page.reload();
  await expect(status(page)).toContainText('modifié');
  await page.keyboard.press('Control+s');
  await expect(page.getByText(`Enregistré dans ${fileName}.`)).toBeVisible();
  await expect(status(page)).not.toContainText('modifié');
  await page.keyboard.press('Control+s');
  await expect(page.getByText(`Rien à enregistrer : ${fileName} est à jour.`)).toBeVisible();

  // A colleague saves a version of the project (change A) while this one goes on (change B): the file changed elsewhere.
  await relabel(api, mapId, 'ESSAI-E001', 'Version du collègue');
  const colleague = 'colleague.bin';
  await writeExportInto(page, projectId, colleague);
  await relabel(api, mapId, 'ESSAI-E001', 'Ma version');
  await page.evaluate(async ({ from, to }) => {
    const root = await navigator.storage.getDirectory();
    const bytes = await (await (await root.getFileHandle(from)).getFile()).arrayBuffer();
    const writer = await (await root.getFileHandle(to)).createWritable();
    await writer.write(bytes);
    await writer.close();
  }, { from: colleague, to: fileName });
  await page.reload();
  await expect(status(page)).toContainText('modifié');

  // Ctrl+S: the conflict, nothing written; Cancel is focused first.
  await page.keyboard.press('Control+s');
  const conflict = page.getByRole('dialog', { name: 'Le fichier a changé' });
  await expect(conflict).toBeVisible();
  await expect(conflict.getByTestId('sharing-conflict-cancel')).toBeFocused();
  // Reload the version of the file: its preview, then the root map of the new project with the colleague's label.
  await conflict.getByTestId('sharing-reload').click();
  const preview = page.getByTestId('sharing-reload-preview');
  await expect(preview).toContainText('corbeille');
  await preview.getByTestId('sharing-reload-confirm').click();
  await expect(page.getByText(`Projet rechargé depuis ${fileName}.`)).toBeVisible();
  const [project] = await api.get<{ id: string; root_map_id: string }[]>('/api/projects');
  await expect(page).toHaveURL(new RegExp(`/maps/${project?.root_map_id ?? 'none'}$`));
  await expect(stepOf(page, 'ESSAI-E001').getByTestId('step-label')).toHaveText('Version du collègue');
  // My version is in the trash, restorable; the project stays linked to its file.
  const trash = await api.get<{ projects: { id: string }[] }>('/api/trash');
  expect(trash.projects.map((one) => one.id)).toEqual([projectId]);
  await expect(status(page)).toContainText(fileName);
  await expect(status(page)).not.toContainText('modifié');
});

test('open a shared project on a fresh origin and find it linked after a reload of the page', async ({ page, api }) => {
  test.skip(MODE !== 'desktop', DESKTOP_ONLY);
  await replacePickers(page);
  // The file of a colleague: a project exported, then erased here, so that its code is free on this computer.
  const { id: projectId, mapId } = await api.project('LEAVE', 'Leave');
  const lane = (await api.map(mapId)).lanes[0]?.id ?? '';
  await api.step(mapId, lane, 0, 'Ask for a leave');
  await page.goto('/');
  await writeExportInto(page, projectId, 'LEAVE_Leave.bin');
  const detail = await api.get<{ version: number }>(`/api/projects/${projectId}`);
  await api.send('DELETE', `/api/projects/${projectId}?confirmation=LEAVE`, undefined, detail.version);
  await api.send('DELETE', `/api/trash/${projectId}`);

  // From the home page: the picker, the preview, Open; the project is imported under its code and linked.
  await page.reload();
  await pick(page, 'LEAVE_Leave.bin');
  await page.getByTestId('home-open-shared').click();
  const dialog = page.getByRole('dialog', { name: 'Ouvrir un projet partagé' });
  await expect(dialog.getByTestId('package-preview')).toContainText('LEAVE');
  await dialog.getByTestId('sharing-open-confirm').click();
  await expect(stepOf(page, 'LEAVE-E001')).toBeVisible();
  await expect(status(page)).toContainText('LEAVE_Leave.bin');

  // A reload of the page: the link is read again from the storage of the browser; nothing to save.
  await page.reload();
  await expect(status(page)).toContainText('LEAVE_Leave.bin');
  await page.keyboard.press('Control+s');
  await expect(page.getByText('Rien à enregistrer : LEAVE_Leave.bin est à jour.')).toBeVisible();
});
