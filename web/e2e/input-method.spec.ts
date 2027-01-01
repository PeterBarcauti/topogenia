// input-method.spec.ts
// Journeys of the typing by conversion that the lot 1 of the 3.6 adds (plan 3.6, lines 570-579; cadrage of lot 1, task 1.11 and its precisions 3 to 6): each gesture writes in full the text it expects, played in the four families of systems where the keys of the conversion matter, once where they do not; the French keyboard is played alike.

import { readFileSync } from 'node:fs';
import type { CDPSession, Locator, Page } from '@playwright/test';
import type { components } from '../src/api/generated/schema.ts';
import { TOAST_DELAYS } from '../src/shared/ui/toasts.ts';
import type { Api, MapRead } from './support/api.ts';
import { accentedLetter, cancel, chosen, compose, confirm, deadKey, FAMILIES, fullWidthByF9, heldSpace, releasedSpace, statesOf, type Family } from './support/ime.ts';
import { expect, openMap, test } from './support/journey.ts';
import { laneOf } from './support/map-editing.ts';

interface Row { readonly id: string; readonly code: string }

/** A project of four steps in its first lane, its map opened. */
interface Laid {
  readonly mapId: string;
  readonly steps: readonly [Row, Row, Row, Row];
  read(): Promise<MapRead>;
}

interface Context { readonly page: Page; readonly cdp: CDPSession; readonly family: Family; readonly laid: Laid; readonly api: Api }

interface Gesture {
  readonly id: string;
  readonly title: string;
  /** The four families when the keys of the conversion matter; one family when they do not, the gesture then played once. */
  readonly families: readonly Family[];
  play(context: Context): Promise<void>;
}

/** The keys of the conversion do not matter: the gesture is played once, with the keys of Windows. */
const ONCE: readonly Family[] = ['windows'];

const LAYOUTS = {
  ja: { name: '入力の試験', steps: ['開始', '準備', '確認', '終了'] },
  fr: { name: 'Essai du clavier', steps: ['Début', 'Suite', 'Contrôle', 'Fin'] },
} as const;

type Language = keyof typeof LAYOUTS;

// The words typed, as the input method shows them key after key, and what it gives at their end.
const KAIZEN = statesOf([['k', 'か'], ['', 'い'], ['z', 'ぜ'], ['n', 'ん']]);
const KAIZEN_KATSUDOU = statesOf([['k', 'か'], ['', 'い'], ['z', 'ぜ'], ['n', 'ん'], ['k', 'か'], ['t', 'つ'], ['d', 'ど'], ['', 'う']]);
const AKUNIN = statesOf([['', 'あ'], ['k', 'く'], ['n', 'に'], ['n', 'ん']]);
/** The states of a text typed one character after the other, as the input method shows them. */
const keyByKey = (text: string): string[] => Array.from(text, (_, index) => Array.from(text).slice(0, index + 1).join(''));
// Chinese by pinyin: the Latin letters under conversion, then the characters the Space bar chooses.
const GAIJIN = keyByKey('gaijin');
const GAIJIN_GUOCHENG = keyByKey('gaijinguocheng');

const CODE_HELP = '大文字 3～6 文字。一意で、あとから変更できません（例：VIS）。';
const CODE_PROPOSED = '名前から提案されました。';
/**
 * How long the offer of the setting is watched for: it is shown at once when the composition starts (LabelInput.tsx,
 * offerOnce in readyField.ts), and a notification of information stays shown this long (toasts.ts). Its first reading
 * waits this long, and so does each watch of its absence.
 */
const OFFER_WATCH_MS = TOAST_DELAYS.info;
/** An empty place of the background of the map, as the Japanese journeys click it. */
const BACKGROUND = { x: 700, y: 350 } as const;

/** A .pmap without code, named in Japanese (precision 4): the minimal sample of the repository under another name. */
const MINIMAL = JSON.parse(readFileSync(new URL('../../samples/minimal.pmap', import.meta.url), 'utf-8')) as Record<string, unknown>;
const WITHOUT_CODE = JSON.stringify({ ...MINIMAL, project: { name: '改善活動' } });

