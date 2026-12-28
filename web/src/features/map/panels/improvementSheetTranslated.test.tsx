// improvementSheetTranslated.test.tsx
// The summary sheet of an improvement of a French project shown in Japanese, asked from its dialog as a person does (lot 13, 13.28): the theme, the pain points, their actions and their steps in Japanese, or as they were written where they are not translated or no longer the text translated; no mark of a translation; a refusal of the host or a font that cannot be read said in the dialog that stays open, nothing saved, the button back.

import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Schema } from '../../../api/client.ts';
import t5fr from '../../../shared/i18n/fragments/36-lot6-t5.fr.json';
import t6fr from '../../../shared/i18n/fragments/36-lot6-t6.fr.json';
import t7fr from '../../../shared/i18n/fragments/36-lot6-t7.fr.json';
import { i18next, loadLanguage } from '../../../shared/i18n/i18n.ts';
import { captureDownloads } from '../../../test/downloads.ts';
import { memoryStorage, renderMapScreen, sourceOf } from '../../../test/editor.tsx';
import { callsTo, fakeApi, type FakeRoutes } from '../../../test/fakeApi.ts';
import { milestoneComparison, SHEET_MILESTONES, SHEET_PROJECT, sheetSideMap, sideOf, snapshotsOf } from '../../../test/improvementSheet.ts';
import { MAP_ID, PROJECT_ID } from '../../../test/maps.ts';
import { BEFORE_WORKSHOP, milestonesOf } from '../../../test/milestones.ts';
import { pdfLines } from '../../../test/pdf.ts';
import { MARKS, serveFonts, stubDrawing, TRANSLATED_COPY, TRANSLATED_MAP, TRANSLATED_PLAN, translatedRoutes } from '../../../test/translatedProject.ts';
import { createMapEditor } from '../state/editor.ts';

type PlanLine = Schema<'ActionPlanLine'>;

const PROJECT = `/api/projects/${PROJECT_ID}`;
const PLAN = `/api/maps/${MAP_ID}/action-plan`;
const PMAP = `/api/maps/${MAP_ID}/pmap`;

const told = (text: string): Schema<'TextTranslationView'> => ({ text, automatic: true, stale: true });
/** A line of the plan now, its texts translated into Japanese when they are given. */
const planLine = (code: string, description: string, ja: { readonly description?: string; readonly action?: string }, overrides: Partial<PlanLine> = {}): PlanLine => ({
  ...(TRANSLATED_PLAN.lines[0] as PlanLine), pain_point_id: code, code, description, action: null,
  translations: { description: ja.description === undefined ? {} : { ja: told(ja.description) }, action: ja.action === undefined ? {} : { ja: told(ja.action) } }, ...overrides,
});
const PLAN_NOW: Schema<'ActionPlanView'> = {
  open_lost_hours_per_month: 13.5,
  lines: [
    planLine('CONGES-I002', 'Saisie en double', { description: '二重入力', action: '二つの道具をつなぐ' }, { action: 'Relier les deux outils' }),
    // Changed since the comparison was read: its translation is that of another text.
    planLine('CONGES-I003', 'Relance par courrier', { description: '郵便での督促' }, { step_code: 'CONGES-E007', step: { text: 'Relancer le service', source_language: 'fr', translations: { ja: '部署に督促する' } } }),
    planLine('CONGES-I004', 'Validation tardive', {}),
    planLine('CONGES-I008', 'Missing receipt', { description: '受領書がない' }, { language: 'en', action: 'Send it at once' }),
  ],
};

const routes = (overrides: FakeRoutes = {}): FakeRoutes => translatedRoutes({
  [`GET ${PROJECT}`]: { json: SHEET_PROJECT },
  [`GET ${PROJECT}/milestones`]: { json: milestonesOf({ milestones: [...SHEET_MILESTONES] }) },
  [`GET ${PROJECT}/snapshots`]: { json: snapshotsOf() },
  [`GET ${PROJECT}/comparison`]: { json: milestoneComparison() },
  [`GET ${PROJECT}/comparison/map`]: { json: sheetSideMap(sideOf(BEFORE_WORKSHOP), 120.5, true) },
  [`GET ${PMAP}`]: { text: JSON.stringify({ ...TRANSLATED_COPY, project: { ...TRANSLATED_COPY.project, code: 'CONGES', description: SHEET_PROJECT.description, description_translations: { ja: '休暇を申請して承認する。' } } }) },
  [`GET ${PLAN}`]: { json: PLAN_NOW },
  ...overrides,
});

let downloads: ReturnType<typeof captureDownloads>;

beforeAll(async () => {
  await loadLanguage('ja');
  for (const fragment of [t5fr, t6fr, t7fr]) i18next.addResourceBundle('fr', 'translation', fragment, true, true);
});

beforeEach(async () => {
  await i18next.changeLanguage('fr');
  downloads = captureDownloads();
  stubDrawing();
});

