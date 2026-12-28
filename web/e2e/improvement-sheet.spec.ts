// improvement-sheet.spec.ts
// Journeys of the summary sheet of an improvement (lot 6 of the 3.6, ADR 156): « Fichier > Projet > Feuille de synthèse… » from the sample of the leaves on its milestone, read back as text in French and in English; a target state made, a step carrying a pain point deleted, compared with its origin; a target state imported without its milestones (its reference alone); a photo; no state before (the proposal of an improvement); the sheet asked from a detailed map; the interface in Japanese.

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Download, Locator, Page } from '@playwright/test';
import { pdfInfo, pdfPages, type PdfPage } from '../src/test/pdf.ts';
import type { Api } from './support/api.ts';
import { BOUNDED, closePage } from './support/closing.ts';
import { fileEntry } from './support/file-menu.ts';
import { chooseInterfaceLanguage, expect, openMap, test } from './support/journey.ts';
import { text } from './support/texts.ts';

// Every gesture bounded: a fall says its step and what it waited for, never the end of the test.
test.use(BOUNDED);

/** The packages of the samples (`samples/`): the leaves in French and in English, the Japanese one; their extension is the name of the product, read where it is written (D13). */
const SAMPLES = join(import.meta.dirname, '..', '..', 'samples');
const APP_NAME = text('app.name');
const FILE_TIMEOUT = 60_000;

/** A sheet as the journeys read it: the file, its one page, each text of the page with its white spaces made plain. */
interface Sheet {
  readonly name: string;
  readonly bytes: Buffer;
  readonly pdf: string;
  readonly page: PdfPage;
  readonly pages: readonly PdfPage[];
  readonly lines: readonly string[];
}

/** What a journey asks of the dialog; the state before is the one the dialog offers first unless said. */
interface Ask {
  readonly before?: RegExp | 'none';
  readonly paper?: 'a3' | 'a4';
  readonly currency?: string;
  readonly rate?: string;
  readonly signoff?: boolean;
  readonly effect?: string;
}

/** White spaces of the formatters (no-break, narrow no-break, thin) made plain, so that a journey writes a plain space. */
const plain = (value: string): string => value.replace(/[\u00a0\u2009\u202f]/g, ' ');

/** A package imported as a project of its own, without its people; from a page of the application, as the other journeys do (server mode: only the browser carries the identity). */
async function imported(page: Page, api: Api, sample: string, code: string): Promise<{ projectId: string; mapId: string }> {
  await page.goto('/');
  const sent = await page.evaluate(async ([bytes, address]) => {
    const response = await fetch(address, {
      method: 'POST', credentials: 'same-origin', body: Uint8Array.from(atob(bytes), (sign) => sign.charCodeAt(0)),
      headers: { 'X-Requested-With': 'XMLHttpRequest', 'Content-Type': 'application/octet-stream' },
    });
    return { status: response.status, text: await response.text() };
  }, [readFileSync(join(SAMPLES, `${sample}.${APP_NAME.toLowerCase()}`)).toString('base64'), `/api/projects/import?code=${code}&with_members=false`] as const);
  expect(sent.status, sent.text).toBe(201);
  const projectId = (JSON.parse(sent.text) as { id: string }).id;
  return { projectId, mapId: (await api.get<{ root_map_id: string }>(`/api/projects/${projectId}`)).root_map_id };
}

/** The dialog of the sheet, opened by the File menu. */
async function openDialog(page: Page): Promise<Locator> {
  await page.getByTestId('header-file').click();
  await (await fileEntry(page, 'file.improvement-sheet')).click();
  const dialog = page.getByTestId('improvement-sheet');
  await expect(dialog).toBeVisible();
  // The states before are listed once the host has answered: the button is enabled then.
  await expect(dialog.getByTestId('improvement-sheet-confirm')).toBeEnabled();
  return dialog;
}

/** The states offered before: each option with the group it is under (none for « Aucun »). */
async function offered(dialog: Locator): Promise<{ group: string | null; label: string }[]> {
  return dialog.getByTestId('improvement-sheet-before').locator('option').evaluateAll<{ group: string | null; label: string }[], undefined, HTMLOptionElement>((options) => options.map((option) => ({
    group: option.parentElement instanceof HTMLOptGroupElement ? option.parentElement.label : null, label: option.text,
  })));
}

/** The dialog filled as asked. */
async function fill(dialog: Locator, ask: Ask): Promise<void> {
  const select = dialog.getByTestId('improvement-sheet-before');
  if (ask.before !== undefined) {
    const labels = await select.locator('option').allTextContents();
    const label = ask.before === 'none' ? labels[labels.length - 1] : labels.find((candidate) => ask.before instanceof RegExp && ask.before.test(candidate));
    if (label === undefined) throw new Error(`No state before matches ${String(ask.before)} among ${labels.join(' | ')}.`);
    await select.selectOption({ label });
  }
  if (ask.paper !== undefined) await dialog.getByTestId(`improvement-sheet-paper-${ask.paper}`).check();
  if (ask.currency !== undefined) await dialog.getByTestId('improvement-sheet-currency').selectOption(ask.currency);
  if (ask.rate !== undefined) await dialog.getByTestId('improvement-sheet-rate').fill(ask.rate);
  if (ask.signoff === true) await dialog.getByTestId('improvement-sheet-signoff').check();
  if (ask.effect !== undefined) await dialog.getByTestId('improvement-sheet-effect').fill(ask.effect);
}

