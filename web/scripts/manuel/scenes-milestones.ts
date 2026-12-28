// scenes-milestones.ts
// The captures of the 3.5 on the milestones: « Avant et après » of the target state, its dialog of the milestones (50, 51); the sample compared with its milestone, its panel of the differences, the milestone opened as a new project (52 to 54).

import type { Page } from '@playwright/test';
import type { Api } from '../../e2e/support/api.ts';
import { fileEntry } from '../../e2e/support/file-menu.ts';
import { expect, openMap, stepOf } from '../../e2e/support/journey.ts';
import { capture, mapIdOf, shot } from './shots.ts';
import { code, label, SAMPLE, TARGET, TEXTS } from './texts.ts';

type Milestones = { milestones: { id: string; name: string | null }[] };

/** The step relabelled and the step added by the changes of a map, in the language of the captures. */
const CHANGES = { label: TEXTS.milestones.relabelled, added: TEXTS.milestones.added };

/** The project of a code, as the host lists it. */
export async function projectOf(api: Api, wanted: string): Promise<{ id: string; root_map_id: string }> {
  const found = (await api.get<{ id: string; code: string; root_map_id: string }[]>('/api/projects')).find((project) => project.code === wanted);
  if (found === undefined) throw new Error(`No project ${wanted}.`);
  return found;
}

/**
 * Three changes of the map given, as the person would make them: the step of the code given deleted, the label of
 * another changed, a step added in the lane of a third, one column before it. The step deleted is never one of the two
 * of the frame of the dissolved step of the sample (E013, E014): one step left there, the frame is finished on its own
 * and its dialog « Reliquat rangé » opens over the map at the next reading (B-2.9-38, B-2.9-39).
 */
async function changeMap(api: Api, mapId: string, codes: { deleted: string; relabelled: string; beside: string }, texts: { label: string; added: string }): Promise<void> {
  const map = await api.map(mapId);
  const byCode = (wanted: string) => map.steps.find((step) => step.code === wanted);
  const [deleted, relabelled, beside] = [byCode(codes.deleted), byCode(codes.relabelled), byCode(codes.beside)];
  if (deleted === undefined || relabelled === undefined || beside === undefined) throw new Error('A step to change is missing.');
  await api.send('DELETE', `/api/steps/${deleted.id}`, undefined, deleted.version);
  await api.send('PATCH', `/api/steps/${relabelled.id}`, { label: texts.label }, relabelled.version);
  await api.step(mapId, beside.lane_id, beside.column - 1, texts.added);
}

/** Opens the dialog of the milestones from the group « Projet » of the File menu. */
async function openMilestones(page: Page): Promise<void> {
  await page.getByTestId('header-file').click();
  await (await fileEntry(page, 'file.milestones')).click();
  await expect(page.getByTestId('milestones-list')).toBeVisible();
}

/**
 * The target state made by capture 42, changed (a step deleted, one added, a label changed): « Avant et après » from
 * its section of the panel Analyse; its milestones, the origin and a second one set with a note (captures 50 and 51, lot 6).
 */
