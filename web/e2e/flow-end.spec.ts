// flow-end.spec.ts
// Journey of the end of a flow moved to another step against the real host (lot 5, ADR 119, contract B): a drop on a step already joined in that direction refused with its reason and nothing written; the arrival moved by the menu of the flow, the same flow with its label; Ctrl+Z gives the end back.

import type { Page } from '@playwright/test';
import type { Api, FlowRead } from './support/api.ts';
import { expect, openMap, stepOf, test } from './support/journey.ts';
import { boxOf, centreOf, middleOfFlow, toasts } from './support/map-editing.ts';
import { BOUNDED, closePage } from './support/closing.ts';
import { text } from './support/texts.ts';

// Every gesture bounded: a fall says its step and what it waited for, never the end of the test.
test.use(BOUNDED);

/** The map of the journey: its steps by code, the labelled flow moved, and the flow that makes a duplicate. */
interface Laid {
  readonly mapId: string;
  readonly ids: Readonly<Record<'receive' | 'check' | 'file' | 'store', string>>;
  readonly moved: string;
  readonly other: string;
}

/**
 * Two lanes: « Recevoir » (E001) and « Vérifier » (E002) on the first, « Classer » (E003) under E001 and « Archiver »
 * (E004) under E002 on the second. The flow « oui » goes from E001 to E002; another flow already goes from E001 to E003,
 * so moving the arrival of « oui » onto E003 is a duplicate, and E004 is the only step allowed.
 */
async function layOut(page: Page, api: Api): Promise<Laid> {
  const { mapId } = await api.project('ESSAI', 'Essai des flèches');
  const first = (await api.map(mapId)).lanes[0]?.id ?? '';
  const second = await api.lane(mapId, 'Contrôle');
  const receive = await api.step(mapId, first, 0, 'Recevoir');
  const check = await api.step(mapId, first, 2, 'Vérifier');
  const file = await api.step(mapId, second, 0, 'Classer');
  const store = await api.step(mapId, second, 2, 'Archiver');
  const moved = await api.flow(mapId, receive, check, 'oui');
  const other = await api.flow(mapId, receive, file);
  await openMap(page, mapId, 'ESSAI-E004');
  return { mapId, ids: { receive, check, file, store }, moved, other };
}

const flowOf = async (api: Api, mapId: string, flowId: string): Promise<FlowRead> => {
  const flow = (await api.map(mapId)).flows.find((item) => item.id === flowId);
  if (flow === undefined) throw new Error(`No flow ${flowId}.`);
  return flow;
};

/** While the arrival of « oui » is held over E003: E003 refused and aimed, its reason said; E004 allowed; released, nothing is written. */
async function refusedDrop(page: Page, api: Api, laid: Laid): Promise<void> {
  const at = await middleOfFlow(page, laid.moved);
  await page.mouse.click(at.x, at.y);
  const handle = page.getByTestId('route-end-target');
  await expect(handle).toBeVisible();
  const from = centreOf(await boxOf(handle));
  const to = centreOf(await boxOf(stepOf(page, 'ESSAI-E003')));
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await expect(page.getByTestId(`reconnect-frame-${laid.ids.file}`)).toHaveClass(/\bis-refused\b.*\bis-aimed\b/);
  await expect(page.getByTestId(`reconnect-frame-${laid.ids.store}`)).toHaveClass(/\bis-allowed\b/);
  await expect(page.getByTestId('reconnect-reason')).toHaveText(text('map.reconnect.refused_duplicate'));
  await page.mouse.up();
  await expect(page.getByTestId('reconnect-reason')).toHaveCount(0);
  const flow = await flowOf(api, laid.mapId, laid.moved);
  expect([flow.source_step_id, flow.target_step_id, flow.label, flow.route ?? null]).toEqual([laid.ids.receive, laid.ids.check, 'oui', null]);
  await page.keyboard.press('Escape');
}

/** « Changer l’étape d’arrivée… » from the menu of the flow: only E004 offered, chosen, sent; the same flow arrives on it. */
async function movedByMenu(page: Page, api: Api, laid: Laid): Promise<void> {
  const at = await middleOfFlow(page, laid.moved);
  await page.mouse.click(at.x, at.y, { button: 'right' });
  await page.getByTestId('menu-flow').getByTestId('menu-flow-flow.reconnect.target').click();
  const dialog = page.getByTestId('reconnect-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAccessibleName(text('reconnect.title_target'));
  const choice = dialog.getByTestId('reconnect-dialog-to');
  // The step at that end, the other end and the duplicate are never offered: the empty choice, then E004 alone.
  await expect(choice.locator('option')).toHaveCount(2);
  expect(await choice.locator('option').evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value))).toEqual(['', laid.ids.store]);
  await expect(dialog.getByTestId('reconnect-dialog-confirm')).toBeDisabled();
  await choice.selectOption(laid.ids.store);
  await dialog.getByTestId('reconnect-dialog-confirm').click();
  await expect(dialog).toHaveCount(0);
  await expect(toasts(page)).toContainText(text('map.reconnect.done'));
  await expect.poll(async () => (await flowOf(api, laid.mapId, laid.moved)).target_step_id).toBe(laid.ids.store);
  const map = await api.map(laid.mapId);
  const flow = map.flows.find((item) => item.id === laid.moved);
  expect([flow?.source_step_id, flow?.label, map.flows.length]).toEqual([laid.ids.receive, 'oui', 2]);
  await expect(page.getByTestId(`edge-label-${laid.moved}`)).toHaveText('oui');
}

/** Ctrl+Z from the background: the arrival back on E002, the undo named by the host. */
async function undone(page: Page, api: Api, laid: Laid): Promise<void> {
  await page.locator('.react-flow__pane').click({ position: { x: 900, y: 500 } });
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await flowOf(api, laid.mapId, laid.moved)).target_step_id).toBe(laid.ids.check);
  await expect(toasts(page)).toContainText(text('history.undo_done', { action: text('history.actions.changer_extremite_lien') }));
  const flow = await flowOf(api, laid.mapId, laid.moved);
  expect([flow.source_step_id, flow.label]).toEqual([laid.ids.receive, 'oui']);
  expect((await flowOf(api, laid.mapId, laid.other)).target_step_id).toBe(laid.ids.file);
}

test('the arrival of a flow moved to another step: a duplicate refused with its reason, the menu moves it, Ctrl+Z gives it back (lot 5)', async ({ page, api }) => {
  const laid = await test.step('a map of four steps, the flow « oui » and the flow that makes a duplicate', () => layOut(page, api));
  await test.step('a drop on a step already joined in that direction says why, nothing is written', () => refusedDrop(page, api, laid));
  await test.step('the menu of the flow moves its arrival: E004 alone offered, the same flow with its label', () => movedByMenu(page, api, laid));
  await test.step('Ctrl+Z gives the arrival back to its step', () => undone(page, api, laid));
  await test.step('the page closes within 10 s, asking nothing, nothing left waiting', () => closePage(page));
});
