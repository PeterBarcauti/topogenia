// projectPdfScan.test.ts
// The scan of the PDF of the project (ADR 154, point 4): every text the writing receives is in the scan with its language and its weight; the pages of the value stream scanned as they are written, by the one scan the map and the project share; a project without a character that a reduced face carries and Inter does not reads no reduced face and keeps its bytes; the regular face alone is read when no bold text asks the reduced font.

import { createHash } from 'node:crypto';
import pdfFontFaces from 'virtual:pdf-fonts';
import type { Schema } from '../../../../api/client.ts';
import { i18next, loadLanguage } from '../../../../shared/i18n/i18n.ts';
import { PMAP_FORMAT } from '../../../../shared/pmap.ts';
import { laneOf, mapOf, stepOf } from '../../../../test/maps.ts';
import { fontSource, pdfLines, type PdfLine } from '../../../../test/pdf.ts';
import { streamTexts, writeStreamPages, type LineDrawer, type PdfWriting, type StreamPdfContent } from '../pdf.ts';
import type { ScannedText } from '../pdfRuns.ts';
import { buildProjectPdf, copySheets, type ProjectPdfContent, type ProjectPdfMap, type ProjectPdfTools } from './projectPdf.ts';
import { projectTexts } from './projectPdfScan.ts';

/** Each line the writing of the document receives, with its face and its language, as the writing is asked to write it. */
const received = vi.hoisted(() => [] as { text: string; face: string; language: string | undefined }[]);
vi.mock('../pdf.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('../pdf.ts')>();
  return {
    ...real,
    writingOf: (...args: Parameters<typeof real.writingOf>) => {
      const writing = real.writingOf(...args);
      return { measure: writing.measure, write: (...line: Parameters<typeof writing.write>) => { received.push({ text: line[0], face: line[3].face, language: line[3].language }); writing.write(...line); } };
    },
  };
});

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const IMAGE = { dataUrl: PNG, width: 2000, height: 500 };
const draw: LineDrawer = (text, size) => ({ dataUrl: PNG, width: Array.from(text).length * size * 0.36, height: 5, baseline: 4 });
const wide = (text: string, size: number): number => Array.from(text).length * size * 0.36;

/** The reduced font of the build and the names of its faces in the document, as the module of the faces gives them. */
const [REDUCED, FACES] = Object.entries(pdfFontFaces).flatMap(([font, faces]) => (faces === undefined ? [] : [[font, faces] as const]))[0] ?? ['', undefined];
const NAMES = { regular: FACES?.regular.name ?? '', bold: FACES?.bold.name ?? '' };

const fingerprint = (pdf: string): string =>
  createHash('sha256').update(Buffer.from(pdf.replace(/\/CreationDate \(D:[^)]*\)/g, '/CreationDate ()').replace(/\/ID \[[^\]]*\]/g, '/ID []'), 'latin1')).digest('hex');
const textOf = async (blob: Blob): Promise<string> => new TextDecoder('latin1').decode(await blob.arrayBuffer());
const runsIn = (line: PdfLine | undefined): string[][] => (line?.runs ?? []).map((run) => [run.face, run.text]);

const named = (text: string, language = 'fr'): Schema<'NamedText'> => ({ text, source_language: language, translations: {} });
const lanes = [laneOf('l1', 0, { name: 'Accueil' }), laneOf('l2', 1, { name: 'Comptabilité' })];
const MAIN = mapOf({
  id: 'm0', name: 'Clôture à 45 ¥', lanes, raci: [{ step_id: 'a', lane_id: 'l2', role: 'C' }],
  steps: [stepOf('a', 'l1', 0, { code: 'CONGES-E001', label: 'Accueillir', sub_map_id: 'm1', sub_map_empty: false }), stepOf('b', 'l2', 1, { code: 'CONGES-E002', label: 'Facturer · Ελληνικά' })],
});
const SUB = mapOf({ id: 'm1', name: 'Accueillir', parent_step_id: 'a', depth: 2, lanes, steps: [stepOf('c', 'l1', 0, { code: 'CONGES-E003', label: 'Contrôler ≥ 3 h' })] });
const RULES: NonNullable<ProjectPdfContent['rules']> = {
  project_version: 3, language: 'fr', rule_set: { loaded_at: '2026-11-28T09:15:00Z', source_name: null, generated_at: null, default_language: 'fr', count: 1 },
  rules: [{
    id: 'PRET-001', status: 'approved', title: { language: 'fr', text: 'Prêt d’une œuvre' }, text: { language: 'fr', text: 'Un constat avant la sortie, à 45 ¥ près.' },
    example: null, source_version: 2, approved_by: null, approved_on: null, updated_on: null, url: null, steps: [],
  }],
  unknown: [], retired_still_cited: [],
};
const LINE: Schema<'ActionPlanView'>['lines'][number] = {
  pain_point_id: 'p1', code: 'IRR-1', description: 'Saisie en double ≥ 3 fois', status: 'reported', lost_hours_per_month: 6, action: 'Lire l’extraction', owner: 'Service paie',
  due_date: '2026-12-15', map_id: 'm0', map: named('Clôture à 45 ¥'), step_id: 'a', step_code: 'CONGES-E001', step: named('Accueillir'), lane: named('Accueil'), open: true,
  receiving_step_id: 'a', receiving_map_id: 'm0', document_id: null, can_fill: false, status_step_id: 'a', version: 1, status_changed_at: null,
};
/** A French project with every option, read on main before the code of the task 3.6 (`lots/lot-3/3.6/essai/src/sonde-empreinte.test.ts`, the same content). */
const FRENCH: ProjectPdfContent = {
  facts: { name: 'Congés · Ελληνικά', code: 'CONGES', classification: 'Classification : Interne', date: '18 décembre 2026', description: 'Clôture à 45 ¥ − « été »', summary: null, scope: null },
  choice: { sheets: true, raci: true, stream: true, plan: true }, depthCut: false, rules: RULES, plan: { open_lost_hours_per_month: 6, lines: [LINE] },
  maps: [MAIN, SUB].map((view, index) => ({ view, name: view.name, title: `CONGES - ${view.name}`, path: index === 0 ? view.name : `${MAIN.name} > ${view.name}`, image: () => Promise.resolve(IMAGE) })),
  sheets: copySheets({
    format: PMAP_FORMAT, version: '1.6', project: { name: 'Congés' },
    map: { lanes: [], steps: [{ id: 'CONGES-E001', lane: 'c1', label: 'Accueillir', sheet: { actor: 'Gestionnaire', purpose: 'Gain à 45 ¥ l’heure, −2 h', rules: ['PRET-001'] } }] },
  }),
};