async function layOut(api: Api, language: Language): Promise<Laid> {
  const { mapId } = await api.project('ESSAI', LAYOUTS[language].name, language);
  const laneId = await laneOf(api, mapId);
  const ids: string[] = [];
  for (const [column, label] of LAYOUTS[language].steps.entries()) ids.push(await api.step(mapId, laneId, column, label));
  const map = await api.map(mapId);
  const row = (id = ''): Row => ({ id, code: map.steps.find((step) => step.id === id)?.code ?? '' });
  return { mapId, steps: [row(ids[0]), row(ids[1]), row(ids[2]), row(ids[3])], read: () => api.map(mapId) };
}

/** The interface and the profile in Japanese, as for a user of the Japanese market. */
async function inJapanese(api: Api): Promise<void> {
  const me = await api.get<components['schemas']['ProfileView']>('/api/me');
  await api.send('PATCH', '/api/me', { language: 'ja', first_visit_done: true }, me.version);
}

const labelOf = async (laid: Laid, row: Row): Promise<string> => (await laid.read()).steps.find((step) => step.id === row.id)?.label ?? '';

interface SheetRead { readonly content: { readonly tools: string | null; readonly rule_ids: readonly string[]; readonly procedure: readonly { readonly text: string }[] } }
const sheetOf = (api: Api, row: Row): Promise<SheetRead> => api.get<SheetRead>(`/api/steps/${row.id}/sheet`);

/** The setting « Conversion input » turned on from the ribbon, under its Japanese name (decision of 19/12). */
async function turnOn(page: Page): Promise<void> {
  const setting = page.getByTestId('ribbon-ime-typing');
  await expect(setting).toHaveAccessibleName('IME による入力');
  await setting.click();
  await expect(setting).toHaveAttribute('aria-pressed', 'true');
}

/** The step clicked, the setting on: its name field held ready, out of sight, with the focus. */
async function readyIn(page: Page, row: Row): Promise<Locator> {
  await page.getByTestId(`step-${row.code}`).click();
  const field = page.getByTestId('step-label-input');
  await expect(field).toHaveAttribute('data-ready', 'true');
  await expect(field).toBeFocused();
  return field;
}

/** The name field of a step opened by F2, its name chosen whole. */
async function renameField(page: Page, row: Row): Promise<Locator> {
  await page.getByTestId(`step-${row.code}`).click();
  await page.keyboard.press('F2');
  const field = page.getByTestId('step-label-input');
  await expect(field).toBeFocused();
  return field;
}

async function openSheet(page: Page, row: Row): Promise<void> {
  await page.getByTestId(`step-${row.code}`).click();
  await page.keyboard.press('Enter');
  await page.getByTestId('sheet-body').or(page.getByTestId('sheet-read')).waitFor();
  if (await page.locator('[data-testid^="sheet-fold-"][aria-expanded="false"]').count() > 0) await page.getByTestId('sheet-fold-all').click();
}

async function openTarget(page: Page): Promise<void> {
  await page.getByTestId('header-file').click();
  await page.getByTestId('menu-file-cascade-project').click();
  await page.getByTestId('menu-file-file.target').click();
  await page.getByTestId('target').waitFor();
}

async function openBar(page: Page): Promise<Locator> {
  await page.getByTestId('map-canvas').click({ position: BACKGROUND });
  await page.keyboard.press('Control+k');
  const field = page.getByTestId('command-bar-input');
  await expect(field).toBeFocused();
  return field;
}

/**
 * The tool Select chosen from the ribbon, then the focus taken off its button, which keeps the Space bar as its own key:
 * Space held then shows the Hand in place of the arrow.
 */
