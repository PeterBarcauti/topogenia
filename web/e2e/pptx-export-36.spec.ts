// pptx-export-36.spec.ts
// Journeys of the export of the presentation as PowerPoint slides against the real host (lot 10, 10.7, decisions 157 and 158): the entry of the File menu, its dialog and its count, the file received read back by the strict reader of the tests (one slide per stop, the classification on each, the images of the stops of 1920 x 1080), and the target state whose file carries « Avant et après ».

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { Page } from '@playwright/test';
import type { components } from '../src/api/generated/schema.ts';
import { classificationRows, pptxProblems, readPptx, shapesOf, shapeText, slidesOf, weightOf, type PptxPackage } from '../src/test/pptxReader.ts';
import type { Api } from './support/api.ts';
import { BOUNDED, closePage } from './support/closing.ts';
import { runFromFileMenu } from './support/file-menu.ts';
import { expect, openMap, test } from './support/journey.ts';
import { text } from './support/texts.ts';

// The reader of the tests parses the XML of the file with the parser of the DOM, which Node has not: jsdom gives it (loaded as the CommonJS module it is).
const { JSDOM } = createRequire(import.meta.url)('jsdom') as { JSDOM: new (html: string) => { window: { DOMParser: unknown } } };
(globalThis as { DOMParser?: unknown }).DOMParser = new JSDOM('').window.DOMParser;

// Every gesture bounded: a fall says its step and what it waited for, never the end of the test.
test.use(BOUNDED);

type ProjectRead = components['schemas']['ProjectDetail'];

const SIZE_OF_A_STOP = [1920, 1080];

/** A request of leave: received, entered, validated, accepted; the map opened. Its steps in a row, so that every step is one stop of the tour. */
async function layOut(page: Page, api: Api, code: string, name: string): Promise<{ mapId: string; steps: number }> {
  const { mapId } = await api.project(code, name, 'fr', 'confidential');
  const lane = (await api.map(mapId)).lanes[0]?.id ?? '';
  const labels = ['Demande reçue', 'Saisir la demande', 'Valider la demande', 'Demande acceptée'];
  const ids: string[] = [];
  for (const [column, label] of labels.entries()) ids.push(await api.step(mapId, lane, column, label, column === 0 ? 'start' : column === labels.length - 1 ? 'end' : 'task'));
  for (let index = 1; index < ids.length; index++) await api.flow(mapId, ids[index - 1] ?? '', ids[index] ?? '');
  await openMap(page, mapId, `${code}-E004`);
  return { mapId, steps: ids.length };
}

/** The width and the height of the PNG of a part, as its header says them. */
const sizeOf = (png: Uint8Array): number[] => [new DataView(png.buffer, png.byteOffset).getUint32(16), new DataView(png.buffer, png.byteOffset).getUint32(20)];

/** The entry of the File menu run, the dialog said, its count read; the export asked and the file received, read back. */
async function exported(page: Page, slides: number, beforeAfter: string): Promise<{ name: string; pkg: PptxPackage }> {
  await runFromFileMenu(page, 'file.pptx');
  const dialog = page.getByTestId('export-pptx');
  await expect(dialog).toHaveAccessibleName(text('pptx.title'));
  await expect(dialog.getByTestId('export-pptx-slides')).toHaveText(text('pptx.slides', { total: slides }));
  await expect(dialog.getByTestId('export-pptx-before-after')).toHaveText(beforeAfter);
  const download = page.waitForEvent('download');
  await dialog.getByTestId('export-pptx-confirm').click();
  const file = await download;
  await expect(page.getByText(text('export.done'))).toBeVisible();
  await expect(dialog).toHaveCount(0);
  return { name: file.suggestedFilename(), pkg: readPptx(readFileSync(await file.path())) };
}

/** Every check of the strict reader holds on the file, and the classification of the project is native text and picture on each slide. */
function expectWholeFile(pkg: PptxPackage, classification: string): void {
  expect(Object.entries(pptxProblems(pkg, { text: classification, language: 'fr-FR' })).flatMap(([check, problems]) => problems.map((problem) => `${check}: ${problem}`))).toEqual([]);
  expect(classificationRows(pkg, classification).every((row) => row.text && row.image !== null)).toBe(true);
}

test('the slides of the sample map: one per stop, the classification on each, the images of 1920 x 1080', async ({ page, api }) => {
  // A tour drawn stop after stop in a browser, on a loaded machine: twice the time of a journey (60 s), as a bound, not a pause.
  test.setTimeout(120_000);
  const { steps } = await test.step('a map of four steps, opened', () => layOut(page, api, 'PPTX', 'Demande de congé'));
  const { name, pkg } = await test.step('« Diapositives PowerPoint… » run from the File menu: the count said, the file received', () => exported(page, steps + 2, text('pptx.before_after_out')));
  await test.step('the file is named by the code of the project and ends in .pptx', () => {
    expect(name).toMatch(/^PPTX_.+\.pptx$/);
  });
  await test.step('one slide per stop, with the title and the summary', () => {
    expect(slidesOf(pkg)).toHaveLength(steps + 2);
    expect(weightOf(pkg).slides).toBe(steps + 2);
  });
  await test.step('the classification on each slide, and every check of the reader', () => {
    expectWholeFile(pkg, text('export.classification', { level: text('classification.confidential') }));
  });
  await test.step('the image of each stop is 1920 x 1080', () => {
    const sizes = Object.entries(pkg.parts).filter(([part]) => /^ppt\/media\/.+\.png$/.test(part)).map(([, png]) => sizeOf(png));
    expect(sizes.filter((size) => size.join('x') === SIZE_OF_A_STOP.join('x'))).toHaveLength(steps);
  });
  await test.step('the page closes within 10 s, asking nothing, nothing left waiting', () => closePage(page));
});

/** The target state of the map open, created from the File menu as a person does; its project and its map. */
async function createTarget(page: Page, api: Api, code: string): Promise<{ projectId: string; steps: number }> {
  await runFromFileMenu(page, 'file.target');
  const dialog = page.getByTestId('target');
  await dialog.getByTestId('target-code').fill(code);
  await dialog.getByTestId('target-confirm').click();
  await expect(page).toHaveURL(/\/maps\/[^/?#]+/);
  const mapId = /\/maps\/([^/?#]+)/.exec(page.url())?.[1] ?? '';
  const map = await api.map(mapId);
  return { projectId: map.project_id, steps: map.steps.length };
}

test('a target state carries before and after', async ({ page, api }) => {
  test.setTimeout(120_000);
  await test.step('a map of four steps, opened', () => layOut(page, api, 'LEAVE', 'Demandes de congés'));
  const target = await test.step('its target state created from the File menu, « État d’origine » kept as its origin', () => createTarget(page, api, 'LEAVEC'));
  const level = (await api.get<ProjectRead>(`/api/projects/${target.projectId}`)).classification;
  const { pkg } = await test.step('the dialog offers « Avant et après »: one slide more, said before the export', () => exported(page, target.steps + 3, text('pptx.before_after_in')));
  await test.step('the file carries the slide « Avant et après », once, with the classification on each slide', () => {
    expect(slidesOf(pkg)).toHaveLength(target.steps + 3);
    const title = text('comparison.before_after_title');
    const withTitle = slidesOf(pkg).filter((slide) => shapesOf(pkg.xml(slide.part)).some((shape) => shapeText(shape).includes(title)));
    expect(withTitle).toHaveLength(1);
    expectWholeFile(pkg, text('export.classification', { level: text(`classification.${level}`) }));
  });
  await test.step('the page closes within 10 s, asking nothing, nothing left waiting', () => closePage(page));
});
