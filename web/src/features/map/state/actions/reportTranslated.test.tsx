// reportTranslated.test.tsx
// The workbook and the Markdown of a French project shown in Japanese, asked from the File menu as a person does (lot 13, 13.28): the action plan and the notes of the workshop in Japanese, or as they were written where they are not translated; no mark of a translation nor of a review; a bar, a tag and Arabic kept as texts; names of sheets Excel accepts; the notes hidden by the box or by the preference in neither file, the rest of it as for a map without a note; the plan that cannot be read stopping the export before any file; the report told by the AI with the pain points of the team in Japanese, its plan read only for one the map no longer carries.

import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ExcelJS from 'exceljs';
import { i18next, loadLanguage } from '../../../../shared/i18n/i18n.ts';
import frTexts from '../../../../shared/i18n/fragments/36-lot13-t28.fr.json';
import jaTexts from '../../../../shared/i18n/fragments/36-lot13-t28.ja.json';
import { captureDownloads } from '../../../../test/downloads.ts';
import { memoryStorage, renderMapScreen, sourceOf } from '../../../../test/editor.tsx';
import { callsTo, fakeApi, type FakeRoutes } from '../../../../test/fakeApi.ts';
import { chooseFileEntry } from '../../../../test/fileMenu.ts';
import { MAP_ID } from '../../../../test/maps.ts';
import { sampleReport } from '../../../../test/reports.ts';
import { MARKS, noteOf, TRANSLATED_MAP, TRANSLATED_PLAN, translatedRoutes, UNTRANSLATED } from '../../../../test/translatedProject.ts';
import type { Schema } from '../../../../api/client.ts';
import { asksFirst } from '../../model/reviewMarks.ts';
import { createMapEditor } from '../editor.ts';
import { saveReport } from './exports.ts';

const PLAN = `/api/maps/${MAP_ID}/action-plan`;
const ARABIC = 'تأخر كشف الساعات';

let downloads: ReturnType<typeof captureDownloads>;

beforeEach(async () => {
  await i18next.changeLanguage('fr');
  await loadLanguage('ja');
  i18next.addResourceBundle('fr', 'translation', frTexts, true, false);
  i18next.addResourceBundle('ja', 'translation', jaTexts, true, false);
  downloads = captureDownloads();
});

afterEach(async () => {
  downloads.restore();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  await i18next.changeLanguage('fr');
});

/** What the person says of the notes: hidden by the preference or not, the box of the export left as it is or changed. */
interface NotesSaid {
  readonly hidden?: boolean;
  readonly changed?: boolean;
}

/** The map shown in Japanese, an entry of its File menu chosen, its box answered when it opens, for a note or a mark left; the calls sent and the messages said. */
async function exported(entry: 'file.xlsx' | 'file.md', routes: FakeRoutes = {}, map: Schema<'MapView'> = TRANSLATED_MAP, { hidden = false, changed = false }: NotesSaid = {}) {
  const sent = fakeApi(translatedRoutes(routes));
  const notes: string[] = [];
  const editor = createMapEditor({ source: sourceOf(map), storage: memoryStorage(hidden ? { 'app.hideNotes': '1' } : {}), notify: (text) => { notes.push(text); } });
  renderMapScreen({ mapId: MAP_ID, editor });
  await screen.findByTestId('map-canvas');
  act(() => {
    editor.store.getState().show({ language: 'ja', origin: 'fr', locked: false });
    editor.floating.getState().open({ kind: 'menu', target: { kind: 'file' }, at: { x: 10, y: 40 } });
  });
  await chooseFileEntry(entry);
  if (asksFirst(map)) {
    const box = await screen.findByTestId('export-image');
    if (changed) await userEvent.click(within(box).getByTestId('export-hide-notes'));
    await userEvent.click(within(box).getByTestId('export-image-confirm'));
  }
  await vi.waitFor(() => { expect(editor.store.getState().exporting).toBeNull(); expect(notes.length).toBeGreaterThan(1); }, { timeout: 60_000 });
  return { sent, notes };
}

async function workbook(): Promise<ExcelJS.Workbook> {
  expect(downloads.files).toHaveLength(1);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await (downloads.files[0]?.content as Blob).arrayBuffer());
  return book;
}
const rowsOf = (sheet: ExcelJS.Worksheet | undefined): string[][] => {
  const rows: string[][] = [];
  sheet?.eachRow((row) => { rows.push(Array.from({ length: sheet.columnCount }, (_, index) => { const { value } = row.getCell(index + 1); return typeof value === 'object' ? '' : String(value); })); });
  return rows;
};

/** The plan and the notes with what a table must not take for its own signs. */
const HARD: Schema<'ActionPlanView'> = {
  ...TRANSLATED_PLAN,
  lines: TRANSLATED_PLAN.lines.map((line, index) => (index === 0
    ? { ...line, translations: { description: { ja: { text: '| 列 | <script>alert(1)</script>', automatic: false, stale: false } }, action: { ja: { text: `一行目\n${ARABIC}`, automatic: false, stale: false } } } } : line)),
};

