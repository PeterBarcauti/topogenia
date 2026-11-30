// rules.spec.ts
// Journey of the rules of the project against the real host (lot 4, contract A): a rule file loaded after its preview, the rule set in its panel; two numbers cited in the sheet of a step, the sheet validated, the pills read again; a file that deletes a cited rule says it in its preview; the rule set removed, the sheets keeping their numbers.

import { fileURLToPath } from 'node:url';
import type { Locator, Page } from '@playwright/test';
import type { Api } from './support/api.ts';
import { runFromFileMenu } from './support/file-menu.ts';
import { expect, openMap, openSheetOf, test } from './support/journey.ts';
import { stepIn } from './support/map-editing.ts';
import { BOUNDED, closePage } from './support/closing.ts';
import { text } from './support/texts.ts';

// Every gesture bounded: a fall says its step and what it waited for, never the end of the test.
test.use(BOUNDED);

/** Three rules, one by state (format regles-1.0): CONGE-001 approved, CONGE-002 proposed, CONGE-003 retired. */
const RULES = fileURLToPath(new URL('fixtures/regles-conges.json', import.meta.url));
/** The same file without CONGE-002. */
const WITHOUT_002 = fileURLToPath(new URL('fixtures/regles-conges-sans-002.json', import.meta.url));

interface RulesRead {
  readonly rule_set: { readonly count: number; readonly source_name: string | null } | null;
  readonly rules: readonly { readonly id: string; readonly steps: readonly unknown[] }[];
  readonly unknown: readonly { readonly id: string }[];
}

interface Laid {
  readonly projectId: string;
  readonly stepId: string;
}

/** A request of leave: received, entered by the employee, validated by the manager; the map opened. */
async function layOut(page: Page, api: Api): Promise<Laid> {
  const { id, mapId } = await api.project('CONGES', 'Demandes de congés');
  const employee = (await api.map(mapId)).lanes[0]?.id ?? '';
  const manager = await api.lane(mapId, 'Responsable', 'person');
  const received = await api.step(mapId, employee, 0, 'Demande reçue', 'start');
  const entered = await api.step(mapId, employee, 1, 'Saisir la demande');
  const validated = await api.step(mapId, manager, 2, 'Valider la demande');
  await api.flow(mapId, received, entered);
  await api.flow(mapId, entered, validated);
  await openMap(page, mapId, 'CONGES-E003');
  return { projectId: id, stepId: stepIn(await api.map(mapId), 'CONGES-E002').id };
}

const rulesOf = (api: Api, projectId: string): Promise<RulesRead> => api.get<RulesRead>(`/api/projects/${projectId}/rules`);

const ruleIdsOf = async (api: Api, stepId: string): Promise<readonly string[]> =>
  (await api.get<{ content: { rule_ids: string[] } }>(`/api/steps/${stepId}/sheet`)).content.rule_ids;

/** « Charger un fichier de règles… » from the File menu, the file chosen: the dialog and its preview. */
async function choose(page: Page, file: string): Promise<Locator> {
  await runFromFileMenu(page, 'file.rules');
  const dialog = page.getByTestId('rules-load-dialog');
  await expect(dialog).toHaveAccessibleName(text('rules.load_title'));
  await dialog.getByTestId('rules-load-file').setInputFiles(file);
  await expect(dialog.getByTestId('rules-preview')).toBeVisible();
  return dialog;
}

async function loadRules(page: Page, api: Api, laid: Laid): Promise<void> {
  const dialog = await choose(page, RULES);
  const preview = dialog.getByTestId('rules-preview');
  await expect(preview.getByRole('status')).toHaveText(text('rules.preview_counts', { count: 3, current: 0 }));
  await expect(preview.getByTestId('rules-preview-added')).toContainText(text('rules.added', { count: 3 }));
  await expect(preview.getByTestId('rules-preview-modified')).toHaveText(text('rules.modified', { count: 0 }));
  await expect(preview.getByTestId('rules-preview-removed')).toHaveText(text('rules.removed', { count: 0 }));
  await expect(preview).toContainText(text('rules.no_undo'));
  await dialog.getByTestId('rules-load-confirm').click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(async () => (await rulesOf(api, laid.projectId)).rule_set?.count ?? 0).toBe(3);
  expect((await rulesOf(api, laid.projectId)).rule_set?.source_name).toBe('regles-conges.json');
  // The panel opens on the rule set the host gives back.
  const panel = page.getByTestId('rules-panel');
  await expect(panel).toHaveAccessibleName(text('rules.title'));
  await expect(panel.getByTestId('rules-head')).toContainText(text('rules.file', { name: 'regles-conges.json' }));
  await expect(panel.getByTestId('rules-head')).toContainText(text('rules.count', { count: 3 }));
  for (const id of ['CONGE-001', 'CONGE-002', 'CONGE-003']) await expect(panel.getByTestId(`rules-row-${id}`)).toContainText(text('rules.used_by', { count: 0 }));
}

/** The name a pill gives itself: its number and the state of its rule, as the referential read says it. */
const pillName = (id: string, state: 'approved' | 'proposed' | 'unknown'): string => text('sheet.rule_pill', { id, state: text(`sheet.rule_state.${state}`) });

/** The panel of the rules, opened by the button « Règles » of the header when it is not shown. */
async function rulesPanel(page: Page): Promise<Locator> {
  const panel = page.getByTestId('rules-panel');
  if (await panel.count() === 0) await page.getByTestId('header-rules').click();
  await expect(panel).toBeVisible();
  return panel;
}

