// photo-detail-37-rules.spec.ts
// The rules that hold « Détailler depuis une photo » in a real browser (3.7, lot B, sections 3 to 6 of its grid): a board that is no process said above what it replaces, a classification the settings of the AI refuse named as it is with the copy and paste left open, the lanes read matched with those of the map (a name in capitals, a system read with a headcount, two lanes under one name, a lane unknown, a board without bands), the notice of a map deeper than advised and the maximal level, a frame of remainder still open on the detail.

import { readFileSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import type { Api, MapRead } from './support/api.ts';
import { layOut, output, receive, shot, type Laid } from './support/documents.ts';
import { expect, openMap, stepOf, test } from './support/journey.ts';
import { toasts } from './support/map-editing.ts';
import { drawn } from './support/pictures.ts';
import { text } from './support/texts.ts';

/** A fictitious key: the provider of the journeys answers without calling anyone. */
const KEY = 'sk-ant-fictive-photo-0000';

const CAPTURE = /\/api\/maps\/[^/]+\/assistant\/capture$/;

/** The words of the host for a refusal, in French, read from its own file. */
const hostWords = (code: string): string => (JSON.parse(readFileSync(new URL('../../src/Topogenia.Host/Errors/messages.fr.json', import.meta.url), 'utf-8')) as Record<string, string>)[code] ?? '';

async function provider(api: Api): Promise<void> {
  const settings = await api.get<{ version: number }>('/api/admin/assistant');
  await api.send('PUT', '/api/admin/assistant', { connector: 'anthropic', model: null, secret: KEY, allowed_classifications: ['internal'] }, settings.version);
}

interface LaneRead {
  readonly id: string;
  readonly name: string;
  readonly type?: string;
  readonly headcount?: number;
  readonly needs_review?: boolean;
}

/** An answer as an AI gives it for a board: its lanes, and its steps in a chain, each in the lane named. */
function answer(lanes: readonly LaneRead[], steps: readonly (readonly [label: string, lane: string])[], notes: readonly string[] = []): string {
  const ids = steps.map((_, index) => `t${String(index + 1)}`);
  return JSON.stringify({
    format: text('app.name').toLowerCase(), version: '1.7', generated_by: 'Capture de tableau blanc', project: { name: 'Tableau', language: 'fr' },
    map: {
      lanes,
      steps: steps.map(([label, lane], index) => ({ id: ids[index], lane, label, type: 'task', column: index })),
      flows: ids.slice(1).map((target, index) => ({ source: ids[index], target })),
      ...(notes.length === 0 ? {} : { notes: notes.map((note) => ({ text: note, ink_color: 'green' })) }),
    },
  });
}

/** Two steps in one lane, as a whiteboard without anything special reads. */
const PLAIN = answer([{ id: 'a', name: 'Acteur 1', type: 'person' }], [['Ouvrir le colis', 'a'], ['Compter les pièces', 'a']]);

const dialog = (page: Page): Locator => page.getByTestId('photo-detail');

/** The dialog opened on a step chosen, or on the detail shown when no code is given. */
async function ask(page: Page, code?: string): Promise<Locator> {
  if (code !== undefined) await stepOf(page, code).click();
  await page.getByTestId('ribbon-photo').click();
  await expect(dialog(page)).toBeVisible();
  return dialog(page);
}

/** An answer pasted in the field of the copy and paste: the preview of what the host would write is shown. */
async function paste(page: Page, content: string): Promise<void> {
  await expect(dialog(page).getByTestId('photo-detail-paste-way')).toHaveAttribute('open', '');
  await dialog(page).getByRole('textbox', { name: text('capture.paste') }).fill(content);
  await expect(dialog(page).getByTestId('photo-detail-preview')).toBeVisible();
}

/** The detail of a step, as the host holds it. */
async function detailOf(api: Api, mapId: string, stepId: string): Promise<MapRead | null> {
  const detail = (await api.map(mapId)).steps.find((step) => step.id === stepId)?.sub_map_id ?? null;
  return detail === null ? null : api.map(detail);
}

/** An empty detail made under a step by the host; its identifier. */
async function detailed(api: Api, mapId: string, stepId: string): Promise<string> {
  const version = (await api.map(mapId)).steps.find((step) => step.id === stepId)?.version;
  return (await api.send<{ id: string | null }>('POST', `/api/steps/${stepId}/detail`, undefined, version)).id ?? '';
}

async function scene(page: Page, api: Api, classification: string | null = null): Promise<Laid> {
  const laid = await layOut(api, 'PHR', 'Réception', ['Réceptionner la livraison', 'Classer le bon'], 'fr', classification);
  await openMap(page, laid.mapId, 'PHR-E001');
  return laid;
}

test('a board that is no process: said above what the writing replaces, and written as notes of the detail, without any step', async ({ page, api }, testInfo) => {
  const laid = await scene(page, api);
  await ask(page, 'PHR-E001');
  await paste(page, PLAIN);
  await dialog(page).getByTestId('photo-detail-confirm').click();
  await expect(page.getByText('Compter les pièces')).toBeVisible();

  // From inside the detail now filled, nothing chosen: the answer has a provisional lane, no step, three texts read.
  await page.getByTestId('map-canvas').click({ position: { x: 700, y: 330 } });
  const box = await ask(page);
  await paste(page, answer([{ id: 'c1', name: 'Acteur à préciser', type: 'person', needs_review: true }], [], ['Idées pour la salle de pause', 'Deux fauteuils', 'Une plante']));
  const notice = box.getByTestId('photo-detail-not-process');
  await expect(notice).toHaveText(text('capture.not_process'));
  const replaced = box.getByTestId('photo-detail-replaced');
  await expect(replaced).toHaveText(text('photo_detail.replaced', { steps: 2, maps: 1, notes: 0, images: 0 }));
  const [above, below] = [await notice.boundingBox(), await replaced.boundingBox()];
  expect((above?.y ?? Infinity) + (above?.height ?? 0)).toBeLessThanOrEqual((below?.y ?? -Infinity) + 0.5);
  await shot(page, testInfo, 'B-tableau-pas-un-processus');
  await box.getByTestId('photo-detail-confirm').click();
  await expect(dialog(page)).toHaveCount(0);
  const written = await detailOf(api, laid.mapId, laid.steps[0] ?? '');
  expect(written?.steps ?? null).toEqual([]);
  expect((written?.notes ?? []).map((note) => note.text).sort()).toEqual(['Deux fauteuils', 'Idées pour la salle de pause', 'Une plante']);
  await expect(page.getByText('Deux fauteuils')).toBeVisible();
});

test('a project the settings of the AI do not allow: the dialog names its true classification, sends nothing, and the copy and paste fills the detail', async ({ page, api }, testInfo) => {
  await provider(api);
  const laid = await scene(page, api, 'confidential');
  const calls: string[] = [];
  page.on('request', (request) => { if (CAPTURE.test(new URL(request.url()).pathname) && request.method() === 'POST') calls.push(request.url()); });
  const box = await ask(page, 'PHR-E001');
  await expect(box.getByTestId('capture-direct-closed')).toHaveText(text('capture.brief.closed.classification_refused', { classification: 'Confidentiel' }));
  await expect(box.getByTestId('capture-direct-closed')).not.toContainText('Interne');
  await expect(box.getByTestId('capture-direct-send')).toHaveCount(0);
  await expect(box.getByTestId('capture-direct-file')).toHaveCount(0);
  await shot(page, testInfo, 'B-classification-refusee');
  await paste(page, PLAIN);
  await expect(box.getByTestId('photo-detail-keep')).toHaveCount(0);
  await box.getByTestId('photo-detail-confirm').click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByText('Compter les pièces')).toBeVisible();
  expect((await detailOf(api, laid.mapId, laid.steps[0] ?? ''))?.steps.map((step) => step.label)).toEqual(['Ouvrir le colis', 'Compter les pièces']);
  expect(calls).toEqual([]);
});

