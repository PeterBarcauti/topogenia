// captures.ts
// The captures of the user manual, in the language MANUEL_LANG names (the interface, its sample and the texts of its file in texts/): the home page, a new project and a proposal of the assistant on its empty map, the sample project (map, menus, sheet, RACI, the route of a flow, detailed map, value stream, the layer Analyse of the Makigami), the dialogs of the header and of the File menu, a collection of the gallery; the screens of the 3.5 (ends of a flow, guided tour, BPMN documents, before and after, milestones and comparison, rules, shared file); those of the 3.6 (translations, notes, images joined, exports of an annotated map, whiteboard); those of the 3.7 (strip of the documents, reading window, menu of a thumbnail, detail from a photo, images in a sheet); a capture that fails is noted and the run goes on.

import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { Locator, Page } from '@playwright/test';
import type { Api } from '../../e2e/support/api.ts';
import { fileEntry } from '../../e2e/support/file-menu.ts';
import { expect, stepOf, test } from '../../e2e/support/journey.ts';
import { middleOfFlow } from '../../e2e/support/map-editing.ts';
import { improvementSheet, scenes36 } from './scenes-36.ts';
import { scenes37 } from './scenes-37.ts';
import { flowEnds, mapScreens } from './scenes-map.ts';
import { beforeAfter, milestonesOfSample, projectOf } from './scenes-milestones.ts';
import { rules } from './scenes-rules.ts';
import { sharedFile } from './scenes-sharing.ts';
import { capture, failures, FOLDER, mapIdOf, restPointer, settled, shot, wholeDialog, zoomIn, zoomOut } from './shots.ts';
import type { Zone } from './shots.ts';
import { ANALYSIS, code, compliantFlow, flowOf, label, LANGUAGE, PROPOSAL, PURCHASE_NAME, SAMPLE, TARGET, TEXTS } from './texts.ts';

/** The code of the small project of purchases: the one the form proposed from its name (capture 02). */
let purchase = '';
/** The folder of the site, read only, whose gallery gives the collection of capture 47. */
const SITE = process.env.MANUEL_SITE ?? '';

/** The interface in the language of the captures, the assistant by copy and paste, allowed on the confidential sample. */
async function prepare(api: Api): Promise<void> {
  const me = await api.get<{ version: number }>('/api/me');
  await api.send('PATCH', '/api/me', { language: LANGUAGE }, me.version);
  const settings = await api.get<{ version: number }>('/api/admin/assistant');
  await api.send('PUT', '/api/admin/assistant', { connector: 'copy_paste', secret: null, allowed_classifications: ['internal', 'confidential'] }, settings.version);
}

/** A request sent in copy and paste, and the reply of the AI of the person pasted back. */
async function pasteReply(page: Page, request: string, reply: string): Promise<void> {
  await page.getByTestId('assistant-field').fill(request);
  await page.getByTestId('assistant-field').press('Enter');
  const copied = page.getByTestId('assistant-copied');
  await copied.getByTestId('assistant-pasted').fill(reply);
  await copied.getByTestId('assistant-read-pasted').click();
}

