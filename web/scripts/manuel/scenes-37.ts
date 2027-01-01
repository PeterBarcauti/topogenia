// scenes-37.ts
// The captures of the 3.7, on a fresh sample whose steps bear the illustrations of the language (the folder illustrations/, drawn, never a photo): the strip of the documents with a pile opened (77), the reading window beside the sheet of a step (78), the menu of a thumbnail (79), the images in the sheet of a step, one linked to its document (81), then the dialog « Détailler depuis une photo » at its preview after a direct sending the scene answers itself, no AI being called (80).

import { readFileSync } from 'node:fs';
import { join as joinPath } from 'node:path';
import type { Locator, Page, Route } from '@playwright/test';
import type { Api, MapRead, ProjectRead } from '../../e2e/support/api.ts';
import { expect, openMap, stepOf } from '../../e2e/support/journey.ts';
import { join, strip, thumbsOf, type Picture } from '../../e2e/support/pictures.ts';
import { capture, shot, wholeDialog, zoomOut } from './shots.ts';
import { code, label, LANGUAGE, PRODUCT, SAMPLE, TARGET, TEXTS } from './texts.ts';

const NEW = TEXTS.v37;

/** The illustrations of the language of the captures: data of the scenes, kept beside them and never shipped. */
const ILLUSTRATIONS = joinPath(import.meta.dirname, 'illustrations', LANGUAGE);

/** The steps of the sample the scenes use, by their number: « Saisir la demande », « Demande conforme ? », « Valider la demande », « Lire le solde ». */
const STEP = { enter: 2, compliant: 3, approve: 4, balance: 13 } as const;

/** The provider the direct way names in capture 80: the one the settings of capture 28 show, which the scene alone answers for. */
const PROVIDER = { connector: 'bedrock', region: 'eu-central-1', model: 'global.anthropic.claude-sonnet-5-5' } as const;

/** The two routes of the direct way of a map: its state and its sending. */
const DIRECT_WAY = /\/api\/maps\/[^/]+\/assistant\/capture$/;

/** The illustrations of the scenes, by what each one is. */
type Illustration = keyof typeof NEW.files;

/** An illustration as a file chosen: the file of the folder, under the name the language gives it. */
const illustration = (which: Illustration): Picture => ({ name: NEW.images[which], mimeType: 'image/png', buffer: readFileSync(joinPath(ILLUSTRATIONS, NEW.files[which])) });

/** The step of a map by its number in the sample. */
function stepIn(map: MapRead, number: number): MapRead['steps'][number] {
  const step = map.steps.find((candidate) => candidate.code === code(number));
  if (step === undefined) throw new Error(`No step ${code(number)} on the map.`);
  return step;
}

/** The sample as it ships, made again: the one left by the scenes before, and the target state made from it, are taken away first. */
async function freshSample(page: Page, api: Api): Promise<string> {
  await page.goto('/');
  const projects = await api.get<{ id: string; code: string }[]>('/api/projects');
  for (const wanted of [TARGET, SAMPLE]) {
    const found = projects.find((project) => project.code === wanted);
    if (found === undefined) continue;
    const { version } = await api.get<ProjectRead>(`/api/projects/${found.id}`);
    await api.send('DELETE', `/api/projects/${found.id}?confirmation=${wanted}`, undefined, version);
    await api.send('DELETE', `/api/trash/${found.id}`);
  }
  await api.send('POST', '/api/desktop/sample-project');
  const made = (await api.get<{ code: string; root_map_id: string }[]>('/api/projects')).find((project) => project.code === SAMPLE);
  if (made === undefined) throw new Error(`No project ${SAMPLE}.`);
  return made.root_map_id;
}

/**
 * The documents of the sample under its steps: four under « Saisir la demande » (a pile), the grid under the decision,
 * the opinion and the schedule under « Valider la demande » (none linked to a document yet), the balances under « Lire
 * le solde », and the board of the workshop as an image of the map, under no step. The page makes their thumbnails.
 */
async function documentsOfSample(page: Page, api: Api, mapId: string): Promise<void> {
  await openMap(page, mapId, code(1));
  // The layer Analyse, kept from one map to the next, would hide a part of this one behind its panel.
  const layer = page.getByRole('toolbar').getByRole('button', { name: label('ribbon.analysis'), exact: true });
  if (await layer.getAttribute('aria-pressed') === 'true') await layer.click();
  const map = await api.map(mapId);
  const under: readonly (readonly [number, readonly Illustration[]])[] = [
    [STEP.enter, ['blank', 'filled', 'proof', 'schedule']],
    [STEP.compliant, ['grid']],
    [STEP.approve, ['opinion', 'schedule']],
    [STEP.balance, ['balance']],
  ];
  for (const [number, which] of under) for (const one of which) await join(page, mapId, illustration(one), { stepId: stepIn(map, number).id });
  await join(page, mapId, illustration('board'), { kind: 'photo' });
  await page.reload();
  await expect(stepOf(page, code(1))).toBeVisible();
  await expect.poll(async () => ((await api.map(mapId)).attachments ?? []).every((image) => (image as { has_thumbnail?: boolean }).has_thumbnail === true), { timeout: 60_000 }).toBe(true);
  await zoomOut(page, 1);
}