/** The lanes of the map of the step: « Accueil » with a headcount, a system, two lanes under one name each with its headcount. */
async function lanesScene(page: Page, api: Api): Promise<Laid> {
  const laid = await layOut(api, 'COU', 'Accueil du public', ['Recevoir la demande', 'Orienter la demande']);
  const first = (await laid.read()).lanes;
  await api.send('PATCH', `/api/lanes/${first[0]?.id ?? ''}`, { name: 'Accueil', type: 'department', color: first[0]?.color ?? null, actor_user_id: null, headcount: 4, translations: null }, first[0]?.version);
  await api.send('PATCH', `/api/lanes/${first[1]?.id ?? ''}`, { name: 'Portail interne', type: 'system', color: first[1]?.color ?? null, actor_user_id: null, headcount: null, translations: null }, first[1]?.version);
  for (const headcount of [3, 5]) {
    const id = await api.lane(laid.mapId, 'Équipe support');
    const lane = (await laid.read()).lanes.find((candidate) => candidate.id === id);
    await api.send('PATCH', `/api/lanes/${id}`, { name: 'Équipe support', type: 'department', color: lane?.color ?? null, actor_user_id: null, headcount, translations: null }, lane?.version);
  }
  await openMap(page, laid.mapId, 'COU-E001');
  return laid;
}

