// scenes-36.ts
// The captures of the 3.6: the summary sheet of the target state (70); then, on a fresh sample, the translations and the change of the language of origin (26, 72), a sheet read in another language (69), the images joined and the workshop notes of a map (74, 68), the exports of that annotated map (75, 57, 67), a batch of translations pasted (71), the package as its export opens (25), the copy « Compatible 3.5 » (76), a package read before its import (30), the whiteboard read (73).

import type { Locator, Page } from '@playwright/test';
import type { Api, ProjectRead } from '../../e2e/support/api.ts';
import { runFromFileMenu } from '../../e2e/support/file-menu.ts';
import { chooseProcessLanguage, expect, openMap, stepOf } from '../../e2e/support/journey.ts';
import { middleOfFlow } from '../../e2e/support/map-editing.ts';
import { projectOf } from './scenes-milestones.ts';
import { capture, shot, wholeDialog, zoomOut } from './shots.ts';
import { code, flowOf, label, LANGUAGE, PRODUCT, SAMPLE, TARGET, TEXTS } from './texts.ts';

const NEW = TEXTS.v36;

/** The start of the test identifiers of the two gestures on the translation of the purpose of a sheet. */
const PURPOSE = { correct: '[data-testid^="translation-correct-"][data-testid*="-purpose-"]', confirm: '[data-testid^="translation-confirm-"][data-testid*="-purpose-"]' };

/**
 * The summary sheet of an improvement, on the map of the target state shown: its state of origin is the one chosen from
 * the start, the sign-off block is asked, the effect in words typed (capture 70). Nothing is written: the dialog is left.
 */
export async function improvementSheet(page: Page): Promise<void> {
  await capture(page, '70-feuille-de-synthese', async () => {
    await runFromFileMenu(page, 'file.improvement-sheet');
    const dialog = page.getByTestId('improvement-sheet');
    await expect(dialog).toBeVisible();
    await dialog.getByTestId('improvement-sheet-signoff').check();
    await dialog.getByTestId('improvement-sheet-effect').fill(NEW.improvement_effect);
    await expect(dialog.getByTestId('improvement-sheet-confirm')).toBeEnabled();
    await dialog.getByTestId('improvement-sheet-confirm').focus();
    await shot(page, '70-feuille-de-synthese');
    await dialog.getByTestId('improvement-sheet-cancel').click();
    await expect(dialog).toHaveCount(0);
  });
}

/** Takes a project away for good, its code free again. */
async function remove(api: Api, wanted: string): Promise<void> {
  const { id } = await projectOf(api, wanted);
  const { version } = await api.get<ProjectRead>(`/api/projects/${id}`);
  await api.send('DELETE', `/api/projects/${id}?confirmation=${wanted}`, undefined, version);
  await api.send('DELETE', `/api/trash/${id}`);
}

/**
 * The sample as it ships, its map shown: the one the scenes before have changed is taken away with the target state made
 * from it, and made again. Its texts are whole in its second language, it has neither note nor image.
 */
async function freshSample(page: Page, api: Api): Promise<{ id: string; mapId: string }> {
  await page.goto('/');
  await expect(page.getByTestId(`project-${SAMPLE}`)).toBeVisible();
  for (const wanted of [TARGET, SAMPLE]) await remove(api, wanted);
  await api.send('POST', '/api/desktop/sample-project');
  const { id, root_map_id: mapId } = await projectOf(api, SAMPLE);
  await openMap(page, mapId, code(1));
  // The layer Analyse, kept from one map to the next, would hide a part of this one behind its panel.
  const layer = page.getByRole('toolbar').getByRole('button', { name: label('ribbon.analysis'), exact: true });
  if (await layer.getAttribute('aria-pressed') === 'true') await layer.click();
  await expect(page.getByTestId('analysis-panel')).toHaveCount(0);
  return { id, mapId };
}