/** The home page, a new project, and the map the assistant proposes from a pasted reply (captures 01 to 07). */
async function firstProject(page: Page): Promise<void> {
  await page.goto('/');
  await capture(page, '01-accueil', async () => {
    await expect(page.getByTestId('home-sample')).toBeVisible();
    await shot(page, '01-accueil');
  });
  // The sample is offered while no project exists: created first, it opens its map (ADR 111); back to the home page.
  await page.getByTestId('home-sample-create').click();
  await expect(stepOf(page, code(1))).toBeVisible();
  await page.getByTestId('header-brand').click();
  await expect(page.getByTestId(`project-${SAMPLE}`)).toBeVisible();

  // « New project » is a menu of the starts, the blank map first; the form asks the name, proposes the code from it and folds the rest under « More options ».
  await capture(page, '02-nouveau-projet', async () => {
    await page.getByTestId('home-new-project').click();
    await page.getByTestId('home-start-menu-blank').click();
    await page.getByTestId(`new-project-name-${LANGUAGE}`).fill(PURCHASE_NAME);
    const field = page.getByTestId('new-project-code');
    await expect(field).toHaveValue(/^[A-Z]{3,6}$/);
    await expect(page.getByTestId('new-project')).toContainText(label('project.code_proposed'));
    purchase = await field.inputValue();
    await expect(page.getByTestId('new-project-create')).toBeEnabled();
    await shot(page, '02-nouveau-projet');
    await page.getByTestId('new-project-create').click();
    await expect(page.getByTestId('map-empty')).toBeVisible();
    await shot(page, '03-carte-vide');
  });

  await capture(page, '04-assistant-tuiles', async () => {
    await page.getByTestId('ribbon-assistant').click();
    await expect(page.getByTestId('assistant-panel')).toBeVisible();
    await shot(page, '04-assistant-tuiles');
  });

  await capture(page, '05-assistant-proposition', async () => {
    await pasteReply(page, TEXTS.prompt, JSON.stringify(PROPOSAL));
    await expect(page.getByTestId('assistant-proposal')).toBeVisible();
    await page.getByTestId('assistant-preview').click();
    await expect(page.getByTestId('assistant-changes')).toBeVisible();
    await page.getByTestId('assistant-proposal').evaluate((card) => { card.scrollIntoView({ block: 'start' }); });
    await shot(page, '05-assistant-apercu');
    await page.getByTestId('assistant-apply').click();
    await expect(page.getByTestId('assistant-applied')).toBeVisible();
    await page.getByTestId('ribbon-assistant').click();
    await shot(page, '06-carte-appliquee');
  });

  // The sample project, from the home page.
  await capture(page, '07-accueil-projets', async () => {
    await page.getByTestId('header-brand').click();
    await expect(page.getByTestId(`project-${purchase}`)).toBeVisible();
    await shot(page, '07-accueil-projets');
  });
}

/** The sample project: the summary of its map, the map, its menus, the command bar, a sheet and the RACI layer (captures 35, 08 to 17). */
async function sampleMap(page: Page): Promise<void> {
  await page.getByTestId(`project-${SAMPLE}-open`).click();
  await expect(stepOf(page, code(1))).toBeVisible();
  // The summary of the map in its bubble under the title, at the opening (plan 3.1, lot R): folded by the first click after.
  await capture(page, '35-resume-bulle', async () => {
    await expect(page.getByTestId('summary-bubble')).toBeVisible();
    await shot(page, '35-resume-bulle', undefined, true, { x: 0, y: 0, width: 980, height: 190 });
  });
  await zoomOut(page, 1);

  await capture(page, '08-carte', async () => {
    await shot(page, '08-carte');
    await shot(page, '09-ruban', page.getByTestId('ribbon'));
    await shot(page, '10-en-tete', page.getByTestId('app-header'));
  });

  // « Changer le type » is a submenu since F-28: opened, the type of the step checked in it.
  await capture(page, '11-menu-etape', async () => {
    await stepOf(page, code(4)).click({ button: 'right' });
    await expect(page.getByRole('menu').first()).toBeVisible();
    await page.getByTestId('menu-step-cascade-type').click();
    await expect(page.getByTestId('menu-step-cascade-type-menu')).toBeVisible();
    await shot(page, '11-menu-etape', undefined, true);
    await page.keyboard.press('Escape');
  });

  await capture(page, '12-menu-couloir', async () => {
    await page.getByTestId(`lane-head-${SAMPLE}-C02`).click({ button: 'right' });
    await expect(page.getByRole('menu').first()).toBeVisible();
    await shot(page, '12-menu-couloir', undefined, true);
    await page.keyboard.press('Escape');
  });

  await capture(page, '13-barre-de-commande', async () => {
    await page.getByTestId('map-canvas').click({ position: { x: 1300, y: 600 } });
    await page.keyboard.press('Control+k');
    await expect(page.getByTestId('command-bar')).toBeVisible();
    await page.keyboard.type(TEXTS.command_bar);
    await shot(page, '13-barre-de-commande');
    await page.keyboard.press('Escape');
  });

  await capture(page, '14-fiche', async () => {
    await stepOf(page, code(4)).click();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('sheet-state')).toBeVisible();
    await shot(page, '14-fiche');
    await page.keyboard.press('Escape');
  });

  await capture(page, '15-raci', async () => {
    await page.getByTestId('ribbon-raci').click();
    await shot(page, '15-raci-calque');
    // The step the manual names: its lane in R, the letters of the other lanes, the S of the sample on the one lane that bears it.
    await stepOf(page, code(4)).click();
    await expect(page.getByTestId('raci-panel')).toBeVisible();
    await shot(page, '16-raci-panneau');
    await page.keyboard.press('Escape');
    await page.getByTestId('ribbon-matrix').click();
    await expect(page.getByTestId('raci-matrix')).toBeVisible();
    await shot(page, '17-raci-matrice');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('raci-matrix')).toHaveCount(0);
    await page.getByTestId('ribbon-raci').click();
  });
}

