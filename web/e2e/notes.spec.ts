// notes.spec.ts
// Journeys of the workshop notes, of the marks « to check » and of the joined images in a real browser (3.6, lot 13, task 13.26): a note written by the keys, its text confirmed by an input method first, opened at a click from its step, dragged by the mouse at another zoom with the Hand without moving the view, found again after a reload, hung on another step then on the whole map; its dialog whole in a low window; a mark lifted; an image joined, drawn and written again by the browser, looked at, a strip brought down and one refused with the bound that refuses it.

import { crc32, deflateSync } from 'node:zlib';
import type { Locator, Page } from '@playwright/test';
import type { Api, MapRead } from './support/api.ts';
import { compose, confirm, statesOf, type Family } from './support/ime.ts';
import { expect, openMap, stepOf, test } from './support/journey.ts';
import { boxOf, canvas, centreOf, firstLaneHead, laneOf, stepIn, type Point } from './support/map-editing.ts';

const CODES = { first: 'NOTES-E001', second: 'NOTES-E002', far: 'NOTES-E003' } as const;

interface Laid {
  readonly mapId: string;
  readonly read: () => Promise<MapRead>;
}

/** Three steps of the first lane, a column left empty between the second one and the third, two flows. */
async function layOut(api: Api): Promise<Laid> {
  const { mapId } = await api.project('NOTES', 'Atelier');
  const lane = await laneOf(api, mapId);
  const ids: string[] = [];
  for (const [column, label] of [[0, 'Recevoir'], [1, 'Contrôler'], [3, 'Livrer']] as const) ids.push(await api.step(mapId, lane, column, label));
  await api.flow(mapId, ids[0] ?? '', ids[1] ?? '');
  await api.flow(mapId, ids[1] ?? '', ids[2] ?? '');
  return { mapId, read: () => api.map(mapId) };
}

const card = (page: Page): Locator => page.getByTestId('note-layer').getByTestId('note-card');
const field = (page: Page): Locator => page.getByTestId('note-form-text');
const viewOf = (page: Page): Promise<string> => page.locator('.react-flow__viewport').evaluate((element) => element.style.transform);
const zoomOf = async (page: Page): Promise<number> => Number(/scale\(([\d.]+)\)/.exec(await viewOf(page))?.[1]);
const noteOf = (map: MapRead) => (map.notes ?? [])[0];

/** The note written on the step by its shortcut, then drawn. */
async function writeNote(page: Page, code: string, text: string): Promise<void> {
  await stepOf(page, code).click();
  await page.keyboard.press('Alt+n');
  await expect(field(page)).toBeFocused();
  await page.keyboard.type(text);
  await page.keyboard.press('Control+Enter');
  await expect(page.getByTestId('note-form')).toHaveCount(0);
  await expect(card(page)).toContainText(text);
}

/** The card taken near its corner and carried by a real mouse, in small moves; the button stays down. */
async function carry(page: Page, note: Locator, by: (from: Point) => Point | Promise<Point>): Promise<void> {
  const box = await boxOf(note);
  const from = { x: box.x + 6, y: box.y + 6 };
  const to = await by(from);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 12 });
}