/**
 * The dialog « Traduire le projet » of a project whole in its second language, another one chosen for the assistant, then
 * the confirmation of the change of the language of origin (captures 26 and 72), given up.
 */
async function wholeTranslations(page: Page): Promise<void> {
  const dialog = page.getByTestId('translations');
  await capture(page, '26-traductions', async () => {
    await page.getByTestId('header-translations').click();
    await expect(dialog.getByTestId('translations-coverage')).toContainText(new RegExp(String.raw`100\s?%`));
    await dialog.getByTestId(`translations-assistant-${NEW.batch_language}`).click();
    await expect(dialog.getByTestId('translations-assistant-run')).toBeEnabled();
    await wholeDialog(page, dialog, () => shot(page, '26-traductions'), dialog.getByTestId('translations-coverage'));
    await dialog.getByTestId('translations-done').click();
    await expect(dialog).toHaveCount(0);
  });

  await capture(page, '72-changer-langue-origine', async () => {
    await page.getByTestId('header-translations').click();
    const make = dialog.getByTestId(`translations-origin-make-${NEW.second_language}`);
    await make.scrollIntoViewIfNeeded();
    await make.click();
    const confirm = page.getByTestId('translations-origin-confirm');
    await expect(confirm).toBeVisible();
    await shot(page, '72-changer-langue-origine');
    await page.keyboard.press('Escape');
    await expect(confirm).toHaveCount(0);
    await dialog.getByTestId('translations-done').click();
    await expect(dialog).toHaveCount(0);
  });
}

/** Opens the sheet of the step of the scenes, « Valider la demande ». */
async function openSheet(page: Page): Promise<void> {
  await stepOf(page, code(4)).click();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('sheet-state')).toBeVisible();
}

/** Shows the key facts of the sheet, its purpose among them, folded or not as the sheet opens. */
async function unfoldFacts(panel: Locator): Promise<void> {
  const head = panel.getByTestId('sheet-fold-facts');
  if (await head.getAttribute('aria-expanded') !== 'true') await head.click();
  await expect(head).toHaveAttribute('aria-expanded', 'true');
}

/** Types a text in a field of the sheet and waits for the sheet to be written with it. */
async function typeInSheet(page: Page, field: string, text: string): Promise<void> {
  await page.getByTestId(field).fill(text);
  await Promise.all([
    page.waitForResponse((response) => response.request().method() !== 'GET' && response.url().includes('/sheet') && response.ok()),
    page.keyboard.press('Tab'),
  ]);
  await expect(page.getByTestId('sheet-saving')).toHaveClass(/sheet-saving--saved/);
}

/**
 * A sheet read in the second language of the project (capture 69): its purpose translated by hand, then changed in the
 * language of origin, so that the translation waits for a review; its tool in the language shown, and a second one just
 * added in the language of origin, which has no translation yet.
 */
async function translatedSheet(page: Page): Promise<void> {
  await capture(page, '69-fiche-traduite-outils-a-revoir', async () => {
    const panel = page.getByTestId('sheet-panel');
    await chooseProcessLanguage(page, NEW.second_language);
    await openSheet(page);
    await unfoldFacts(panel);
    await panel.locator(PURPOSE.correct).click();
    const dialog = page.getByTestId('manual-translations');
    await dialog.getByTestId(`manual-translations-${NEW.second_language}`).fill(NEW.sheet.translation);
    await dialog.getByTestId('manual-translations-save').click();
    await expect(dialog).toHaveCount(0);
    await panel.getByTestId('sheet-show-origin').click();
    await unfoldFacts(panel);
    await typeInSheet(page, 'sheet-purpose', NEW.sheet.purpose);
    await panel.getByTestId('sheet-fold-tools').click();
    await typeInSheet(page, 'sheet-tools', NEW.sheet.tool);
    await panel.getByTestId('sheet-close').click();
    await expect(panel).toHaveCount(0);
    await chooseProcessLanguage(page, NEW.second_language);
    await openSheet(page);
    await expect(panel.getByTestId('sheet-translated')).toBeVisible();
    await unfoldFacts(panel);
    await expect(panel.getByTestId('stale-mark')).toBeVisible();
    await expect(panel.locator(PURPOSE.confirm)).toBeVisible();
    const tools = panel.getByTestId('sheet-tool-pills');
    await expect(tools.getByTestId('origin-mark')).toBeVisible();
    await wholeDialog(page, panel, () => shot(page, '69-fiche-traduite-outils-a-revoir'), tools);
  });
  await page.keyboard.press('Escape');
  await chooseProcessLanguage(page, LANGUAGE);
}