/** The file the browser receives when the dialog creates the sheet, read as the journeys read a PDF; the dialog is closed after it. */
async function create(page: Page, dialog: Locator): Promise<Sheet> {
  const download = page.waitForEvent('download', { timeout: FILE_TIMEOUT });
  await dialog.getByTestId('improvement-sheet-confirm').click();
  const file = await download;
  const bytes = readFileSync(await file.path());
  await file.delete();
  await expect(page.getByTestId('improvement-sheet')).toHaveCount(0);
  const pdf = bytes.toString('latin1');
  const pages = pdfPages(pdf);
  const page0 = pages[0] as PdfPage;
  return { name: file.suggestedFilename(), bytes, pdf, page: page0, pages, lines: page0.texts.map((line) => plain(line.text)) };
}

/** The sheet asked from the File menu in one gesture. */
async function sheetOf(page: Page, ask: Ask = {}): Promise<Sheet> {
  const dialog = await openDialog(page);
  await fill(dialog, ask);
  return create(page, dialog);
}

/** The notification of an export gone before the next one starts (one at a time on the screen). */
const notificationsGone = (page: Page) => expect(page.getByTestId('toast-success')).toHaveCount(0, { timeout: 15_000 });

type Column = 'left' | 'right' | 'any';

/** The texts of a column on one line of the page, from the left, the line of the first text equal to the anchor (the nth when asked). */
function rowOf(sheet: Sheet, column: Column, anchor: string | RegExp, nth = 0): string[] {
  const inColumn = sheet.page.texts.filter((line) => column === 'any' || (line.x < sheet.page.width / 2) === (column === 'left'));
  const matches = (line: { text: string }) => (typeof anchor === 'string' ? plain(line.text) === anchor : anchor.test(plain(line.text)));
  const first = inColumn.filter(matches)[nth];
  if (first === undefined) throw new Error(`No line ${String(anchor)} in the ${column} column; the page holds: ${sheet.lines.join(' | ')}`);
  return inColumn.filter((line) => Math.abs(line.y - first.y) < 0.5 && (column !== 'any' || line.x >= first.x - 0.5)).sort((one, other) => one.x - other.x).map((line) => plain(line.text));
}

/** The rows of a table of a column, from the line of its head (excluded) to the line of the next block or sentence (excluded), each row its texts from the left. */
function rowsBetween(sheet: Sheet, column: Column, head: string, end: string | RegExp): string[][] {
  const inColumn = sheet.page.texts.filter((line) => column === 'any' || (line.x < sheet.page.width / 2) === (column === 'left'));
  const top = inColumn.find((line) => plain(line.text) === head);
  const stop = [...sheet.page.texts].sort((one, other) => one.y - other.y).find((line) => top !== undefined && line.y > top.y && (typeof end === 'string' ? plain(line.text) === end : end.test(plain(line.text))));
  if (top === undefined || stop === undefined) throw new Error(`No table ${head} to ${String(end)} in the ${column} column; the page holds: ${sheet.lines.join(' | ')}`);
  const ys = [...new Set(inColumn.filter((line) => line.y > top.y + 0.5 && line.y < stop.y - 0.5).map((line) => Math.round(line.y * 2) / 2))].sort((one, other) => one - other);
  return ys.map((y) => inColumn.filter((line) => Math.abs(line.y - y) < 0.5).sort((one, other) => one.x - other.x).map((line) => plain(line.text)));
}

/** The lines of a column, between two anchors, without the head. */
const linesOf = (sheet: Sheet, column: Column, from: string, to: string | RegExp): string[] => rowsBetween(sheet, column, from, to).map((row) => row.join(' '));

/** The images of a PDF: the digest of the bytes of each, in their order. */
function imageDigests(pdf: string): string[] {
  const images = pdf.matchAll(/<<(?:(?!endobj)[\s\S])*?\/Subtype \/Image(?:(?!endobj)[\s\S])*?>>\r?\nstream\r?\n([\s\S]*?)\r?\nendstream/g);
  return [...images].map((image) => createHash('sha256').update(image[1] ?? '', 'latin1').digest('hex'));
}

/** The pain points of the comparison of a project with its milestone (the host's own reading, the role being the one of the journey). */
async function painPointsOf(api: Api, projectId: string, milestone: string): Promise<{ before: PainPoint[]; after: PainPoint[] }> {
  const read = await api.get<{ before_pain_points: PainPoint[]; after_pain_points: PainPoint[] }>(`/api/projects/${projectId}/comparison?before=${milestone}&after=current&indicators=false`);
  return { before: read.before_pain_points, after: read.after_pain_points };
}

interface PainPoint { readonly code: string; readonly description: string; readonly action: string | null; readonly owner: string | null; readonly due_date: string | null; readonly step: { readonly label: string } | null; }

/** The milestone of a project by its name. */
async function milestoneId(api: Api, projectId: string, name: string): Promise<string> {
  const found = (await api.get<{ milestones: { id: string; name: string }[] }>(`/api/projects/${projectId}/milestones`)).milestones.filter((milestone) => milestone.name === name);
  if (found.length !== 1 || found[0] === undefined) throw new Error(`Not one milestone named ${name}.`);
  return found[0].id;
}

/** The cells of a row of the table of the countermeasures, from the left, each read whole over its two lines at most: the second under the first, lower by half the size of its text in points (in mm), unless the next pain point or the grey « and N more » starts there. */
function measureRowOf(sheet: Sheet, anchor: RegExp): string[] {
  const right = sheet.page.texts.filter((line) => line.x >= sheet.page.width / 2);
  const first = right.find((line) => anchor.test(plain(line.text)));
  if (first === undefined) throw new Error(`No row ${String(anchor)} in the right column; the page holds: ${sheet.lines.join(' | ')}`);
  const at = (y: number, x?: number) => right.filter((line) => Math.abs(line.y - y) < 0.3 && (x === undefined || Math.abs(line.x - x) < 0.5));
  const below = first.y + first.size / 2;
  const ends = at(below, first.x).some((line) => line.grey > 0 || /^[A-Z][A-Z0-9]*-I\d+ /.test(plain(line.text)));
  return at(first.y).filter((line) => line.x >= first.x - 0.5).sort((one, other) => one.x - other.x)
    .map((cell) => [cell, ...(ends ? [] : at(below, cell.x))].map((line) => plain(line.text)).join(' '));
}