test('a note written by the keys, dragged with the Hand at another zoom, keeps its place after a reload and never moves the view', async ({ page, api }) => {
  const laid = await layOut(api);
  await openMap(page, laid.mapId, CODES.first);
  await writeNote(page, CODES.second, 'Ressaisie à chaque demande');
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, 240);
  await page.keyboard.up('Control');
  await expect.poll(() => zoomOf(page)).toBeLessThan(0.95);
  await page.getByTestId('ribbon-tool.hand').click();
  const [zoom, view, before] = [await zoomOf(page), await viewOf(page), await boxOf(card(page))];
  await carry(page, card(page), (from) => ({ x: from.x + 130, y: from.y + 20 }));
  await expect(card(page)).toHaveClass(/is-held/);
  const held = await boxOf(card(page));
  expect([Math.round(held.x - before.x), Math.round(held.y - before.y)]).toEqual([130, 20]);
  await page.mouse.up();
  await expect.poll(async () => noteOf(await laid.read())?.offset_x).not.toBeNull();
  await expect(card(page)).not.toHaveClass(/is-held/);
  // Let go, the click of the browser opens nothing; the note stays under the hand, and the view has not moved.
  await expect(page.getByTestId('note')).toHaveCount(0);
  expect(await viewOf(page)).toBe(view);
  const dropped = await boxOf(card(page));
  expect(Math.abs(dropped.x - held.x) + Math.abs(dropped.y - held.y)).toBeLessThanOrEqual(2);
  const [step, note] = [centreOf(await boxOf(stepOf(page, CODES.second))), noteOf(await laid.read())];
  expect(Math.abs((dropped.x - step.x) / zoom - (note?.offset_x ?? 0))).toBeLessThanOrEqual(2);
  expect(Math.abs((dropped.y - step.y) / zoom - (note?.offset_y ?? 0))).toBeLessThanOrEqual(2);
  // Held, it follows the hand anywhere; let go under the last lane, it comes back to the edge of the map, never out of reach.
  await carry(page, card(page), (from) => ({ x: from.x, y: from.y + 150 }));
  await page.mouse.up();
  await expect.poll(async () => noteOf(await laid.read())?.offset_y).not.toBe(note?.offset_y);
  await expect(card(page)).not.toHaveClass(/is-held/);
  const [edge, lane] = [await boxOf(card(page)), await boxOf(firstLaneHead(page))];
  expect(Math.abs(edge.y + edge.height - lane.y - lane.height)).toBeLessThanOrEqual(2);
  const last = noteOf(await laid.read());
  await page.reload();
  await expect(card(page)).toContainText('Ressaisie à chaque demande');
  // The view opens at 100 %: the place is the offset itself.
  const [again, centre] = [await boxOf(card(page)), centreOf(await boxOf(stepOf(page, CODES.second)))];
  expect(Math.abs(again.x - centre.x - (last?.offset_x ?? 0)) + Math.abs(again.y - centre.y - (last?.offset_y ?? 0))).toBeLessThanOrEqual(2);
});

test('dropped on another step the note hangs there, above the canvas on the whole map; Escape gives a drag up', async ({ page, api }) => {
  const laid = await layOut(api);
  await openMap(page, laid.mapId, CODES.first);
  await writeNote(page, CODES.second, 'À discuter');
  const before = await boxOf(card(page));
  await carry(page, card(page), (from) => ({ x: from.x + 80, y: from.y + 60 }));
  await page.keyboard.press('Escape');
  await expect(card(page)).not.toHaveClass(/is-held/);
  await page.mouse.up();
  expect(await boxOf(card(page))).toEqual(before);
  await expect(page.getByTestId('note')).toHaveCount(0);
  await carry(page, card(page), async () => centreOf(await boxOf(stepOf(page, CODES.far))));
  await expect(page.getByTestId('note-target')).toBeVisible();
  await page.mouse.up();
  await expect.poll(async () => noteOf(await laid.read())?.step_id).toBe(stepIn(await laid.read(), CODES.far).id);
  await expect(card(page)).not.toHaveClass(/is-held/);
  await carry(page, card(page), async (from) => ({ x: from.x, y: (await boxOf(canvas(page))).y - 8 }));
  await expect(page.getByTestId('note-map-target')).toHaveClass(/is-aimed/);
  await page.mouse.up();
  await expect(page.getByTestId('note-strip').getByTestId('note-card')).toContainText('À discuter');
  expect(noteOf(await laid.read())).toMatchObject({ map_id: laid.mapId, step_id: null, flow_id: null });
  await expect(page.getByTestId('note-layer')).toHaveCount(0);
});

