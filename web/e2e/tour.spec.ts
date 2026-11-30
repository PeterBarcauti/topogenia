// tour.spec.ts
// Journeys of the guided tour (3.5): automatic opening on Home when first_visit_done is false, stepping to Done without writing the flag yet, opening a first map which triggers the editor tour, closing it to persist first_visit_done, Skip on Home writing the flag at once, and replaying from Help without changing the profile.

import { readFileSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import type { components } from '../src/api/generated/schema.ts';
import type { Api } from './support/api.ts';
import { expect, test } from './support/journey.ts';

type Me = components['schemas']['ProfileView'];

const FR = JSON.parse(readFileSync(new URL('../src/shared/i18n/locales/fr.json', import.meta.url), 'utf-8')) as {
  app: { name: string };
};

async function resetFirstVisit(api: Api): Promise<void> {
  const me = await api.get<Me>('/api/me');
  await api.send('PATCH', '/api/me', { first_visit_done: false }, me.version);
}

async function advanceToEnd(dialog: Locator): Promise<void> {
  for (let guard = 0; guard < 12; guard++) {
    if (await dialog.getByTestId('tour-done').isVisible()) return;
    await dialog.getByTestId('tour-next').click();
  }
}

async function createFirstProjectFromHome(page: Page): Promise<void> {
  await page.getByTestId('home-new-project').click();
  await page.getByTestId('home-start-menu-blank').click();
  await expect(page.getByTestId('new-project')).toBeVisible();
  await expect(page.getByTestId('tour-dialog')).toHaveCount(0);
  await page.getByTestId('new-project-name-fr').fill('Inscription école de musique');
  await page.getByTestId('new-project-code').fill('MUSIQ');
  await page.getByTestId('new-project-create').click();
}

test('first_visit_runs_on_home_then_auto_opens_on_the_first_map_and_replays_from_help', async ({ page, api }) => {
  await resetFirstVisit(api);
  await page.goto('/');

  // Automatic opening on Home once its targets are drawn; the welcome step names the product from locales.
  const dialog = page.getByTestId('tour-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute('data-step', 'home_welcome');
  await expect(dialog).toContainText(FR.app.name);

  // Stepping to Done closes the Home tour while keeping first_visit_done false for the upcoming map tour.
  await advanceToEnd(dialog);
  await dialog.getByTestId('tour-done').click();
  await expect(dialog).toHaveCount(0);
  expect((await api.get<Me>('/api/me')).first_visit_done).toBe(false);

  // Creating and opening the first map in the same session automatically opens the editor tour.
  await createFirstProjectFromHome(page);
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute('data-step', 'map_canvas');

  // Finishing the map tour persists first_visit_done: true on the profile.
  await advanceToEnd(dialog);
  await dialog.getByTestId('tour-done').click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(async () => (await api.get<Me>('/api/me')).first_visit_done).toBe(true);

  // Replaying from Help -> Visite guidée opens the tour again without resetting first_visit_done.
  await page.getByTestId('header-help').click();
  await page.getByTestId('help-menu-tour').click();
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute('data-step', 'map_canvas');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  expect((await api.get<Me>('/api/me')).first_visit_done).toBe(true);
});

test('skipping_on_home_marks_first_visit_done_immediately_and_leaves_the_map_unobstructed', async ({ page, api }) => {
  await resetFirstVisit(api);
  await page.goto('/');

  const dialog = page.getByTestId('tour-dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByTestId('tour-skip').click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(async () => (await api.get<Me>('/api/me')).first_visit_done).toBe(true);

  await createFirstProjectFromHome(page);
  await expect(page.getByTestId('map-screen')).toBeVisible();
  await expect(dialog).toHaveCount(0);
});