/** A diagram of a workshop drawn in the page, without a word nor metadata: two lanes, three steps, two arrows, a sticky note. */
async function workshopDiagram(page: Page): Promise<Buffer> {
  const address = await page.evaluate(() => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 960, height: 540 });
    const pen = canvas.getContext('2d');
    if (pen === null) throw new Error('No canvas to draw the diagram on.');
    const box = (colour: string, x: number, y: number, width: number, height: number): void => {
      pen.fillStyle = colour;
      pen.fillRect(x, y, width, height);
    };
    box('#F8FAFC', 0, 0, 960, 540);
    box('#E2E8F0', 40, 40, 880, 210);
    box('#EEF2F7', 40, 280, 880, 210);
    box('#3B82F6', 90, 100, 200, 90);
    box('#3B82F6', 380, 340, 200, 90);
    box('#16A34A', 670, 100, 200, 90);
    box('#FACC15', 690, 340, 130, 110);
    pen.strokeStyle = '#475569';
    pen.lineWidth = 6;
    for (const [fromX, fromY, toX, toY] of [[290, 190, 380, 340], [580, 340, 670, 190]] as const) {
      pen.beginPath();
      pen.moveTo(fromX, fromY);
      pen.lineTo(toX, toY);
      pen.stroke();
    }
    return canvas.toDataURL('image/png');
  });
  return Buffer.from(address.slice(address.indexOf(',') + 1), 'base64');
}

/** The dialog of the images of the map, a diagram joined in it (capture 74). */
async function joinedImages(page: Page): Promise<void> {
  await capture(page, '74-images-jointes', async () => {
    const diagram = await workshopDiagram(page);
    await runFromFileMenu(page, 'file.images');
    const dialog = page.getByTestId('attachments');
    await expect(dialog).toBeVisible();
    const chooser = page.waitForEvent('filechooser');
    await dialog.getByTestId('attachments-join-diagram').click();
    await (await chooser).setFiles({ name: NEW.diagram_file, mimeType: 'image/png', buffer: diagram });
    await expect(dialog.getByTestId('attachment')).toContainText('960');
    await shot(page, '74-images-jointes');
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  });
}

type MapCopy = { map: { steps: { label: string; raci?: Record<string, string> }[] } };

/**
 * A note of the whole map and a step to check, as the reading of a whiteboard leaves them: the page never sets such a
 * mark, it comes with a file. The copy of the map is given back with them, applied as a proposal of the assistant; the
 * role S of the sample is left out of it, a letter a proposal does not take while the setting of the host does not have it.
 */
async function marksOfFile(api: Api, mapId: string): Promise<void> {
  const map = await api.map(mapId);
  const marked = map.steps.find((step) => step.code === code(8))?.label;
  const copy = await api.get<MapCopy>(`/api/maps/${mapId}/pmap?purpose=copy`);
  const steps = copy.map.steps.map(({ raci, ...step }) => ({
    ...step, ...(raci === undefined ? {} : { raci: Object.fromEntries(Object.entries(raci).filter(([, role]) => role !== 'S')) }),
    ...(step.label === marked ? { needs_review: true } : {}),
  }));
  const pmap = JSON.stringify({ ...copy, version: '1.7', map: { ...copy.map, steps, notes: [{ text: NEW.notes.map, needs_review: true }] } });
  await api.send('POST', `/api/maps/${mapId}/assistant/apply`, { pmap }, map.structure_version);
}

