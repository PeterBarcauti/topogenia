// projectPdfRuns.test.ts
// The PDF of the project written in runs of fonts, read back (ADR 154, points 3 to 5): a Japanese project in text, its images its maps alone; a Japanese sheet in a French project; a Chinese map left drawn; a cell cut by graphemes, its ellipsis in the run under way, never past its column; a RACI letter of two runs centred by its whole width; a symbol never parted from its number at the end of a line; a reduced face that cannot be read failing the PDF.

import { jsPDF } from 'jspdf';
import fontCoverage from 'virtual:font-coverage';
import pdfFontFaces from 'virtual:pdf-fonts';
import type { Schema } from '../../../../api/client.ts';
import { i18next, loadLanguage } from '../../../../shared/i18n/i18n.ts';
import { PMAP_FORMAT, type PmapSheet } from '../../../../shared/pmap.ts';
import { laneOf, mapOf, stepOf } from '../../../../test/maps.ts';
import { fontSource, pdfLines, pdfPages, type PdfLine } from '../../../../test/pdf.ts';
import { fontTables, interOf, PDF_FACES, PDF_MARGIN, registerFonts, registerReducedFaces, writingOf, type LineDrawer } from '../pdf.ts';
import type { Measure } from './pageFlow.ts';
import { buildProjectPdf, copySheets, type ProjectPdfChoice, type ProjectPdfContent, type ProjectPdfMap, type ProjectPdfTools } from './projectPdf.ts';
import { raciTable, tablePages } from './tablePages.ts';

type MapView = Schema<'MapView'>;

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const IMAGE = { dataUrl: PNG, width: 2000, height: 500 };
const NONE: ProjectPdfChoice = { sheets: false, raci: false, stream: false, plan: false };
const ALL: ProjectPdfChoice = { sheets: true, raci: true, stream: true, plan: true };

/** The width in millimetres of a line drawn in these tests, and a drawer that keeps each line it is given with its language. */
const wide = (text: string, size: number): number => Array.from(text).length * size * 0.36;
function drawer(): { readonly drawn: string[]; readonly told: Map<string, string | undefined>; readonly draw: LineDrawer } {
  const [drawn, told] = [[] as string[], new Map<string, string | undefined>()];
  return { drawn, told, draw: (text, size, _bold, _grey, language) => { drawn.push(text); told.set(text, language); return { dataUrl: PNG, width: wide(text, size), height: 5, baseline: 4 }; } };
}

/** The names in the document of the faces of the reduced font, as the module of the faces gives them. */
const [REDUCED, FACES] = Object.entries(pdfFontFaces).flatMap(([font, faces]) => (faces === undefined ? [] : [[font, faces] as const]))[0] ?? ['', undefined];
const NAMES = { regular: FACES?.regular.name ?? '', bold: FACES?.bold.name ?? '' };

const textOf = async (blob: Blob): Promise<string> => new TextDecoder('latin1').decode(await blob.arrayBuffer());
const runsIn = (line: PdfLine | undefined): string[][] => (line?.runs ?? []).map((run) => [run.face, run.text]);