/** The twelve indicators of the sample before the workshop and now, as the sheet writes them in French. */
const FRENCH_EFFECT = [
  ['Délai moyen, reprises comprises', '4,2 j', '4,2 j', '0', 'inchangé'], ['Attente après un relais', '1,6 j', '1,6 j', '0', 'inchangé'], ['Autre attente', '2,6 j', '2,6 j', '0', 'inchangé'],
  ['Travail par dossier', '16,1 min', '11,1 min', '\u22125 min', 'mieux'], ['Part de valeur ajoutée', '78,3 %', '78,3 %', '0', 'inchangé'], ['Travail classé', '15,9 %', '23 %', '+7,1 %', 'mieux'],
  ['Relais', '6', '5', '\u22121', 'mieux'], ['Relais par dossier', '5,2', '4,2', '\u22121', 'mieux'], ['Ruptures de support', '1', '1', '0', 'inchangé'],
  ['%C&A cumulé', '80 %', '80 %', '0', 'inchangé'], ['Heures perdues', '5 h', '3,5 h', '\u22121,5 h', 'mieux'], ['Irritants ouverts', '3', '2', '\u22121', 'mieux'],
];

test('the sheet of the sample on its milestone, read as text in French: one page A3, the removed step counted, the removed pain point with its action, its owner and its due date, the hours saved', async ({ page, api }) => {
  const { projectId, mapId } = await imported(page, api, 'conges', 'CONGES');
  await openMap(page, mapId, 'CONGES-E001');
  const dialog = await openDialog(page);
  // The states before: the milestone of the sample first and chosen, then the photo of the 3.5, none last.
  const choices = await offered(dialog);
  expect(choices.map((choice) => choice.group)).toEqual([text('improvement_sheet.milestones'), text('snapshots.title'), null]);
  expect(choices[0]?.label).toMatch(/^Avant l'atelier du \d{1,2} sept\. 2026$/);
  await expect(dialog.getByTestId('improvement-sheet-before').locator('option:checked')).toHaveText(choices[0]?.label ?? '');
  await expect(dialog.getByTestId('improvement-sheet-paper-a3')).toBeChecked();
  const requests: string[] = [];
  page.on('request', (request) => { if (/\/api\/projects\/[^/]+\/(comparison|snapshots)/.test(request.url())) requests.push(request.url()); });
  const sheet = await create(page, dialog);
  await expect(page.getByText(text('export.done'))).toBeVisible();
  // The file: named by the code, the name and the word of the sheet; one page A3 landscape; the title and the creator.
  expect(sheet.name).toMatch(/^CONGES_.*feuille-de-s.*_\d{4}-\d{2}-\d{2}\.pdf$/);
  expect(sheet.pages).toHaveLength(1);
  expect([Math.round(sheet.page.width), Math.round(sheet.page.height)]).toEqual([420, 297]);
  expect(pdfInfo(sheet.pdf, 'Title')).toBe(`CONGES - ${text('improvement_sheet.file')}`);
  expect(pdfInfo(sheet.pdf, 'Creator')).toBe(APP_NAME);
  // Read by the role, never what the person reads: the comparison with the indicators, the photos route for none of the others.
  expect(requests.some((url) => /\/comparison\?.*indicators=true/.test(url))).toBe(true);
  // The band: the project, the two sides, the day, the classification; the thumbnail of the state before.
  expect(sheet.lines).toContain('CONGES - Demande de congés');
  expect(sheet.lines.some((line) => /^Avant : Avant l'atelier du \d{1,2} sept\. 2026$/.test(line))).toBe(true);
  expect(sheet.lines).toContain('Après : État actuel');
  expect(sheet.lines).toContain('Classification : Confidentiel');
  expect(sheet.page.images).toHaveLength(1);
  expect(sheet.lines).toContain(text('improvement_sheet.blocks.theme'));
  expect(sheet.lines).toContain('Du besoin du salarié à l\'enregistrement en paie.');
  // The state of affairs before: the twelve values, the two waits being the parts of the lead time.
  const before = rowsBetween(sheet, 'left', 'Indicateur', text('improvement_sheet.blocks.causes'));
  expect(before.map((row) => row[0])).toEqual(FRENCH_EFFECT.map((row) => row[0]));
  expect(before.map((row) => row[1])).toEqual(FRENCH_EFFECT.map((row) => row[1]));
  // The causes: the open pain points, the heaviest first, the one without hours last.
  const footer = /^Généré par /;
  expect(linesOf(sheet, 'left', text('improvement_sheet.blocks.causes'), footer)).toEqual([
    'CONGES-I001 Relances multiples du manager 3,5 h', 'CONGES-I004 Papier égaré 1,5 h', 'CONGES-I003 Aucun outil unique pour les absences',
  ]);
  // The measures: every pain point of the project, the one of the removed step marked removed, with what it was before.
  const head = rowOf(sheet, 'right', 'Irritant');
  expect(head).toEqual(['Irritant', 'Étape', 'Action', 'Responsable', 'Échéance', 'État']);
  const points = await painPointsOf(api, projectId, await milestoneId(api, projectId, 'Avant l\'atelier'));
  const known = points.before.find((point) => point.code === 'CONGES-I004');
  expect(known?.step?.label).toBe('Archiver le papier');
  const removed = measureRowOf(sheet, /^CONGES-I004 /);
  expect(removed[0]).toBe('CONGES-I004 Papier égaré');
  expect(removed[1]).toBe('Archiver le papier');
  // Each action whole, as the host reads it, never cut short.
  expect([Boolean(known?.action), removed[2]]).toEqual([true, known?.action]);
  expect(removed.slice(3)).toEqual(['Service RH', '15/10/2026', 'retiré']);
  // The others keep their state; the one of no step says so.
  const reminders = points.after.find((point) => point.code === 'CONGES-I001')?.action;
  expect([Boolean(reminders), ...measureRowOf(sheet, /^CONGES-I001 /).slice(1, 3)]).toEqual([true, 'Valider la demande', reminders]);
  expect(measureRowOf(sheet, /^CONGES-I003 /).slice(1)).toEqual(['détaché', 'à l’étude']);
  // The effect: the twelve indicators before, after and their change, then the charge, the hours saved, the counts.
  expect(rowsBetween(sheet, 'right', 'Indicateur', /^Charge :/)).toEqual([...FRENCH_EFFECT]);
  const effect = linesOf(sheet, 'right', text('improvement_sheet.blocks.effect'), text('improvement_sheet.blocks.next'));
  expect(effect).toContain(text('improvement_sheet.quantitative'));
  expect(effect).toContain(text('improvement_sheet.charge', { before: '10,1 h', after: '6,7 h' }));
  expect(effect).toContain(text('improvement_sheet.hours_saved', { month: '3,3 h', year: '39,6 h' }));
  expect(effect).toContain(text('improvement_sheet.pain_points', { closed: 1, reopened: 0, added: 0, open: 2 }));
  expect(effect).toContain(text('improvement_sheet.steps', { removed: 1, added: 0, changed: 1 }));
  // No rate, no sum of money; no qualitative effect typed, none printed.
  expect(sheet.lines.some((line) => /^(Gain|Hausse de coût) :/.test(line))).toBe(false);
  expect(sheet.lines).not.toContain(text('improvement_sheet.qualitative'));
  // The next steps: the open pain points now, and the footer on the page.
  expect(linesOf(sheet, 'right', text('improvement_sheet.blocks.next'), footer)).toEqual(['CONGES-I001 Relances multiples du manager 3,5 h', 'CONGES-I003 Aucun outil unique pour les absences']);
  expect(sheet.lines).toContain(`Généré par ${APP_NAME}`);
  await closePage(page);
});

/** The twelve indicators of the sample of the leaves in English, before and now. */
const ENGLISH_EFFECT = [
  ['Average lead time, rework included', '4.2 d', '4.2 d', '0', 'unchanged'], ['Wait after a handoff', '1.6 d', '1.6 d', '0', 'unchanged'], ['Other wait', '2.6 d', '2.6 d', '0', 'unchanged'],
  ['Work per case', '16.1 min', '11.1 min', '\u22125 min', 'better'], ['Value-added share', '78.3%', '78.3%', '0', 'unchanged'], ['Work classified', '15.9%', '23%', '+7.1%', 'better'],
  ['Handoffs', '6', '5', '\u22121', 'better'], ['Handoffs per case', '5.2', '4.2', '\u22121', 'better'], ['Media breaks', '1', '1', '0', 'unchanged'],
  ['Rolled %C&A', '80%', '80%', '0', 'unchanged'], ['Hours lost', '5 h', '3.5 h', '\u22121.5 h', 'better'], ['Open pain points', '3', '2', '\u22121', 'better'],
];

test('the sheet of the English sample on its milestone, the interface in English: the same figures, each text in English', async ({ page, api }) => {
  const { projectId, mapId } = await imported(page, api, 'leave', 'LEAVE');
  await openMap(page, mapId, 'LEAVE-E001');
  await chooseInterfaceLanguage(page, 'en');
  const sheet = await sheetOf(page);
  expect(sheet.pages).toHaveLength(1);
  expect([Math.round(sheet.page.width), Math.round(sheet.page.height)]).toEqual([420, 297]);
  expect(sheet.name).toMatch(/^LEAVE_.*_\d{4}-\d{2}-\d{2}\.pdf$/);
  expect(pdfInfo(sheet.pdf, 'Creator')).toBe(APP_NAME);
  expect(sheet.lines).toContain('LEAVE - Leave request');
  expect(sheet.lines.some((line) => /^Before: Before the workshop of Sep 1, 2026$/.test(line))).toBe(true);
  expect(sheet.lines).toContain('After: Current state');
  expect(sheet.lines).toContain('Classification: Confidential');
  expect(sheet.page.images).toHaveLength(1);
  expect(['Theme', 'Current situation', 'Causes', 'Countermeasures', 'Effect', 'Next steps'].filter((title) => !sheet.lines.includes(title))).toEqual([]);
  // The removed pain point, with what it was before the workshop.
  expect(rowOf(sheet, 'right', 'Pain point')).toEqual(['Pain point', 'Step', 'Action', 'Owner', 'Due date', 'Status']);
  const known = (await painPointsOf(api, projectId, await milestoneId(api, projectId, 'Before the workshop'))).before.find((point) => point.code === 'LEAVE-I004');
  const removed = measureRowOf(sheet, /^LEAVE-I004 /);
  expect([removed[0], removed[1]]).toEqual(['LEAVE-I004 Lost paper', 'Archive the paper']);
  expect([Boolean(known?.action), removed[2]]).toEqual([true, known?.action]);
  expect(removed.slice(3)).toEqual(['HR department', '10/15/2026', 'removed']);
  // The effect and its sentences.
  expect(rowsBetween(sheet, 'left', 'Indicator', 'Causes')).toEqual(ENGLISH_EFFECT.map((row) => [row[0], row[1]]));
  expect(rowsBetween(sheet, 'right', 'Indicator', /^Workload:/)).toEqual(ENGLISH_EFFECT);
  const effect = linesOf(sheet, 'right', 'Effect', 'Next steps');
  expect(effect).toContain('Workload: before 10.1 h, after 6.7 h');
  expect(effect).toContain('Hours saved: 3.3 h a month, 39.6 h a year');
  expect(effect).toContain('Pain points closed: 1; reopened: 0; new: 0; still open: 2');
  expect(effect).toContain('Steps removed: 1; added: 0; changed: 1');
  expect(sheet.lines.some((line) => /[À-ÿ]/.test(line) && !line.includes(APP_NAME))).toBe(false);
  await closePage(page);
});

test('the rate and the currency give the money, are kept by the browser, and a rate of zero is not kept; the sign-off block comes in the order of the language, on A4', async ({ page, api }) => {
  const { mapId } = await imported(page, api, 'conges', 'CONGES');
  await openMap(page, mapId, 'CONGES-E001');
  let dialog = await openDialog(page);
  await expect(dialog.getByTestId('improvement-sheet-rate')).toBeDisabled();
  await fill(dialog, { paper: 'a4', currency: 'EUR', rate: '45', signoff: true, effect: 'Moins de relances.' });
  const sheet = await create(page, dialog);
  expect([Math.round(sheet.page.width), Math.round(sheet.page.height)]).toEqual([297, 210]);
  expect(sheet.pages).toHaveLength(1);
  // 39,6 h a year at 45 euros an hour; the sum written by the formatter of the language.
  expect(sheet.lines).toContain('Gain : 1 782,00 € par an, au taux de 45,00 € de l’heure');
  expect(sheet.lines).toContain(text('improvement_sheet.qualitative'));
  expect(sheet.lines).toContain('Moins de relances.');
  // The sign-off block: the three boxes to sign by their gesture, then the day and the last milestone, in the order of the language, in the right half of the band.
  const signoff = rowOf(sheet, 'any', 'Rédigé');
  expect(signoff.map((cell) => cell.replace(/^Date : .*$/, 'Date : …'))).toEqual(['Rédigé', 'Vérifié', 'Approuvé', 'Date : …', 'Dernier jalon : Avant l\'atelier']);
  expect(signoff[3]).toMatch(/^Date : \d{1,2}(er)? \S+ \d{4}$/);
  expect(sheet.page.texts.find((line) => line.text === 'Rédigé')?.x).toBeGreaterThan(sheet.page.width * 0.4);
  await expect(page.getByText(text('export.done'))).toBeVisible();
  await notificationsGone(page);
  // Kept by the browser, read again at the next opening.
  dialog = await openDialog(page);
  await expect(dialog.getByTestId('improvement-sheet-currency')).toHaveValue('EUR');
  await expect(dialog.getByTestId('improvement-sheet-rate')).toHaveValue('45');
  // A rate of zero is said not kept, and the sheet stays in hours.
  await dialog.getByTestId('improvement-sheet-rate').fill('0');
  await expect(dialog).toContainText(text('improvement_sheet.rate_unused'));
  const hours = await create(page, dialog);
  expect(hours.lines.some((line) => /^Heures gagnées : 3,3 h par mois, 39,6 h par an$/.test(line))).toBe(true);
  expect(hours.lines.some((line) => /^(Gain|Hausse de coût)/.test(line))).toBe(false);
  await notificationsGone(page);
  dialog = await openDialog(page);
  await expect(dialog.getByTestId('improvement-sheet-currency')).toHaveValue('EUR');
  await expect(dialog.getByTestId('improvement-sheet-rate')).toHaveValue('');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('improvement-sheet')).toHaveCount(0);
  await closePage(page);
});

test('a photo is a state before without a thumbnail: the mention, the twelve values, no hours saved, no removed pain point', async ({ page, api }) => {
  const { mapId } = await imported(page, api, 'conges', 'CONGES');
  await openMap(page, mapId, 'CONGES-E001');
  const requests: string[] = [];
  page.on('request', (request) => { if (/\/api\/projects\/[^/]+\/(comparison|snapshots)/.test(request.url())) requests.push(request.url()); });
  const sheet = await sheetOf(page, { before: /^Photo « Avant l'atelier » du / });
  expect(sheet.pages).toHaveLength(1);
  expect(sheet.lines.some((line) => /^Avant : Photo « Avant l'atelier » du \d{1,2} sept\. 2026$/.test(line))).toBe(true);
  expect(sheet.page.images).toHaveLength(0);
  expect(sheet.lines).toContain(text('improvement_sheet.no_map_photo'));
  // The facilitator is the one the photo is read for: the regard of the facilitator is no mention to him.
  expect(sheet.lines).not.toContain(text('improvement_sheet.photo_regard'));
  const before = rowsBetween(sheet, 'left', 'Indicateur', text('improvement_sheet.blocks.causes'));
  expect(before.map((row) => row[1])).toEqual(FRENCH_EFFECT.map((row) => row[2]));
  expect(sheet.lines).toContain(text('improvement_sheet.causes_photo', { count: 2, hours: '3,5 h' }));
  // The measures: the pain points now only, what a photo does not keep said.
  expect(sheet.lines.some((line) => line.startsWith('CONGES-I004'))).toBe(false);
  expect(sheet.lines).toContain(text('improvement_sheet.measures_photo'));
  // The effect: nothing changed since this photo; no hours saved, no charge, no money, no count of steps, and the sentence that says so.
  expect(rowsBetween(sheet, 'right', 'Indicateur', text('improvement_sheet.effect_photo')).map((row) => row.slice(1))).toEqual(FRENCH_EFFECT.map((row) => [row[2], row[2], '0', 'inchangé']));
  expect(sheet.lines.some((line) => /^(Heures gagnées|Hausse de charge|Charge|Gain|Irritants fermés|Étapes retirées) :/.test(line))).toBe(false);
  // Never a comparison of the indicators between two sides that are the same.
  expect(requests.length).toBeGreaterThan(0);
  expect(requests.filter((url) => /indicators=true/.test(url))).toEqual([]);
  await closePage(page);
});

test('no state before is the proposal of an improvement: the banner, the twelve values in one column read as text, no change and no sign, no effect and no next steps', async ({ page, api }) => {
  const { mapId } = await imported(page, api, 'conges', 'CONGES');
  await openMap(page, mapId, 'CONGES-E001');
  const requests: string[] = [];
  page.on('request', (request) => { if (/\/api\/projects\/[^/]+\/(comparison|snapshots)/.test(request.url())) requests.push(request.url()); });
  const dialog = await openDialog(page);
  await expect(dialog.getByTestId('improvement-sheet-effect')).toBeEnabled();
  await fill(dialog, { before: 'none' });
  // Nothing to say of an effect not yet measured: the field is greyed.
  await expect(dialog.getByTestId('improvement-sheet-effect')).toBeDisabled();
  const sheet = await create(page, dialog);
  expect(sheet.pages).toHaveLength(1);
  expect(sheet.lines).toContain('CONGES - Demande de congés');
  expect(sheet.lines).toContain(text('improvement_sheet.none'));
  expect(sheet.lines.some((line) => /^(Avant|Après) :/.test(line))).toBe(false);
  expect(sheet.page.images).toHaveLength(1);
  // The blocks: the theme, the state of affairs, the causes and the measures, where the page stops.
  const titles = ['Thème', 'État des lieux', 'Causes', 'Mesures'].map((title) => sheet.lines.includes(title));
  expect(titles).toEqual([true, true, true, true]);
  expect(sheet.lines.some((line) => ['Effet', 'Effet quantitatif', 'Effet qualitatif', 'Suite'].includes(line))).toBe(false);
  // The twelve indicators in one column: the head, then a name and its value, no change, no sign, no mark of better or worse.
  expect(rowOf(sheet, 'left', 'Indicateur')).toEqual(['Indicateur', 'Valeur']);
  const rows = rowsBetween(sheet, 'left', 'Indicateur', 'Causes');
  expect(rows).toEqual(FRENCH_EFFECT.map((row) => [row[0], row[2]]));
  const written = rows.flat();
  expect(written.some((cell) => /^[+\u2212]/.test(cell) || ['mieux', 'moins bien', 'inchangé', 'Avant', 'Après', 'Écart'].includes(cell))).toBe(false);
  // The causes and the measures read the pain points now: the removed one is not there.
  expect(linesOf(sheet, 'left', 'Causes', /^Généré par /)).toEqual(['CONGES-I001 Relances multiples du manager 3,5 h', 'CONGES-I003 Aucun outil unique pour les absences']);
  expect(sheet.lines.some((line) => line.startsWith('CONGES-I004'))).toBe(false);
  // Asked without a comparison of the indicators between two sides that are the same: none is asked.
  expect(requests.filter((url) => /indicators=true/.test(url))).toEqual([]);
  expect(requests.length).toBeGreaterThan(0);
  await closePage(page);
});

test('the sheet asked on a detailed map has the thumbnail of the main map, the same figures', async ({ page, api }) => {
  const { mapId } = await imported(page, api, 'conges', 'CONGES');
  const root = await api.map(mapId);
  const detailed = root.steps.find((step) => step.sub_map_id !== null);
  expect(detailed, 'the sample holds a detailed step').toBeDefined();
  const detailMapId = detailed?.sub_map_id ?? '';
  await openMap(page, mapId, 'CONGES-E001');
  const fromMain = await sheetOf(page);
  await notificationsGone(page);
  const maps: string[] = [];
  page.on('request', (request) => { if (/\/comparison\/map\b/.test(request.url())) maps.push(request.url()); });
  const firstOfDetail = (await api.map(detailMapId)).steps[0]?.code ?? '';
  await openMap(page, detailMapId, firstOfDetail);
  await expect(page.getByTestId('breadcrumb-level-1')).toBeVisible();
  const fromDetail = await sheetOf(page);
  // The two sides of the thumbnail are the main maps: no map below is asked, and the picture is the one of the sheet made from the main map.
  expect(maps.length).toBeGreaterThan(0);
  expect(maps.filter((url) => /parent_step/.test(url))).toEqual([]);
  expect(imageDigests(fromDetail.pdf)).toEqual(imageDigests(fromMain.pdf));
  expect(imageDigests(fromDetail.pdf)).toHaveLength(1);
  // The sheet is the same but for the hour of the day it was made.
  const withoutHour = (sheet: Sheet) => sheet.lines.filter((line) => !/ à \d{1,2}:\d{2}/.test(line));
  expect(withoutHour(fromDetail)).toEqual(withoutHour(fromMain));
  await closePage(page);
});

test('the interface in Japanese: the sheet is made, saved, not empty, one page of the paper asked', async ({ page, api }) => {
  const { mapId } = await imported(page, api, 'kyuka', 'KYUKA');
  await openMap(page, mapId, 'KYUKA-E001');
  await chooseInterfaceLanguage(page, 'ja');
  // The Japanese text of the sheet is written in the PDF as an image, no font carrying it being in the product yet (lot 3 of the 3.6 is not there): what is checked
  // without reading any Japanese is the file itself, its name by the code, its one page of the paper, its thumbnail and its creator; the text read back from the
  // PDF, in Latin and in Japanese, is left to the journey of the lot 3. What is left to read once the Japanese font of the PDF is there: the titles of the six
  // blocks (theme, current situation, causes, measures, effect, next steps), the figures of the indicator tables and the hours saved, the sign-off block (its three
  // boxes, its date, its last milestone), and the sum in yens with its sign and its grouped digits (rate 1000).
  const sheet = await sheetOf(page);
  expect(sheet.name).toMatch(/^KYUKA_.*_\d{4}-\d{2}-\d{2}\.pdf$/);
  expect(sheet.bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  expect(sheet.bytes.length).toBeGreaterThan(10_000);
  expect(sheet.pages).toHaveLength(1);
  expect([Math.round(sheet.page.width), Math.round(sheet.page.height)]).toEqual([420, 297]);
  expect(pdfInfo(sheet.pdf, 'Title')).toMatch(/^KYUKA - ./);
  expect(pdfInfo(sheet.pdf, 'Creator')).toBe(APP_NAME);
  expect(sheet.page.images.length).toBeGreaterThan(0);
  await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
  await closePage(page);
});

/**
 * The expense claims with their sheets: 120 claims a month, entered by the employee in 20 minutes, validated by the manager in
 * 15; a pain point on the document the entering produces, with its action, its owner and its due date.
 */
async function claims(api: Api): Promise<string> {
  const { mapId } = await api.project('NDF', 'Notes de frais');
  const employee = (await api.map(mapId)).lanes[0]?.id ?? '';
  const manager = await api.lane(mapId, 'Manager', 'person');
  const start = await api.step(mapId, employee, 0, 'Note de frais à rembourser', 'start');
  const enter = await api.step(mapId, employee, 1, 'Saisir la note de frais');
  const validate = await api.step(mapId, manager, 2, 'Valider la note');
  const end = await api.step(mapId, employee, 3, 'Note remboursée', 'end');
  for (const [source, target] of [[start, enter], [enter, validate], [validate, end]] as const) await api.flow(mapId, source, target);
  const first = (await api.map(mapId)).steps.find((step) => step.id === start);
  await api.send('PATCH', `/api/steps/${start}`, { volume: { quantity: 120, period: 'month' } }, first?.version);
  await api.sheet(enter, 20, [2, 'day']);
  await api.sheet(validate, 15, [3, 'day']);
  const made = await api.send<{ outputs: { document: { id: string } }[] }>('POST', `/api/steps/${enter}/documents`, {
    direction: 'output', name: 'Note', location: null, wait_hours: null, share_confirmed: null,
  });
  await api.send('PUT', `/api/steps/${validate}/uses/${made.outputs[0]?.document.id ?? ''}`, {
    wait_hours: null, percent_complete_accurate: null, pain_point: 'Pièces manquantes', lost_hours_per_month: 4, action: 'Liste de contrôle', owner: 'Comptabilité', due_date: '2026-11-30',
  }, 0);
  return mapId;
}

/** The target state of the claims made by the File menu; its map open. */
async function targetOf(page: Page, api: Api): Promise<{ projectId: string; mapId: string }> {
  const sourceMap = await claims(api);
  await openMap(page, sourceMap, 'NDF-E004');
  await page.getByTestId('header-file').click();
  await (await fileEntry(page, 'file.target')).click();
  const dialog = page.getByRole('dialog', { name: 'Créer l’état cible' });
  await dialog.getByLabel('Code court').fill('NDFC');
  await dialog.getByRole('button', { name: 'Créer' }).click();
  await expect(page).not.toHaveURL(new RegExp(sourceMap));
  const mapId = /\/maps\/([^/?#]+)/.exec(page.url())?.[1] ?? '';
  await expect(page.getByTestId('step-NDFC-E002')).toBeVisible();
  return { projectId: (await api.map(mapId)).project_id, mapId };
}

/** The step that carries the pain point deleted from the target state (its flows stitched), the map read again. */
async function deleteTheStep(page: Page, api: Api, mapId: string): Promise<void> {
  const gone = (await api.map(mapId)).steps.find((step) => step.label === 'Saisir la note de frais');
  await api.send('DELETE', `/api/steps/${gone?.id ?? ''}?stitch=true`, undefined, gone?.version);
  await page.reload();
  await expect(page.getByTestId('step-NDFC-E003')).toBeVisible();
  await expect(page.getByTestId('step-NDFC-E002')).toHaveCount(0);
}

/** The target state of the claims, the step that carries the pain point deleted from it. */
async function targetWithoutTheStep(page: Page, api: Api): Promise<{ projectId: string; mapId: string }> {
  const target = await targetOf(page, api);
  await deleteTheStep(page, api, target.mapId);
  return target;
}

test('a target state made, a step carrying a pain point deleted, compared with its origin: the pain point removed with its plan, the step counted', async ({ page, api }) => {
  const { projectId } = await targetWithoutTheStep(page, api);
  const dialog = await openDialog(page);
  // The origin of the target state first and chosen, then its reference among the photos.
  const choices = await offered(dialog);
  expect(choices.map((choice) => choice.group)).toEqual([text('improvement_sheet.milestones'), text('snapshots.title'), null]);
  expect(choices[0]?.label).toMatch(/^État d’origine du /);
  expect(choices[1]?.label).toMatch(/^Référence : « État d’origine », /);
  await expect(dialog.getByTestId('improvement-sheet-before').locator('option:checked')).toHaveText(choices[0]?.label ?? '');
  const sheet = await create(page, dialog);
  expect(sheet.pages).toHaveLength(1);
  expect(sheet.lines).toContain('NDFC - Notes de frais (état cible)');
  expect(sheet.lines.some((line) => /^Avant : État d’origine du /.test(line))).toBe(true);
  expect(sheet.page.images).toHaveLength(1);
  // The pain point of the step deleted: counted removed, with what it was in the origin, read from the host as well.
  const origin = (await painPointsOf(api, projectId, await milestoneId(api, projectId, 'État d’origine'))).before.find((point) => point.code === 'NDFC-I001');
  expect(origin?.step?.label).toBe('Saisir la note de frais');
  const removed = measureRowOf(sheet, /^NDFC-I001 /);
  expect(removed).toEqual(['NDFC-I001 Pièces manquantes', 'Saisir la note de frais', 'Liste de contrôle', 'Comptabilité', '30/11/2026', 'retiré']);
  expect(origin?.action).toBe('Liste de contrôle');
  const effect = linesOf(sheet, 'right', text('improvement_sheet.blocks.effect'), text('improvement_sheet.blocks.next'));
  expect(effect).toContain(text('improvement_sheet.pain_points', { closed: 1, reopened: 0, added: 0, open: 0 }));
  expect(effect).toContain(text('improvement_sheet.steps', { removed: 1, added: 0, changed: 0 }));
  expect(effect).toContain(text('improvement_sheet.charge', { before: '70 h', after: '30 h' }));
  expect(effect).toContain(text('improvement_sheet.hours_saved', { month: '40 h', year: '480 h' }));
  // What the host cannot measure is said unknown on both sides, with no change and no sign.
  expect(rowOf(sheet, 'right', 'Part de valeur ajoutée')).toEqual(['Part de valeur ajoutée', 'inconnu', 'inconnu', 'inconnu']);
  expect(rowOf(sheet, 'right', 'Travail par dossier')).toEqual(['Travail par dossier', '35 min', '15 min', '\u221220 min', 'mieux']);
  expect(rowOf(sheet, 'right', 'Heures perdues')).toEqual(['Heures perdues', '4 h', '0 h', '\u22124 h', 'mieux']);
  expect(rowOf(sheet, 'right', 'Irritants ouverts')).toEqual(['Irritants ouverts', '1', '0', '\u22121', 'mieux']);
  await closePage(page);
});

/** The package of the project, its milestones left out: the file the browser receives. */
async function exportedWithoutMilestones(page: Page): Promise<Download> {
  await page.getByTestId('header-file').click();
  await (await fileEntry(page, 'file.export')).click();
  const dialog = page.getByTestId('export-package');
  await dialog.getByTestId('export-package-with-milestones').uncheck();
  const download = page.waitForEvent('download', { timeout: FILE_TIMEOUT });
  await dialog.getByTestId('export-package-confirm').click();
  return download;
}

test('a target state imported without its milestones keeps its reference alone: the reference is the state before, with no thumbnail and no hours saved', async ({ page, api }) => {
  await targetWithoutTheStep(page, api);
  const exported = await exportedWithoutMilestones(page);
  const path = await exported.path();
  // Imported as a project of its own, under a free code.
  await page.goto('/');
  await page.getByTestId('home-import-package').click();
  await page.getByTestId('import-package-file').setInputFiles(path);
  await page.getByTestId('import-package-check').click();
  await page.getByTestId('import-package-code').fill('ndfd');
  await page.getByTestId('import-package-check').click();
  await expect(page.getByTestId('package-preview')).toBeVisible();
  await page.getByTestId('import-package-confirm').click();
  await expect(page.getByTestId('step-NDFD-E003')).toBeVisible();
  await exported.delete();
  const dialog = await openDialog(page);
  const choices = await offered(dialog);
  expect(choices.map((choice) => choice.group)).toEqual([text('snapshots.title'), null]);
  expect(choices[0]?.label).toMatch(/^Référence : « État d’origine », /);
  await expect(dialog.getByTestId('improvement-sheet-before').locator('option:checked')).toHaveText(choices[0]?.label ?? '');
  const sheet = await create(page, dialog);
  expect(sheet.pages).toHaveLength(1);
  expect(sheet.lines.some((line) => /^Avant : Référence : « État d’origine », /.test(line))).toBe(true);
  expect(sheet.page.images).toHaveLength(0);
  expect(sheet.lines).toContain(text('improvement_sheet.no_map_photo'));
  expect(sheet.lines).toContain(text('improvement_sheet.measures_photo'));
  expect(sheet.lines).toContain(text('improvement_sheet.effect_photo'));
  expect(sheet.lines.some((line) => /^(Heures gagnées|Hausse de charge|Charge|Gain|Irritants fermés|Étapes retirées) :/.test(line))).toBe(false);
  // The reference as it was made: its indicators, the lead time of the two days waited for.
  expect(rowsBetween(sheet, 'left', 'Indicateur', text('improvement_sheet.blocks.causes'))).toEqual([
    ['Délai moyen, reprises comprises', '5 j'], ['Attente après un relais', '3 j'], ['Autre attente', '2 j'], ['Travail par dossier', '35 min'],
    ['Part de valeur ajoutée', 'inconnu'], ['Travail classé', '0 %'], ['Relais', '2'], ['Relais par dossier', '2'], ['Ruptures de support', '0'],
    ['%C&A cumulé', 'inconnu'], ['Heures perdues', '4 h'], ['Irritants ouverts', '1'],
  ]);
  expect(sheet.lines).toContain(text('improvement_sheet.causes_photo', { count: 1, hours: '4 h' }));
  await closePage(page);
});

test('no state before draws the map of today as its thumbnail: the one of the origin while nothing changed, another once a step is deleted', async ({ page, api }) => {
  const { mapId } = await targetOf(page, api);
  const origin = await sheetOf(page);
  await notificationsGone(page);
  const today = await sheetOf(page, { before: 'none' });
  await notificationsGone(page);
  // Nothing changed since the origin: the map of the origin is the map of today.
  expect(imageDigests(today.pdf)).toHaveLength(1);
  expect(imageDigests(today.pdf)).toEqual(imageDigests(origin.pdf));
  await deleteTheStep(page, api, mapId);
  const changed = await sheetOf(page, { before: 'none' });
  expect(imageDigests(changed.pdf)).toHaveLength(1);
  expect(imageDigests(changed.pdf)).not.toEqual(imageDigests(today.pdf));
  await closePage(page);
});
