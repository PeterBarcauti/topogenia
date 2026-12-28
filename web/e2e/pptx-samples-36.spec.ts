// pptx-samples-36.spec.ts
// The two files a person opens in PowerPoint (lot 10, 10.10), written only when asked: the sample project on a target state that keeps its milestone of origin, exported as it was entered, then the same map shown in Japanese under the French interface. Its folder in PPTX_SAMPLES_DIR, the package of the sample with its Japanese translation in PPTX_SAMPLE_PACKAGE.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, join } from 'node:path';
import type { Page } from '@playwright/test';
import type { components } from '../src/api/generated/schema.ts';
import { pptxProblems, readPptx, slidesOf } from '../src/test/pptxReader.ts';
import { BOUNDED, closePage } from './support/closing.ts';
import { runFromFileMenu } from './support/file-menu.ts';
import { chooseProcessLanguage, expect, openMap, stepOf, test } from './support/journey.ts';
import { text } from './support/texts.ts';

// The reader of the tests parses the XML of the file with the parser of the DOM, which Node has not: jsdom gives it (loaded as the CommonJS module it is).
const { JSDOM } = createRequire(import.meta.url)('jsdom') as { JSDOM: new (html: string) => { window: { DOMParser: unknown } } };
(globalThis as { DOMParser?: unknown }).DOMParser = new JSDOM('').window.DOMParser;

test.use(BOUNDED);

type ProjectRead = components['schemas']['ProjectDetail'];

const FOLDER = process.env.PPTX_SAMPLES_DIR ?? '';
const PACKAGE = process.env.PPTX_SAMPLE_PACKAGE ?? '';
/** The labels of the steps of the root map in both languages, written by the tool that made the package. */
const LABELS = PACKAGE === '' ? { fr: [], ja: [] } : JSON.parse(readFileSync(`${PACKAGE}.attendus.json`, 'utf8')) as { fr: string[]; ja: string[] };
const SAMPLE = 'CONGES';
const TARGET = 'CONGEC';