/**
 * The handles of the flow from the first step to the second, its departure dragged onto the top of its step, the flow
 * drawn as it would be, framed around the two steps; then the menu of an exit of the decision (captures 31 and 32, ADR 091).
 */
async function flowRoute(page: Page, api: Api): Promise<void> {
  await capture(page, '31-trace-poignees', async () => {
    // Closer, then the view taken back to the top left of the map, where the first two steps are.
    await zoomIn(page, 2);
    const canvas = await page.getByTestId('map-canvas').boundingBox();
    if (canvas === null) throw new Error('No canvas.');
    await page.mouse.move(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2);
    await page.mouse.wheel(0, -3000);
    await page.keyboard.down('Shift');
    await page.mouse.wheel(0, -3000);
    await page.keyboard.up('Shift');
    await settled(page);
    const [from, to] = [await stepOf(page, code(1)).boundingBox(), await stepOf(page, code(2)).boundingBox()];
    if (from === null || to === null) throw new Error('A step is not on the screen.');
    await page.mouse.click((from.x + from.width + to.x) / 2, from.y + from.height / 2);
    const handle = await page.getByTestId('route-end-source').boundingBox();
    if (handle === null) throw new Error('No handle of the departure.');
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
    await page.mouse.down();
    await page.mouse.move(handle.x + handle.width / 2 - 10, handle.y + handle.height / 2 - 10, { steps: 3 });
    const top = await page.getByTestId('route-point-top').boundingBox();
    if (top === null) throw new Error('No point at the top of the step.');
    await page.mouse.move(top.x + top.width / 2, top.y + top.height / 2, { steps: 6 });
    const upper = Math.max(from.y - 60, canvas.y + 2);
    const zone = { x: from.x - 50, y: upper, width: to.x + to.width + 50 - (from.x - 50), height: from.y + from.height + 60 - upper };
    await shot(page, '31-trace-poignees', undefined, true, zone);
    // Escape gives the gesture up: nothing is written on the sample.
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await zoomOut(page, 2);
  });

  await capture(page, '32-menu-fleche', async () => {
    // The exit « no » of the decision, found by its two ends (E003 to E008): the order the flows are drawn in follows the cells of their steps.
    const middle = await middleOfFlow(page, flowOf(await api.map(mapIdOf(page)), code(3), code(8)).id);
    await page.mouse.click(middle.x, middle.y, { button: 'right' });
    await expect(page.getByRole('menu').first()).toBeVisible();
    await shot(page, '32-menu-fleche', undefined, true);
    await page.keyboard.press('Escape');
  });
}

/** The detailed map with a sheet to review, then the value stream layer (captures 18 to 21). */
async function detailAndStream(page: Page): Promise<void> {
  await capture(page, '18-carte-detaillee', async () => {
    await stepOf(page, code(2)).dblclick();
    await expect(stepOf(page, code(9))).toBeVisible();
    await zoomOut(page, 1);
    await shot(page, '18-carte-detaillee');
    await stepOf(page, code(10)).click();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('sheet-state')).toBeVisible();
    await shot(page, '19-fiche-a-revoir');
    await page.keyboard.press('Escape');
    await page.getByTestId('breadcrumb-level-0').click();
    await expect(stepOf(page, code(1))).toBeVisible();
  });

  await capture(page, '20-flux-de-valeur', async () => {
    await page.getByTestId('ribbon-stream').click();
    await expect(page.getByTestId('stream-panel')).toBeVisible();
    await shot(page, '20-flux-de-valeur');
    await stepOf(page, code(1)).click({ button: 'right' });
    await page.getByRole('menuitem', { name: label('menu.step_volume') }).click();
    await expect(page.getByTestId('stream-entry-volume')).toBeVisible();
    await shot(page, '21-volume-entrant', undefined, true);
    await page.keyboard.press('Escape');
    await page.getByTestId('ribbon-stream').click();
  });
}

