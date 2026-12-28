// milestones.spec.ts
// Journey of the milestones against the real host (lot 6, ADR 130, contract D): one set in the dialog « Jalons… » and listed; the map changed; the milestone compared with the current state, its differences listed and both sides drawn; renamed, then deleted; the export of the package offers « Avec les jalons » and is downloaded.

import type { Locator, Page } from '@playwright/test';
import { sizeOf } from '../src/features/assistant/panel/attachments.ts';
import type { MilestonesView, MilestoneView } from '../src/features/milestones/api/milestonesApi.ts';
import { DIFF_CLASS } from '../src/features/milestones/model/differences.ts';
import type { Api } from './support/api.ts';
import { fileEntry, runFromFileMenu } from './support/file-menu.ts';
import { expect, openMap, stepOf, test } from './support/journey.ts';
import { stepIn, toasts } from './support/map-editing.ts';
import { BOUNDED, closePage } from './support/closing.ts';
import { text } from './support/texts.ts';

// Every gesture bounded: a fall says its step and what it waited for, never the end of the test.
test.use(BOUNDED);

const FIRST = 'Avant l’atelier';
const RENAMED = 'Avant l’atelier de mars';
const SECOND = 'Après l’atelier';

interface Laid {
  readonly projectId: string;
  readonly mapId: string;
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
  return { projectId: id, mapId };
}

const milestonesOf = (api: Api, projectId: string): Promise<MilestonesView> => api.get<MilestonesView>(`/api/projects/${projectId}/milestones`);

/** The only milestone of the project named so, read on the host. */
async function milestoneNamed(api: Api, projectId: string, name: string): Promise<MilestoneView> {
  const found = (await milestonesOf(api, projectId)).milestones.filter((milestone) => milestone.name === name);
  if (found.length !== 1 || found[0] === undefined) throw new Error(`Not one milestone named ${name}.`);
  return found[0];
}

/**
 * A size as the dialog writes it (« 3 Ko »), from the bytes the host gives the facilitator of the journey; the host gives
 * none to a reader or a contributor (contract D section 8, R6), which the journey never is.
 */
function sizeText(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) throw new Error('The host gave no weight to the facilitator.');
  const shown = sizeOf(bytes, 'fr');
  return text(`milestones.${shown.unit}`, { size: shown.size });
}

async function openMilestones(page: Page): Promise<void> {
  await runFromFileMenu(page, 'file.milestones');
  await expect(page.getByTestId('milestones')).toHaveAccessibleName(text('milestones.title', { code: 'CONGES' }));
}

/** Sets a milestone by the form of the dialog: the host gives the new list, which the dialog shows. */
async function setByForm(page: Page, name: string, note: string): Promise<void> {
  await page.getByTestId('milestone-set-form-name').fill(name);
  await page.getByTestId('milestone-set-form-note').fill(note);
  await page.getByTestId('milestone-set-form-send').click();
}

async function setMilestone(page: Page, api: Api, laid: Laid): Promise<string> {
  await openMilestones(page);
  await expect(page.getByTestId('milestones-none')).toHaveText(text('milestones.none'));
  await setByForm(page, FIRST, 'État avant l’atelier.');
  await expect.poll(async () => (await milestonesOf(api, laid.projectId)).count).toBe(1);
  const milestone = await milestoneNamed(api, laid.projectId, FIRST);
  const line = page.getByTestId(`milestone-${milestone.id}`);
  await expect(line).toContainText(FIRST);
  await expect(page.getByTestId(`milestone-note-${milestone.id}`)).toHaveText('État avant l’atelier.');
  await expect(page.getByTestId('milestones-none')).toHaveCount(0);
  const list = await milestonesOf(api, laid.projectId);
  await expect(page.getByTestId('milestones-usage')).toHaveText(text('milestones.usage', {
    count: list.count, max: list.max, size: sizeText(list.content_bytes), max_size: sizeText(list.content_bytes_max),
  }));
  await page.getByTestId('milestones-close').click();
  await expect(page.getByTestId('milestones')).toHaveCount(0);
  return milestone.id;
}

