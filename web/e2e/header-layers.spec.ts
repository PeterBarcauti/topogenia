// header-layers.spec.ts
// The menus and dialogs of the head of the application over an open side panel (cross audit of the interactions, I-05): the menu « Account » seen and used over the panel of the rules in both modes, and nothing of the panel reached under the veil of its languages, nor, in desktop mode, under the veil of « Quit ». Playwright refuses a click on an element another one covers: each click, and each refusal, is the proof.

import { expect, openMap, test } from './support/journey.ts';
import { BOUNDED, closePage } from './support/closing.ts';
import { MODE } from './support/run.ts';

test.use(BOUNDED);

test('the menu Account and the question Quit stand over the panel of the rules (I-05)', async ({ page, api }) => {
  const { mapId } = await api.project('CONGES', 'Demandes de congés');
  const lane = (await api.map(mapId)).lanes[0]?.id ?? '';
  await api.step(mapId, lane, 0, 'Demande reçue', 'start');
  const panelButton = page.getByTestId('rules-panel').getByTestId('rules-load');
  await test.step('a map opened, the panel of the rules open at its right', async () => {
    await openMap(page, mapId, 'CONGES-E001');
    await page.getByTestId('header-rules').click();
    await expect(page.getByTestId('rules-panel')).toBeVisible();
  });
  await test.step('in both modes, the menu Account opens over the panel and its language item is clicked', async () => {
    await page.getByTestId('header-user').click();
    await expect(page.getByTestId('account-menu')).toBeVisible();
    await page.getByTestId('account-menu-language').click();
  });
  await test.step('under the veil of the languages, the button of the panel cannot be reached; Escape closes it', async () => {
    const languages = page.getByTestId('interface-language');
    await expect(languages).toBeVisible();
    await expect(panelButton.click({ trial: true, timeout: 1_000 })).rejects.toThrow();
    await page.keyboard.press('Escape');
    await expect(languages).toHaveCount(0);
  });
  // « Quitter » is a command of the desktop mode only (ADR 069 point 5, S-5.2-16).
  if (MODE === 'desktop') {
    await test.step('the menu Account opens over the panel again and its item Quit is clicked', async () => {
      await page.getByTestId('header-user').click();
      await expect(page.getByTestId('account-menu')).toBeVisible();
      await page.getByTestId('account-menu-quit').click();
    });
    await test.step('under the veil of Quit, the button of the panel cannot be reached; the question is answered', async () => {
      const question = page.getByTestId('quit-confirm');
      await expect(question).toBeVisible();
      await expect(panelButton.click({ trial: true, timeout: 1_000 })).rejects.toThrow();
      await question.getByTestId('quit-confirm-cancel').click();
      await expect(question).toHaveCount(0);
    });
  }
  await test.step('the page closes within 10 s, asking nothing, nothing left waiting', () => closePage(page));
});