/** A text as the writing writes it and as it is compared: composed, its soft hyphens and runs of spaces folded, its figures any figures. */
const folded = (text: string): string => text.normalize('NFC').replace(/\u00AD/gu, '').replace(/\s+/gu, ' ').replace(/\d+/gu, '0');

describe('the scan of the project PDF (ADR 154, point 4)', () => {
  it('the scan holds every text the project PDF writes, with its language and its weight', async () => {
    await loadLanguage('ja');
    const ja = (text: string) => named(text, 'ja');
    const lanesJa = [laneOf('l1', 0, { name: '受付', source_language: 'ja' }), laneOf('l2', 1, { name: '経理', source_language: 'ja' })];
    const main = mapOf({
      id: 'm0', name: '業務プロセス', source_language: 'ja', lanes: lanesJa, raci: [{ step_id: 'a', lane_id: 'l2', role: 'C' }],
      steps: [stepOf('a', 'l1', 0, { code: 'VIS-E001', label: '受注確認', source_language: 'ja', sub_map_id: 'm1', sub_map_empty: false }), stepOf('b', 'l2', 1, { code: 'VIS-E002', label: 'Facturer', source_language: 'fr' })],
    });
    const sub = mapOf({ id: 'm1', name: '業務流程', source_language: 'zh', parent_step_id: 'a', depth: 2, lanes: lanesJa, steps: [stepOf('c', 'l1', 0, { code: 'VIS-E003', label: '在庫確認', source_language: 'ja' })] });
    const maps: ProjectPdfMap[] = [
      { view: main, name: main.name, title: `VIS - ${main.name}`, path: main.name, image: () => Promise.resolve(IMAGE), language: 'ja', pathLanguage: 'ja' },
      { view: sub, name: sub.name, title: `VIS - ${sub.name}`, path: `${main.name} > ${sub.name}`, image: () => Promise.resolve(IMAGE), language: 'zh', pathLanguage: 'ja' },
    ];
    const sheets = copySheets({
      format: PMAP_FORMAT, version: '1.6', project: { name: 'x' },
      map: { lanes: [], steps: [
        { id: 'VIS-E001', lane: 'c1', label: 'x', sheet: { actor: '営業担当', purpose: '受注内容を確認する', free_text: '一行目\n\n二行目\u3000全角の空白', rules: ['RULE-001'], inputs: [{ name: '注文書' }] } },
        { id: 'VIS-E002', lane: 'c1', label: 'x', sheet: { purpose: 'Émettre la facture' } },
      ] },
    });
    const plan: Schema<'ActionPlanView'> = { open_lost_hours_per_month: 6, lines: [{ ...LINE, description: '受注の重複入力', action: '抽出を読む', owner: '給与課', language: 'ja', map: ja('業務プロセス'), step: ja('受注確認'), lane: ja('受付') }, { ...LINE, pain_point_id: 'p2', code: 'IRR-2' }] };
    const rules: NonNullable<ProjectPdfContent['rules']> = {
      ...RULES, rules: [{ id: 'RULE-001', status: 'approved', title: { language: 'ja', text: '貸出の規則' }, text: { language: 'ja', text: '貸出の前に状態を記録する。' }, example: null, source_version: 2, approved_by: null, approved_on: null, updated_on: null, url: null, steps: [] }],
    };
    const content: ProjectPdfContent = {
      facts: { name: '業務プロセス改善', code: 'VIS', classification: '機密区分：社内限り', date: '2026年12月21日', description: null, summary: '受注から出荷までの流れ。', scope: '受注確認', languages: { name: 'ja', summary: 'ja', scope: 'ja' } },
      choice: { sheets: true, raci: true, stream: true, plan: true }, maps, sheets, plan, rules, depthCut: true,
    };
    const tools: ProjectPdfTools = { fonts: fontSource(), t: i18next.getFixedT('ja'), language: 'ja', shown: 'ja', draw, wide };
    received.length = 0;
    await buildProjectPdf(content, tools);
    const scanned = projectTexts(content, tools);
    const written = received.filter((line) => line.text !== '');
    expect(written.length).toBeGreaterThan(60);
    for (const line of written) {
      const piece = folded(line.text).replace(/…$/u, '').trim();
      const holder = scanned.find((text) => text.face === line.face && text.language === line.language && folded(text.text).includes(piece));
      expect(holder, JSON.stringify(line)).toBeDefined();
    }
    // The parts and the languages it reads: a Chinese title, a Japanese sheet title in bold, a French cell of the plan.
    expect(written).toEqual(expect.arrayContaining([
      { text: 'VIS - 業務流程', face: 'bold', language: 'zh' }, { text: 'VIS-E001 受注確認', face: 'bold', language: 'ja' }, { text: 'Lire l’extraction', face: 'regular', language: 'fr' },
    ]));
  });

  it('a project without a character that a reduced face carries and Inter does not never reads a reduced face and keeps its bytes', async () => {
    const source = fontSource();
    const pdf = await textOf(await buildProjectPdf(FRENCH, { fonts: source, t: i18next.getFixedT('fr'), language: 'fr', shown: 'fr', draw, wide: () => 10 }));
    expect(source.reads).toEqual([]);
    expect(pdf.match(/\/FontFile2 \d+ 0 R/g)).toHaveLength(2);
    // Read on main before the code of the task 3.6 (commit 0644066), twice, with the same content.
    expect(fingerprint(pdf)).toBe('979dd1e0e0a9dd1ebbf37bef517b351dd7e819c03cc7e8fa1becfa6071b10f82');
  });

  it('the regular weight alone is read when no bold text asks the reduced font', async () => {
    const steps = [stepOf('a', 'l1', 0, { code: 'CONGES-E001', label: 'Accueillir', source_language: 'ja' })];
    const view = mapOf({ id: 'm0', name: 'Congés', lanes, steps });
    const sheets = copySheets({ format: PMAP_FORMAT, version: '1.6', project: { name: 'x' }, map: { lanes: [], steps: [{ id: 'CONGES-E001', lane: 'c1', label: 'x', sheet: { actor: 'Gestionnaire', purpose: '東京本社の受付' } }] } });
    const content: ProjectPdfContent = { ...FRENCH, rules: null, plan: null, choice: { sheets: true, raci: false, stream: false, plan: false }, sheets, maps: [{ view, name: view.name, title: 'CONGES - Congés', path: 'Congés', image: () => Promise.resolve(IMAGE) }] };
    const source = fontSource();
    const pdf = await textOf(await buildProjectPdf(content, { fonts: source, t: i18next.getFixedT('fr'), language: 'fr', shown: 'fr', draw, wide }));
    expect(source.reads).toEqual([`${REDUCED}/regular`]);
    expect(pdf.match(/\/FontFile2 \d+ 0 R/g)).toHaveLength(3);
    const value = pdfLines(pdf).flat().find((line) => line.text === '東京本社の受付');
    expect(runsIn(value)).toEqual([[NAMES.regular, '東京本社の受付']]);
  });
});