/** Every thumbnail the strip shows is drawn from its picture. */
async function thumbsDrawn(page: Page, within: Locator = strip(page)): Promise<void> {
  const pictures = within.getByTestId('document-thumb').locator('img');
  await expect.poll(async () => await pictures.count() > 0 && await pictures.evaluateAll((all) => all.every((picture) => (picture as HTMLImageElement).complete && (picture as HTMLImageElement).naturalWidth > 0)), { timeout: 20_000 }).toBe(true);
}

/** The strip of the documents under the map, the pile of « Saisir la demande » opened in its tray (capture 77). */
async function documentStrip(page: Page): Promise<void> {
  await capture(page, '77-bandeau-documents', async () => {
    await expect(strip(page)).toBeVisible();
    await expect(strip(page).getByTestId('document-map-lot').getByTestId('document-thumb')).toHaveCount(1);
    await thumbsDrawn(page);
    const cell = strip(page).getByTestId('document-cell').filter({ has: page.locator(`[data-testid="document-lot"][data-step="${code(STEP.enter)}"]`) });
    await cell.getByTestId('document-pile').click();
    const tray = page.getByTestId('document-tray');
    await expect(tray).toBeVisible();
    await thumbsDrawn(page, tray);
    await shot(page, '77-bandeau-documents');
    await page.getByTestId('document-tray-close').click();
    await expect(tray).toHaveCount(0);
  });
}

/** The sheet of « Valider la demande » opened, then its first thumbnail clicked: the reading window stands beside the sheet, « 1 / 2 » (capture 78). */
async function readingWindow(page: Page): Promise<void> {
  await capture(page, '78-fenetre-de-lecture', async () => {
    await stepOf(page, code(STEP.approve)).click();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('sheet-state')).toBeVisible();
    await thumbsOf(page, code(STEP.approve)).first().click();
    const reading = page.getByTestId('reading-window');
    await expect(reading).toBeVisible();
    await expect(page.getByTestId('reading-title')).toContainText(code(STEP.approve));
    await expect(page.getByTestId('reading-position')).toHaveText('1 / 2');
    await expect.poll(() => page.getByTestId('reading-image').evaluate((image) => (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0)).toBe(true);
    await expect(page.getByTestId('reading-image')).not.toHaveClass(/is-waiting/);
    await shot(page, '78-fenetre-de-lecture');
    await page.getByTestId('reading-close').click();
    await expect(reading).toHaveCount(0);
    await page.getByTestId('sheet-close').click();
    await expect(page.getByTestId('sheet-panel')).toHaveCount(0);
  });
}

/** The thumbnail of the opinion of the manager under « Valider la demande », which produces one document and whose image no document has yet. */
const opinionThumb = (page: Page): Locator => thumbsOf(page, code(STEP.approve)).first();

/**
 * The menu of that thumbnail, its six lines (capture 79); then its line « Lier au document » is run, as the person would:
 * the opinion is linked to the document the step produces, for the sheet of capture 81.
 */
async function thumbMenu(page: Page): Promise<void> {
  const menu = page.getByTestId('menu-image');
  await capture(page, '79-associer-une-image', async () => {
    // The menu opens at the pointer: asked at the right edge of the thumbnail, it leaves its picture in sight.
    const thumb = await opinionThumb(page).boundingBox();
    if (thumb === null) throw new Error('The thumbnail of the opinion is not on the screen.');
    await page.mouse.click(thumb.x + thumb.width - 4, thumb.y + 8, { button: 'right' });
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('menuitem')).toHaveCount(6);
    await shot(page, '79-associer-une-image', undefined, true);
    await menu.locator('[data-testid^="menu-image-document:"]').click();
    await expect(menu).toHaveCount(0);
  });
}

/** The sheet of « Valider la demande », its outputs unfolded: the image linked to its document under it, with the two buttons, and « Images de l'étape » with the image no document has (capture 81). */
async function sheetImages(page: Page, api: Api, mapId: string): Promise<void> {
  await capture(page, '81-images-dans-la-fiche', async () => {
    const step = stepIn(await api.map(mapId), STEP.approve);
    await expect.poll(async () => ((await api.map(mapId)).attachments ?? []).filter((image) => image.step_id === step.id && image.document_id != null).length).toBe(1);
    await stepOf(page, code(STEP.approve)).click();
    await page.keyboard.press('Enter');
    const panel = page.getByTestId('sheet-panel');
    await expect(panel.getByTestId('sheet-state')).toBeVisible();
    const outputs = panel.getByTestId('sheet-fold-outputs');
    if (await outputs.getAttribute('aria-expanded') !== 'true') await outputs.click();
    const linked = panel.getByTestId('document-images').filter({ has: page.getByTestId('sheet-image') });
    await expect(linked).toHaveCount(1);
    await expect(linked.locator('[data-testid^="sheet-image-link-"]')).toBeVisible();
    await expect(linked.locator('[data-testid^="sheet-image-add-"]')).toBeVisible();
    const own = panel.getByTestId('sheet-step-images');
    await expect(own.getByTestId('sheet-image')).toHaveCount(1);
    await expect.poll(() => panel.getByTestId('sheet-image').locator('img').evaluateAll((all) => all.length === 2 && all.every((picture) => (picture as HTMLImageElement).complete && (picture as HTMLImageElement).naturalWidth > 0))).toBe(true);
    await linked.scrollIntoViewIfNeeded();
    await wholeDialog(page, panel, () => shot(page, '81-images-dans-la-fiche'), own);
    await panel.getByTestId('sheet-close').click();
    await expect(panel).toHaveCount(0);
  });
}