describe('the workbook of a map shown in Japanese', { timeout: 90_000 }, () => {
  it('writes the action plan and the notes in Japanese, in French what is not translated, the owner as written', async () => {
    await exported('file.xlsx');
    const book = await workbook();
    const plan = rowsOf(book.getWorksheet('Plan d’actions'));
    expect(plan.map((row) => row.slice(0, 8))).toEqual([
      ['Carte', 'Code', 'Étape', 'Couloir', 'Irritant', 'Description', 'Action', 'Responsable'],
      ['給与計算', 'PAI-E002', '給与を確認する', '経理課', 'PAI-I001', '二重入力', '抽出を読む', 'Service paie'],
      ['給与計算', 'PAI-E002', '給与を確認する', '経理課', 'PAI-I002', '提出の遅れ', UNTRANSLATED.action, 'Service paie'],
    ]);
    expect(rowsOf(book.getWorksheet('Notes')).slice(1).map((row) => row[3])).toEqual(['壁の記録', '長すぎる', 'Papier perdu']);
    const whole = book.worksheets.flatMap((sheet) => rowsOf(sheet).flat()).join('\n');
    for (const word of [...MARKS, 'undefined', 'null', '[object']) expect(whole, word).not.toContain(word);
  });

  it('names its sheets as Excel accepts them in the language of the interface, « メモ » in Japanese, each once', async () => {
    await i18next.changeLanguage('ja');
    await exported('file.xlsx');
    const names = (await workbook()).worksheets.map((sheet) => sheet.name);
    expect(names).toContain('メモ');
    expect(names.every((name) => name.length <= 31 && !/[\\/?*[\]:]/.test(name))).toBe(true);
    expect(new Set(names).size).toBe(names.length);
  });

  it('keeps Arabic, a bar and a tag as they were written', async () => {
    await exported('file.xlsx', { [`GET ${PLAN}`]: { json: HARD } });
    const [, first] = rowsOf((await workbook()).getWorksheet('Plan d’actions'));
    expect(first?.slice(5, 7)).toEqual(['| 列 | <script>alert(1)</script>', `一行目\n${ARABIC}`]);
  });
});

describe('the Markdown of a map shown in Japanese', { timeout: 60_000 }, () => {
  it('writes the plan and the notes in Japanese, a bar and a tag escaped, Arabic kept, on one line a cell', async () => {
    const map = { ...TRANSLATED_MAP, notes: [...(TRANSLATED_MAP.notes ?? []), noteOf('n4', 'x', '| 壁 | <script>', { step_id: 'b' })] };
    await exported('file.md', { [`GET ${PLAN}`]: { json: HARD } }, map);
    const text = await (downloads.files[0]?.content as Blob).text();
    const lines = text.split('\n');
    expect(lines).toContain(`| 給与計算 | PAI-E002 | 給与を確認する | 経理課 | PAI-I001 | \\| 列 \\| \\<script>alert(1)\\</script> | 一行目 ${ARABIC} | Service paie | 2027-01-15 | ${i18next.t('sheet.pain_point.statuses.reported')} | 6 |`);
    expect(lines.slice(lines.indexOf('## Notes'), lines.indexOf('## Notes') + 6)).toEqual([
      '## Notes', '', '- 壁の記録', '- PAI-E001 勤務時間を入力する : 長すぎる', '- PAI-E002 給与を確認する : \\| 壁 \\| \\<script>', '- Flèche de PAI-E001 vers PAI-E002 : Papier perdu',
    ]);
    expect(text).not.toContain('<script>alert'.replace('<', ' <'));
    for (const word of [...MARKS, 'undefined', 'null', '[object']) expect(text, word).not.toContain(word);
  });
});

describe('the notes hidden', { timeout: 120_000 }, () => {
  const TOLD = ['壁の記録', '長すぎる', 'Papier perdu', 'Relevé au tableau', 'Trop long'];
  const BARE = { ...TRANSLATED_MAP, notes: [] };
  const HIDDEN: readonly (readonly [string, NotesSaid])[] = [['the box', { changed: true }], ['the preference', { hidden: true }]];
  const SHOWN: readonly (readonly [string, NotesSaid])[] = [['shown by default', {}], ['shown by the box over the preference', { hidden: true, changed: true }]];

  /** Every sheet of the last workbook saved, by its name, with its rows. */
  const sheetsOf = async () => (await workbook()).worksheets.map((sheet) => [sheet.name, rowsOf(sheet)]);

  it.each(HIDDEN)('by %s: the workbook has no sheet « Notes » nor a word of them, its other sheets as those of a map without a note', async (_, said) => {
    await exported('file.xlsx', {}, TRANSLATED_MAP, said);
    const sheets = await sheetsOf();
    for (const text of TOLD) expect(JSON.stringify(sheets), text).not.toContain(text);
    downloads.files.length = 0;
    document.body.replaceChildren();
    await exported('file.xlsx', {}, BARE);
    expect(sheets).toEqual(await sheetsOf());
    expect(sheets.map(([name]) => name)).not.toContain('Notes');
  });

  it.each(HIDDEN)('by %s: the Markdown is that of a map without a note', async (_, said) => {
    await exported('file.md', {}, TRANSLATED_MAP, said);
    const text = await (downloads.files[0]?.content as Blob).text();
    for (const note of TOLD) expect(text, note).not.toContain(note);
    downloads.files.length = 0;
    document.body.replaceChildren();
    await exported('file.md', {}, BARE);
    expect(text).toBe(await (downloads.files[0]?.content as Blob).text());
  });

  it.each(SHOWN)('%s: they are in the workbook and in the Markdown', async (_, said) => {
    await exported('file.xlsx', {}, TRANSLATED_MAP, said);
    expect((await sheetsOf()).map(([name]) => name)).toContain('Notes');
    downloads.files.length = 0;
    document.body.replaceChildren();
    await exported('file.md', {}, TRANSLATED_MAP, said);
    expect(await (downloads.files[0]?.content as Blob).text()).toContain('- 壁の記録');
  });
});