test('the lanes read are matched with those of the map: a name in capitals, a system read with a headcount, one of two lanes under one name marked to check, a lane unknown said new', async ({ page, api }, testInfo) => {
  const laid = await lanesScene(page, api);
  const parent = (await laid.read()).lanes;
  const box = await ask(page, 'COU-E001');
  await paste(page, answer([
    { id: 'a', name: 'ACCUEIL ', type: 'department' }, { id: 'b', name: 'Portail interne', type: 'person', headcount: 2 },
    { id: 'c', name: 'Équipe support', type: 'department' }, { id: 'd', name: 'Intervenant externe', type: 'person' },
  ], [['Lire la demande', 'a'], ['Chercher le dossier', 'b'], ['Répondre', 'c'], ['Appeler le prestataire', 'd']]));
  const lines = box.getByTestId('photo-detail-lanes').locator('li');
  await expect(lines).toHaveCount(4);
  const review = text('photo_detail.lane_review');
  await expect(lines.nth(0)).toContainText('couloir « Accueil » de la carte');
  await expect(lines.nth(0)).not.toContainText(review);
  await expect(lines.nth(1)).toHaveText(text('photo_detail.lane_matched', { name: 'Portail interne', matched: 'Portail interne' }));
  await expect(lines.nth(2)).toContainText(text('photo_detail.lane_matched', { name: 'Équipe support', matched: 'Équipe support' }));
  await expect(lines.nth(2)).toContainText(review);
  await expect(lines.nth(3)).toContainText(text('photo_detail.lane_new', { name: 'Intervenant externe' }));
  await expect(lines.nth(3)).toContainText(review);
  await shot(page, testInfo, 'B-couloirs-rapproches');
  await box.getByTestId('photo-detail-confirm').click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByText('Appeler le prestataire')).toBeVisible();

  const lanes = (await detailOf(api, laid.mapId, laid.steps[0] ?? ''))?.lanes ?? [];
  const facts = lanes.map((lane) => [lane.name, lane.type, lane.headcount ?? null, lane.needs_review === true]);
  expect(facts).toEqual([
    ['Accueil', 'department', 4, false], ['Portail interne', 'system', null, false],
    ['Équipe support', 'department', null, true], ['Intervenant externe', 'person', null, true],
  ]);
  // The copies take the colour of the lane of the map; the new lane takes one that no other lane of the detail has.
  expect([lanes[0]?.color, lanes[1]?.color]).toEqual([parent[0]?.color, parent[1]?.color]);
  expect(new Set(lanes.map((lane) => lane.color)).size).toBe(4);
});

