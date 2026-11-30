// scenes-rules.ts
// The captures of the 3.5 on the business rules of the sample: a rule set loaded from the panel « Règles », rules cited by two sheets, one of them shown with a number absent from the rule set (66), the panel with a rule unfolded (64), the preview of a second file that adds, changes and removes rules (65).

import type { Page } from '@playwright/test';
import { expect, stepOf } from '../../e2e/support/journey.ts';
import { capture, shot } from './shots.ts';
import { code, FRENCH, LANGUAGE } from './texts.ts';

type RuleLine = { id: string; status: 'proposed' | 'approved' | 'retired'; title: string; text: string; version?: number; approvedOn?: string };

/** A file of rules of the format `regles-1.0` (samples/regles-achats.json), in the language of the captures. */
function rulesFile(name: string, rules: readonly RuleLine[]): { name: string; mimeType: string; buffer: Buffer } {
  const body = { formatVersion: '1.0', defaultLanguage: LANGUAGE, generatedAt: '2026-11-24T08:00:00Z', rules };
  return { name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(body, null, 2), 'utf-8') };
}

const NOTICE: RuleLine = FRENCH
  ? { id: 'CONGE-001', status: 'approved', title: 'Prévenance de quinze jours', text: 'Une demande de congés est saisie quinze jours au moins avant son premier jour.', version: 1, approvedOn: '2026-10-01' }
  : { id: 'CONGE-001', status: 'approved', title: 'Fifteen days of notice', text: 'A leave request is entered at least fifteen days before its first day.', version: 1, approvedOn: '2026-10-01' };
const BALANCE: RuleLine = FRENCH
  ? { id: 'CONGE-002', status: 'approved', title: 'Solde lu avant l’avis', text: 'Le manager lit le solde de congés du salarié avant de donner son avis.', version: 1, approvedOn: '2026-10-01' }
  : { id: 'CONGE-002', status: 'approved', title: 'Balance read before the opinion', text: 'The manager reads the leave balance of the employee before giving an opinion.', version: 1, approvedOn: '2026-10-01' };
const SUMMER: RuleLine = FRENCH
  ? { id: 'CONGE-003', status: 'proposed', title: 'Congés d’été posés avant le 31 mars', text: 'Les congés d’été sont demandés avant le 31 mars de l’année.' }
  : { id: 'CONGE-003', status: 'proposed', title: 'Summer leave asked before 31 March', text: 'Summer leave is requested before 31 March of the year.' };
/** The second file: CONGE-002 rewritten, CONGE-003 removed, CONGE-004 added. */
const BALANCE_2: RuleLine = FRENCH
  ? { ...BALANCE, text: 'Le manager lit le solde de congés du salarié, et celui de l’équipe, avant de donner son avis.', version: 2, approvedOn: '2026-11-20' }
  : { ...BALANCE, text: 'The manager reads the leave balance of the employee, and that of the team, before giving an opinion.', version: 2, approvedOn: '2026-11-20' };
const CARRY: RuleLine = FRENCH
  ? { id: 'CONGE-004', status: 'proposed', title: 'Report des congés non pris', text: 'Cinq jours non pris au 31 mai se reportent sur l’année suivante.' }
  : { id: 'CONGE-004', status: 'proposed', title: 'Carry-over of leave not taken', text: 'Five days not taken by 31 May carry over to the next year.' };
/** A number the sheets cite and the rule set does not hold: « Règle à définir ». */
const UNKNOWN = 'CONGE-009';

const FIRST = rulesFile(FRENCH ? 'regles-conges.json' : 'leave-rules.json', [NOTICE, BALANCE, SUMMER]);
const SECOND = rulesFile(FRENCH ? 'regles-conges-v2.json' : 'leave-rules-v2.json', [NOTICE, BALANCE_2, CARRY]);

/** The panel of the rules from the header, its dialog of loading, the file given to it and its preview; the load sent or given up. */
async function load(page: Page, file: typeof FIRST, send: boolean, then: () => Promise<void> = () => Promise.resolve()): Promise<void> {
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
