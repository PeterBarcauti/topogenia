// scenes-map.ts
// The captures of the 3.5 on the map of the sample: an end of a flow pulled onto another step and the dialog of the keyboard (48, 49), the guided tour, the documents in the BPMN view and the export of the presentation as a video (55 to 57).

import type { Page } from '@playwright/test';
import type { Api } from '../../e2e/support/api.ts';
import { fileEntry } from '../../e2e/support/file-menu.ts';
import { expect, stepOf } from '../../e2e/support/journey.ts';
import { middleOfFlow } from '../../e2e/support/map-editing.ts';
import { capture, mapIdOf, shot } from './shots.ts';
import { code, FRENCH } from './texts.ts';

/** The identifier of the flow between two steps of the map shown, read from the host. */
async function flowBetween(page: Page, api: Api, from: string, to: string): Promise<string> {
  const map = await api.map(mapIdOf(page));
  const idOf = (wanted: string) => map.steps.find((step) => step.code === wanted)?.id;
  const flow = map.flows.find((candidate) => candidate.source_step_id === idOf(from) && candidate.target_step_id === idOf(to));
  if (flow === undefined) throw new Error(`No flow from ${from} to ${to}.`);
  return flow.id;
}

/** The middle of a box on the screen. */
const middleOf = (box: { x: number; y: number; width: number; height: number }) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });

/**
 * The flow from E002 to E003 chosen alone, the handle of its arrival pulled and held over E002, its other end: the steps
 * allowed lit, E002 refused with its reason; then the menu of the flow and the dialog « Étape d'arrivée », a step chosen
 * in its list (captures 48 and 49, ADR 119). Escape gives the gesture up: nothing is written on the sample.
 */
export async function flowEnds(page: Page, api: Api): Promise<void> {
  await capture(page, '48-extremite-glisser', async () => {
    const middle = await middleOfFlow(page, await flowBetween(page, api, code(2), code(3)));
    await page.mouse.click(middle.x, middle.y);
    const handle = await page.getByTestId('route-end-target').boundingBox();
    const other = await stepOf(page, code(2)).boundingBox();
    if (handle === null || other === null) throw new Error('No handle of the arrival, or E002 not on the screen.');
    const from = middleOf(handle);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x - 10, from.y + 10, { steps: 3 });
    const aim = middleOf(other);
    await page.mouse.move(aim.x, aim.y, { steps: 8 });
    await expect(page.getByTestId('reconnect-reason')).toBeVisible();
    await shot(page, '48-extremite-glisser', undefined, true);
    await page.keyboard.press('Escape');
    await page.mouse.up();
  });

  // The list of a field « select » is drawn by the system, outside the page: the capture shows the step chosen in it.
  await capture(page, '49-extremite-boite', async () => {
    const middle = await middleOfFlow(page, await flowBetween(page, api, code(2), code(3)));
    await page.mouse.click(middle.x, middle.y, { button: 'right' });
    await page.getByTestId('menu-flow-flow.reconnect.target').click();
    const dialog = page.getByTestId('reconnect-dialog');
    await expect(dialog).toBeVisible();
    await dialog.getByTestId('reconnect-dialog-to').selectOption({ index: 1 });
    await expect(dialog.getByTestId('reconnect-dialog-confirm')).toBeEnabled();
    await shot(page, '49-extremite-boite');
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  });
}

/**
 * The guided tour replayed from the menu Aide, at its second bubble; the BPMN view, its details on, with the three
 * documents of « Valider la demande »; the dialog of the export of the presentation as a video (captures 55 to 57).
 */
export async function mapScreens(page: Page, api: Api): Promise<void> {
  await capture(page, '55-visite-guidee', async () => {
    await page.getByTestId('header-help').click();
    await page.getByTestId('help-menu-tour').click();
    const tour = page.getByTestId('tour-dialog');
    await expect(tour).toBeVisible();
    await tour.getByTestId('tour-next').click();
    await expect(tour.getByTestId('tour-progress')).toContainText('2');
    await shot(page, '55-visite-guidee');
    await tour.getByTestId('tour-close').click();
    await expect(tour).toHaveCount(0);
  });

  await capture(page, '56-bpmn-documents', async () => {
    // « Valider la demande » has two documents in the sample (the form it uses, the opinion it gives): a third one is added.
    const step = (await api.map(mapIdOf(page))).steps.find((candidate) => candidate.code === code(4));
    await api.send('POST', `/api/steps/${step?.id ?? ''}/documents`, {
      direction: 'output', name: FRENCH ? 'Planning des absences' : 'Absence schedule', location: null, wait_hours: null, share_confirmed: null, medium: null,
    });
    await page.reload();
    await expect(stepOf(page, code(4))).toBeVisible();
    await page.getByTestId('map-canvas').click({ position: { x: 1300, y: 600 } });
    await page.keyboard.press('Alt+b');
    await expect(page.getByTestId('bpmn-drawing')).toBeVisible();
    await page.getByTestId('bpmn-toggle-details').check();
    await expect(page.getByTestId('bpmn-drawing').getByTestId('bpmn-data').first()).toBeVisible();
    await shot(page, '56-bpmn-documents');
    await page.getByTestId('bpmn-close').click();
    await expect(page.getByTestId('bpmn-drawing')).toHaveCount(0);
  });

  await capture(page, '57-export-video', async () => {
    await page.getByTestId('header-file').click();
    await (await fileEntry(page, 'file.video')).click();
    const dialog = page.getByTestId('export-video');
    await expect(dialog.getByTestId('export-video-estimate')).toBeVisible();
    await shot(page, '57-export-video');
    await dialog.getByTestId('export-video-cancel').click();
    await expect(dialog).toHaveCount(0);
  });
}