/**
 * The layer « Analyse » on the sample (Makigami, plan 3.1): its panel, the handoffs put forward by their tile, the places
 * where the team can act, the class of a step in its menu, then the medium of a document in the sheet (captures 36 to 40).
 */
async function analysis(page: Page): Promise<void> {
  const layer = page.getByRole('toolbar').getByRole('button', { name: label('ribbon.analysis'), exact: true });
  const panel = page.getByTestId('analysis-panel');
  await capture(page, '36-analyse', async () => {
    await layer.click();
    await expect(panel.getByTestId('analysis-value-handoffs')).toBeVisible();
    await shot(page, '36-analyse');
    await panel.getByTestId('analysis-tile-handoffs').hover();
    await expect(page.getByTestId('handoff-rank').first()).toBeVisible();
    await shot(page, '37-analyse-relais', undefined, true);
    await restPointer(page);
    await panel.locator('.analysis-place').first().scrollIntoViewIfNeeded();
    await shot(page, '38-analyse-ou-agir', panel);
  });

  await capture(page, '39-menu-valeur', async () => {
    await stepOf(page, code(13)).click({ button: 'right' });
    await expect(page.getByRole('menuitemradio', { name: new RegExp(label('menu.value.waste')) })).toBeVisible();
    await shot(page, '39-menu-valeur', undefined, true);
    await page.keyboard.press('Escape');
    await layer.click();
    await expect(panel).toHaveCount(0);
  });

  await capture(page, '40-document-support', async () => {
    await stepOf(page, code(4)).click();
    await page.keyboard.press('Enter');
    await page.getByTestId('sheet-fold-outputs').click(); // a sheet opens folded (essai J10): the click waits for it, then unfolds its outputs
    await page.getByTestId('sheet-outputs').locator('[data-testid$="-edit"]').first().click();
    await expect(page.getByTestId('document-form-medium')).toBeVisible();
    await aboveFoot(page.getByTestId('document-form-save'));
    await expect.poll(() => clearOfFoot(page.getByTestId('document-form-medium'))).toBe(true);
    await shot(page, '40-document-support');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
  });
}

/**
 * The presentation of the sample (ADR 097, captures 45 and 46): a step told from it (Shift+F5), lit, its subtitle (no banner
 * since the essai J2 of 3.2), counters and bar; then the summary of a story told from the start, its lead time for the work the same as its counters.
 */
async function presentation(page: Page): Promise<void> {
  const stage = page.getByTestId('presenter');
  await capture(page, '45-presentation', async () => {
    await stepOf(page, code(4)).click();
    await page.keyboard.press('Shift+F5');
    await expect(stage).toBeVisible();
    // It opens paused (lot J10): started on the step, it runs on to its lead time (the figure of its counter), then a pause.
    // The step is done at each case since the sample counts ten minutes of work (lot 14, K6): no work by case is said.
    for (const key of ['ArrowRight', 'Space']) await page.keyboard.press(key);
    const lead = label('presenter.say.lead').split('{{lead}}').reduce((longest, part) => (part.length > longest.length ? part : longest));
    await expect(page.getByTestId('presenter-line')).toContainText(lead, { timeout: 15_000 });
    await page.keyboard.press('Space');
    await shot(page, '45-presentation');
  });
  await capture(page, '46-presentation-bilan', async () => {
    await page.keyboard.press('Escape');
    await expect(stage).toHaveCount(0);
    await page.getByTestId('ribbon-present').click();
    await expect(stage).toBeVisible();
    // Opened by « Présenter », paused (lot J10): started on the summary, it runs on to its lead time for the work, then a pause for the capture.
    for (const key of ['End', 'Space']) await page.keyboard.press(key);
    await expect(page.getByTestId('presenter-line')).toContainText(label('presenter.say.closing_lead_work').split('{{')[0] ?? '', { timeout: 15_000 });
    await page.keyboard.press('Space');
    await page.waitForTimeout(900);
    await shot(page, '46-presentation-bilan');
  });
  await page.keyboard.press('Escape');
  await expect(stage).toHaveCount(0);
}