test('a board without bands: its single provisional lane is the lane of the step detailed, marked to check', async ({ page, api }) => {
  const laid = await lanesScene(page, api);
  const box = await ask(page, 'COU-E002');
  await paste(page, answer([{ id: 'c1', name: 'Acteur à préciser', type: 'person', needs_review: true }], [['Lire la demande', 'c1'], ['Répondre', 'c1']]));
  const lines = box.getByTestId('photo-detail-lanes').locator('li');
  await expect(lines).toHaveCount(1);
  await expect(lines.nth(0)).toContainText(text('photo_detail.lane_matched', { name: 'Acteur à préciser', matched: 'Accueil' }));
  await expect(lines.nth(0)).toContainText(text('photo_detail.lane_review'));
  await box.getByTestId('photo-detail-confirm').click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByText('Répondre')).toBeVisible();
  const lanes = (await detailOf(api, laid.mapId, laid.steps[1] ?? ''))?.lanes ?? [];
  expect(lanes.map((lane) => [lane.name, lane.needs_review === true, lane.color])).toEqual([['Accueil', true, (await laid.read()).lanes[0]?.color]]);
});

/** A chain of details under the first step of a map, down to the level given: the maps, the first of level 1. */
async function chain(api: Api, laid: Laid, levels: number): Promise<{ mapId: string; stepId: string }[]> {
  const maps = [{ mapId: laid.mapId, stepId: laid.steps[0] ?? '' }];
  for (let level = 2; level <= levels; level++) {
    const above = maps[maps.length - 1];
    const mapId = await detailed(api, above?.mapId ?? '', above?.stepId ?? '');
    const lane = (await api.map(mapId)).lanes[0]?.id ?? '';
    maps.push({ mapId, stepId: await api.step(mapId, lane, 0, `Niveau ${String(level)}`) });
  }
  return maps;
}

test('a detail written deeper than advised says so; at the maximal level a step chosen greys the button with its reason, and nothing chosen leaves it to replace that detail', async ({ page, api }, testInfo) => {
  // Twelve levels laid out by the host, then three maps opened.
  test.setTimeout(120_000);
  const laid = await layOut(api, 'PRO', 'Profondeur', ['Niveau 1']);
  const maps = await chain(api, laid, 12);
  const last = maps[11];
  const deepest = await api.map(last?.mapId ?? '');
  expect(deepest.depth).toBe(12);
  const button = page.getByTestId('ribbon-photo');

  await test.step('the step of the last level advised is detailed: the detail is written and opened, with the notice of the depth', async () => {
    const advised = deepest.recommended_depth;
    const at = maps[advised - 1];
    // The step of that level already has a detail (the chain): the photo replaces it, one level deeper than advised.
    await openMap(page, at?.mapId ?? '', `PRO-E${String(advised).padStart(3, '0')}`);
    await ask(page, `PRO-E${String(advised).padStart(3, '0')}`);
    await paste(page, PLAIN);
    await dialog(page).getByTestId('photo-detail-confirm').click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.getByText('Compter les pièces')).toBeVisible();
    await expect(toasts(page)).toContainText(text('map.depth', { level: advised + 1, max: advised }));
    await page.keyboard.press('Alt+ArrowUp');
    await expect(stepOf(page, `PRO-E${String(advised).padStart(3, '0')}`)).toBeVisible();
    await page.keyboard.press('Control+z');
    await expect.poll(async () => (await api.map(at?.mapId ?? '')).steps[0]?.sub_map_id).toBe(maps[advised]?.mapId);
  });

  await test.step('at the level 12, a step chosen: the button is greyed before any dialog, and says the maximal level', async () => {
    await openMap(page, last?.mapId ?? '', 'PRO-E012');
    await stepOf(page, 'PRO-E012').click();
    await expect(button).toHaveAttribute('aria-disabled', 'true');
    await expect(button).toHaveAttribute('title', new RegExp(text('photo_detail.reason.max_depth')));
    await button.hover();
    await shot(page, testInfo, 'B-niveau-maximal');
    await button.click({ force: true });
    await expect(dialog(page)).toHaveCount(0);
  });

  await test.step('nothing chosen on that map: the button is for its parent step, one level above, and the detail of level 12 is replaced', async () => {
    await page.getByTestId('map-canvas').click({ position: { x: 700, y: 330 } });
    await expect(button).not.toHaveAttribute('aria-disabled', 'true');
    const box = await ask(page);
    await expect(box).toHaveAccessibleName(text('photo_detail.title', { label: 'Niveau 11' }));
    await paste(page, PLAIN);
    await expect(box.getByTestId('photo-detail-replaced')).toBeVisible();
    await box.getByTestId('photo-detail-confirm').click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.getByText('Compter les pièces')).toBeVisible();
    const written = await detailOf(api, maps[10]?.mapId ?? '', maps[10]?.stepId ?? '');
    expect([written?.depth, written?.id === last?.mapId, written?.steps.length]).toEqual([12, false, 2]);
  });
});

