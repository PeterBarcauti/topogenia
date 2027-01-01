// japanese-input.spec.ts
// Journeys of the Japanese input (plan 3.6, A1): the gestures of typing played with a simulated input method for each family of systems (Windows as documented, Windows as measured, other systems, Safari), every one of them honoured since the lot 1, none an expected failure any more; a gesture that writes reads the host once the host has replied to its write.

import type { CDPSession, Locator, Page } from '@playwright/test';
import type { components } from '../src/api/generated/schema.ts';
import type { Api, MapRead } from './support/api.ts';
import { cancel, compose, confirm, FAMILIES, fullWidth, statesOf, WINDOWS_FAMILIES, type Family } from './support/ime.ts';
import { expect, openMap, test } from './support/journey.ts';
import { laneOf } from './support/map-editing.ts';

test.use({ locale: 'ja-JP' });

// The words typed, as the input method shows them key after key, and the kanji it proposes.
const WORDS = {
  order: { states: statesOf([['ty', 'ちゅ'], ['', 'う'], ['m', 'も'], ['n', 'ん'], ['sy', 'しょ']]), text: '注文書' },
  check: { states: statesOf([['w', 'を'], ['k', 'か'], ['k', 'く'], ['n', 'に'], ['n', 'ん'], ['s', 'す'], ['r', 'る']]), text: 'を確認する' },
  sales: { states: statesOf([['', 'え'], ['', 'い'], ['gy', 'ぎょ'], ['', 'う']]), text: '営業' },
  department: { states: statesOf([['b', 'ぶ']]), text: '部' },
  approved: { states: statesOf([['sy', 'しょ'], ['', 'う'], ['n', 'に'], ['n', 'ん']]), text: '承認' },
  done: { states: statesOf([['z', 'ず'], ['m', 'み']]), text: '済み' },
  after: { states: statesOf([['k', 'か'], ['', 'い'], ['z', 'ぜ'], ['n', 'ん'], ['g', 'ご']]), text: '改善後' },
  kana: { states: statesOf([['k', 'か'], ['k', 'く'], ['n', 'に'], ['n', 'ん']]), text: 'かくにん' },
};

interface Row { readonly id: string; readonly code: string }

/** A project in Japanese: four steps in its first lane, one flow between the first two. */
interface Laid {
  readonly mapId: string;
  readonly laneCode: string;
  readonly laneId: string;
  readonly steps: readonly [Row, Row, Row, Row];
  readonly flowId: string;
  read(): Promise<MapRead>;
}

interface Context { readonly page: Page; readonly cdp: CDPSession; readonly family: Family; readonly laid: Laid }

/** What a gesture answers: `ok` when the field behaved as a Japanese typist expects, `seen` what was observed. */
interface Outcome { readonly ok: boolean; readonly seen: string }

interface Gesture {
  readonly id: string;
  readonly title: string;
  /**
   * Played for the two families of Windows only (the 88 passes of the criterion of task 1.11): the code proposed does not
   * depend on the keys of the conversion, and the direct typing is played in the four families by `input-method.spec.ts`.
   */
  readonly windowsOnly?: true;
  play(context: Context): Promise<Outcome>;
}

const STEP_LABELS = ['受付', '出荷', '請求', '入金'] as const;

async function layOut(api: Api): Promise<Laid> {
  const { mapId } = await api.project('IME', '受注から出荷まで', 'ja');
  const laneId = await laneOf(api, mapId);
  const ids: string[] = [];
  for (const [column, label] of STEP_LABELS.entries()) ids.push(await api.step(mapId, laneId, column, label));
  const [a = '', b = '', c = '', d = ''] = ids;
  const flowId = await api.flow(mapId, a, b);
  const map = await api.map(mapId);
  const row = (id: string): Row => ({ id, code: map.steps.find((step) => step.id === id)?.code ?? '' });
  const laneCode = map.lanes.find((lane) => lane.id === laneId)?.code ?? '';
  return { mapId, laneCode, laneId, steps: [row(a), row(b), row(c), row(d)], flowId, read: () => api.map(mapId) };
}