/** After the milestone: the step E002 renamed and a step E004 added, then the map read again. */
async function changeMap(page: Page, api: Api, laid: Laid): Promise<void> {
  const map = await api.map(laid.mapId);
  const entered = stepIn(map, 'CONGES-E002');
  await api.send('PATCH', `/api/steps/${entered.id}`, { label: 'Saisir la demande de congé' }, entered.version);
  await api.step(laid.mapId, stepIn(map, 'CONGES-E003').lane_id, 3, 'Archiver la demande');
  await page.reload();
  await expect(stepOf(page, 'CONGES-E004')).toBeVisible();
  await expect(stepOf(page, 'CONGES-E002').getByTestId('step-label')).toHaveText('Saisir la demande de congé');
}

/** The group of the steps in the list of the differences, unfolded when it is not the first one. */
async function stepGroup(page: Page): Promise<Locator> {
  const group = page.getByTestId('comparison-group-step');
  await expect(group).toBeVisible();
  if ((await group.getAttribute('open')) === null) await group.locator('summary').click();
  return group;
}

async function compare(page: Page, milestoneId: string): Promise<void> {
  await openMilestones(page);
  await page.getByTestId(`milestone-compare-${milestoneId}`).click();
  const view = page.getByTestId('comparison');
  await expect(view).toHaveAccessibleName(text('comparison.title'));
  await expect(page.getByTestId('milestones')).toHaveCount(0);
  await expect(view.getByTestId('comparison-read-only')).toHaveText(text('comparison.read_only'));
  const milestoneTitle = text('comparison.side_title', { side: text('comparison.before'), name: text('comparison.side_milestone', { name: FIRST, date: '' }) });
  await expect(view.getByTestId('comparison-before-title')).toContainText(milestoneTitle.trimEnd());
  await expect(view.getByTestId('comparison-after-title')).toHaveText(text('comparison.side_title', { side: text('comparison.after'), name: text('comparison.current') }));
  // Both sides drawn from the host: the old label on the left, the new one and the step added on the right, each marked.
  const before = view.getByTestId('comparison-before-canvas');
  const after = view.getByTestId('comparison-after-canvas');
  await expect(before.getByTestId('step-CONGES-E002').getByTestId('step-label')).toHaveText('Saisir la demande');
  await expect(after.getByTestId('step-CONGES-E002').getByTestId('step-label')).toHaveText('Saisir la demande de congé');
  await expect(before.getByTestId('step-CONGES-E004')).toHaveCount(0);
  await expect(after.locator(`.react-flow__node.${DIFF_CLASS.added}`).getByTestId('step-CONGES-E004')).toBeVisible();
  await expect(before.locator(`.react-flow__node.${DIFF_CLASS.changed}`).getByTestId('step-CONGES-E002')).toBeVisible();
  // The differences listed in the panel, each line named by its code and its nature.
  const group = await stepGroup(page);
  await expect(view.getByTestId('comparison-counts-step')).toContainText(`1 ${text('comparison.nature.added')}`);
  await expect(view.getByTestId('comparison-counts-step')).toContainText(`1 ${text('comparison.nature.changed')}`);
  const show = (code: string, nature: 'added' | 'changed') => group.getByRole('button', { name: text('comparison.show', { code, nature: text(`comparison.nature.${nature}`) }), exact: true });
  await expect(show('CONGES-E004', 'added')).toBeVisible();
  await expect(show('CONGES-E002', 'changed')).toBeVisible();
  // A line frames its step on its side and gives it the focus: the step added is brought into the view of the side after.
  await show('CONGES-E004', 'added').click();
  await expect(after.locator('.react-flow__node:focus').getByTestId('step-CONGES-E004')).toBeInViewport({ ratio: 0.9 });
  await headUnderComparison(page);
  await view.getByTestId('comparison-close').click();
  await expect(view).toHaveCount(0);
}

/**
 * The view covers the whole window, the head of the application included, which is inert: nothing of the head (its File
 * menu offers writes) can be reached under a view that says « Read only ». Playwright refuses a click on a covered element.
 */
async function headUnderComparison(page: Page): Promise<void> {
  const view = page.getByTestId('comparison');
  expect((await view.boundingBox())?.y).toBe(0);
  await expect(page.getByTestId('app-header')).toHaveAttribute('inert', '');
  await expect(page.getByTestId('header-file').click({ trial: true, timeout: 1_000 })).rejects.toThrow();
  await expect(page.getByTestId('header-help').click({ trial: true, timeout: 1_000 })).rejects.toThrow();
}