/** What an AI would answer from the board of the workshop: the lane of the step, a lane the map does not have, six steps and their five arrows. */
function boardAnswer(map: MapRead): string {
  const approve = stepIn(map, STEP.approve);
  const lane = map.lanes.find((candidate) => candidate.id === approve.lane_id);
  if (lane === undefined) throw new Error(`No lane for ${approve.code}.`);
  const { new_lane: newLane, steps } = NEW.photo;
  const read: readonly (readonly [string, string])[] = [['a', steps.open], ['a', steps.schedule], ['b', steps.balance], ['a', steps.decide], ['a', steps.sign], ['b', steps.file]];
  return JSON.stringify({
    format: PRODUCT, version: '1.7', project: { name: approve.label, language: LANGUAGE },
    map: {
      lanes: [{ id: 'a', name: lane.name, type: 'person' }, { id: 'b', name: newLane, type: 'department' }],
      steps: read.map(([laneId, text], index) => ({ id: `t${String(index + 1)}`, lane: laneId, label: text, type: 'task', column: index })),
      flows: read.slice(1).map((_, index) => ({ source: `t${String(index + 1)}`, target: `t${String(index + 2)}` })),
    },
  });
}

/**
 * The direct way answered by the scene, in the place of the host: its state said open towards the provider of capture
 * 28, the other parts as the host gives them; its sending answered at once by the reply given. Nothing leaves the
 * computer and no AI is called. The preview that follows is asked of the real host.
 */
async function answerDirectWay(page: Page, reply: string): Promise<() => Promise<void>> {
  const handler = async (route: Route): Promise<void> => {
    if (route.request().method() === 'GET') {
      const told = await (await route.fetch()).json() as Record<string, unknown>;
      const ceiling = typeof told.max_output_tokens === 'number' ? told.max_output_tokens : 0;
      await route.fulfill({ json: { ...told, available: true, reason: null, ...PROVIDER, max_output_tokens: Math.max(ceiling, 16_000) } });
    } else await route.fulfill({ status: 200, contentType: 'application/x-ndjson', body: `${JSON.stringify({ type: 'reply', raw_text: reply })}\n` });
  };
  await page.route(DIRECT_WAY, handler);
  return () => page.unroute(DIRECT_WAY, handler);
}

/**
 * « Détailler depuis une photo » on « Valider la demande », chosen alone: the board of the workshop sent by the direct
 * way, the preview of the host with a lane of the map and a new one to check, the photo kept by default (capture 80).
 * The dialog is left: nothing is written.
 */
async function photoDetail(page: Page, api: Api, mapId: string): Promise<void> {
  await capture(page, '80-photo-detail', async () => {
    const restore = await answerDirectWay(page, boardAnswer(await api.map(mapId)));
    try {
      await stepOf(page, code(STEP.approve)).click();
      await page.getByTestId('ribbon-photo').click();
      const dialog = page.getByTestId('photo-detail');
      await expect(dialog).toBeVisible();
      await dialog.getByTestId('capture-direct-file').setInputFiles(illustration('board'));
      await expect(dialog.getByTestId('capture-direct-photos').locator('li')).toHaveCount(1);
      await dialog.getByTestId('capture-direct-send').click();
      await expect(dialog.getByTestId('photo-detail-preview')).toBeVisible();
      await expect(dialog.getByTestId('photo-detail-target')).toContainText(code(STEP.approve));
      const lanes = dialog.getByTestId('photo-detail-lanes').locator('li');
      await expect(lanes).toHaveCount(2);
      await expect(lanes.nth(1)).toContainText(label('photo_detail.lane_review'));
      await expect(dialog.getByTestId('photo-detail-replaced')).toHaveCount(0);
      await expect(dialog.getByTestId('photo-detail-keep')).toBeChecked();
      await expect(dialog.getByTestId('photo-detail-confirm')).toBeEnabled();
      await wholeDialog(page, dialog, () => shot(page, '80-photo-detail'));
      await dialog.getByTestId('photo-detail-cancel').click();
      await expect(dialog).toHaveCount(0);
    } finally {
      await restore();
    }
  });
}

/** The captures of the 3.7, the very last of the run, on a sample made again: its documents joined, then the five screens. */
export async function scenes37(page: Page, api: Api): Promise<void> {
  const mapId = await freshSample(page, api);
  await documentsOfSample(page, api, mapId);
  await documentStrip(page);
  await readingWindow(page);
  await thumbMenu(page);
  await sheetImages(page, api, mapId);
  await photoDetail(page, api, mapId);
}