/** The interface and the profile in Japanese, as for a user of the Japanese market. */
async function inJapanese(api: Api): Promise<void> {
  const me = await api.get<components['schemas']['ProfileView']>('/api/me');
  await api.send('PATCH', '/api/me', { language: 'ja', first_visit_done: true }, me.version);
}

const settle = (page: Page): Promise<void> => page.waitForTimeout(350);

/** The bound of a reply of the host to a write: the one of the expectations of the run (`playwright.config.ts`). */
const REPLY_BOUND = 10_000;

/**
 * The reply of the host to the first write `method path` sent from now on: called before the gesture that writes, awaited
 * before the host is read, so that the read follows this event and never a delay (in the Server mode, under load, the host
 * answers a write after more than a second). Says what came, for the outcome.
 */
function replyTo(page: Page, method: string, path: string): Promise<string> {
  return page.waitForResponse((response) => response.request().method() === method && new URL(response.url()).pathname === path, { timeout: REPLY_BOUND })
    .then(async (response) => {
      await response.finished();
      return `host replied ${String(response.status())}`;
    })
    .catch(() => `no reply of the host within ${String(REPLY_BOUND / 1000)} s`);
}
const shown = async (locator: Locator): Promise<boolean> => (await locator.count()) > 0 && locator.first().isVisible();
const short = (code: string): string => `E${String(Number(code.split('-E')[1]))}`;

async function stepLabel(laid: Laid, row: Row): Promise<string> {
  return (await laid.read()).steps.find((step) => step.id === row.id)?.label ?? '';
}

/** Confirms a word, then a second one if the field stayed open, then Enter to close it: what a typist does for a name of two words. */
async function confirmTwice(context: Context, field: Locator, first: { states: string[]; text: string }, second: { states: string[]; text: string }): Promise<boolean> {
  const { page, cdp, family } = context;
  await compose(cdp, family, first.states, first.text);
  await confirm(cdp, family, first.text);
  await settle(page);
  const stillOpen = await shown(field);
  if (stillOpen) {
    await compose(cdp, family, second.states, second.text);
    await confirm(cdp, family, second.text);
    await settle(page);
    if (await shown(field)) await page.keyboard.press('Enter');
    await settle(page);
  }
  return stillOpen;
}

const openTarget = async (page: Page): Promise<void> => {
  await page.getByTestId('header-file').click();
  await page.getByTestId('menu-file-cascade-project').click();
  await page.getByTestId('menu-file-file.target').click();
  await page.getByTestId('target').waitFor();
};

async function openSheetLine(page: Page, row: Row): Promise<Locator> {
  await page.getByTestId(`step-${row.code}`).click();
  await page.keyboard.press('Enter');
  await page.getByTestId('sheet-body').or(page.getByTestId('sheet-read')).waitFor();
  if (await page.locator('[data-testid^="sheet-fold-"][aria-expanded="false"]').count() > 0) await page.getByTestId('sheet-fold-all').click();
  const line = page.getByTestId('procedure-text-1');
  await line.click();
  return line;
}

