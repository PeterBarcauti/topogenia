// photo-detail-37.spec.ts
// The detail of a step filled from a photo of a whiteboard, in a real browser with the fake AI provider of the journeys (3.7, lot B): the button of the ribbon and its reason, nothing sent before « Envoyer », the preview, the writing that opens the new detail with its photo kept, one Ctrl+Z from the map of the step; a detail already filled and its replacement announced; a lane the map does not have; a photo small and dark, warned of and sent all the same; no provider, by copy and paste; a map that only reads.

import type { Locator, Page } from '@playwright/test';
import type { Api } from './support/api.ts';
import { bytesAt, layOut, shot, watch, type Laid } from './support/documents.ts';
import { chooseProcessLanguage, expect, openMap, stepOf, test } from './support/journey.ts';
import { toasts } from './support/map-editing.ts';
import { drawn, showsHalves, strip, type Picture } from './support/pictures.ts';
import { text } from './support/texts.ts';

/** A fictitious key: the provider of the journeys answers without calling anyone. */
const KEY = 'sk-ant-fictive-photo-0000';

/** The model the fake provider reads a lane unknown of the map for (`JourneyConnector.UnknownLaneModel`). */
const UNKNOWN_LANE = 'capture-unknown-lane';

const CAPTURE = /\/api\/maps\/[^/]+\/assistant\/capture$/;

async function provider(api: Api, connector: 'anthropic' | 'none', model: string | null = null): Promise<void> {
  const settings = await api.get<{ version: number }>('/api/admin/assistant');
  await api.send('PUT', '/api/admin/assistant', { connector, model, secret: connector === 'anthropic' ? KEY : null, allowed_classifications: ['internal'] }, settings.version);
}

/** Two tasks in the lane « Acteur 1 », the lane « Support » under it: the names the fake provider reads on its whiteboard. */
async function scene(page: Page, api: Api): Promise<Laid> {
  const laid = await layOut(api, 'PHO', 'Réception', ['Réceptionner la livraison', 'Classer le bon']);
  await openMap(page, laid.mapId, 'PHO-E001');
  return laid;
}

/** A sharp photo of a whiteboard, as a phone takes it. */
const board = (page: Page, name = 'tableau.jpg'): Promise<Picture> => drawn(page, name, 'image/jpeg', 2000, 1500, 'board');

const dialog = (page: Page): Locator => page.getByTestId('photo-detail');

/** The dialog opened on a step chosen, or on the detail shown when no code is given. */
async function ask(page: Page, code?: string): Promise<Locator> {
  if (code !== undefined) await stepOf(page, code).click();
  await page.getByTestId('ribbon-photo').click();
  await expect(dialog(page)).toBeVisible();
  return dialog(page);
}

/** A photo chosen and sent: the preview of what the host would write is shown. */
async function read(page: Page, photo: Picture): Promise<void> {
  await dialog(page).getByTestId('capture-direct-file').setInputFiles(photo);
  await expect(dialog(page).getByTestId('capture-direct-photos').locator('li')).toHaveCount(1);
  await dialog(page).getByTestId('capture-direct-send').click();
  await expect(dialog(page).getByTestId('photo-detail-preview')).toBeVisible();
}

/** The detail of a step of the map, as the host holds it: its identifier, or null. */
async function detailOf(laid: Laid, index: number): Promise<string | null> {
  return (await laid.read()).steps.find((step) => step.id === laid.steps[index])?.sub_map_id ?? null;
}