/** The analysis by the assistant, the File menu and its dialogs, the language of the maps (captures 22 to 24, 27, 33 and 44). */
async function menusAndSettings(page: Page): Promise<void> {
  await capture(page, '22-assistant-analyse', async () => {
    await page.getByTestId('ribbon-assistant').click();
    await pasteReply(page, ANALYSIS.request, JSON.stringify(ANALYSIS.reply));
    await expect(page.getByTestId('assistant-reply')).toBeVisible();
    await page.getByTestId('assistant-show-finding').first().click();
    await page.getByTestId('assistant-reply').evaluate((reply) => { reply.scrollIntoView({ block: 'start' }); });
    await shot(page, '22-assistant-analyse');
    await page.getByTestId('ribbon-assistant').click();
  });

  // The short labels of F-30 and the group « Projet » opened, its « Jalons… » and « Charger des règles… » in view.
  await capture(page, '23-menu-fichier', async () => {
    await page.getByTestId('header-file').click();
    await expect(await fileEntry(page, 'file.milestones')).toBeVisible();
    await expect(page.getByTestId('menu-file-file.rules')).toBeVisible();
    await shot(page, '23-menu-fichier', undefined, true);
    await page.keyboard.press('Escape');
  });

  await capture(page, '24-proprietes', async () => {
    await page.getByTestId('header-file').click();
    await (await fileEntry(page, 'file.properties')).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await shot(page, '24-proprietes');
    await page.keyboard.press('Escape');
  });

  await capture(page, '33-export-svg', async () => {
    await page.getByTestId('header-file').click();
    await (await fileEntry(page, 'file.svg')).click();
    await expect(page.getByTestId('export-svg-editable')).toBeEnabled();
    await shot(page, '33-export-svg');
    await page.keyboard.press('Escape');
  });

  // The poster for a wall (Makigami M9): its dialog on A4 landscape, the count, the size and the scale said.
  await capture(page, '44-imprimer-en-grand', async () => {
    await page.getByTestId('header-file').click();
    await (await fileEntry(page, 'file.wall')).click();
    await expect(page.getByTestId('wall-print-summary')).toBeVisible();
    await shot(page, '44-imprimer-en-grand');
    await page.keyboard.press('Escape');
  });

  await capture(page, '27-langue-processus', async () => {
    await page.getByTestId('process-language').click();
    await shot(page, '27-langue-processus', undefined, true);
    await page.keyboard.press('Escape');
  });
}

/** The settings of the AI and the menu of the account (captures 28 and 29). */
async function settingsAndAccount(page: Page): Promise<void> {
  await capture(page, '28-parametres-ia', async () => {
    await page.getByTestId('header-assistant').click();
    const settings = page.getByTestId('assistant-settings');
    await expect(settings).toBeVisible();
    await page.getByTestId('assistant-connector-bedrock').check();
    await page.getByTestId('assistant-region').fill('eu-central-1');
    await page.getByTestId('assistant-profile').fill(TEXTS.profile);
    await page.getByTestId('assistant-model').fill('global.anthropic.claude-sonnet-5-5');
    await wholeDialog(page, settings, () => shot(page, '28-parametres-ia'));
    await page.keyboard.press('Escape');
  });

  await capture(page, '29-menu-compte', async () => {
    await page.getByTestId('header-user').click();
    // The language of the interface, « Check for updates » (the administrator, the links to the site given) and « Quit », the last.
    await expect(page.getByTestId('account-menu-update')).toBeVisible();
    await expect(page.getByTestId('account-menu-quit')).toBeVisible();
    await shot(page, '29-menu-compte', undefined, true);
    await page.keyboard.press('Escape');
  });
}

/**
 * Places the bottom of an element of a side panel a little above the foot of that panel, which stays over its last
 * lines: an element the browser holds for visible at the very bottom of the panel would be hidden behind the foot.
 */
async function aboveFoot(target: Locator): Promise<void> {
  await target.evaluate((element) => {
    let scroller: HTMLElement | null = element.parentElement;
    while (scroller !== null && !(scroller.scrollHeight > scroller.clientHeight && /auto|scroll/.test(getComputedStyle(scroller).overflowY))) scroller = scroller.parentElement;
    if (scroller === null) return;
    const foot = element.closest('.side-panel')?.querySelector('.side-panel-foot');
    const edge = foot?.getBoundingClientRect().top ?? scroller.getBoundingClientRect().bottom;
    scroller.scrollTop += Math.ceil(element.getBoundingClientRect().bottom - edge + 16);
  });
}