describe('the scan of the value stream (ADR 154, point 4; lot 3, task 3.6 bis)', () => {
  it('the pages of the value stream are scanned as they are written: each text in its weight and its language, the map and the project by one scan', async () => {
    const stream: StreamPdfContent = {
      title: 'VIS - 業務プロセス', titleLanguage: 'ja', subtitle: 'Flux de valeur', language: 'fr',
      sections: [
        { title: 'Délais', lines: [{ text: 'Délai total', figures: ['12 h', '3 h'], bold: true }, { text: '受注確認', figures: ['2 h'], language: 'ja', indent: true }, { text: 'Attente', grey: true }] },
        { title: 'Charge', lines: [{ text: 'Total', figures: ['5 h'], bold: true, language: 'en' }, { text: 'Reste' }] },
      ],
    };
    // A writing that keeps each line it is asked to write and measures none: no text is cut.
    const written: ScannedText[] = [];
    const writing: PdfWriting = { measure: () => 0, write: (text, _x, _y, line) => { written.push({ text, face: line.face, language: line.language }); } };
    const { jsPDF } = await import('jspdf');
    writeStreamPages(new jsPDF({ unit: 'mm' }), writing, stream, 'Pied de page', 'fr');
    const order = (first: ScannedText, second: ScannedText): number => JSON.stringify(first).localeCompare(JSON.stringify(second));
    expect(written.filter((line) => line.text !== 'Pied de page').sort(order)).toEqual([...streamTexts(stream)].sort(order));
  });
});