async function selectTool(page: Page): Promise<Locator> {
  await page.getByTestId('ribbon-tool.select').click();
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });
  const canvas = page.getByTestId('map-canvas');
  await expect(canvas).toHaveClass(/\btool-select\b/);
  return canvas;
}

/** Ctrl+Z on a French keyboard: its Z sits where a QWERTY keyboard has its W (code KeyW). */
async function undoOnFrenchKeyboard(cdp: CDPSession): Promise<void> {
  await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Control', code: 'ControlLeft', windowsVirtualKeyCode: 17, modifiers: 2 });
  await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'z', code: 'KeyW', windowsVirtualKeyCode: 90, modifiers: 2 });
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'z', code: 'KeyW', windowsVirtualKeyCode: 90, modifiers: 2 });
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Control', code: 'ControlLeft', windowsVirtualKeyCode: 17 });
}

const LETTER_E = { key: 'e', code: 'KeyE', virtual: 69 } as const;

const JAPANESE: readonly Gesture[] = [
  {
    id: 'code-field-conversion', title: 'project code field during a conversion: kana, long kana, F9, Shift, and the line of the letters', families: FAMILIES,
    async play({ page, cdp, family }) {
      await openTarget(page);
      const field = page.getByTestId('target-code');
      await field.click();
      await expect(field).toHaveAccessibleDescription(CODE_HELP);
      // K A I Z E N with the input method on: the kana under conversion are shown as composed, then the code keeps none.
      await compose(cdp, family, KAIZEN);
      await expect(field).toHaveValue('かいぜん');
      await confirm(cdp, family, 'かいぜん');
      await expect(field).toHaveValue('');
      await expect(field).toHaveAccessibleDescription('コードに使えるのは A～Z の英字だけです。');
      // Eight kana: what is composed is shown whole, past the six letters of a code.
      await compose(cdp, family, KAIZEN_KATSUDOU);
      await expect(field).toHaveValue('かいぜんかつどう');
      await confirm(cdp, family, 'かいぜんかつどう');
      await expect(field).toHaveValue('');
      // F9 turns the reading into full width letters: confirmed, they give the code, six letters at most, and the line goes.
      // The reading is the one of the seven keys k a i z e n n, a single ん, as the real input method shows it; F9 gives the seven keys.
      await compose(cdp, family, KAIZEN);
      await fullWidthByF9(cdp, family, 'ｋａｉｚｅｎｎ');
      await expect(field).toHaveValue('ｋａｉｚｅｎｎ');
      await confirm(cdp, family, 'ｋａｉｚｅｎｎ');
      await expect(field).toHaveValue('KAIZEN');
      await expect(field).toHaveAccessibleDescription(CODE_HELP);
      // Shift on the first letter: the method keeps the letters in full width, the first one a capital (the key Shift itself is not sent).
      await field.press('Control+a');
      await field.press('Delete');
      await compose(cdp, family, keyByKey('Ｋａｉｚｅｎ'));
      await expect(field).toHaveValue('Ｋａｉｚｅｎ');
      await confirm(cdp, family, 'Ｋａｉｚｅｎ');
      await expect(field).toHaveValue('KAIZEN');
      await expect(field).toHaveAccessibleDescription(CODE_HELP);
    },
  },
  {
    id: 'ready-field-typing', title: 'direct typing on a chosen step, the setting on: a Japanese name, then a Chinese one', families: FAMILIES,
    async play({ page, cdp, family, laid }) {
      await turnOn(page);
      // The first key goes to the conversion: the name never starts with a Latin letter.
      const field = await readyIn(page, laid.steps[1]);
      await compose(cdp, family, KAIZEN, '改善');
      await expect(field).not.toHaveAttribute('data-ready', 'true');
      await confirm(cdp, family, '改善');
      await expect(field).toHaveValue('改善');
      await page.keyboard.press('Enter');
      await expect.poll(() => labelOf(laid, laid.steps[1])).toBe('改善');
      // By pinyin, on another step: the Space bar chooses the characters and ends the conversion, Enter saves the name.
      await readyIn(page, laid.steps[2]);
      await compose(cdp, family, GAIJIN);
      await chosen(cdp, family, '改进');
      await expect(field).toHaveValue('改进');
      await page.keyboard.press('Enter');
      await expect.poll(() => labelOf(laid, laid.steps[2])).toBe('改进');
    },
  },
  {
    id: 'offer-once', title: 'the setting offered once: a name opened by a letter, then a conversion', families: FAMILIES,
    async play({ page, cdp, family, laid }) {
      const setting = page.getByTestId('ribbon-ime-typing');
      const offer = page.getByTestId('toast-info');
      const field = page.getByTestId('step-label-input');
      // Out of a field the first key comes as a plain letter, and the conversion begins with the next one.
      const begin = async (row: Row) => {
        await page.getByTestId(`step-${row.code}`).click();
        await page.keyboard.press('k');
        await expect(field).toHaveValue('k');
        await compose(cdp, family, AKUNIN);
      };
      // The conversion given up, then the name: nothing is written.
      const leave = async () => {
        await cancel(cdp, family);
        await page.keyboard.press('Escape');
        await expect(field).toHaveCount(0);
      };
      // Watched as long as the first reading may wait: an offer shown at any moment of that time is seen, even one gone since.
      const notOffered = async () => {
        const shown = await offer.waitFor({ state: 'attached', timeout: OFFER_WATCH_MS }).then(() => true, () => false);
        expect(shown).toBe(false);
      };
      await begin(laid.steps[0]);
      await expect(offer.locator('.toast-text')).toHaveText('入力に変換を使用しています。「IME による入力」をオンにすると、選択したステップの名前を最初の文字から入力できます。', { timeout: OFFER_WATCH_MS });
      await expect(offer.getByTestId('toast-action')).toHaveText('オンにする');
      await leave();
      await offer.getByTestId('toast-close').click();
      await expect(offer).toHaveCount(0);
      expect(await page.evaluate(() => localStorage.getItem('app.imeTypingOffered'))).toBe('1');
      // Once per browser: the same gesture on another step, then after the page is loaded again, offers nothing.
      await begin(laid.steps[1]);
      await notOffered();
      await leave();
      await page.reload();
      await expect(page.getByTestId(`step-${laid.steps[2].code}`)).toBeVisible();
      await begin(laid.steps[2]);
      await notOffered();
      await leave();
      await expect(setting).toHaveAttribute('aria-pressed', 'false');
      expect([await labelOf(laid, laid.steps[0]), await labelOf(laid, laid.steps[1]), await labelOf(laid, laid.steps[2])]).toEqual(['開始', '準備', '確認']);
    },
  },
  {
    id: 'proc-proposed', title: 'new project: PROC proposed for a Japanese name, then for a Chinese name', families: ONCE,
    async play({ page, cdp, family }) {
      await page.goto('/');
      await page.getByTestId('home-new-project').click();
      await page.getByTestId('home-start-menu-blank').click();
      const name = page.getByTestId('new-project-name-ja');
      const code = page.getByTestId('new-project-code');
      await name.click();
      await compose(cdp, family, KAIZEN_KATSUDOU, '改善活動');
      await confirm(cdp, family, '改善活動');
      await expect(name).toHaveValue('改善活動');
      await expect(code).toHaveValue('PROC');
      await expect(code).toHaveAccessibleDescription(CODE_PROPOSED);
      // The same field emptied, a Chinese name typed by pinyin: the proposal of the host is the same.
      await name.press('Control+a');
      await name.press('Delete');
      await expect(code).toHaveValue('');
      await compose(cdp, family, GAIJIN_GUOCHENG);
      await chosen(cdp, family, '改进过程');
      await expect(name).toHaveValue('改进过程');
      await expect(code).toHaveValue('PROC');
      await expect(code).toHaveAccessibleDescription(CODE_PROPOSED);
    },
  },
  {
    id: 'open-file-proc', title: 'a file without code opened, its name in Japanese: PROC in the code field (precision 4)', families: ONCE,
    async play({ page }) {
      await page.goto('/');
      await page.getByTestId('home-open-pmap').click();
      const dialog = page.getByTestId('open-pmap');
      await dialog.getByTestId('open-pmap-file').setInputFiles({ name: 'kaizen.pmap', mimeType: 'application/json', buffer: Buffer.from(WITHOUT_CODE) });
      await expect(dialog.getByTestId('open-pmap-name')).toHaveValue('改善活動');
      await expect(dialog.getByTestId('open-pmap-code')).toHaveValue('PROC');
      await expect(dialog.getByTestId('open-pmap-code')).toHaveAccessibleDescription(CODE_PROPOSED);
    },
  },
  {
    id: 'command-bar-conversion', title: 'command bar typed through a conversion: the full width line links, the kana line is refused', families: FAMILIES,
    async play({ page, cdp, family, laid }) {
      // e 1 > e 3 : h a i with the input method on: the signs come in full width, the line links E1 to E3 all the same.
      let field = await openBar(page);
      await compose(cdp, family, keyByKey('ｅ１＞ｅ３：はい'));
      await confirm(cdp, family, 'ｅ１＞ｅ３：はい');
      await expect(field).toHaveValue('ｅ１＞ｅ３：はい');
      await page.keyboard.press('Enter');
      await expect(page.getByTestId('command-bar')).toHaveCount(0);
      const linked = async (from: Row, to: Row) => (await laid.read()).flows.find((flow) => flow.source_step_id === from.id && flow.target_step_id === to.id)?.label ?? 'none';
      await expect.poll(() => linked(laid.steps[0], laid.steps[2])).toBe('はい');
      // The letter e typed as a kana: no step bears that code, the line is refused, nothing is linked.
      field = await openBar(page);
      await compose(cdp, family, keyByKey('え３＞え４：はい'));
      await confirm(cdp, family, 'え３＞え４：はい');
      await page.keyboard.press('Enter');
      const refusal = page.getByTestId('command-bar-error');
      await expect(refusal.locator('p')).toHaveText('コマンドは適用されませんでした。指摘された行を修正してください。');
      await expect(refusal.locator('li')).toHaveText(['1 行目：不明なステップです：え3。']);
      await expect(field).toHaveValue('え３＞え４：はい');
      expect(await linked(laid.steps[2], laid.steps[3])).toBe('none');
    },
  },
  {
    id: 'tool-pill-retyped', title: 'sheet: a tool typed again in another case, then Backspace, keeps its one pill', families: ONCE,
    async play({ page, laid, api }) {
      const row = laid.steps[1];
      await openSheet(page, row);
      const field = page.getByTestId('sheet-tools');
      const pills = page.getByTestId('sheet-tools-field').locator('.tool-pill');
      await field.click();
      await page.keyboard.type('Visio');
      await page.keyboard.press('Enter');
      await expect(pills).toHaveText(['Visio']);
      await page.keyboard.type('visio');
      await page.keyboard.press('Backspace');
      await expect(field).toHaveValue('visi');
      await expect(pills).toHaveText(['Visio']);
      await field.press('Control+a');
      await field.press('Delete');
      await expect(field).toHaveValue('');
      await expect.poll(async () => (await sheetOf(api, row)).content.tools).toBe('Visio');
      // Read again from the host, the step chosen again from the background: one pill.
      await page.getByTestId('sheet-close').click();
      await page.getByTestId('map-canvas').click({ position: BACKGROUND });
      await openSheet(page, row);
      await expect(pills).toHaveText(['Visio']);
    },
  },
  {
    id: 'rule-number-comma', title: 'sheet: rule numbers typed through a conversion, cut at the ideographic comma', families: FAMILIES,
    async play({ page, cdp, family, laid, api }) {
      const row = laid.steps[2];
      await openSheet(page, row);
      const field = page.getByTestId('sheet-rules');
      const pills = page.locator('[data-testid^="sheet-rule-CONGE-"]');
      await field.click();
      // During the conversion nothing is cited; at its end the number before the comma is, folded to ASCII.
      // The journey lays the full width hyphen-minus (U+FF0D) and the ideographic comma (U+3001) as given signs. Under the
      // real Microsoft input method in hiragana mode, the key of the dash is said to give the prolonged sound mark (U+30FC)
      // instead, which a rule number keeps in its fault unless F9 has turned the reading into full width letters first: the
      // real replay of task 1.13 measures the sign this key gives in this field, with and without F9.
      await compose(cdp, family, keyByKey('ＣＯＮＧＥ－００１、ＣＯＮＧＥ－００２'));
      await expect(field).toHaveValue('ＣＯＮＧＥ－００１、ＣＯＮＧＥ－００２');
      await expect(pills).toHaveCount(0);
      await confirm(cdp, family, 'ＣＯＮＧＥ－００１、ＣＯＮＧＥ－００２');
      await expect(pills).toHaveCount(1);
      await expect(page.getByTestId('sheet-rule-CONGE-001')).toBeVisible();
      await expect(field).toHaveValue('ＣＯＮＧＥ－００２');
      // Enter, the conversion over, cites what is left.
      await page.keyboard.press('Enter');
      await expect(page.getByTestId('sheet-rule-CONGE-002')).toBeVisible();
      await expect(field).toHaveValue('');
      await expect.poll(async () => (await sheetOf(api, row)).content.rule_ids).toEqual(['CONGE-001', 'CONGE-002']);
    },
  },
  {
    id: 'space-hand-setting-on', title: 'Space held on the map, the setting on: the Hand, then the tool of before at the release (precision 5)', families: FAMILIES,
    async play({ page, cdp, family, laid }) {
      await turnOn(page);
      const canvas = await selectTool(page);
      // No field open: the Space bar of the map, out of any field, which the input method never takes.
      await expect(page.getByTestId('step-label-input')).toHaveCount(0);
      await page.keyboard.down('Space');
      await page.keyboard.down('Space');
      await expect(canvas).toHaveClass(/\btool-hand\b/);
      await page.keyboard.up('Space');
      await expect(canvas).toHaveClass(/\btool-select\b/);
      // The field held ready in a step chosen: the Space bar taken by the method, held, gives the Hand too, its blanks cleared.
      const field = await readyIn(page, laid.steps[2]);
      await heldSpace(cdp, family, 3);
      await expect(canvas).toHaveClass(/\btool-hand\b/);
      await expect(field).toHaveValue('');
      await expect(field).toHaveAttribute('data-ready', 'true');
      await releasedSpace(cdp, family);
      await expect(canvas).toHaveClass(/\btool-select\b/);
      await expect(field).toHaveAttribute('data-ready', 'true');
      expect(await labelOf(laid, laid.steps[2])).toBe('確認');
    },
  },
  {
    id: 'procedure-line', title: 'sheet, lines of the procedure: a Japanese word confirmed by Enter, then a Chinese one chosen by Space', families: FAMILIES,
    async play({ page, cdp, family, laid, api }) {
      // Under the real input method, the first key after the line is opened has come without its key event (decision-1.4.md,
      // twice): the simulation sends every key with its event and cannot play that absence; it stays for the replay by hand of task 1.13.
      const row = laid.steps[3];
      await openSheet(page, row);
      const first = page.getByTestId('procedure-text-1');
      await first.click();
      await compose(cdp, family, KAIZEN, '改善');
      await confirm(cdp, family, '改善');
      await expect(first).toHaveValue('改善');
      await expect(page.locator('[data-testid^="procedure-text-"]')).toHaveCount(1);
      // Enter, the conversion over, inserts the next line; there, by pinyin.
      await page.keyboard.press('Enter');
      const second = page.getByTestId('procedure-text-2');
      await expect(second).toBeFocused();
      await compose(cdp, family, GAIJIN);
      await chosen(cdp, family, '改进');
      await expect(second).toHaveValue('改进');
      await expect.poll(async () => (await sheetOf(api, row)).content.procedure.map((line) => line.text)).toEqual(['改善', '改进']);
    },
  },
];