/** Types the text of a note in its form and writes it. */
async function writeNote(page: Page, text: string): Promise<void> {
  await page.getByTestId('note-form-text').fill(text);
  await page.getByTestId('note-form-save').click();
  await expect(page.getByTestId('note-form')).toHaveCount(0);
}

/** The notes of a map: one of the whole map and a step to check, one on a step, one on an arrow, the menu of the note of the step open (capture 68). */
async function workshopNotes(page: Page, api: Api, mapId: string): Promise<void> {
  await capture(page, '68-notes-et-a-verifier', async () => {
    await marksOfFile(api, mapId);
    await openMap(page, mapId, code(1));
    await zoomOut(page, 1);
    await stepOf(page, code(4)).click({ button: 'right' });
    await page.getByTestId('menu-step-note.add').click();
    await writeNote(page, NEW.notes.step);
    const middle = await middleOfFlow(page, flowOf(await api.map(mapId), code(8), code(2)).id);
    await page.mouse.click(middle.x, middle.y, { button: 'right' });
    await page.getByTestId('menu-flow-note.add').click();
    await writeNote(page, NEW.notes.flow);
    await expect(page.getByTestId('note-strip-marks')).toContainText('2');
    await expect(page.getByTestId('note-strip-check-all')).toBeVisible();
    await expect(page.getByTestId('note-strip-images')).toBeVisible();
    // The menu opens at the pointer: asked at the right edge of the note, it leaves its text in sight.
    const note = await page.getByTestId('note-card').filter({ hasText: NEW.notes.step.slice(0, 12) }).boundingBox();
    if (note === null) throw new Error('The note of the step is not on the screen.');
    await page.mouse.click(note.x + note.width - 6, note.y + 8, { button: 'right' });
    await expect(page.getByTestId('menu-note')).toBeVisible();
    await shot(page, '68-notes-et-a-verifier', undefined, true);
    await page.keyboard.press('Escape');
  });
}

/**
 * The exports of the annotated map: the SVG image with its editable copy, its notes hidden (75), the presentation as a
 * video and as slides, with the box that hides the notes (57 and 67).
 */
async function annotatedExports(page: Page, api: Api): Promise<void> {
  await capture(page, '75-export-svg-masquer-notes', async () => {
    await runFromFileMenu(page, 'file.svg');
    const dialog = page.getByTestId('export-svg');
    await dialog.getByTestId('export-svg-editable').check();
    await dialog.getByTestId('export-hide-notes').check();
    await expect(dialog.getByTestId('export-to-review')).toBeVisible();
    await shot(page, '75-export-svg-masquer-notes');
    await dialog.getByTestId('export-svg-cancel').click();
    await expect(dialog).toHaveCount(0);
  });

  await capture(page, '57-export-video', async () => {
    // The voices shipped with the product, laid next to the starter of the journeys, are checked at their first reading: read here before the dialog, which names the one it takes.
    expect(await api.get<unknown[]>('/api/speech/voices')).not.toEqual([]);
    await runFromFileMenu(page, 'file.video');
    const dialog = page.getByTestId('export-video');
    await expect(dialog.getByTestId('export-video-estimate')).toBeVisible();
    await expect(dialog.getByTestId('export-hide-notes')).toBeVisible();
    await expect(dialog).toContainText(label('presenter.voice.label'));
    await shot(page, '57-export-video');
    await dialog.getByTestId('export-video-cancel').click();
    await expect(dialog).toHaveCount(0);
  });

  await capture(page, '67-export-powerpoint', async () => {
    // The offer is read before the shot: the number of slides and the sentence on the slide « Avant et après ».
    await runFromFileMenu(page, 'file.pptx');
    const dialog = page.getByTestId('export-pptx');
    await expect(dialog.getByTestId('export-pptx-slides')).toBeVisible();
    await expect(dialog.getByTestId('export-pptx-before-after')).toBeVisible();
    await expect(dialog.getByTestId('export-hide-notes')).toBeVisible();
    await expect(dialog.getByTestId('export-pptx-confirm')).toBeEnabled();
    await shot(page, '67-export-powerpoint');
    await dialog.getByTestId('export-pptx-cancel').click();
    await expect(dialog).toHaveCount(0);
  });
}