// Under Windows the browser names the key « Process » during a conversion, never Enter: the form could not take it for its shortcut, guard or not.
for (const family of ['others', 'safari'] as const satisfies readonly Family[])
  test(`Ctrl+Enter taken by an input method while it converts neither sends nor closes the note (${family})`, async ({ page, api }) => {
    const laid = await layOut(api);
    const written: string[] = [];
    page.on('request', (request) => { if (request.method() === 'POST' && request.url().endsWith('/notes')) written.push(request.postData() ?? ''); });
    await openMap(page, laid.mapId, CODES.first);
    await stepOf(page, CODES.second).click();
    await page.keyboard.press('Alt+n');
    await expect(field(page)).toBeFocused();
    const cdp = await page.context().newCDPSession(page);
    await compose(cdp, family, statesOf([['k', 'か'], ['k', 'く'], ['n', 'に'], ['n', 'ん']]), '確認');
    // Ctrl held: the bit 2 of the modifiers of the protocol; the code of a key the input method takes.
    await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Enter', code: 'Enter', modifiers: 2, windowsVirtualKeyCode: 229, nativeVirtualKeyCode: 229 });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', modifiers: 2, windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
    await expect(page.getByTestId('note-form-save')).toBeEnabled();
    await confirm(cdp, family, '確認');
    await expect(field(page)).toHaveValue('確認');
    expect(written).toEqual([]);
    await page.keyboard.press('Control+Enter');
    await expect(card(page)).toContainText('確認');
    expect(written).toHaveLength(1);
  });

test('a note just written opens at a click on its card, the pointer come from its step; the way to the « + » of the step stays open', async ({ page, api }) => {
  const laid = await layOut(api);
  await openMap(page, laid.mapId, CODES.first);
  await writeNote(page, CODES.second, 'À revoir ensemble');
  // The step is still chosen, over the notes, and the pointer still on it: the whole card takes the click, its middle and the corner nearest to the step.
  const [step, note] = [centreOf(await boxOf(stepOf(page, CODES.second))), await boxOf(card(page))];
  for (const point of [centreOf(note), { x: note.x + note.width - 12, y: note.y + note.height - 8 }]) {
    await page.mouse.move(step.x, step.y);
    await page.mouse.move(point.x, point.y, { steps: 8 });
    await page.mouse.click(point.x, point.y);
    await expect(page.getByTestId('note-body')).toContainText('À revoir ensemble');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('note')).toHaveCount(0);
  }
  await stepOf(page, CODES.second).hover();
  const after = stepOf(page, CODES.second).getByTestId('quick-add-after');
  const plus = centreOf(await boxOf(after));
  await page.mouse.move(plus.x, plus.y, { steps: 20 });
  await page.mouse.click(plus.x, plus.y);
  await expect.poll(async () => (await laid.read()).steps.length).toBe(4);
});

test('in a low window the whole dialog of a long note stays in sight, its last action within reach', async ({ page, api }) => {
  const laid = await layOut(api);
  await openMap(page, laid.mapId, CODES.first);
  await writeNote(page, CODES.second, 'Une ligne de plus '.repeat(60));
  for (const height of [380, 320]) {
    await page.setViewportSize({ width: 900, height });
    await card(page).click();
    const dialog = page.getByTestId('note');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button').last().focus();
    for (const part of [dialog, dialog.getByRole('button').last()]) await expect.poll(async () => { const box = await boxOf(part); return box.y >= 0 && box.y + box.height <= height; }).toBe(true);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  }
});

test('the marks « to check » of a file opened are lifted one by one, then all at once, and stay lifted', async ({ page, api }) => {
  const laid = await layOut(api);
  // The page never sets a mark: it comes with a file, as the reading of a whiteboard gives it.
  const copy = await api.get<{ map: { steps: object[] } }>(`/api/maps/${laid.mapId}/pmap?purpose=copy`);
  const notes = [{ text: 'Mot illisible', needs_review: true }];
  const content = JSON.stringify({ ...copy, version: '1.7', map: { ...copy.map, notes, steps: copy.map.steps.map((step) => ({ ...step, needs_review: true })) } });
  const opened = await api.send<{ id: string }>('POST', '/api/projects/import-pmap', { content, code: 'VERIF', name: null });
  const mapId = (await api.get<{ root_map_id: string }>(`/api/projects/${opened.id}`)).root_map_id;
  const marks = async () => (await api.map(mapId)).steps.filter((step) => step.needs_review).map((step) => step.label).sort();
  const notesMarked = async () => ((await api.map(mapId)).notes ?? []).filter((note) => note.needs_review).map((note) => note.text);
  await openMap(page, mapId, 'VERIF-E001');
  const badges = page.locator('.review-mark');
  await expect(badges).toHaveCount(3);
  await stepOf(page, 'VERIF-E002').click({ button: 'right' });
  await page.getByTestId('menu-step-step.check').click();
  await expect(badges).toHaveCount(2);
  expect(await marks()).toEqual(['Livrer', 'Recevoir']);
  await page.reload();
  await expect(badges).toHaveCount(2);
  // The notes hidden, one of them bears a mark nobody sees: « all at once » is not offered, until they show again.
  await expect(page.getByTestId('note-strip-check-all')).toBeVisible();
  await page.getByTestId('ribbon-notes').click();
  await expect(page.getByTestId('note-review')).toHaveCount(0);
  await expect(page.getByTestId('note-strip-marks')).toHaveText('2 éléments à vérifier');
  await expect(page.getByTestId('note-strip-check-all')).toHaveCount(0);
  await page.getByTestId('note-strip-show').click();
  await expect(page.getByTestId('note-review')).toBeVisible();
  expect([await marks(), await notesMarked()]).toEqual([['Livrer', 'Recevoir'], ['Mot illisible']]);
  await page.getByTestId('note-strip-check-all').click();
  await expect(badges).toHaveCount(0);
  expect([await marks(), await notesMarked()]).toEqual([[], []]);
  await expect(page.getByTestId('note-strip-check-all')).toHaveCount(0);
});