const ja = (text: string): Schema<'NamedText'> => ({ text, source_language: 'ja', translations: {} });
const lanesJa = [laneOf('l1', 0, { name: '受付', source_language: 'ja' }), laneOf('l2', 1, { name: '経理', source_language: 'ja' }), laneOf('l3', 2, { name: '倉庫', source_language: 'ja' })];
const MAIN = mapOf({
  id: 'm0', name: '業務プロセス', source_language: 'ja', lanes: lanesJa, raci: [{ step_id: 'a', lane_id: 'l2', role: 'C' }],
  steps: [stepOf('a', 'l1', 0, { code: 'VIS-E001', label: '受注確認', source_language: 'ja', sub_map_id: 'm1', sub_map_empty: false }), stepOf('b', 'l2', 1, { code: 'VIS-E002', label: '請求書発行', source_language: 'ja' })],
});
const SUB = mapOf({ id: 'm1', name: '受注確認', source_language: 'ja', parent_step_id: 'a', depth: 2, lanes: lanesJa, steps: [stepOf('c', 'l1', 0, { code: 'VIS-E003', label: '在庫確認', source_language: 'ja' })] });
const entry = (view: MapView, path: string, language = 'ja'): ProjectPdfMap => ({ view, name: view.name, title: `VIS - ${view.name}`, path, image: () => Promise.resolve(IMAGE), language, pathLanguage: language });
const LINE: Schema<'ActionPlanView'>['lines'][number] = {
  pain_point_id: 'p1', code: 'IRR-1', description: '受注の重複入力', status: 'reported', lost_hours_per_month: 6, action: '抽出を読む', owner: '給与課', language: 'ja',
  due_date: '2026-12-15', map_id: 'm0', map: ja('業務プロセス'), step_id: 'a', step_code: 'VIS-E001', step: ja('受注確認'), lane: ja('受付'), open: true,
  receiving_step_id: 'a', receiving_map_id: 'm0', document_id: null, can_fill: false, status_step_id: 'a', version: 1, status_changed_at: null,
};
const RULES: NonNullable<ProjectPdfContent['rules']> = {
  project_version: 3, language: 'ja', rule_set: { loaded_at: '2026-11-28T09:15:00Z', source_name: null, generated_at: null, default_language: 'ja', count: 1 },
  rules: [{
    id: 'RULE-001', status: 'approved', title: { language: 'ja', text: '貸出の規則' }, text: { language: 'ja', text: '貸出の前に状態を記録する。' }, example: { language: 'ja', text: '前後に一枚ずつ。' },
    source_version: 2, approved_by: null, approved_on: null, updated_on: null, url: null, steps: [],
  }],
  unknown: [], retired_still_cited: [],
};
const sheetsOf = (sheet: PmapSheet, code = 'VIS-E001') => copySheets({ format: PMAP_FORMAT, version: '1.6', project: { name: 'x' }, map: { lanes: [], steps: [{ id: code, lane: 'c1', label: 'x', sheet }] } });
const FACTS: ProjectPdfContent['facts'] = {
  name: '業務プロセス改善', code: 'VIS', classification: '機密区分：社内限り', date: '2026年12月21日', description: '受注から出荷までの流れ。', summary: null, scope: null, languages: { name: 'ja', description: 'ja' },
};
const contentOf = (overrides: Partial<ProjectPdfContent> = {}): ProjectPdfContent => ({ facts: FACTS, choice: NONE, maps: [entry(MAIN, MAIN.name)], sheets: new Map(), plan: null, depthCut: false, ...overrides });

/** A Japanese project: its interface, its names and its sheets in Japanese. */
async function japanese(content: ProjectPdfContent, tools: Partial<ProjectPdfTools> = {}): Promise<string> {
  await loadLanguage('ja');
  return textOf(await buildProjectPdf(content, { fonts: fontSource(), t: i18next.getFixedT('ja'), language: 'ja', shown: 'ja', wide, ...tools }));
}

describe('the project written in runs of fonts (ADR 154, points 3 and 4)', () => {
  it('a Japanese project PDF writes its title page, contents, map heads, value stream, RACI, sheets, plan and annex as text: its images are its maps alone', async () => {
    const { drawn, draw } = drawer();
    const source = fontSource();
    const sheets = sheetsOf({ actor: '営業担当', purpose: '受注内容を確認する', free_text: '注文書を受け取り、内容を確認する。', rules: ['RULE-001'] });
    const pdf = await japanese(contentOf({ choice: ALL, maps: [entry(MAIN, MAIN.name), entry(SUB, `${MAIN.name} > ${SUB.name}`)], sheets, plan: { open_lost_hours_per_month: 6, lines: [LINE] }, rules: RULES }), { draw, fonts: source });
    expect(drawn).toEqual([]);
    const pages = pdfPages(pdf);
    // The two maps have one image each, and no other page has any.
    expect(pages.filter((page) => page.images.length > 0).map((page) => page.images.length)).toEqual([1, 1]);
    const lines = pdfLines(pdf).flat().map((line) => line.text);
    expect(lines).toEqual(expect.arrayContaining([FACTS.name, FACTS.description, 'VIS - 業務プロセス', '受注内容を確認する', '受注の重複入力', 'RULE-001 貸出の規則', '貸出の前に状態を記録する。']));
    expect([...source.reads].sort()).toEqual([`${REDUCED}/bold`, `${REDUCED}/regular`]);
    // Each face of the reduced font is written beside Inter.
    expect(pdf.match(/\/FontFile2 \d+ 0 R/g)).toHaveLength(4);
  });

  it('a Japanese sheet in a French project is text, the interface texts around it in Inter', async () => {
    const steps = [stepOf('a', 'l1', 0, { code: 'VIS-E001', label: 'Accueillir', source_language: 'ja' })];
    const view = mapOf({ id: 'm0', name: 'Visites', lanes: [laneOf('l1', 0)], steps });
    const { drawn, draw } = drawer();
    const blob = await buildProjectPdf(contentOf({
      facts: { ...FACTS, name: 'Visites clients', classification: 'Classification : Interne', date: '21 novembre 2026', description: null, languages: {} },
      choice: { ...NONE, sheets: true }, maps: [{ view, name: 'Visites', title: 'VIS - Visites', path: 'Visites', image: () => Promise.resolve(IMAGE) }], sheets: sheetsOf({ actor: '営業担当', purpose: '受注内容を確認する' }),
    }), { fonts: fontSource(), t: i18next.getFixedT('fr'), language: 'fr', shown: 'fr', draw, wide });
    const pdf = await textOf(blob);
    expect(drawn).toEqual([]);
    const sheet = pdfLines(pdf).find((page) => page.some((line) => line.text === '受注内容を確認する'));
    expect(runsIn(sheet?.find((line) => line.text === '受注内容を確認する'))).toEqual([[NAMES.regular, '受注内容を確認する']]);
    expect(runsIn(sheet?.find((line) => line.text === '営業担当'))).toEqual([[NAMES.regular, '営業担当']]);
    expect([runsIn(sheet?.find((line) => line.text === 'Acteur')), runsIn(sheet?.find((line) => line.text === 'Finalité'))]).toEqual([[[PDF_FACES.bold, 'Acteur']], [[PDF_FACES.bold, 'Finalité']]]);
    // Its only image is its map.
    expect(pdfPages(pdf).flatMap((page) => page.images)).toHaveLength(1);
  });

  it('a Chinese map in a Japanese project keeps its lines drawn', async () => {
    // Every character of 業務流程 is in the reduced font: the language of the map alone keeps it drawn.
    const chinese = mapOf({ id: 'm9', name: '業務流程', source_language: 'zh', lanes: lanesJa, steps: [] });
    const { drawn, told, draw } = drawer();
    const pdf = await japanese(contentOf({ maps: [entry(MAIN, MAIN.name), entry(chinese, '業務流程', 'zh')] }), { draw });
    expect([...new Set(drawn)].sort()).toEqual(['VIS - 業務流程', '業務流程'].sort());
    expect([told.get('VIS - 業務流程'), told.get('業務流程')]).toEqual(['zh', 'zh']);
    const lines = pdfLines(pdf).flat();
    expect(runsIn(lines.find((line) => line.text === 'VIS - 業務プロセス'))).toEqual([[PDF_FACES.bold, 'VIS'], [NAMES.bold, ' - 業務プロセス']]);
  });
});