const GESTURES: readonly Gesture[] = [
  {
    id: 'step-name-confirm', title: 'step name: Enter confirms the conversion (two words in a row)',
    async play(context) {
      const { page, laid } = context;
      const step = laid.steps[0];
      await page.getByTestId(`step-${step.code}`).click();
      await page.keyboard.press('F2');
      const field = page.getByTestId('step-label-input');
      await field.waitFor();
      const saved = replyTo(page, 'PATCH', `/api/steps/${step.id}`);
      const stillOpen = await confirmTwice(context, field, WORDS.order, WORDS.check);
      const reply = await saved;
      const label = await stepLabel(laid, step);
      return { ok: stillOpen && label === '注文書を確認する', seen: `field ${stillOpen ? 'stayed open' : 'closed at the first confirmation'}; name saved "${label}" (${reply})` };
    },
  },
  {
    id: 'step-name-cancel', title: 'step name: Escape gives the conversion up',
    async play({ page, cdp, family, laid }) {
      const step = laid.steps[1];
      await page.getByTestId(`step-${step.code}`).click();
      await page.keyboard.press('F2');
      const field = page.getByTestId('step-label-input');
      await field.waitFor();
      await compose(cdp, family, WORDS.kana.states);
      await cancel(cdp, family);
      await settle(page);
      const stillOpen = await shown(field);
      if (stillOpen) await page.keyboard.press('Escape');
      await settle(page);
      const label = await stepLabel(laid, step);
      return { ok: stillOpen && label === '出荷', seen: `field ${stillOpen ? 'stayed open' : 'closed with the conversion'}; name "${label}"` };
    },
  },
  {
    id: 'lane-name-confirm', title: 'lane name: Enter confirms the conversion',
    async play(context) {
      const { page, laid } = context;
      await page.getByTestId(`lane-head-${laid.laneCode}`).dblclick();
      const field = page.getByTestId('lane-name-input');
      await field.waitFor();
      const saved = replyTo(page, 'PATCH', `/api/lanes/${laid.laneId}`);
      const stillOpen = await confirmTwice(context, field, WORDS.sales, WORDS.department);
      const reply = await saved;
      const name = (await laid.read()).lanes.find((lane) => lane.id === laid.laneId)?.name ?? '';
      return { ok: stillOpen && name === '営業部', seen: `field ${stillOpen ? 'stayed open' : 'closed at the first confirmation'}; name saved "${name}" (${reply})` };
    },
  },
  {
    id: 'flow-label', title: 'flow label: Enter confirms, Escape gives the conversion up',
    async play({ page, cdp, family, laid }) {
      // A straight flow has no height: the right click lands on its line, between its two steps, and the menu opens the label.
      const from = await page.getByTestId(`step-${laid.steps[0].code}`).boundingBox();
      const to = await page.getByTestId(`step-${laid.steps[1].code}`).boundingBox();
      if (from === null || to === null) throw new Error('The two steps of the flow are not drawn.');
      await page.mouse.click((from.x + from.width + to.x) / 2, from.y + from.height / 2, { button: 'right' });
      await page.getByTestId('menu-flow').getByTestId('menu-flow-flow.label').click();
      const field = page.getByTestId('flow-label-input');
      await field.waitFor();
      const saved = replyTo(page, 'PATCH', `/api/flows/${laid.flowId}`);
      await compose(cdp, family, WORDS.approved.states, WORDS.approved.text);
      await confirm(cdp, family, WORDS.approved.text);
      await settle(page);
      const afterConfirm = await shown(field);
      let afterCancel = false;
      if (afterConfirm) {
        await compose(cdp, family, WORDS.done.states);
        await cancel(cdp, family);
        await settle(page);
        afterCancel = await shown(field);
        if (afterCancel) await page.keyboard.press('Enter');
        await settle(page);
      }
      const reply = await saved;
      const label = (await laid.read()).flows.find((flow) => flow.id === laid.flowId)?.label ?? '';
      return {
        ok: afterConfirm && afterCancel && label === '承認',
        seen: `after Enter: field ${afterConfirm ? 'open' : 'closed'}; after Escape: field ${afterCancel ? 'open' : 'closed, input lost'}; label "${label}" (${reply})`,
      };
    },
  },
  {
    id: 'command-bar', title: 'command bar "Link by codes": Enter confirms the conversion',
    async play(context) {
      const { page, laid } = context;
      await page.getByTestId('map-canvas').click({ position: { x: 700, y: 350 } });
      await page.keyboard.press('Control+k');
      const field = page.getByTestId('command-bar-input');
      await field.waitFor();
      await page.keyboard.type(`${short(laid.steps[0].code)} > ${short(laid.steps[2].code)} : `);
      const saved = replyTo(page, 'POST', `/api/maps/${laid.mapId}/command`);
      const stillOpen = await confirmTwice(context, field, WORDS.approved, WORDS.done);
      const reply = await saved;
      const made = (await laid.read()).flows.find((flow) => flow.source_step_id === laid.steps[0].id && flow.target_step_id === laid.steps[2].id);
      return {
        ok: stillOpen && made?.label === '承認済み',
        seen: `bar ${stillOpen ? 'stayed open' : 'sent at the first confirmation'}; flow ${made === undefined ? 'not created' : `created, label "${made.label ?? ''}"`} (${reply})`,
      };
    },
  },
  {
    id: 'command-bar-full-width', title: 'command bar "Link by codes": signs in full width',
    async play({ page, cdp, laid }) {
      await page.getByTestId('map-canvas').click({ position: { x: 700, y: 350 } });
      await page.keyboard.press('Control+k');
      await page.getByTestId('command-bar-input').waitFor();
      const line = `${fullWidth(short(laid.steps[1].code))} ${fullWidth('>')} ${fullWidth(short(laid.steps[3].code))} ${fullWidth(':')} はい`;
      const saved = replyTo(page, 'POST', `/api/maps/${laid.mapId}/command`);
      await cdp.send('Input.insertText', { text: line });
      await page.keyboard.press('Enter');
      const reply = await saved;
      await settle(page);
      const refused = await shown(page.getByTestId('command-bar-error'));
      const message = refused ? (await page.getByTestId('command-bar-error').innerText()).replace(/\s+/g, ' ').trim() : '';
      const made = (await laid.read()).flows.find((flow) => flow.source_step_id === laid.steps[1].id && flow.target_step_id === laid.steps[3].id);
      return { ok: made !== undefined, seen: `${made === undefined ? `refused: ${message}` : `flow created, label "${made.label ?? ''}"`} (${reply})` };
    },
  },
  {
    id: 'dialog-cancel', title: 'dialog "Target state": Escape gives the conversion up',
    async play({ page, cdp, family }) {
      await openTarget(page);
      await page.getByTestId('target-label').click();
      await page.getByTestId('target-label').press('Control+a');
      await compose(cdp, family, WORDS.after.states, WORDS.after.text);
      // Escape after the Space bar: the measured suite leaves the conversion open, the text back to its reading (report ime-reel, line 59).
      await cancel(cdp, family, WORDS.after.states.at(-1));
      await settle(page);
      const stillOpen = await shown(page.getByTestId('target'));
      return { ok: stillOpen, seen: `dialog ${stillOpen ? 'stayed open' : 'closed with the conversion, input lost'}` };
    },
  },
  {
    id: 'code-field', title: 'project code field: typing with the Japanese keyboard on',
    async play({ page, cdp, family }) {
      await openTarget(page);
      const field = page.getByTestId('target-code');
      await field.click();
      await field.press('Control+a');
      await field.press('Delete');
      // The typist types K A I Z E N; the input method, left on, shows it as kana being converted.
      await compose(cdp, family, statesOf([['k', 'か'], ['', 'い'], ['z', 'ぜ'], ['n', 'ん']]));
      const during = await field.inputValue();
      await confirm(cdp, family, 'かいぜん');
      await settle(page);
      const kana = await field.inputValue();
      await field.press('Control+a');
      await field.press('Delete');
      await cdp.send('Input.insertText', { text: fullWidth('KAIZEN') });
      await settle(page);
      const wide = await field.inputValue();
      return { ok: wide === 'KAIZEN', seen: `during the conversion: "${during}"; kana confirmed: "${kana}"; full width letters: "${wide}"` };
    },
  },
  {
    id: 'sheet-line-confirm', title: 'sheet, line of the procedure: Enter confirms the conversion',
    async play({ page, cdp, family, laid }) {
      const line = await openSheetLine(page, laid.steps[2]);
      await compose(cdp, family, WORDS.order.states, WORDS.order.text);
      await confirm(cdp, family, WORDS.order.text);
      await settle(page);
      const lines = await page.locator('[data-testid^="procedure-text-"]').count();
      const value = await line.inputValue();
      return { ok: lines === 1 && value === WORDS.order.text, seen: `${String(lines)} line${lines > 1 ? 's' : ''}; first line "${value}"` };
    },
  },
  {
    id: 'sheet-cancel', title: 'sheet: Escape gives the conversion up',
    async play({ page, cdp, family, laid }) {
      await openSheetLine(page, laid.steps[3]);
      await compose(cdp, family, WORDS.kana.states);
      await cancel(cdp, family);
      await settle(page);
      const stillOpen = await shown(page.getByTestId('sheet-panel'));
      return { ok: stillOpen, seen: `sheet ${stillOpen ? 'stayed open' : 'closed with the conversion'}` };
    },
  },
  {
    id: 'new-project-code', title: 'new project: code proposed from a Japanese name', windowsOnly: true,
    async play({ page, cdp, family }) {
      await page.goto('/');
      await page.getByTestId('home-new-project').click();
      await page.getByTestId('home-start-menu-blank').click();
      await page.getByTestId('new-project').waitFor();
      await page.getByTestId('new-project-name-ja').click();
      await compose(cdp, family, statesOf([['zy', 'じゅ'], ['ty', 'ちゅ'], ['', 'う'], ['sy', 'しょ'], ['r', 'り']]), '受注処理');
      await confirm(cdp, family, '受注処理');
      await page.waitForTimeout(1500);
      const name = await page.getByTestId('new-project-name-ja').inputValue();
      const code = await page.getByTestId('new-project-code').inputValue();
      const enabled = await page.getByTestId('new-project-create').isEnabled();
      return { ok: code !== '', seen: `name "${name}"; code proposed "${code}"; create button ${enabled ? 'enabled' : 'disabled until the code is typed in Latin letters'}` };
    },
  },
  {
    id: 'type-to-start', title: 'direct typing on a chosen step (without F2), the setting "Conversion input" on', windowsOnly: true,
    async play(context) {
      const { page, cdp, family, laid } = context;
      const step = laid.steps[3];
      // The setting on (decision 135): the step chosen alone holds its name field ready, and the first key goes to the conversion.
      const setting = page.getByTestId('ribbon-ime-typing');
      await setting.click();
      const on = await setting.getAttribute('aria-pressed');
      await page.getByTestId(`step-${step.code}`).click();
      const field = page.locator('[data-testid="step-label-input"][data-ready="true"]');
      const ready = await field.waitFor({ timeout: 3000 }).then(() => true, () => false);
      if (!ready) return { ok: false, seen: `setting pressed "${on ?? ''}"; no name field held ready in the step` };
      const saved = replyTo(page, 'PATCH', `/api/steps/${step.id}`);
      await compose(cdp, family, WORDS.kana.states);
      await confirm(cdp, family, WORDS.kana.text);
      await settle(page);
      if (await shown(page.getByTestId('step-label-input'))) await page.keyboard.press('Enter');
      const reply = await saved;
      const label = await stepLabel(laid, step);
      return { ok: label === WORDS.kana.text, seen: `name saved "${label}" for the keys k a k u n i n (${reply})` };
    },
  },
];

test.describe('Japanese input, simulated input method', () => {
  for (const gesture of GESTURES) {
    for (const family of FAMILIES) {
      if (gesture.windowsOnly === true && !WINDOWS_FAMILIES.includes(family)) continue;
      test(`${gesture.id} (${family}): ${gesture.title} (A1)`, async ({ page, api }) => {
        await inJapanese(api);
        const laid = await layOut(api);
        await openMap(page, laid.mapId, laid.steps[0].code);
        await settle(page);
        const cdp = await page.context().newCDPSession(page);
        const outcome = await gesture.play({ page, cdp, family, laid });
        test.info().annotations.push({ type: 'seen', description: outcome.seen });
        expect(outcome.ok, outcome.seen).toBe(true);
      });
    }
  }
});