const FRENCH: readonly Gesture[] = [
  {
    id: 'french-keyboard', title: 'French keyboard: « ê » by the dead key, Enter, Ctrl+Z, Escape, Space held', families: FAMILIES,
    async play({ page, cdp, family, laid }) {
      const row = laid.steps[0];
      const field = await renameField(page, row);
      await page.keyboard.press('f');
      await deadKey(cdp, family);
      await accentedLetter(cdp, family, 'ê', LETTER_E);
      await page.keyboard.type('te');
      await expect(field).toHaveValue('fête');
      await page.keyboard.press('Enter');
      await expect(field).toHaveCount(0);
      await expect.poll(() => labelOf(laid, row)).toBe('fête');
      // Ctrl+Z from the background gives the name of before back.
      await page.getByTestId('map-canvas').click({ position: BACKGROUND });
      await undoOnFrenchKeyboard(cdp);
      await expect.poll(() => labelOf(laid, row)).toBe('Début');
      // Escape closes the dialog « Target state ».
      await openTarget(page);
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('target')).toHaveCount(0);
      // Space held: the Hand for the time being, the view moved by the mouse, the arrow back at the release.
      const canvas = await selectTool(page);
      const view = page.locator('.react-flow__viewport');
      const before = await view.getAttribute('style');
      const box = await canvas.boundingBox();
      if (box === null) throw new Error('The map is not drawn.');
      await page.mouse.move(box.x + BACKGROUND.x, box.y + BACKGROUND.y);
      await page.keyboard.down('Space');
      await expect(canvas).toHaveClass(/\btool-hand\b/);
      await page.mouse.down();
      await page.mouse.move(box.x + BACKGROUND.x - 120, box.y + BACKGROUND.y - 60, { steps: 10 });
      await page.mouse.up();
      await page.keyboard.up('Space');
      await expect(canvas).toHaveClass(/\btool-select\b/);
      await expect(view).not.toHaveAttribute('style', before ?? '');
    },
  },
  {
    id: 'french-dead-accent-enter', title: 'French keyboard: Enter just after a dead accent ends the accent, the name not saved', families: ['others', 'safari'],
    async play({ page, cdp, family, laid }) {
      // Under macOS and Linux a dead key opens a composition (plan 3.6, lines 577-578): Enter ends it, the field stays.
      const row = laid.steps[1];
      const field = await renameField(page, row);
      await page.keyboard.press('f');
      await deadKey(cdp, family);
      await expect(field).toHaveValue('f^');
      await confirm(cdp, family, '^');
      await expect(field).toBeVisible();
      await expect(field).toHaveValue('f^');
      await page.keyboard.press('Escape');
      await expect(field).toHaveCount(0);
      expect(await labelOf(laid, row)).toBe('Suite');
    },
  },
];

function playAll(gestures: readonly Gesture[], language: Language): void {
  for (const gesture of gestures) {
    for (const family of gesture.families) {
      test(`${gesture.id} (${family}): ${gesture.title}`, async ({ page, api }) => {
        if (language === 'ja') await inJapanese(api);
        const laid = await layOut(api, language);
        await openMap(page, laid.mapId, laid.steps[0].code);
        const cdp = await page.context().newCDPSession(page);
        await gesture.play({ page, cdp, family, laid, api });
      });
    }
  }
}

test.describe('Typing by conversion, simulated input methods, interface in Japanese', () => {
  test.use({ locale: 'ja-JP' });
  playAll(JAPANESE, 'ja');
});

test.describe('French keyboard, simulated families', () => {
  playAll(FRENCH, 'fr');
});