afterEach(() => {
  downloads.restore();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** The dialog open on a map shown in a language, a milestone chosen, « Créer le PDF » pressed. */
async function asked(shown: string, overrides: FakeRoutes = {}, refused: Parameters<typeof serveFonts>[0] = {}) {
  const sent = fakeApi(routes(overrides));
  const fonts = serveFonts(refused);
  const notes: string[] = [];
  const editor = createMapEditor({ source: sourceOf(TRANSLATED_MAP), storage: memoryStorage(), notify: (text) => { notes.push(text); } });
  renderMapScreen({ mapId: MAP_ID, editor });
  await screen.findByTestId('map-canvas');
  act(() => {
    editor.store.getState().show({ language: shown, origin: 'fr', locked: false });
    editor.floating.getState().open({ kind: 'improvement-sheet' });
  });
  const dialog = screen.getByTestId('improvement-sheet');
  const press = async () => { await userEvent.click(within(dialog).getByTestId('improvement-sheet-confirm')); };
  await vi.waitFor(() => { expect(within(dialog).getByTestId('improvement-sheet-confirm')).toBeEnabled(); });
  sent.length = 0;
  await press();
  return { sent, fonts, notes, dialog, press };
}

/** The texts of the only file saved, its lines joined without their blanks. */
async function saved(): Promise<string> {
  await vi.waitFor(() => { expect(downloads.files).toHaveLength(1); }, { timeout: 60_000 });
  return squeezed(pdfLines(new TextDecoder('latin1').decode(await downloads.files[0]?.content.arrayBuffer())).flat().map((line) => line.text).join(''));
}
const squeezed = (text: string): string => text.replace(/\s/g, '');

describe('the summary sheet of a French project shown in Japanese', { timeout: 90_000 }, () => {
  it('writes the theme, the pain points, their actions and their steps in Japanese, else as they were written', async () => {
    const { sent } = await asked('ja');
    const whole = await saved();
    for (const text of ['休暇を申請して承認する。', '二重入力', '二つの道具をつなぐ', '受領書がない', '部署に督促する']) expect(whole, text).toContain(text);
    for (const text of ['Saisie en double', 'Relier les deux outils', 'Missing receipt', 'Relancer le service', SHEET_PROJECT.description ?? '']) expect(whole, text).not.toContain(squeezed(text));
    // Not translated, or changed since: as they were written, never the translation of another text.
    for (const text of ['Validation tardive', 'Relance manuelle', 'Send it at once', 'Équipe accueil']) expect(whole, text).toContain(squeezed(text));
    for (const word of ['郵便での督促', ...MARKS, 'undefined', 'null']) expect(whole, word).not.toContain(squeezed(word));
    // The description is read in the view of the map, which leaves no event of export.
    expect(callsTo(sent, 'GET', PMAP).map((call) => call.query.toString())).toEqual(['purpose=view']);
  });

  it('whose texts are all in the language shown reads no translation', async () => {
    const french = milestoneComparison();
    const only = { ...french, before_pain_points: (french.before_pain_points ?? []).filter((line) => line.language === 'fr'), after_pain_points: (french.after_pain_points ?? []).filter((line) => line.language === 'fr' && line.step?.language !== 'en') };
    const { sent } = await asked('fr', { [`GET ${PROJECT}/comparison`]: { json: { ...only, before_pain_points: only.before_pain_points.map((line) => ({ ...line, step: null })), after_pain_points: only.after_pain_points.map((line) => ({ ...line, step: null })) } } });
    expect(await saved()).toContain(squeezed('Saisie en double'));
    expect(sent.filter((call) => call.path.startsWith('/api/maps/'))).toEqual([]);
  });
});

describe('a failure is said in the dialog, which stays open', { timeout: 90_000 }, () => {
  it.each([
    ['the comparison', `${PROJECT}/comparison`, 403], ['the plan', PLAN, 404], ['the view of the map', PMAP, 503],
  ] as const)('%s refused by the host: its message, nothing saved, the button back', async (_, path, status) => {
    const { dialog, notes } = await asked('ja', { [`GET ${path}`]: { refused: status, code: 'REFUS', message: 'L’hôte a refusé la lecture.' } });
    expect(await within(dialog).findByRole('alert', undefined, { timeout: 30_000 })).toHaveTextContent('L’hôte a refusé la lecture.');
    expect(within(dialog).getByTestId('improvement-sheet-confirm')).toBeEnabled();
    expect([downloads.files, notes]).toEqual([[], []]);
  });

  it('the Japanese font that cannot be read: no page of empty boxes, then the file once the font is back', async () => {
    const { dialog, fonts, press } = await asked('ja', {}, { reduced: 404 });
    expect(await within(dialog).findByRole('alert', undefined, { timeout: 30_000 })).toHaveTextContent('L’export a échoué. Réessayer dans un instant.');
    expect(downloads.files).toEqual([]);
    fonts.heal();
    await press();
    expect(await saved()).toContain('二重入力');
  });
});