/** Escape closes the comparison from the list « Before », which keeps the keyboard from the layers; the focus goes back to the File menu. */
async function escapeFromList(page: Page, milestoneId: string): Promise<void> {
  await openMilestones(page);
  await page.getByTestId(`milestone-compare-${milestoneId}`).click();
  const view = page.getByTestId('comparison');
  await expect(view.getByTestId('comparison-before-canvas')).toBeVisible();
  await view.getByTestId('comparison-before-state').focus();
  await page.keyboard.press('Escape');
  await expect(view).toHaveCount(0);
  await expect(page.getByTestId('app-header')).not.toHaveAttribute('inert', '');
  await expect(page.getByTestId('header-file')).toBeFocused();
}

/** Renamed in its line, a second one set, then the first deleted after its question; the host follows each gesture. */
async function renameAndDelete(page: Page, api: Api, laid: Laid, milestoneId: string): Promise<void> {
  await openMilestones(page);
  await page.getByTestId(`milestone-rename-${milestoneId}`).click();
  await expect(page.getByTestId('milestone-rename-form-name')).toHaveValue(FIRST);
  await page.getByTestId('milestone-rename-form-name').fill(RENAMED);
  await page.getByTestId('milestone-rename-form-send').click();
  await expect(page.getByTestId(`milestone-${milestoneId}`)).toContainText(RENAMED);
  await expect.poll(async () => (await milestoneNamed(api, laid.projectId, RENAMED)).version).toBe(2);
  await setByForm(page, SECOND, 'État après l’atelier.');
  await expect.poll(async () => (await milestonesOf(api, laid.projectId)).count).toBe(2);
  await page.getByTestId(`milestone-delete-${milestoneId}`).click();
  await expect(page.getByTestId(`milestone-delete-question-${milestoneId}`)).toContainText(text('milestones.delete_confirm', { name: RENAMED }));
  await page.getByTestId(`milestone-delete-confirm-${milestoneId}`).click();
  await expect(page.getByTestId(`milestone-${milestoneId}`)).toHaveCount(0);
  const list = await milestonesOf(api, laid.projectId);
  expect(list.milestones.map((milestone) => milestone.name)).toEqual([SECOND]);
  await page.getByTestId('milestones-close').click();
}

/** The export of the package: « Avec les jalons (1) » ticked, the package downloaded with them. */
async function exportWithMilestones(page: Page): Promise<void> {
  await page.getByTestId('header-file').click();
  await (await fileEntry(page, 'file.export')).click();
  const dialog = page.getByTestId('export-package');
  const box = page.getByTestId('export-package-with-milestones');
  await expect(box).toBeChecked();
  await expect(dialog.getByLabel(text('package.with_milestones', { count: 1 }), { exact: true })).toBeChecked();
  const download = page.waitForEvent('download', { timeout: 10_000 });
  await page.getByTestId('export-package-confirm').click();
  const file = await download;
  await expect(toasts(page)).toContainText(text('package.exported', { file: file.suggestedFilename() }));
  // The package written to its end before the page closes: a download still running is never left to the teardown.
  const written = await Promise.race([file.path(), new Promise<null>((done) => { setTimeout(() => { done(null); }, 10_000); })]);
  expect(written, 'the package downloaded within 10 s').not.toBeNull();
}

test('a milestone set, compared with the current state, renamed and deleted; the export offers its milestones (lot 6)', async ({ page, api }) => {
  // Six gestures of the screen, each answered by the host, two reloads: twice the time of a journey (60 s), as a bound, not a pause.
  test.setTimeout(120_000);
  const laid = await test.step('a map of a request of leave, opened', () => layOut(page, api));
  const milestoneId = await test.step('a milestone set by the dialog « Jalons… » is listed with its note and the usage', () => setMilestone(page, api, laid));
  await test.step('the map changed: a step renamed, a step added', () => changeMap(page, api, laid));
  await test.step('the milestone compared with the current state: both sides drawn, the differences listed, the head covered and inert', () => compare(page, milestoneId));
  await test.step('Escape closes the comparison from the list « Before », the focus back on the File menu', () => escapeFromList(page, milestoneId));
  await test.step('the milestone renamed, then deleted after its question', () => renameAndDelete(page, api, laid, milestoneId));
  await test.step('the export of the package offers « Avec les jalons » ticked and is downloaded', () => exportWithMilestones(page));
  await test.step('the page closes within 10 s, asking nothing, nothing left waiting', () => closePage(page));
});