/** The identifier of the map shown, read from its address. */
const shownMap = (page: Page): string => /\/maps\/([^/?#]+)/.exec(page.url())?.[1] ?? '';

test('an empty detail is filled from a photo: nothing leaves before « Envoyer », the preview, the new detail opened with its photo, one Ctrl+Z from the map of the step', async ({ page, api }, testInfo) => {
  await provider(api, 'anthropic');
  const laid = await scene(page, api);
  const seen = watch(page);
  const sent: string[] = [];
  page.on('request', (request) => { if (CAPTURE.test(new URL(request.url()).pathname) && request.method() === 'POST') sent.push(request.url()); });
  const button = page.getByTestId('ribbon-photo');

  await test.step('no step chosen, then a start: the button is greyed and says why; the menu of a step has no line for it', async () => {
    await expect(button).toHaveAttribute('aria-disabled', 'true');
    await expect(button).toHaveAttribute('title', new RegExp(text('photo_detail.reason.no_step')));
    await stepOf(page, 'PHO-E001').click({ button: 'right' });
    await expect(page.getByTestId('menu-step')).toBeVisible();
    await expect(page.getByTestId('menu-step')).not.toContainText(text('photo_detail.button'));
    await page.keyboard.press('Escape');
  });

  await test.step('one task chosen: the dialog, its copy and paste folded, its button waiting for a preview; the photo chosen leaves at « Envoyer » only', async () => {
    const box = await ask(page, 'PHO-E001');
    await expect(box).toHaveAccessibleName(text('photo_detail.title', { label: 'Réceptionner la livraison' }));
    await expect(box.getByTestId('photo-detail-paste-way')).not.toHaveAttribute('open', '');
    await expect(box.getByTestId('photo-detail-confirm')).toBeDisabled();
    await box.getByTestId('capture-direct-file').setInputFiles(await board(page));
    await expect(box.getByTestId('capture-direct-photos').locator('li')).toHaveCount(1);
    await expect(box.getByTestId('capture-quality').locator('li')).toHaveCount(0);
    await expect(box.getByTestId('capture-direct-confirm')).toBeVisible();
    expect(sent).toEqual([]);
    await box.getByTestId('capture-direct-send').click();
    await expect(box.getByTestId('photo-detail-preview')).toBeVisible();
    expect(sent).toHaveLength(1);
  });

  await test.step('the preview: the step, what will be created, each lane read and the lane of the map it copies, no replacement, the photo kept by default', async () => {
    const box = dialog(page);
    await expect(box.getByTestId('photo-detail-target')).toHaveText(text('photo_detail.target', { code: 'PHO-E001', label: 'Réceptionner la livraison' }));
    await expect(box.getByTestId('photo-detail-warning')).toHaveText(text('photo_detail.warning'));
    await expect(box.getByTestId('photo-detail-lanes').locator('li')).toHaveText([
      text('photo_detail.lane_matched', { name: 'Acteur 1', matched: 'Acteur 1' }), text('photo_detail.lane_matched', { name: 'Support', matched: 'Support' }),
    ]);
    await expect(box.getByTestId('photo-detail-preview')).toContainText('Photos lues : 1.');
    await expect(box.getByTestId('photo-detail-replaced')).toHaveCount(0);
    await expect(box.getByTestId('photo-detail-keep')).toBeChecked();
    await expect(box.getByTestId('photo-detail-confirm')).toHaveText(text('photo_detail.fill'));
    await shot(page, testInfo, 'B-detail-vide-apercu');
    await box.getByTestId('photo-detail-confirm').click();
  });

  await test.step('written: the new detail is shown at once, its four steps, its photo among the images of the map, and the notice says how to undo', async () => {
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.getByText('Recevoir le colis')).toBeVisible();
    const detail = await detailOf(laid, 0);
    expect(detail).not.toBeNull();
    expect(shownMap(page)).toBe(detail);
    await expect(toasts(page)).toContainText('Détail rempli. Étapes : 4.');
    const written = await api.map(detail ?? '');
    expect(written.steps.map((step) => step.label)).toEqual(['Recevoir le colis', 'Contrôler le bon de livraison', 'Ranger le colis', 'Mettre à jour le stock']);
    expect((written.attachments ?? []).length).toBe(1);
    await expect(strip(page).getByTestId('document-map-lot').getByTestId('document-thumb')).toHaveCount(1);
    await strip(page).getByTestId('document-map-lot').getByTestId('document-thumb').click();
    await expect.poll(() => page.getByTestId('reading-image').evaluate((image) => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await shot(page, testInfo, 'B-detail-rempli-photo-a-cote');
    await page.keyboard.press('Escape');
  });

  await test.step('back on the map of the step, one Ctrl+Z takes the detail and its photo away; Ctrl+Y puts them back', async () => {
    await page.keyboard.press('Alt+ArrowUp');
    await expect(stepOf(page, 'PHO-E001')).toBeVisible();
    await page.keyboard.press('Control+z');
    await expect.poll(() => detailOf(laid, 0)).toBeNull();
    await page.keyboard.press('Control+y');
    await expect.poll(async () => (await detailOf(laid, 0)) !== null).toBe(true);
    const back = await api.map((await detailOf(laid, 0)) ?? '');
    expect([back.steps.length, (back.attachments ?? []).length]).toEqual([4, 1]);
  });
  // The photo kept is written by the host with the detail, without thumbnail: the strip asks for it once before the page makes it (one 404, said in the report of the journeys).
  expect(seen.faults.filter((fault) => fault !== 'GET /api/attachments/{id}/thumbnail 404')).toEqual([]);
  expect(seen.faults.length).toBeLessThanOrEqual(2);
});

test('a detail already filled: the replacement is announced with what it removes, the red button replaces it, one Ctrl+Z brings the former detail back whole', async ({ page, api }, testInfo) => {
  await provider(api, 'anthropic');
  const laid = await scene(page, api);
  await ask(page, 'PHO-E001');
  await read(page, await board(page));
  await dialog(page).getByTestId('photo-detail-confirm').click();
  await expect(page.getByText('Recevoir le colis')).toBeVisible();
  const former = (await detailOf(laid, 0)) ?? '';
  const formerSteps = (await api.map(former)).steps.map((step) => step.id).sort();

  await test.step('from inside the detail, nothing chosen: the dialog is for the step above and says what will be replaced', async () => {
    await page.getByTestId('map-canvas').click({ position: { x: 700, y: 400 } });
    const box = await ask(page);
    await expect(box).toHaveAccessibleName(text('photo_detail.title', { label: 'Réceptionner la livraison' }));
    await read(page, await board(page, 'tableau-2.jpg'));
    await expect(box.getByTestId('photo-detail-replaced')).toHaveText(text('photo_detail.replaced', { steps: 4, maps: 1, notes: 0, images: 1 }));
    await expect(box.getByTestId('photo-detail-confirm')).toHaveText(text('photo_detail.replace'));
    await expect(box.getByTestId('photo-detail-confirm')).toHaveClass(/danger/);
    await shot(page, testInfo, 'B-detail-plein-remplacement-annonce');
    await box.getByTestId('photo-detail-confirm').click();
  });

  await test.step('the new detail is shown, another map than the former one; one Ctrl+Z from the map of the step restores the former one, its steps and its photo', async () => {
    await expect(dialog(page)).toHaveCount(0);
    await expect.poll(async () => { const now = await detailOf(laid, 0); return now !== null && now !== former; }).toBe(true);
    await expect.poll(async () => shownMap(page) === (await detailOf(laid, 0))).toBe(true);
    await expect(page.getByText('Recevoir le colis')).toBeVisible();
    await expect(page.getByText(/introuvable/i)).toHaveCount(0);
    await page.keyboard.press('Alt+ArrowUp');
    await expect(stepOf(page, 'PHO-E001')).toBeVisible();
    await page.keyboard.press('Control+z');
    await expect.poll(() => detailOf(laid, 0)).toBe(former);
    const restored = await api.map(former);
    expect(restored.steps.map((step) => step.id).sort()).toEqual(formerSteps);
    expect((restored.attachments ?? []).length).toBe(1);
  });
});

test('a lane the map does not have is said new in the preview and is created in the detail; the box unticked, no photo is kept', async ({ page, api }, testInfo) => {
  await provider(api, 'anthropic', UNKNOWN_LANE);
  const laid = await scene(page, api);
  const box = await ask(page, 'PHO-E002');
  await read(page, await board(page));
  const lanes = box.getByTestId('photo-detail-lanes').locator('li');
  await expect(lanes).toHaveCount(2);
  await expect(lanes.nth(0)).toHaveText(text('photo_detail.lane_matched', { name: 'Acteur 1', matched: 'Acteur 1' }));
  // A lane the map does not have is new, and marked to check: the person reads it before writing.
  await expect(lanes.nth(1)).toContainText(text('photo_detail.lane_new', { name: 'Magasin' }));
  await expect(lanes.nth(1)).toContainText(text('photo_detail.lane_review'));
  await shot(page, testInfo, 'B-couloir-inconnu');
  await box.getByTestId('photo-detail-keep').uncheck();
  await box.getByTestId('photo-detail-confirm').click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByText('Ranger le colis')).toBeVisible();
  const written = await api.map((await detailOf(laid, 1)) ?? '');
  expect(written.lanes.map((lane) => lane.name)).toEqual(['Acteur 1', 'Magasin']);
  expect(written.attachments ?? []).toEqual([]);
});

test('a photo small and dark: the dialog warns of each fault, and the photo is sent and read all the same', async ({ page, api }, testInfo) => {
  await provider(api, 'anthropic');
  await scene(page, api);
  const box = await ask(page, 'PHO-E001');
  await box.getByTestId('capture-direct-file').setInputFiles(await drawn(page, 'sombre.jpg', 'image/jpeg', 800, 600, 'dim'));
  const warning = box.getByTestId('capture-quality');
  await expect(warning).toContainText(text('capture.quality.title'));
  await expect(warning).toContainText(text('capture.quality.small', { number: 1 }));
  await expect(warning).toContainText(text('capture.quality.dark', { number: 1 }));
  await shot(page, testInfo, 'B-photo-de-mauvaise-qualite');
  await expect(box.getByTestId('capture-direct-send')).toBeEnabled();
  await box.getByTestId('capture-direct-send').click();
  await expect(box.getByTestId('photo-detail-preview')).toBeVisible();
  await expect(box.getByTestId('photo-detail-confirm')).toBeEnabled();
});

test('no provider configured: the button stays, the dialog says why nothing is sent and opens the copy and paste; an answer pasted is previewed and written, without any photo', async ({ page, api }, testInfo) => {
  const laid = await scene(page, api);
  const calls: string[] = [];
  page.on('request', (request) => { if (CAPTURE.test(new URL(request.url()).pathname) && request.method() === 'POST') calls.push(request.url()); });
  const box = await ask(page, 'PHO-E001');
  await expect(box.getByTestId('capture-direct-closed')).toContainText(text('capture.brief.closed.no_provider'));
  await expect(box.getByTestId('photo-detail-paste-way')).toHaveAttribute('open', '');
  await expect(box.getByTestId('capture-direct-send')).toHaveCount(0);
  await shot(page, testInfo, 'B-sans-fournisseur');
  const answer = JSON.stringify({
    format: text('app.name').toLowerCase(), version: '1.7', generated_by: 'Capture de tableau blanc', project: { name: 'Tableau', language: 'fr' },
    map: {
      lanes: [{ id: 'a', name: 'Acteur 1', type: 'person' }],
      steps: [{ id: 't1', lane: 'a', label: 'Ouvrir le colis', type: 'task', column: 0 }, { id: 't2', lane: 'a', label: 'Compter les pièces', type: 'task', column: 1 }],
      flows: [{ source: 't1', target: 't2' }],
    },
  });
  await box.getByRole('textbox', { name: text('capture.paste') }).fill(answer);
  await expect(box.getByTestId('photo-detail-preview')).toBeVisible();
  await expect(box.getByTestId('photo-detail-keep')).toHaveCount(0);
  await box.getByTestId('photo-detail-confirm').click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByText('Compter les pièces')).toBeVisible();
  const written = await api.map((await detailOf(laid, 0)) ?? '');
  expect([written.steps.length, (written.attachments ?? []).length]).toEqual([2, 0]);
  expect(calls).toEqual([]);
});

test('a map that only reads (its process shown in another language) has no button to detail from a photo', async ({ page, api }) => {
  await provider(api, 'anthropic');
  await scene(page, api);
  await expect(page.getByTestId('ribbon-photo')).toBeVisible();
  await chooseProcessLanguage(page, 'en');
  await stepOf(page, 'PHO-E001').click();
  await expect(page.getByTestId('ribbon-photo')).toHaveCount(0);
  await chooseProcessLanguage(page, 'fr');
  await expect(page.getByTestId('ribbon-photo')).toBeVisible();
});

test('the pixels of a photo are read for true: a clear and sharp board is warned of nothing; a small one, a dark one, a blurred one are each warned of their own fault', async ({ page, api }) => {
  await provider(api, 'anthropic');
  await scene(page, api);
  const box = await ask(page, 'PHO-E001');
  const faults = box.getByTestId('capture-quality').locator('li');
  const cases = [
    { photo: await drawn(page, 'net.jpg', 'image/jpeg', 2000, 1500, 'board'), said: [] },
    { photo: await drawn(page, 'petit.jpg', 'image/jpeg', 900, 675, 'board'), said: [text('capture.quality.small', { number: 1 })] },
    { photo: await drawn(page, 'sombre.jpg', 'image/jpeg', 2000, 1500, 'dim'), said: [text('capture.quality.dark', { number: 1 })] },
    { photo: await drawn(page, 'flou.jpg', 'image/jpeg', 2000, 1500, 'blurred'), said: [text('capture.quality.blurred', { number: 1 })] },
  ];
  for (const { photo, said } of cases) {
    await box.getByTestId('capture-direct-file').setInputFiles(photo);
    await expect(box.getByTestId('capture-direct-photos').locator('li')).toHaveCount(1);
    await expect(faults, photo.name).toHaveText(said);
    await box.getByTestId('capture-direct-remove-1').click();
    await expect(box.getByTestId('capture-direct-photos').locator('li')).toHaveCount(0);
  }
});

test('the photo that leaves is a true picture: what the provider receives and what the detail keeps show the two colours of the photo chosen, each at its place', async ({ page, api }) => {
  await provider(api, 'anthropic');
  const laid = await scene(page, api);
  const bodies: string[] = [];
  page.on('request', (request) => { if (CAPTURE.test(new URL(request.url()).pathname) && request.method() === 'POST') bodies.push(request.postData() ?? ''); });
  await ask(page, 'PHO-E001');
  await read(page, await drawn(page, 'deux-couleurs.jpg', 'image/jpeg', 2000, 1500, 'halves'));
  // The request holds the photo in base64: the longest text of its body.
  const texts = (bodies[0] ?? '').match(/"[A-Za-z0-9+/=]{2000,}"/g) ?? [];
  expect(texts).toHaveLength(1);
  expect(await showsHalves(page, Buffer.from((texts[0] ?? '').slice(1, -1), 'base64'), 'image/jpeg')).toBe(true);
  await dialog(page).getByTestId('photo-detail-confirm').click();
  await expect(page.getByText('Recevoir le colis')).toBeVisible();
  const kept = (await api.map((await detailOf(laid, 0)) ?? '')).attachments ?? [];
  expect(kept).toHaveLength(1);
  const content = await bytesAt(page, `/api/attachments/${kept[0]?.id ?? ''}/content`);
  expect([content.status, await showsHalves(page, content.bytes, content.type)]).toEqual([200, true]);
});

test('the step deleted by a colleague after the preview: the writing is refused in words, the button no longer writes, and the step is gone from the map once the dialog is closed', async ({ page, api }, testInfo) => {
  await provider(api, 'anthropic');
  const laid = await scene(page, api);
  const box = await ask(page, 'PHO-E002');
  await read(page, await board(page));
  const step = (await laid.read()).steps.find((candidate) => candidate.id === laid.steps[1]);
  await api.send('DELETE', `/api/steps/${laid.steps[1] ?? ''}`, undefined, step?.version);
  const writes: number[] = [];
  page.on('response', (response) => { if (/\/photo-detail$/.test(new URL(response.url()).pathname)) writes.push(response.status()); });
  await box.getByTestId('photo-detail-confirm').click();
  await expect(box.getByTestId('photo-detail-error')).toBeVisible();
  await expect(box.getByTestId('photo-detail-confirm')).toBeDisabled();
  expect(writes).toEqual([404]);
  await shot(page, testInfo, 'B-etape-supprimee-apres-l-apercu');
  await box.getByTestId('photo-detail-cancel').click();
  await expect(dialog(page)).toHaveCount(0);
  // The map was read again: the step the colleague deleted is no ghost on it.
  await expect(stepOf(page, 'PHO-E002')).toHaveCount(0);
  await expect(stepOf(page, 'PHO-E001')).toBeVisible();
});