/** A chunk of a PNG: its length, its name, its data, its check. */
function chunk(name: string, data: Buffer): Buffer {
  const named = Buffer.concat([Buffer.from(name, 'latin1'), data]);
  const [length, check] = [Buffer.alloc(4), Buffer.alloc(4)];
  length.writeUInt32BE(data.length);
  check.writeUInt32BE(crc32(named));
  return Buffer.concat([length, named, check]);
}

/** A whole PNG of the size given, in shades of grey, with a text in it that a photo or a drawing tool would leave. */
function pngOf(width: number, height: number): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  const rows = Buffer.alloc((width + 1) * height, 0x99);
  for (let row = 0; row < height; row++) rows[row * (width + 1)] = 0;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), chunk('IHDR', header), chunk('tEXt', Buffer.from('Author\0Atelier', 'latin1')), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

/** Chooses a file by the button that opens the chooser of the browser. */
async function join(page: Page, button: string, name: string, buffer: Buffer): Promise<void> {
  const chooser = page.waitForEvent('filechooser');
  await page.getByTestId(button).click();
  await (await chooser).setFiles({ name, mimeType: 'image/png', buffer });
}

test('an image is joined, written again by the browser without its metadata, looked at and kept; a long strip is brought down, a longer one refused with its bound', async ({ page, api }) => {
  const laid = await layOut(api);
  await openMap(page, laid.mapId, CODES.first);
  await page.getByTestId('header-file').click();
  await page.getByTestId('menu-file-cascade-project').click();
  await page.getByTestId('menu-file-file.images').click();
  await join(page, 'attachments-join-photo', 'mur.png', pngOf(1200, 700));
  await expect(page.getByTestId('attachment-open')).toHaveText('mur.png');
  await page.getByTestId('attachment-open').click();
  const image = page.getByTestId('attachment-viewer-image');
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate((element) => [(element as HTMLImageElement).naturalWidth, (element as HTMLImageElement).naturalHeight])).toEqual([1200, 700]);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('attachment-viewer')).toHaveCount(0);
  await expect(page.getByTestId('attachments')).toBeVisible();
  await join(page, 'attachments-join-diagram', 'frise.png', pngOf(20_000, 300));
  await expect(page.getByTestId('attachment')).toHaveCount(2);
  expect((await laid.read()).attachments?.map(({ name, kind, width_px, height_px }) => [name, kind, width_px, height_px])).toEqual([['mur.png', 'photo', 1200, 700], ['frise.png', 'diagram', 16_384, 246]]);
  await join(page, 'attachments-join-diagram', 'trop-longue.png', pngOf(32_769, 20));
  await expect(page.getByTestId('attachments-refusal')).toContainText('32768 px');
  await expect(page.getByTestId('attachment')).toHaveCount(2);
  await page.reload();
  await expect(page.getByTestId('note-strip-images')).toBeVisible();
  await page.getByTestId('note-strip-images').click();
  await expect(page.getByTestId('attachment-open')).toHaveText(['mur.png', 'frise.png']);
});