describe('a plan that cannot be read stops the export', { timeout: 60_000 }, () => {
  it.each([['file.xlsx', 404], ['file.md', 503]] as const)('%s, the host answering %i: no file, the failure said', async (entry, status) => {
    const { sent, notes } = await exported(entry, { [`GET ${PLAN}`]: { refused: status, code: 'INTROUVABLE', message: 'La carte est introuvable.' } });
    expect(callsTo(sent, 'GET', PLAN)).toHaveLength(1);
    expect(downloads.files).toEqual([]);
    expect(notes.at(-1)).toBe('La carte est introuvable.');
  });
});

describe('the report told by the AI of a map shown in Japanese', { timeout: 60_000 }, () => {
  type Noted = Schema<'AssistantReportView'>['noted'][number];
  const open: Noted = { code: 'PAI-I001', step: 'PAI-E002', description: 'Saisie en double', lost_hours_per_month: 6, status: 'reported' };
  /** Dealt with: the map carries it no more, the action plan does. */
  const dealtWith: Noted = { code: 'PAI-I002', step: 'PAI-E002', description: 'Relevé en retard', lost_hours_per_month: 2, status: 'implemented' };

  /** The rows of the pain points the team noted, their code and their text, in the report saved from the map shown in a language. */
  async function saved(noted: readonly Noted[], shown = 'ja', routes: FakeRoutes = {}) {
    const sent = fakeApi(translatedRoutes(routes));
    const said: string[] = [];
    const editor = createMapEditor({ source: sourceOf(TRANSLATED_MAP), storage: memoryStorage(), notify: (text) => { said.push(text); } });
    renderMapScreen({ mapId: MAP_ID, editor });
    await screen.findByTestId('map-canvas');
    act(() => { editor.store.getState().show({ language: shown, origin: 'fr', locked: shown !== 'fr' }); });
    await act(() => saveReport(editor, sampleReport({ noted: [...noted] }), 'model'));
    const text = downloads.files.length === 0 ? '' : await (downloads.files[0]?.content as Blob).text();
    const rows = text.split('\n').filter((line) => line.startsWith('| PAI-I')).map((line) => line.split(' | ').slice(0, 3).map((cell) => cell.replace('| ', '')));
    return { rows, plans: callsTo(sent, 'GET', PLAN).length, said };
  }

  it('writes the pain points the team noted in Japanese, those dealt with as well, as every other export does', async () => {
    expect((await saved([open, dealtWith])).rows).toEqual([
      ['PAI-I001', 'PAI-E002 給与を確認する', '二重入力'], ['PAI-I002', 'PAI-E002 給与を確認する', '提出の遅れ'],
    ]);
  });

  it('asks nothing more of the host while the map carries them, nor in the language of origin', async () => {
    expect(await saved([open])).toMatchObject({ rows: [['PAI-I001', 'PAI-E002 給与を確認する', '二重入力']], plans: 0 });
    downloads.files.length = 0;
    document.body.replaceChildren();
    expect(await saved([open, dealtWith], 'fr')).toMatchObject({
      rows: [['PAI-I001', 'PAI-E002 Contrôler la paie', 'Saisie en double'], ['PAI-I002', 'PAI-E002 Contrôler la paie', 'Relevé en retard']], plans: 0,
    });
  });

  it('keeps as it was told to the model a pain point written again since: its translation is no longer that of this text', async () => {
    const { rows, plans } = await saved([{ ...open, description: 'Saisie faite deux fois' }]);
    expect([rows, plans]).toEqual([[['PAI-I001', 'PAI-E002 給与を確認する', 'Saisie faite deux fois']], 1]);
  });

  it('a plan that cannot be read stops it, the failure said, no report half in French', async () => {
    const { said } = await saved([dealtWith], 'ja', { [`GET ${PLAN}`]: { refused: 503, code: 'INDISPONIBLE', message: 'Indisponible.' } });
    expect([downloads.files.length, said.at(-1)]).toEqual([0, i18next.t('export.failed')]);
  });
});
