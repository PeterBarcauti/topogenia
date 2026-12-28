// outputs-samples-36.spec.ts
// The outputs of the Japanese sample project a reader of images looks at (lot 11, 11.3 ter), written only when asked: the image PNG, the image SVG, the PDF of the map, the poster, the workbook and the PDF of the whole project, as the File menu gives them under the Japanese interface.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Download, Page } from '@playwright/test';
import { BOUNDED } from './support/closing.ts';
import { fileEntry, runFromFileMenu } from './support/file-menu.ts';
import { expect, test } from './support/journey.ts';

test.use(BOUNDED);

const FOLDER = process.env.OUTPUT_SAMPLES_DIR ?? '';
const LANGUAGE = 'ja';
const MESSAGES = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'src', 'shared', 'i18n', 'locales', `${LANGUAGE}.json`), 'utf8')) as { export: Record<string, string> };

/** A text of the group of the exports, in the language of the interface. */
function said(key: string): string {
  const found = MESSAGES.export[key];
  if (found === undefined) throw new Error(`No text export.${key} in ${LANGUAGE}.json.`);
  return found;
}

/** The file received is written under a name, once the interface says the export is done. */
async function kept(page: Page, download: Promise<Download>, name: string): Promise<number> {
  const file = await download;
  await expect(page.getByText(said('done')).first()).toBeVisible({ timeout: 120_000 });
  const bytes = readFileSync(await file.path());
  writeFileSync(join(FOLDER, name), bytes);
  await expect(page.getByTestId('toasts').getByRole('status')).toHaveCount(0, { timeout: 30_000 });
  return bytes.length;
}

test('the outputs of the Japanese sample, as the File menu gives them', async ({ page, api }) => {
  test.skip(FOLDER === '', 'Written only when asked: OUTPUT_SAMPLES_DIR.');
  test.setTimeout(480_000);
  mkdirSync(FOLDER, { recursive: true });
  const sizes: Record<string, number> = {};

  await test.step('the interface in Japanese, its sample project created from the home page', async () => {
    const me = await api.get<{ version: number }>('/api/me');
    await api.send('PATCH', '/api/me', { language: LANGUAGE }, me.version);
    await page.goto('/');
    await page.getByTestId('home-sample').click();
    await page.getByTestId('home-sample-create').click();
    await expect(page.locator('.react-flow__node').first()).toBeVisible({ timeout: 60_000 });
  });

  await test.step('the image PNG, the PDF of the map and the workbook, each in one click', async () => {
    for (const [entry, name] of [['png', 'carte.png'], ['pdf', 'carte-a3.pdf'], ['xlsx', 'classeur.xlsx']] as const) {
      const download = page.waitForEvent('download');
      await runFromFileMenu(page, `file.${entry}`);
      sizes[name] = await kept(page, download, name);
    }
  });

  await test.step('the image SVG, through its dialog', async () => {
    await runFromFileMenu(page, 'file.svg');
    const dialog = page.getByRole('dialog', { name: said('svg_title') });
    const download = page.waitForEvent('download');
    await dialog.getByRole('button', { name: said('svg_button'), exact: true }).click();
    sizes['carte.svg'] = await kept(page, download, 'carte.svg');
  });

  await test.step('the poster on A3, through its dialog', async () => {
    await runFromFileMenu(page, 'file.wall');
    const dialog = page.getByRole('dialog', { name: said('wall_title') });
    await dialog.getByRole('radio', { name: said('wall_paper_a3') }).check();
    const download = page.waitForEvent('download');
    await dialog.getByRole('button', { name: said('wall_button') }).click();
    sizes['affiche-a3.pdf'] = await kept(page, download, 'affiche-a3.pdf');
  });

  await test.step('the PDF of the whole project, every box ticked', async () => {
    await page.getByTestId('header-file').click();
    await (await fileEntry(page, 'file.project-pdf')).click();
    const dialog = page.getByTestId('project-pdf');
    await expect(dialog).toBeVisible();
    for (const box of await dialog.getByRole('checkbox').all()) if (await box.isEnabled()) await box.check();
    const download = page.waitForEvent('download');
    await page.getByTestId('project-pdf-confirm').click();
    sizes['projet.pdf'] = await kept(page, download, 'projet.pdf');
  });

  writeFileSync(join(FOLDER, 'tailles.json'), `${JSON.stringify(sizes, null, 2)}\n`);
  expect(Object.values(sizes).every((size) => size > 1000)).toBe(true);
});