export async function beforeAfter(page: Page, api: Api): Promise<void> {
  const layer = page.getByRole('toolbar').getByRole('button', { name: label('ribbon.analysis'), exact: true });
  await capture(page, '50-avant-apres', async () => {
    // The layer off before the reading again, on after it: the panel opens whatever the layer was.
    await layer.click();
    await expect(page.getByTestId('analysis-panel')).toHaveCount(0);
    await changeMap(api, mapIdOf(page), { deleted: `${TARGET}-E008`, relabelled: `${TARGET}-E013`, beside: `${TARGET}-E006` }, CHANGES);
    await page.reload();
    await expect(stepOf(page, `${TARGET}-E001`)).toBeVisible();
    const panel = page.getByTestId('analysis-panel');
    await layer.click();
    await panel.getByTestId('target-before-after').click();
    await expect(page.getByTestId('comparison')).toBeVisible();
    await expect(page.getByTestId('comparison-panel')).toBeVisible();
    await expect(page.getByTestId('comparison-after-canvas')).toBeVisible();
    await shot(page, '50-avant-apres');
    await page.getByTestId('comparison-close').click();
    await expect(page.getByTestId('comparison')).toHaveCount(0);
  });

  await capture(page, '51-jalons-dialogue', async () => {
    await openMilestones(page);
    const { name, note } = TEXTS.milestones;
    await page.getByTestId('milestone-set-form-name').fill(name);
    await page.getByTestId('milestone-set-form-note').fill(note);
    await page.getByTestId('milestone-set-form-send').click();
    await expect(page.getByTestId('milestones-list')).toContainText(name);
    await shot(page, '51-jalons-dialogue');
    // Closed by its cross, as the journey of the milestones does: once « Poser un jalon » is greyed again, the focus it held is lost and Escape is not heard by the dialog (known fault of the common dialog, in the register).
    await page.getByTestId('milestones-close').click();
    await expect(page.getByTestId('milestones-list')).toHaveCount(0);
  });
}

/**
 * The sample with its milestone « Avant l'atelier » (3.6, lot 6: it ships with it, none is set here), then changed:
 * the comparison of the milestone with the current state, the line of a step chosen in the panel of the differences,
 * the milestone opened as a new project by the administrator (captures 52 to 54).
 */
export async function milestonesOfSample(page: Page, api: Api): Promise<void> {
  let milestone = '';
  await capture(page, '52-comparaison-cartes', async () => {
    const sample = await projectOf(api, SAMPLE);
    // The milestone the sample ships with, read in the sample: its name is the text of its dictionary, never typed here.
    const shipped = (await api.get<Milestones>(`/api/projects/${sample.id}/milestones`)).milestones;
    if (shipped.length !== 1 || shipped[0] === undefined) throw new Error(`The sample ${SAMPLE} carries ${String(shipped.length)} milestones, not the one it ships with.`);
    milestone = shipped[0].id;
    await changeMap(api, sample.root_map_id, { deleted: code(8), relabelled: code(13), beside: code(6) }, CHANGES);
    await openMap(page, sample.root_map_id, code(1));
    await openMilestones(page);
    await page.getByTestId(`milestone-compare-${milestone}`).click();
    await expect(page.getByTestId('comparison-read-only')).toBeVisible();
    await expect(page.getByTestId('comparison-after-canvas')).toBeVisible();
    await shot(page, '52-comparaison-cartes');
  });

  await capture(page, '53-comparaison-volet', async () => {
    // The group of the steps is folded when it is not the first one of the list: it is unfolded before its first line is chosen.
    const group = page.getByTestId('comparison-group-step');
    await expect(group).toBeVisible();
    if ((await group.getAttribute('open')) === null) await group.locator('summary').click();
    await group.locator('[data-testid^="comparison-line-"]').first().click();
    await expect(page.getByTestId('comparison-list')).toBeVisible();
    // The line frames its step on its side and gives it the focus: the capture waits for that step to be in view.
    await expect(page.locator('[data-testid="comparison-before-canvas"] :focus, [data-testid="comparison-after-canvas"] :focus')).toBeInViewport({ ratio: 0.9 });
    await shot(page, '53-comparaison-volet');
    await page.getByTestId('comparison-close').click();
    await expect(page.getByTestId('comparison')).toHaveCount(0);
  });

  await capture(page, '54-jalon-nouveau-projet', async () => {
    await openMilestones(page);
    await page.getByTestId(`milestone-open-${milestone}`).click();
    const dialog = page.getByTestId('milestone-open');
    await expect(dialog).toBeVisible();
    await dialog.getByTestId('milestone-open-code').fill(TEXTS.codes.milestone_project);
    await expect(dialog.getByTestId('milestone-open-name')).not.toHaveValue('');
    await shot(page, '54-jalon-nouveau-projet');
    await dialog.getByTestId('milestone-open-cancel').click();
    await page.keyboard.press('Escape');
  });
}