describe('the cells of the tables by runs (ADR 154, point 5)', () => {
  /**
   * A RACI of 48 columns, each too narrow for two Japanese letters, the first lane named by 60 kana written decomposed,
   * and a plan whose action runs over a page: one document for the two tests, its writing and its reading are long.
   */
  let laid: Promise<{ readonly pages: PdfLine[][]; readonly drawn: string[] }> | undefined;
  const tables = (): Promise<{ readonly pages: PdfLine[][]; readonly drawn: string[] }> => (laid ??= (async () => {
    const many = Array.from({ length: 48 }, (_, index) => laneOf(`n${String(index)}`, index, { name: index === 0 ? '\u304B\u3099'.repeat(60) : `係${String(index)}`, source_language: 'ja' }));
    const view = mapOf({ ...MAIN, lanes: many, steps: [stepOf('a', 'n0', 0, { code: 'VIS-E001', label: '受注確認', source_language: 'ja' })], raci: [{ step_id: 'a', lane_id: 'n1', role: 'C' }] });
    const plan = { open_lost_hours_per_month: 6, lines: [{ ...LINE, action: 'ERP登録の確認 '.repeat(200).trim() }] };
    const { drawn, draw } = drawer();
    return { pages: pdfLines(await japanese(contentOf({ choice: { ...NONE, raci: true, plan: true }, maps: [entry(view, view.name)], plan }), { draw })), drawn };
  })());

  it('a cell is cut by graphemes and its ellipsis stays in the run under way', async () => {
    const { pages, drawn } = await tables();
    expect(drawn).toEqual([]);
    const raci = pages.find((lines) => lines.some((line) => line.text === 'が…')) ?? [];
    // The name of the first lane, one grapheme a line, ends on its fiftieth line: the kana keeps its mark, written composed, before the ellipsis.
    expect(raci.filter((line) => line.text.endsWith('…')).map((line) => line.text)).toEqual(['が…']);
    expect(raci.filter((line) => line.text === 'が')).toHaveLength(49);
    expect(runsIn(raci.find((line) => line.text === 'が…'))).toEqual([[NAMES.bold, 'が…']]);
    // The action of the plan: its last line ends on the ellipsis, in the run of the reduced font under way.
    const action = pages.flat().filter((line) => line.text.includes('ERP登録'));
    const last = action.at(-1);
    expect([last?.text.endsWith('…'), last?.runs.at(-1)?.face, last?.runs.at(-1)?.text.endsWith('…'), last?.runs[0]?.face]).toEqual([true, NAMES.regular, true, PDF_FACES.regular]);
    expect(action.slice(0, -1).every((line) => !line.text.endsWith('…'))).toBe(true);
  });

  it('a cell of two runs never passes its column', async () => {
    const { pages } = await tables();
    const plan = pages.find((lines) => lines.some((line) => line.text.includes('ERP登録'))) ?? [];
    const action = plan.filter((line) => line.text.includes('ERP登録'));
    // The headers are left aligned, set in by the padding of a cell: the first from the margin, the one after the action from the end of its column.
    const header = (key: string) => plan.find((line) => line.text === i18next.getFixedT('ja')(key))?.x ?? NaN;
    const pad = header('export.plan.map') - PDF_MARGIN;
    expect(action.length).toBeGreaterThan(40);
    expect(action.every((line) => line.runs.length >= 2)).toBe(true);
    for (const line of action) expect(line.x + line.width, line.text).toBeLessThanOrEqual(header('export.plan.owner') - 2 * pad + 0.01);
  });

  it('a RACI letter of two runs, centred, starts at the centre of its column less half its whole width', async () => {
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a3' });
    const source = fontSource();
    registerFonts(doc, source);
    const letter = 'C 相談';
    const table = raciTable(MAIN, (lane) => lane.name, (step) => step.label, { code: 'コード', step: 'ステップ' });
    const data = { ...table, rows: table.rows.map((row) => row.map((cell) => (cell === 'C' ? letter : cell))) };
    const registered = await registerReducedFaces(doc, source, [{ text: letter, face: 'regular', language: 'ja' }, { text: 'ステップ', face: 'bold', language: 'ja' }], fontCoverage);
    const writing = writingOf(doc, interOf(await fontTables()), drawer().draw, wide, registered);
    // As the pen of the project measures: a cell without a language is a text of the interface.
    const measure: Measure = (text, face, size, language) => writing.measure(text, face, size, language ?? 'ja');
    const [page] = tablePages(data, { page: { width: 420, height: 297 }, measure, language: 'ja' });
    for (const cell of page?.cells ?? []) writing.write(cell.text, cell.x, cell.y, { face: cell.face, size: cell.size, grey: false, language: cell.language ?? 'ja' });
    const [lines] = pdfLines(new TextDecoder('latin1').decode(doc.output('arraybuffer')));
    const centred = lines?.find((line) => line.text === letter);
    expect(runsIn(centred)).toEqual([[PDF_FACES.regular, 'C'], [NAMES.regular, ' 相談']]);
    // Its column is that of the second lane: from its header to the header of the third, both set in by the padding the first header is set in from the margin.
    const [code, left, right] = ['コード', '経理', '倉庫'].map((name) => lines?.find((line) => line.text === name)?.x ?? NaN) as [number, number, number];
    const pad = code - PDF_MARGIN;
    expect(centred?.x).toBeCloseTo((left + right) / 2 - pad - (centred?.width ?? 0) / 2, 2);
  });
});