/** Whether an element of a side panel is whole between the head and the foot of that panel. */
async function clearOfFoot(target: Locator): Promise<boolean> {
  return target.evaluate((element) => {
    const panel = element.closest('.side-panel');
    const box = element.getBoundingClientRect();
    const top = panel?.querySelector('.side-panel-head')?.getBoundingClientRect().bottom ?? 0;
    const bottom = panel?.querySelector('.side-panel-foot')?.getBoundingClientRect().top ?? window.innerHeight;
    return box.height > 0 && box.top >= top && box.bottom <= bottom;
  });
}

/** The zone of a panel down to the end of what it holds: the room added under it to place an element is left out of the image. */
async function filledZone(panel: Locator): Promise<Zone> {
  return panel.evaluate((node) => {
    const box = node.getBoundingClientRect();
    const scroller = [node, ...node.querySelectorAll('*')].find((element) => element.scrollHeight > element.clientHeight && /auto|scroll/.test(getComputedStyle(element).overflowY)) ?? node;
    const bottoms = [...scroller.children].filter((child) => !child.matches('.side-panel-head')).map((child) => child.getBoundingClientRect().bottom);
    const bottom = Math.min(box.bottom, Math.max(box.top + 200, ...bottoms) + 24);
    return { x: box.x, y: box.y, width: box.width, height: bottom - box.y };
  });
}

type PanelRestore = { paddingBottom: string; scrollTop: number };

/** Places the top of an element right under the sticky head of the panel that scrolls it: no slice of the line before. */
async function alignUnderHeader(target: Locator): Promise<() => Promise<void>> {
  await target.scrollIntoViewIfNeeded();
  const saved = await target.evaluate((element): PanelRestore | null => {
    let scroller: HTMLElement | null = element.parentElement;
    while (scroller !== null && !(scroller.scrollHeight > scroller.clientHeight && /auto|scroll/.test(getComputedStyle(scroller).overflowY))) scroller = scroller.parentElement;
    if (scroller === null) return null;
    const head = scroller.querySelector('.side-panel-head');
    const edge = (head ?? scroller).getBoundingClientRect()[head === null ? 'top' : 'bottom'];
    const need = Math.ceil(element.getBoundingClientRect().top - edge);
    const savedState: PanelRestore = { paddingBottom: scroller.style.paddingBottom, scrollTop: scroller.scrollTop };
    const max = scroller.scrollHeight - scroller.clientHeight;
    if (scroller.scrollTop + need > max) {
      const extra = scroller.scrollTop + need - max;
      const current = Number.parseFloat(getComputedStyle(scroller).paddingBottom) || 0;
      scroller.style.paddingBottom = `${current + extra}px`;
    }
    scroller.scrollTop += need;
    return savedState;
  });
  return async () => {
    if (saved === null) return;
    await target.evaluate((element, state: PanelRestore) => {
      let scroller: HTMLElement | null = element.parentElement;
      while (scroller !== null && !(scroller.scrollHeight > scroller.clientHeight && /auto|scroll/.test(getComputedStyle(scroller).overflowY))) scroller = scroller.parentElement;
      if (scroller === null) return;
      scroller.style.paddingBottom = state.paddingBottom;
      scroller.scrollTop = state.scrollTop;
    }, saved);
  };
}

/**
 * The photos and the target state (Makigami M6, M8, P3e), last since they make a project: the photo of the sample compared
 * with now, the dialog of the target state, then the target whose process sends fewer requests back, compared with its
 * reference (captures 41 to 43).
 */