async function citeInSheet(page: Page, api: Api, laid: Laid): Promise<void> {
  await openSheetOf(page, 'CONGES-E002');
  const sheet = page.getByTestId('sheet-panel');
  const field = sheet.getByTestId('sheet-rules');
  // A number proposed by the referential, chosen; another one typed whole.
  await field.fill('CONGE-00');
  await sheet.getByTestId('sheet-rule-proposals').getByTestId('sheet-rule-proposal-CONGE-001').click();
  await field.fill('CONGE-002');
  await field.press('Enter');
  await expect(sheet.getByTestId('sheet-rule-CONGE-001')).toHaveAccessibleName(pillName('CONGE-001', 'approved'));
  await expect(sheet.getByTestId('sheet-rule-CONGE-002')).toHaveAccessibleName(pillName('CONGE-002', 'proposed'));
  await expect(sheet.getByTestId('sheet-saving')).toHaveText(text('sheet.saving.saved'));
  await sheet.getByTestId('sheet-validate').click();
  await expect(sheet.getByTestId('sheet-state')).toHaveText(text('map.sheet_states.validated'));
  await expect.poll(() => ruleIdsOf(api, laid.stepId)).toEqual(['CONGE-001', 'CONGE-002']);
  // Read again from the host after a reload: the same pills, in the order chosen.
  await sheet.getByTestId('sheet-close').click();
  await page.reload();
  await openSheetOf(page, 'CONGES-E002');
  const pills = sheet.locator('[data-testid^="sheet-rule-CONGE-"]');
  await expect(pills).toHaveCount(2);
  await expect(pills.nth(0)).toHaveAccessibleName(pillName('CONGE-001', 'approved'));
  await expect(pills.nth(1)).toHaveAccessibleName(pillName('CONGE-002', 'proposed'));
  await sheet.getByTestId('sheet-close').click();
  const panel = await rulesPanel(page);
  await expect(panel.getByTestId('rules-row-CONGE-001')).toContainText(text('rules.used_by', { count: 1 }));
  await expect(panel.getByTestId('rules-row-CONGE-003')).toContainText(text('rules.used_by', { count: 0 }));
}

/** The file without CONGE-002: the preview says a cited rule is deleted; loaded, CONGE-002 is cited without a rule. */
async function deleteCited(page: Page, api: Api, laid: Laid): Promise<void> {
  const dialog = await choose(page, WITHOUT_002);
  const preview = dialog.getByTestId('rules-preview');
  await expect(preview.getByRole('status')).toHaveText(text('rules.preview_counts', { count: 2, current: 3 }));
  await expect(preview.getByTestId('rules-preview-removed')).toContainText(text('rules.removed', { count: 1 }));
  const cited = preview.getByTestId('rules-preview-removed-cited');
  await expect(cited).toContainText(text('rules.removed_cited'));
  await expect(cited).toContainText('CONGE-002');
  await dialog.getByTestId('rules-load-confirm').click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(async () => (await rulesOf(api, laid.projectId)).unknown.map((rule) => rule.id)).toEqual(['CONGE-002']);
  const panel = page.getByTestId('rules-panel');
  await expect(panel.getByTestId('rules-unknown')).toContainText(text('rules.unknown_title'));
  await expect(panel.getByTestId('rules-unknown-CONGE-002').getByTestId(`rules-step-${laid.stepId}`)).toBeVisible();
  await expect(panel.getByTestId('rules-row-CONGE-002')).toHaveCount(0);
  await openSheetOf(page, 'CONGES-E002');
  await expect(page.getByTestId('sheet-panel').getByTestId('sheet-rule-CONGE-002')).toHaveAccessibleName(pillName('CONGE-002', 'unknown'));
  await page.getByTestId('sheet-panel').getByTestId('sheet-close').click();
}

/** « Retirer le référentiel » after its question: no rule set, the sheet keeps its two numbers. */
async function removeRules(page: Page, api: Api, laid: Laid): Promise<void> {
  const panel = await rulesPanel(page);
  await panel.getByTestId('rules-remove').click();
  const question = page.getByTestId('rules-remove-confirm');
  await expect(question).toHaveAccessibleName(text('rules.remove_title'));
  await expect(question).toContainText(text('rules.remove_text', { count: 2, cited: 1 }));
  await question.getByTestId('rules-remove-confirm-confirm').click();
  await expect(question).toHaveCount(0);
  await expect.poll(async () => (await rulesOf(api, laid.projectId)).rule_set).toBeNull();
  await expect(panel).toContainText(text('rules.none'));
  expect(await ruleIdsOf(api, laid.stepId)).toEqual(['CONGE-001', 'CONGE-002']);
}

test('a rule file loaded after its preview, two numbers cited in a sheet, a cited rule deleted by a new file, the rule set removed (lot 4)', async ({ page, api }) => {
  // Six gestures of the screen, each answered by the host, two reloads: twice the time of a journey (60 s), as a bound, not a pause.
  test.setTimeout(120_000);
  const laid = await test.step('a map of a request of leave, opened', () => layOut(page, api));
  await test.step('a rule file loaded from the File menu: its preview, then the rule set in its panel', () => loadRules(page, api, laid));
  await test.step('two numbers cited in the sheet of a step, the sheet validated, the pills read again', () => citeInSheet(page, api, laid));
  await test.step('a file that deletes a cited rule says it in its preview; loaded, the number is cited without a rule', () => deleteCited(page, api, laid));
  await test.step('the rule set removed after its question, the sheet keeping its numbers', () => removeRules(page, api, laid));
  await test.step('the page closes within 10 s, asking nothing, nothing left waiting', () => closePage(page));
});