describe('the lines of a sheet and a face that cannot be read', () => {
  it('a wrapped line never breaks after ￥ in ￥45,000 nor after − in −3 日', async () => {
    const text = Array.from({ length: 40 }, (_, index) => `${'費用'.repeat(index % 7)}￥45,000、${'待ち'.repeat(index % 5)}−3 日。`).join('');
    const { drawn, draw } = drawer();
    const pdf = await japanese(contentOf({ choice: { ...NONE, sheets: true }, sheets: sheetsOf({ free_text: text }) }), { draw });
    expect(drawn).toEqual([]);
    // The lines of the free text: on the pages of the sheet, of its characters alone.
    const alphabet = new Set(Array.from(text));
    const lines = pdfLines(pdf).filter((page) => page.some((line) => line.text === 'VIS-E001 受注確認')).flat().filter((line) => Array.from(line.text).every((character) => alphabet.has(character)));
    expect(lines.length).toBeGreaterThan(10);
    expect(lines.filter((line) => line.text.endsWith('￥') || line.text.endsWith('−'))).toEqual([]);
    // Every sign is written before its number, on its line.
    expect(lines.map((line) => line.text).join('').split('￥45,000')).toHaveLength(41);
    expect(lines.map((line) => line.text).join('').split('−3')).toHaveLength(41);
  });

  it('a reduced face that cannot be read fails the project PDF and no file is made', async () => {
    const image = vi.fn(() => Promise.resolve(IMAGE));
    const { drawn, draw } = drawer();
    const source = { ...fontSource(), reducedFace: () => Promise.reject(new Error('The font file cannot be read (404).')) };
    await loadLanguage('ja');
    const refused = buildProjectPdf(contentOf({ maps: [{ ...entry(MAIN, MAIN.name), image }] }), { fonts: source, t: i18next.getFixedT('ja'), language: 'ja', shown: 'ja', draw, wide });
    await expect(refused).rejects.toThrow('The font file cannot be read (404).');
    // The faces are read before anything is drawn: no map is asked, no line is drawn in their stead.
    expect([image.mock.calls.length, drawn]).toEqual([0, []]);
  });
});