async function targetState(page: Page, api: Api): Promise<void> {
  const layer = page.getByRole('toolbar').getByRole('button', { name: label('ribbon.analysis'), exact: true });
  const panel = page.getByTestId('analysis-panel');
  await capture(page, '41-photo-comparee', async () => {
    await page.getByTestId('header-brand').click();
    await page.getByTestId(`project-${SAMPLE}-open`).click();
    await expect(stepOf(page, code(1))).toBeVisible();
    await layer.click();
    const photo = panel.locator('.snapshot').first();
    await photo.getByRole('button', { name: label('snapshots.compare') }).click();
    const restore = await alignUnderHeader(photo);
    try {
      await shot(page, '41-photo-comparee', undefined, false, await filledZone(panel));
    } finally {
      await restore();
    }
    await layer.click();
  });

  await capture(page, '42-etat-cible', async () => {
    await page.getByTestId('header-file').click();
    await (await fileEntry(page, 'file.target')).click();
    const dialog = page.getByRole('dialog', { name: label('files.target_title') });
    await dialog.getByLabel(label('project.code')).fill(TARGET);
    await shot(page, '42-etat-cible-creer');
    await dialog.getByRole('button', { name: label('files.target_button') }).click();
    await expect(page).toHaveURL(/\/maps\//);
    await expect(stepOf(page, `${TARGET}-E001`)).toBeVisible();
    // The process wanted: 97 % of the requests compliant, no longer 90 %: fewer sent back to be corrected. The compliant
    // flow is the one from E003 to E004, its label that of the same flow of the sample, read in the language of the captures.
    const sample = await api.map((await projectOf(api, SAMPLE)).root_map_id);
    const compliant = compliantFlow(await api.map(mapIdOf(page)), TARGET, sample, SAMPLE);
    await api.send('PUT', `/api/flows/${compliant.id}/share`, { share: 97 }, compliant.version);
    await page.reload();
    await layer.click();
    await expect(panel.getByTestId('target-comparison')).toBeVisible();
    await expect(panel.getByTestId('target-before-after')).toBeVisible();
    const restore = await alignUnderHeader(panel.getByTestId('target-state'));
    try {
      await shot(page, '43-etat-cible-compare', undefined, false, await filledZone(panel));
    } finally {
      await restore();
    }
  });
}

/** The dialogs of the home page: the opening of a file in every format it reads, the opening of the collection Purchasing of the gallery in the language of the captures, read (never written) in the site next to the repository (captures 34 and 47). */
async function homeDialogs(page: Page): Promise<void> {
  await capture(page, '34-ouvrir-un-fichier', async () => {
    await page.getByTestId('header-brand').click();
    await page.getByTestId('home-open-pmap').click();
    await expect(page.getByRole('dialog', { name: label('files.open_title') })).toBeVisible();
    await shot(page, '34-ouvrir-un-fichier');
    await page.keyboard.press('Escape');
  });

  await capture(page, '47-ouvrir-une-collection', async () => {
    await page.getByTestId('header-brand').click();
    await page.getByTestId('home-open-pmap').click();
    await expect(page.getByRole('dialog', { name: label('files.open_title') })).toBeVisible();
    await page.getByTestId('open-pmap-file').setInputFiles({ name: basename(TEXTS.collection), mimeType: 'application/json', buffer: readFileSync(join(SITE, TEXTS.collection)) });
    await expect(page.getByTestId('collection-row-0')).toBeVisible();
    await shot(page, '47-ouvrir-une-collection');
    await page.getByTestId('collection-cancel').click();
  });
}

test('the captures of the manual', async ({ page, api, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  rmSync(FOLDER, { recursive: true, force: true });
  mkdirSync(FOLDER, { recursive: true });
  await prepare(api);

  await firstProject(page);
  await sampleMap(page);
  await flowRoute(page, api);
  await flowEnds(page, api);
  await detailAndStream(page);
  await analysis(page);
  await presentation(page);
  await mapScreens(page, api);
  await menusAndSettings(page);
  await settingsAndAccount(page);
  await homeDialogs(page);
  // The scenarios that change the projects come last: the target state, its milestones, those of the sample, the rules, the shared file; then those of the 3.6, on a fresh sample, and those of the 3.7, on another.
  await targetState(page, api);
  await beforeAfter(page, api);
  await improvementSheet(page);
  await milestonesOfSample(page, api);
  await rules(page);
  await sharedFile(page, api, purchase);
  await scenes36(page, api);
  await scenes37(page, api);

  writeFileSync(join(FOLDER, 'echecs.txt'), failures.length === 0 ? 'aucun\n' : `${failures.join('\n')}\n`, 'utf8');
  // A capture missing makes the run red: the folders of the manual are then not replaced (harnais, series F).
  expect(failures).toEqual([]);
});
