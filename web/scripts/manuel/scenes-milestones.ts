// scenes-milestones.ts
// The captures of the 3.5 on the milestones: « Avant et après » of the target state, its dialog of the milestones and the export of its package with them (50, 51, 25); the sample compared with a milestone, its panel of the differences, the milestone opened as a new project (52 to 54).

import type { Page } from '@playwright/test';
import type { Api } from '../../e2e/support/api.ts';
import { fileEntry } from '../../e2e/support/file-menu.ts';
import { expect, openMap, stepOf } from '../../e2e/support/journey.ts';
import { capture, mapIdOf, shot } from './shots.ts';
import { code, FRENCH, label, SAMPLE, TARGET } from './texts.ts';

type Milestones = { milestones: { id: string; name: string | null }[] };

/** The project of a code, as the host lists it. */
async function projectOf(api: Api, wanted: string): Promise<{ id: string; root_map_id: string }> {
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
 * its section of the panel Analyse; its milestones, the origin and a second one set with a note; the export of its
 * package, the box « Avec les jalons (2) » checked (captures 50, 51 and 25, lot 6).
 */
export async function beforeAfter(page: Page, api: Api): Promise<void> {
  const layer = page.getByRole('toolbar').getByRole('button', { name: label('ribbon.analysis'), exact: true });
  await capture(page, '50-avant-apres', async () => {
    // The layer off before the reading again, on after it: the panel opens whatever the layer was.
    await layer.click();
    await expect(page.getByTestId('analysis-panel')).toHaveCount(0);
    await changeMap(api, mapIdOf(page), { deleted: `${TARGET}-E008`, relabelled: `${TARGET}-E013`, beside: `${TARGET}-E006` },
      FRENCH ? { label: 'Lire le solde dans le portail', added: 'Contrôler la paie' } : { label: 'Read the balance in the portal', added: 'Check the payroll' });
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
    const name = FRENCH ? 'Après l’atelier' : 'After the workshop';
    await page.getByTestId('milestone-set-form-name').fill(name);
    await page.getByTestId('milestone-set-form-note').fill(FRENCH ? 'Deux étapes revues avec l’équipe.' : 'Two steps reviewed with the team.');
    await page.getByTestId('milestone-set-form-send').click();
    await expect(page.getByTestId('milestones-list')).toContainText(name);
    await shot(page, '51-jalons-dialogue');
    // Closed by its cross, as the journey of the milestones does: once « Poser un jalon » is greyed again, the focus it held is lost and Escape is not heard by the dialog (known fault of the common dialog, in the register).
    await page.getByTestId('milestones-close').click();
    await expect(page.getByTestId('milestones-list')).toHaveCount(0);
  });

  await capture(page, '25-export-paquet', async () => {
    await page.getByTestId('header-file').click();
    await (await fileEntry(page, 'file.export')).click();
    await expect(page.getByTestId('export-package-without-people')).toBeVisible();
    await expect(page.getByTestId('export-package-with-milestones')).toBeChecked();
    await shot(page, '25-export-paquet');
    await page.keyboard.press('Escape');
  });
}

/**
 * The sample with a milestone « Avant l'atelier », then changed: the comparison of the milestone with the current
 * state, the line of a step chosen in the panel of the differences, the milestone opened as a new project by the
 * administrator (captures 52 to 54).
 */
export async function milestonesOfSample(page: Page, api: Api): Promise<void> {
  let milestone = '';
  await capture(page, '52-comparaison-cartes', async () => {
    const sample = await projectOf(api, SAMPLE);
    const name = FRENCH ? 'Avant l’atelier' : 'Before the workshop';
    const set = await api.send<Milestones>('POST', `/api/projects/${sample.id}/milestones`, { name, note: null });
    milestone = set.milestones.find((one) => one.name === name)?.id ?? '';
    await changeMap(api, sample.root_map_id, { deleted: code(8), relabelled: code(13), beside: code(6) },
      FRENCH ? { label: 'Lire le solde dans le portail', added: 'Contrôler la paie' } : { label: 'Read the balance in the portal', added: 'Check the payroll' });
    await openMap(page, sample.root_map_id, code(1));
    await openMilestones(page);
    await page.getByTestId(`milestone-compare-${milestone}`).click();
    await expect(page.getByTestId('comparison-read-only')).toBeVisible();
    await expect(page.getByTestId('comparison-after-canvas')).toBeVisible();
    await shot(page, '52-comparaison-cartes');
  });

  await capture(page, '53-comparaison-volet', async () => {
    await page.getByTestId('comparison-group-step').locator('[data-testid^="comparison-line-"]').first().click();
    await expect(page.getByTestId('comparison-list')).toBeVisible();
    await shot(page, '53-comparaison-volet');
    await page.getByTestId('comparison-close').click();
    await expect(page.getByTestId('comparison')).toHaveCount(0);
  });

  await capture(page, '54-jalon-nouveau-projet', async () => {
    await openMilestones(page);
    await page.getByTestId(`milestone-open-${milestone}`).click();
    const dialog = page.getByTestId('milestone-open');
    await expect(dialog).toBeVisible();
    await dialog.getByTestId('milestone-open-code').fill(FRENCH ? 'AVANT' : 'BEFORE');
    await expect(dialog.getByTestId('milestone-open-name')).not.toHaveValue('');
    await shot(page, '54-jalon-nouveau-projet');
    await dialog.getByTestId('milestone-open-cancel').click();
    await page.keyboard.press('Escape');
  });
}