/** « Diapositives PowerPoint… » run from the File menu, the file received written under a name, read back by the strict reader. */
async function written(page: Page, name: string, classification: string): Promise<{ slides: number; text: string }> {
  await runFromFileMenu(page, 'file.pptx');
  const dialog = page.getByTestId('export-pptx');
  await expect(dialog.getByTestId('export-pptx-before-after')).toHaveText(text('pptx.before_after_in'));
  const download = page.waitForEvent('download');
  await dialog.getByTestId('export-pptx-confirm').click();
  const file = await download;
  await expect(page.getByText(text('export.done'))).toBeVisible({ timeout: 120_000 });
  await expect(dialog).toHaveCount(0);
  const bytes = readFileSync(await file.path());
  const pkg = readPptx(bytes);
  expect(Object.entries(pptxProblems(pkg, { text: classification, language: 'fr-FR' })).flatMap(([check, problems]) => problems.map((problem) => `${check}: ${problem}`))).toEqual([]);
  writeFileSync(join(FOLDER, name), bytes);
  // Every text of the slides, as PowerPoint will show it: the runs of each slide, one after the other.
  const said = slidesOf(pkg).map((slide) => [...new TextDecoder().decode(pkg.parts[`ppt/${slide.part}`] ?? pkg.parts[slide.part] ?? new Uint8Array()).matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((run) => run[1]).join(' ')).join('\n');
  return { slides: slidesOf(pkg).length, text: said };
}

test('the two files to open in PowerPoint: the sample on its target state, then shown in Japanese', async ({ page, api }) => {
  test.skip(FOLDER === '' || PACKAGE === '', 'Written only when asked: PPTX_SAMPLES_DIR and PPTX_SAMPLE_PACKAGE.');
  test.setTimeout(480_000);
  mkdirSync(FOLDER, { recursive: true });

  const sample = await test.step('the sample with its Japanese translation, imported as a person imports a package', async () => {
    await page.goto('/');
    await page.getByTestId('home-import-package').click();
    await page.getByTestId('import-package-file').setInputFiles({ name: basename(PACKAGE), mimeType: 'application/octet-stream', buffer: readFileSync(PACKAGE) });
    await page.getByTestId('import-package-check').click();
    const answered = page.waitForResponse((response) => response.request().method() === 'POST' && /\/api\/projects\/import\?/.test(response.url()));
    await page.getByTestId('import-package-confirm').click();
    expect((await answered).ok()).toBe(true);
    const imported = (await api.get<{ id: string; code: string; root_map_id: string }[]>('/api/projects')).find((candidate) => candidate.code === SAMPLE);
    if (imported === undefined) throw new Error(`No project ${SAMPLE} after the import.`);
    await openMap(page, imported.root_map_id, `${SAMPLE}-E001`);
    return imported;
  });

  const target = await test.step('its target state created from the File menu, the milestone of origin kept; fewer requests sent back', async () => {
    await runFromFileMenu(page, 'file.target');
    const dialog = page.getByTestId('target');
    await dialog.getByTestId('target-code').fill(TARGET);
    await dialog.getByTestId('target-confirm').click();
    await expect(stepOf(page, `${TARGET}-E001`)).toBeVisible();
    const mapId = /\/maps\/([^/?#]+)/.exec(page.url())?.[1] ?? '';
    const map = await api.map(mapId);
    // The process wanted: 97 % of the requests compliant, no longer 90 %, on the flow from E003 to E004 (as the captures of the manual).
    const idOf = (code: string) => map.steps.find((step) => step.code === code)?.id;
    const compliant = map.flows.find((flow) => flow.source_step_id === idOf(`${TARGET}-E003`) && flow.target_step_id === idOf(`${TARGET}-E004`));
    if (compliant === undefined) throw new Error(`No flow from ${TARGET}-E003 to ${TARGET}-E004.`);
    await api.send('PUT', `/api/flows/${compliant.id}/share`, { share: 97 }, compliant.version);
    await page.reload();
    await expect(stepOf(page, `${TARGET}-E001`)).toBeVisible();
    return { projectId: map.project_id, sampleId: sample.id };
  });

  const level = (await api.get<ProjectRead>(`/api/projects/${target.projectId}`)).classification;
  const classification = text('export.classification', { level: text(`classification.${level}`) });

  const french = await test.step('the map as it was entered, in French', () => written(page, 'exemple-francais.pptx', classification));
  const japanese = await test.step('the same map shown in Japanese, the interface in French', async () => {
    await chooseProcessLanguage(page, 'ja');
    await expect(stepOf(page, `${TARGET}-E001`)).toContainText('休暇');
    return written(page, 'exemple-montre-en-japonais.pptx', classification);
  });
  expect(japanese.slides).toBe(french.slides);
  // The file as entered says every step in French and none in Japanese; the file shown in Japanese says every step in Japanese.
  expect(LABELS.fr.filter((label) => !french.text.includes(label))).toEqual([]);
  expect(LABELS.ja.filter((label) => french.text.includes(label))).toEqual([]);
  expect(LABELS.ja.filter((label) => !japanese.text.includes(label))).toEqual([]);
  // What is left in French in the file shown in Japanese is written for the reader, not refused: the texts of the sheets have no translation.
  const left = LABELS.fr.filter((label) => japanese.text.includes(label));
  writeFileSync(join(FOLDER, 'ecrits.txt'), `exemple-francais.pptx : ${String(french.slides)} diapositives\nexemple-montre-en-japonais.pptx : ${String(japanese.slides)} diapositives\nlibellés français encore lus dans le fichier montré en japonais : ${left.length === 0 ? 'aucun' : left.join(' ; ')}\n`);
  writeFileSync(join(FOLDER, 'textes-francais.txt'), french.text);
  writeFileSync(join(FOLDER, 'textes-japonais.txt'), japanese.text);
  await test.step('the page closes within 10 s, asking nothing, nothing left waiting', () => closePage(page));
});
