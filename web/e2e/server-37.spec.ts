// server-37.spec.ts
// The 3.7 with two facilitators at once, in server mode on SQL Server (lot A, journey P5, and lot B): two browsers under two accounts make their thumbnails together, move the same image (the second is told the map changed and reads it again), and detail steps from a photo while the colleague deletes the step after the preview, writes the same detail at the same moment, or takes the role away. The second account is named by the header of the launcher of the journeys (`JourneyLogin`), never by the product.

// Written, never played: the trials of the server mode of the 3.7 are put off to the 4.0 by a decision of the project owner (register `DETTE_SERVEUR_4.0.md`), and are skipped outside `E2E_MODE=server`.

import type { Browser, BrowserContext, Locator, Page } from '@playwright/test';
import type { Api } from './support/api.ts';
import { imagesOf, shot, watch } from './support/documents.ts';
import { expect, openMap, stepOf, test } from './support/journey.ts';
import { toasts } from './support/map-editing.ts';
import { drawn, join, png, thumbsOf } from './support/pictures.ts';
import { BASE_URL, MODE } from './support/run.ts';
import { text } from './support/texts.ts';

const SERVER_ONLY = 'Two accounts at once belong to the server mode (SQL Server, Negotiate).';

/** The second facilitator, a fictitious login the launcher signs in for the browser that names it. */
const COLLEAGUE = 'TEST\\animatrice';

const KEY = 'sk-ant-fictive-server-0000';

interface Scene {
  readonly projectId: string;
  readonly mapId: string;
  readonly steps: readonly string[];
  readonly other: BrowserContext;
  readonly colleague: Page;
}

/** A project of three tasks with both accounts as facilitators, its map open in the browser of each. */
async function scene(browser: Browser, page: Page, api: Api, code: string): Promise<Scene> {
  const created = await api.send<{ id: string; root_map_id: string }>('POST', '/api/projects', {
    code, name: 'À deux', source_language: 'fr', translations: null, description: null, shared_folder: null, classification: null,
    sharing_group_label: null, members: [{ login: COLLEAGUE, role: 'facilitator', is_sponsor: false, is_key_contributor: false }],
  });
  const mapId = created.root_map_id;
  const lane = (await api.map(mapId)).lanes[0]?.id ?? '';
  await api.lane(mapId, 'Support');
  const steps: string[] = [];
  for (const [column, label] of ['Recevoir le colis', 'Contrôler le colis', 'Ranger le colis'].entries()) steps.push(await api.step(mapId, lane, column, label));
  const other = await browser.newContext({ baseURL: BASE_URL, ignoreHTTPSErrors: true, viewport: { width: 1366, height: 768 }, extraHTTPHeaders: { 'X-E2E-Login': COLLEAGUE } });
  const colleague = await other.newPage();
  await openMap(page, mapId, `${code}-E001`);
  await openMap(colleague, mapId, `${code}-E001`);
  return { projectId: created.id, mapId, steps, other, colleague };
}

async function provider(api: Api): Promise<void> {
  const settings = await api.get<{ version: number }>('/api/admin/assistant');
  await api.send('PUT', '/api/admin/assistant', { connector: 'anthropic', model: null, secret: KEY, allowed_classifications: ['internal'] }, settings.version);
}

/** The dialog of the photo opened on a step, a photo sent, its preview shown. */
async function previewed(page: Page, code: string): Promise<Locator> {
  await stepOf(page, code).click();
  await page.getByTestId('ribbon-photo').click();
  const dialog = page.getByTestId('photo-detail');
  await dialog.getByTestId('capture-direct-file').setInputFiles(await drawn(page, 'tableau.jpg', 'image/jpeg', 2000, 1500, 'board'));
  await dialog.getByTestId('capture-direct-send').click();
  await expect(dialog.getByTestId('photo-detail-preview')).toBeVisible();
  return dialog;
}

/** An image moved to another step by the menu of its thumbnail. */
async function moveTo(page: Page, from: string, typed: string): Promise<void> {
  await thumbsOf(page, from).first().click({ button: 'right' });
  await page.getByTestId('menu-image-move').click();
  await page.getByTestId('link-step-input').fill(typed);
  await page.getByTestId('link-step-confirm').click();
}

const detailOf = async (api: Api, mapId: string, stepId: string): Promise<string | null> => (await api.map(mapId)).steps.find((step) => step.id === stepId)?.sub_map_id ?? null;

/** Nothing the host answered was a fault of its own, nor a write refused for want of a version. */
const broken = (faults: readonly string[]): string[] => faults.filter((fault) => / (500|428)$/.test(fault) || fault.startsWith('pageerror') || fault.startsWith('console'));