type Copied = { items: { key: string; original: string }[] };

/** The first batch of a translation by copy and paste: its prompt copied, a reply of the AI of the person pasted, read and written (capture 71). */
async function pastedBatch(page: Page, mapId: string): Promise<void> {
  await capture(page, '71-traduction-par-lots', async () => {
    await openMap(page, mapId, code(1));
    await page.getByTestId('header-translations').click();
    await page.getByTestId(`translations-assistant-${NEW.batch_language}`).click();
    await page.getByTestId('translations-assistant-run').click();
    const run = page.getByTestId('translation-run');
    await expect(run.getByTestId('translation-run-paste')).toBeVisible();
    const prompt = page.waitForResponse((response) => response.url().endsWith('/assistant/translations/prompt'));
    await run.getByTestId('translation-run-copy').click();
    const { items } = await (await prompt).json() as Copied;
    const translations = items.map(({ key, original }) => ({ key, text: `${NEW.batch_prefix}${original}`.slice(0, 60) }));
    await run.getByTestId('translation-run-reply').fill(JSON.stringify({ form: 'translations', message: '', cited: [], translations }));
    await run.getByTestId('translation-run-read').click();
    await expect(run.getByTestId('translation-run-outcome')).toContainText(String(items.length));
    await expect(run.getByTestId('translation-run-next')).toBeEnabled();
    // The thread under the batch, scrolled to its end when the panel opened, is put back at its first line: none is cut.
    await page.getByTestId('assistant-thread').evaluate((thread) => { thread.scrollTop = 0; });
    await shot(page, '71-traduction-par-lots');
    await run.getByTestId('translation-run-close').click();
    await page.getByTestId('ribbon-assistant').click();
  });
}

/** The package of the project as its export opens, its milestones taken (capture 25); then what a computer still in 3.5 may receive: the copy of the project, « Compatible 3.5 » ticked and what it leaves out told (capture 76). */
async function compatibleFiles(page: Page): Promise<void> {
  await capture(page, '25-export-paquet', async () => {
    await runFromFileMenu(page, 'file.export');
    await expect(page.getByTestId('export-package-without-people')).toBeChecked();
    await expect(page.getByTestId('export-package-with-milestones')).toBeChecked();
    // The export as it opens: « Compatible 3.5 » is left unticked, so that the milestones ticked are those the package takes (the list of what a 3.5 leaves out is capture 76).
    await expect(page.getByTestId('export-package-compatible-35')).not.toBeChecked();
    await expect(page.getByTestId('export-package-left-out')).toHaveCount(0);
    await shot(page, '25-export-paquet');
    await page.getByTestId('export-package-cancel').click();
  });

  await capture(page, '76-copie-pmap-compatible-35', async () => {
    await runFromFileMenu(page, 'file.download');
    const dialog = page.getByTestId('pmap-copy');
    await dialog.getByTestId('pmap-copy-compatible-35').check();
    await expect(dialog.getByTestId('pmap-copy-left-out')).toBeVisible();
    await shot(page, '76-copie-pmap-compatible-35');
    await dialog.getByTestId('pmap-copy-cancel').click();
    await expect(dialog).toHaveCount(0);
  });
}

/** The package of a project as the host writes it, read in the page: never a file on the disk. */
async function packageOf(page: Page, projectId: string): Promise<Buffer> {
  const bytes = await page.evaluate(async (id) => {
    const reply = await fetch(`/api/projects/${id}/export`, {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ without_people: true, with_milestones: true }),
    });
    if (!reply.ok) throw new Error(`export: ${String(reply.status)}`);
    return [...new Uint8Array(await reply.arrayBuffer())];
  }, projectId);
  return Buffer.from(bytes);
}