test('a frame of remainder still open on a detail: inside it the button is greyed with its reason; from the map above the photo is refused in words before any reading', async ({ page, api }, testInfo) => {
  await provider(api);
  const laid = await layOut(api, 'CAD', 'Cadre', ['Traiter le dossier', 'Archiver le dossier']);
  // The detail of the first step holds a step itself detailed, which produces a document its neighbour receives: dissolved, it leaves a remainder.
  const inner = await detailed(api, laid.mapId, laid.steps[0] ?? '');
  const lane = (await api.map(inner)).lanes[0]?.id ?? '';
  const [prepared, checked] = [await api.step(inner, lane, 0, 'Préparer'), await api.step(inner, lane, 1, 'Vérifier')];
  await api.flow(inner, prepared, checked);
  const below = await detailed(api, inner, prepared);
  // Two steps come up: with one alone the page puts the remainder away by itself and the frame closes.
  const sorted = await api.step(below, (await api.map(below)).lanes[0]?.id ?? '', 0, 'Trier');
  await api.flow(below, sorted, await api.step(below, (await api.map(below)).lanes[0]?.id ?? '', 1, 'Compter'));
  await receive(api, checked, await output(api, prepared, 'Bordereau'));
  const version = (await api.map(inner)).steps.find((step) => step.id === prepared)?.version;
  await api.send('POST', `/api/steps/${prepared}/dissolve`, undefined, version);
  expect((await api.map(inner)).dissolution).not.toBeNull();
  const button = page.getByTestId('ribbon-photo');

  await test.step('inside the detail, nothing chosen: greyed, with the reason of the frame', async () => {
    await openMap(page, inner, 'CAD-E004');
    await expect(page.getByTestId('dissolution-frame')).toBeVisible();
    await expect(button).toHaveAttribute('aria-disabled', 'true');
    await expect(button).toHaveAttribute('title', new RegExp(text('photo_detail.reason.frame_open')));
    await button.hover();
    await shot(page, testInfo, 'B-cadre-ouvert-dans-le-detail');
  });

  await test.step('from the map above: the photo chosen and sent is refused by the host with its words, nothing is previewed nor written', async () => {
    await page.keyboard.press('Alt+ArrowUp');
    await expect(stepOf(page, 'CAD-E001')).toBeVisible();
    const box = await ask(page, 'CAD-E001');
    const answers: number[] = [];
    page.on('response', (response) => { if (CAPTURE.test(new URL(response.url()).pathname) && response.request().method() === 'POST') answers.push(response.status()); });
    await box.getByTestId('capture-direct-file').setInputFiles(await drawn(page, 'tableau.jpg', 'image/jpeg', 2000, 1500, 'board'));
    await expect(box.getByTestId('capture-direct-photos').locator('li')).toHaveCount(1);
    await box.getByTestId('capture-direct-send').click();
    await expect(box.getByRole('alert').filter({ hasText: hostWords('REMONTEE_EN_COURS_DESSOUS') })).toBeVisible();
    await shot(page, testInfo, 'B-cadre-ouvert-depuis-la-carte-parente');
    expect(answers).toEqual([409]);
    await expect(box.getByTestId('photo-detail-preview')).toHaveCount(0);
    await expect(box.getByTestId('photo-detail-confirm')).toBeDisabled();
    expect((await api.map(inner)).dissolution).not.toBeNull();
  });
});