test('P5: two facilitators make the thumbnails together and move the same image: the second is told the map changed, and sees the image where the first put it', async ({ browser, page, api }, testInfo) => {
  test.skip(MODE !== 'server', SERVER_ONLY);
  const { mapId, steps, other, colleague } = await scene(browser, page, api, 'SRV');
  await join(page, mapId, png('bordereau.png', 900, 1200, 2), { stepId: steps[0] ?? '' });
  await join(page, mapId, png('colis.png', 1200, 800, 5), { stepId: steps[0] ?? '' });
  const structure = (await api.get<{ version: number }>(`/api/maps/${mapId}`)).version;
  const [mine, theirs] = [watch(page), watch(colleague)];

  await test.step('both read the map at once: the thumbnails are made once each, no fault of the host, the map not said changed', async () => {
    await Promise.all([page.reload(), colleague.reload()]);
    await expect(thumbsOf(page, 'SRV-E001')).toHaveCount(2);
    await expect(thumbsOf(colleague, 'SRV-E001')).toHaveCount(2);
    await expect.poll(async () => imagesOf(await api.map(mapId)).every((image) => image.has_thumbnail === true), { timeout: 30_000 }).toBe(true);
    expect((await api.get<{ version: number }>(`/api/maps/${mapId}`)).version).toBe(structure);
    expect([broken(mine.faults), broken(theirs.faults)]).toEqual([[], []]);
  });

  await test.step('the first moves the image to E002; the second, who still shows it under E001, moves it to E003: refused, said, and read again', async () => {
    await moveTo(page, 'SRV-E001', 'E002');
    await expect(thumbsOf(page, 'SRV-E002')).toHaveCount(1);
    await moveTo(colleague, 'SRV-E001', 'E003');
    await expect(toasts(colleague)).toContainText(text('documents.link.stale'));
    await expect(thumbsOf(colleague, 'SRV-E002')).toHaveCount(1);
    await expect(thumbsOf(colleague, 'SRV-E003')).toHaveCount(0);
    expect(imagesOf(await api.map(mapId)).filter((image) => image.step_id === steps[2])).toEqual([]);
    expect(theirs.faults.filter((fault) => fault.endsWith(' 409'))).toHaveLength(1);
    expect([broken(mine.faults), broken(theirs.faults)]).toEqual([[], []]);
    await shot(colleague, testInfo, 'S-P5-deplacement-concurrent');
  });
  await other.close();
});

test('lot B at two: the step deleted by the colleague after the preview, then the role taken away: each refusal is said and the button no longer writes', async ({ browser, page, api }, testInfo) => {
  test.skip(MODE !== 'server', SERVER_ONLY);
  await provider(api);
  const { projectId, mapId, steps, other, colleague } = await scene(browser, page, api, 'DEU');

  await test.step('the colleague previews the detail of E001; the step is deleted meanwhile: the writing is refused in words, nothing is created', async () => {
    const dialog = await previewed(colleague, 'DEU-E001');
    const step = (await api.map(mapId)).steps.find((candidate) => candidate.id === steps[0]);
    await api.send('DELETE', `/api/steps/${steps[0] ?? ''}`, undefined, step?.version);
    await dialog.getByTestId('photo-detail-confirm').click();
    await expect(dialog.getByTestId('photo-detail-error')).toBeVisible();
    await expect(dialog.getByTestId('photo-detail-confirm')).toBeDisabled();
    await shot(colleague, testInfo, 'S-B-etape-supprimee-apres-l-apercu');
    await dialog.getByTestId('photo-detail-cancel').click();
    await expect(stepOf(colleague, 'DEU-E001')).toHaveCount(0);
  });

  await test.step('the colleague previews the detail of E002; her role is taken away: the writing is refused, said, and the same click writes nothing', async () => {
    const dialog = await previewed(colleague, 'DEU-E002');
    const project = await api.get<{ version: number; members: { login: string; role: string; is_sponsor: boolean; is_key_contributor: boolean }[] }>(`/api/projects/${projectId}`);
    const kept = project.members.filter((member) => member.login.toLowerCase() !== COLLEAGUE.toLowerCase());
    await api.send('PUT', `/api/projects/${projectId}/members`, kept.map(({ login, role, is_sponsor, is_key_contributor }) => ({ login, role, is_sponsor, is_key_contributor })), project.version);
    const writes: number[] = [];
    colleague.on('response', (response) => { if (/\/photo-detail$/.test(new URL(response.url()).pathname)) writes.push(response.status()); });
    await dialog.getByTestId('photo-detail-confirm').click();
    await expect(dialog.getByTestId('photo-detail-error')).toBeVisible();
    await expect(dialog.getByTestId('photo-detail-confirm')).toBeDisabled();
    expect(writes).toEqual([403]);
    expect(await detailOf(api, mapId, steps[1] ?? '')).toBeNull();
    await shot(colleague, testInfo, 'S-B-role-retire');
  });
  await other.close();
});

test('lot B at two: the same detail written by both at the same moment: one detail is created, the other writing is refused and its dialog then announces the replacement', async ({ browser, page, api }, testInfo) => {
  test.skip(MODE !== 'server', SERVER_ONLY);
  await provider(api);
  const { mapId, steps, other, colleague } = await scene(browser, page, api, 'SIM');
  const [mine, theirs] = [watch(page), watch(colleague)];
  const [first, second] = [await previewed(page, 'SIM-E002'), await previewed(colleague, 'SIM-E002')];
  await Promise.all([first.getByTestId('photo-detail-confirm').click(), second.getByTestId('photo-detail-confirm').click()]);

  // One writing wins: its dialog closes on the new detail. The other is refused (409), asks its preview again and announces what it would now replace.
  await expect.poll(async () => (await first.count()) + (await second.count())).toBe(1);
  const detail = await detailOf(api, mapId, steps[1] ?? '');
  expect(detail).not.toBeNull();
  expect((await api.map(detail ?? '')).steps).toHaveLength(4);
  const [winner, loser] = (await first.count()) === 0 ? [page, colleague] : [colleague, page];
  expect(/\/maps\/([^/?#]+)/.exec(winner.url())?.[1]).toBe(detail);
  const waiting = loser.getByTestId('photo-detail');
  await expect(waiting.getByTestId('photo-detail-replaced')).toBeVisible();
  await expect(waiting.getByTestId('photo-detail-confirm')).toHaveText(text('photo_detail.replace'));
  expect(await detailOf(api, mapId, steps[1] ?? '')).toBe(detail);
  await shot(loser, testInfo, 'S-B-deux-ecritures-simultanees');
  expect([broken(mine.faults), broken(theirs.faults)]).toEqual([[], []]);
  await other.close();
});
