// scenes-rules.ts
// The captures of the 3.5 on the business rules of the sample: a rule set loaded from the panel « Règles », rules cited by two sheets, one of them shown with a number absent from the rule set (66), the panel with a rule unfolded (64), the preview of a second file that adds, changes and removes rules (65).

import type { Page } from '@playwright/test';
import { expect, stepOf } from '../../e2e/support/journey.ts';
import { capture, shot } from './shots.ts';
import { code, RULES, type RulesFile } from './texts.ts';

/** The rules of the file of the language: two rule sets, two rules cited, and a number no rule set holds (« Règle à définir »). */
const { notice: NOTICE, balance: BALANCE, unknown: UNKNOWN, first: FIRST, second: SECOND } = RULES;

/** The panel of the rules from the header, its dialog of loading, the file given to it and its preview; the load sent or given up. */
async function load(page: Page, file: RulesFile, send: boolean, then: () => Promise<void> = () => Promise.resolve()): Promise<void> {
  await page.getByTestId('rules-panel').getByTestId('rules-load').click();
  const dialog = page.getByTestId('rules-load-dialog');
  await expect(dialog.getByTestId('rules-load-choose')).toBeVisible();
  await dialog.getByTestId('rules-load-file').setInputFiles(file);
  await expect(dialog.getByTestId('rules-preview')).toBeVisible();
  await then();
  await dialog.getByTestId(send ? 'rules-load-confirm' : 'rules-load-cancel').click();
  await expect(dialog).toHaveCount(0);
}

/** The sheet of a step opened, its section « Règles appliquées » unfolded, the numbers typed one after the other, the sheet saved. */
async function cite(page: Page, step: string, numbers: readonly string[]): Promise<void> {
  await stepOf(page, step).click();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('sheet-state')).toBeVisible();
  await page.getByTestId('sheet-fold-rules').click();
  for (const number of numbers) {
    await page.getByTestId('sheet-rules').fill(number);
    await page.getByTestId('sheet-rules').press('Enter');
  }
  await expect(page.getByTestId('sheet-saving')).toHaveClass(/sheet-saving--saved/, { timeout: 15_000 });
}

/** The rules of the sample: loaded, cited, consulted, a second file previewed (captures 66, 64 and 65, lot 4). */
export async function rules(page: Page): Promise<void> {
  await capture(page, '66-regles-fiche', async () => {
    await page.getByTestId('header-rules').click();
    await expect(page.getByTestId('rules-panel')).toBeVisible();
    await load(page, FIRST, true);
    await expect(page.getByTestId('rules-list')).toContainText(NOTICE.id);
    await cite(page, code(3), [NOTICE.id]);
    await page.keyboard.press('Escape');
    await cite(page, code(4), [BALANCE.id, UNKNOWN]);
    await page.getByTestId('sheet-section-rules').scrollIntoViewIfNeeded();
    await shot(page, '66-regles-fiche');
    await page.keyboard.press('Escape');
  });

  await capture(page, '64-regles-panneau', async () => {
    await page.getByTestId('header-rules').click();
    const panel = page.getByTestId('rules-panel');
    await expect(panel.getByTestId('rules-head')).toBeVisible();
    await panel.getByTestId(`rules-row-${BALANCE.id}`).click();
    await expect(panel.getByTestId(`rules-steps-${BALANCE.id}`)).toBeVisible();
    await shot(page, '64-regles-panneau');
  });

  await capture(page, '65-regles-charger', async () => {
    await load(page, SECOND, false, async () => {
      const modified = page.getByTestId('rules-preview-modified');
      await modified.locator('summary').click();
      await expect(modified).toHaveAttribute('open', '');
      await shot(page, '65-regles-charger');
    });
    await page.getByTestId('rules-panel').getByTestId('rules-close').click();
  });
}
