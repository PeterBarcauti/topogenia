// before-after.spec.ts
// Journey of « Avant et après » against the real host (lot 6, A1 and A5, contract D 2.9): the target state created from the File menu with the label « État d’origine » proposed, kept as its origin milestone; the target state changed; « Avant et après » opened from the panel Analysis shows the before and the after side by side, the change listed.

import type { Page } from '@playwright/test';
import type { MilestonesView } from '../src/features/milestones/api/milestonesApi.ts';
import type { Api } from './support/api.ts';
import { runFromFileMenu } from './support/file-menu.ts';
import { expect, openMap, stepOf, test } from './support/journey.ts';
import { boxOf } from './support/map-editing.ts';
import { BOUNDED, closePage } from './support/closing.ts';
import { text } from './support/texts.ts';

// Every gesture bounded: a fall says its step and what it waited for, never the end of the test.
test.use(BOUNDED);

const SOURCE_NAME = 'Demandes de congés';
const ENTERED = 'Saisir la demande';
const ENTERED_TARGET = 'Saisir la demande en ligne';

/** The target state made, as the host gives it: its project, its root map, and the code of the step changed in it. */
interface Target {
  readonly projectId: string;
  readonly mapId: string;
  readonly code: string;
}

/** A request of leave: received, entered, validated by the manager, accepted; the map opened. */
async function layOut(page: Page, api: Api): Promise<string> {
  const { mapId } = await api.project('LEAVE', SOURCE_NAME);
  const employee = (await api.map(mapId)).lanes[0]?.id ?? '';
  const manager = await api.lane(mapId, 'Responsable', 'person');
  const ids = [
    await api.step(mapId, employee, 0, 'Demande reçue', 'start'),
    await api.step(mapId, employee, 1, ENTERED),
    await api.step(mapId, manager, 2, 'Valider la demande'),
    await api.step(mapId, employee, 3, 'Demande acceptée', 'end'),
  ];
  for (let index = 1; index < ids.length; index++) await api.flow(mapId, ids[index - 1] ?? '', ids[index] ?? '');
  await openMap(page, mapId, 'LEAVE-E004');
  return mapId;
}

/** « Créer l’état cible… »: the label « État d’origine » proposed and said kept for « Avant et après »; the origin set by the host. */
async function createTarget(page: Page, api: Api, sourceMapId: string): Promise<Target> {
  await runFromFileMenu(page, 'file.target');
  const dialog = page.getByTestId('target');
  await expect(dialog).toHaveAccessibleName(text('files.target_title'));
  await expect(dialog.getByTestId('target-name')).toHaveValue(text('files.target_name', { name: SOURCE_NAME }));
  await expect(dialog.getByTestId('target-label')).toHaveValue(text('files.target_origin_label'));
  await expect(dialog.getByTestId('target-origin-help')).toHaveText(text('files.target_origin_help'));
  await dialog.getByTestId('target-code').fill('LEAVEC');
  await dialog.getByTestId('target-confirm').click();
  await expect(page).not.toHaveURL(new RegExp(sourceMapId));
  const mapId = /\/maps\/([^/?#]+)/.exec(page.url())?.[1] ?? '';
  const map = await api.map(mapId);
  const list = await api.get<MilestonesView>(`/api/projects/${map.project_id}/milestones`);
  expect(list.milestones.map((milestone) => [milestone.kind, milestone.name])).toEqual([['origin', text('files.target_origin_label')]]);
  expect(list.before_after.offered).toBe(true);
  expect(list.before_after.origin_id).toBe(list.milestones[0]?.id);
  const entered = map.steps.find((step) => step.label === ENTERED);
  if (entered === undefined) throw new Error(`No step « ${ENTERED} » in the target state.`);
  return { projectId: map.project_id, mapId, code: entered.code };
}

/** The process wanted: the step entered online; the map read again. */
async function changeTarget(page: Page, api: Api, target: Target): Promise<void> {
  const step = (await api.map(target.mapId)).steps.find((item) => item.code === target.code);
  await api.send('PATCH', `/api/steps/${step?.id ?? ''}`, { label: ENTERED_TARGET }, step?.version);
  await page.reload();
  await expect(stepOf(page, target.code).getByTestId('step-label')).toHaveText(ENTERED_TARGET);
}

/** « Avant et après » from the section « État cible » of the panel Analysis: the origin on the left, the current state on the right. */
async function beforeAndAfter(page: Page, target: Target): Promise<void> {
  await page.getByTestId('ribbon-analysis').click();
  const entry = page.getByTestId('target-state').getByTestId('target-before-after');
  await expect(entry).toHaveText(text('target.before_after'));
  await expect(entry).toHaveAttribute('title', text('target.before_after_help'));
  await entry.click();
  const view = page.getByTestId('comparison');
  await expect(view).toHaveAccessibleName(text('comparison.before_after_title'));
  const originTitle = text('comparison.side_title', { side: text('comparison.before'), name: text('comparison.side_milestone', { name: text('files.target_origin_label'), date: '' }) });
  await expect(view.getByTestId('comparison-before-title')).toContainText(originTitle.trimEnd());
  await expect(view.getByTestId('comparison-after-title')).toHaveText(text('comparison.side_title', { side: text('comparison.after'), name: text('comparison.current') }));
  const before = view.getByTestId('comparison-before-canvas');
  const after = view.getByTestId('comparison-after-canvas');
  await expect(before.getByTestId(`step-${target.code}`).getByTestId('step-label')).toHaveText(ENTERED);
  await expect(after.getByTestId(`step-${target.code}`).getByTestId('step-label')).toHaveText(ENTERED_TARGET);
  // Side by side: the before wholly left of the after, at the same height.
  const [left, right] = [await boxOf(view.getByTestId('comparison-before')), await boxOf(view.getByTestId('comparison-after'))];
  expect(left.x + left.width).toBeLessThanOrEqual(right.x + 1);
  expect(Math.abs(left.y - right.y)).toBeLessThan(2);
  const group = view.getByTestId('comparison-group-step');
  if ((await group.getAttribute('open')) === null) await group.locator('summary').click();
  const name = text('comparison.show', { code: target.code, nature: text('comparison.nature.changed') });
  await expect(group.getByRole('button', { name, exact: true })).toBeVisible();
  await view.getByTestId('comparison-close').click();
  await expect(view).toHaveCount(0);
}

test('the target state keeps its origin, and « Avant et après » shows the before and the after side by side (lot 6)', async ({ page, api }) => {
  // A target state created, a reload and a comparison of two states on a loaded machine: twice the time of a journey (60 s), as a bound, not a pause.
  test.setTimeout(120_000);
  const sourceMapId = await test.step('a map of a request of leave, opened', () => layOut(page, api));
  const target = await test.step('the target state created from the File menu, « État d’origine » proposed and kept as its origin', () => createTarget(page, api, sourceMapId));
  await test.step('the target state changed: a step renamed', () => changeTarget(page, api, target));
  await test.step('« Avant et après » from the panel Analysis: the origin and the current state side by side', () => beforeAndAfter(page, target));
  await test.step('the page closes within 10 s, asking nothing, nothing left waiting', () => closePage(page));
});