/** The preview of a package before any writing, its code free (the project it comes from is taken away first): capture 30. */
async function importedPackage(page: Page, api: Api, projectId: string): Promise<void> {
  await capture(page, '30-import-paquet', async () => {
    const buffer = await packageOf(page, projectId);
    await page.goto('/');
    await remove(api, SAMPLE);
    await page.reload();
    await page.getByTestId('home-import-package').click();
    await page.getByTestId('import-package-file').setInputFiles({ name: `${SAMPLE.toLowerCase()}.${PRODUCT}`, mimeType: 'application/octet-stream', buffer });
    await page.getByTestId('import-package-check').click();
    await expect(page.getByTestId('package-preview')).toContainText(SAMPLE);
    await shot(page, '30-import-paquet');
    await page.getByTestId('import-package-cancel').click();
  });
}

/** The answer of an AI that read a whiteboard: a map of four steps, its notes, what it doubts of. */
function boardAnswer(): string {
  const { name, code: projectCode, lanes, steps, flow, notes, uncertainties } = NEW.board;
  return JSON.stringify({
    format: PRODUCT, version: '1.7', project: { code: projectCode, name, language: LANGUAGE },
    map: {
      lanes: [{ id: 'c1', name: lanes.requester }, { id: 'c2', name: lanes.store }],
      steps: [
        { id: 'e1', lane: 'c1', label: steps.need, type: 'start' },
        { id: 'e2', lane: 'c1', label: steps.slip, notes: [{ text: notes.step, ink_color: 'yellow' }] },
        { id: 'e3', lane: 'c2', label: steps.prepare, needs_review: true },
        { id: 'e4', lane: 'c1', label: steps.handed, type: 'end' }],
      flows: [
        { source: 'e1', target: 'e2' }, { source: 'e2', target: 'e3', label: flow, notes: [{ text: notes.flow, ink_color: 'red' }] },
        { source: 'e3', target: 'e4', needs_review: true }],
      notes: [{ text: notes.map, ink_color: 'blue', needs_review: true }],
    },
    uncertainties: [uncertainties.word, uncertainties.arrow],
  }, null, 2);
}

/** A project from the photo of a whiteboard: the answer pasted, what will be created and the points to check (capture 73); nothing is created. */
async function whiteboard(page: Page): Promise<void> {
  await capture(page, '73-capture-tableau-blanc', async () => {
    await page.goto('/');
    await page.getByTestId('home-open-pmap').click();
    await page.getByTestId('open-pmap-capture').click();
    const dialog = page.getByTestId('capture');
    await dialog.getByTestId('capture-answer').fill(boardAnswer());
    await expect(dialog.getByTestId('capture-preview')).toBeVisible();
    await expect(dialog.getByTestId('capture-code')).toHaveValue(NEW.board.code);
    await expect(dialog.getByTestId('capture-create')).toBeEnabled();
    await wholeDialog(page, dialog, () => shot(page, '73-capture-tableau-blanc'));
    await dialog.getByTestId('capture-cancel').click();
  });
}

/**
 * The captures of the 3.6 on a fresh sample (all but the 70), the very last of the run: the translations are shown while
 * the sample is whole in its second language, before a sheet, notes and an image are added to it; the package is read
 * back last, once its project is taken away.
 */
export async function scenes36(page: Page, api: Api): Promise<void> {
  const { id, mapId } = await freshSample(page, api);
  await wholeTranslations(page);
  await translatedSheet(page);
  await joinedImages(page);
  await workshopNotes(page, api, mapId);
  await annotatedExports(page, api);
  await pastedBatch(page, mapId);
  await compatibleFiles(page);
  await importedPackage(page, api, id);
  await whiteboard(page);
}
