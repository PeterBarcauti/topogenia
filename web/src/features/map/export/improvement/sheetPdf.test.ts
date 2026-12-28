// sheetPdf.test.ts
// The PDF of the summary sheet of an improvement read back (§ 2.8 of the lot 6): one page A3 or A4 landscape whatever the number of pain points, a list cut ended by « and N more »; the classification top right, the title and the creator of the other PDFs, no bookmark; the sign-off block in the order of the language file, the base order for a faulty one, its boxes empty, the last milestone named in its own language or the cell omitted, its words as one text when they do not carry the name once; the texts in French, English and Japanese, the Japanese written in the reduced font (lot 3), each line drawn in the language of its text (B8); the scan of the texts the sheet writes, in two passes, the faces read at its head, a face that cannot be read failing the sheet (ADR 154); the sentences of a photo and of a list cut read back; the yen; a line no font carries drawn whole; the thumbnail in proportion; none, the proposal, ending after the countermeasures.

import { createHash } from 'node:crypto';
import i18next from 'i18next';
import pdfFontFaces from 'virtual:pdf-fonts';
import { PRODUCT_NAME } from '../../../../shared/i18n/i18n.ts';
import { OnePass } from '../../../../shared/i18n/onePass.ts';
import en from '../../../../shared/i18n/locales/en.json';
import fr from '../../../../shared/i18n/locales/fr.json';
import ja from '../../../../shared/i18n/locales/ja.json';
import t5en from '../../../../shared/i18n/fragments/36-lot6-t5.en.json';
import t5fr from '../../../../shared/i18n/fragments/36-lot6-t5.fr.json';
import t5ja from '../../../../shared/i18n/fragments/36-lot6-t5.ja.json';
import t6en from '../../../../shared/i18n/fragments/36-lot6-t6.en.json';
import t6fr from '../../../../shared/i18n/fragments/36-lot6-t6.fr.json';
import t6ja from '../../../../shared/i18n/fragments/36-lot6-t6.ja.json';
import { graphemesOf } from '../../../../shared/text/lineBreak.ts';
import {
  AFTER_PAIN_POINTS, BEFORE_PAIN_POINTS, CURRENT_BY_ROLE, SHEET_MILESTONES, SHEET_PROJECT, milestoneComparison, painPointLine, photoOf, presentComparison, sheetSideMap, sideOf, snapshotsOf,
} from '../../../../test/improvementSheet.ts';
import { AFTER_WORKSHOP } from '../../../../test/milestones.ts';
import { fontSource, pdfInfo, pdfLines, pdfOutline, pdfPages, POINT, type PdfPage } from '../../../../test/pdf.ts';
import type { MilestoneView } from '../../../milestones/api/milestonesApi.ts';
import { indicatorValuesOf } from '../../model/snapshots.ts';
import type { StreamWriting } from '../../model/valueStream.ts';
import { beyondInter, PDF_FACES, PDF_MARGIN, type LineDrawer, type MapImage, type PdfFontSource, type WideMeasure } from '../pdf.ts';
import type { ScannedText } from '../pdfRuns.ts';
import { PAPERS, type Paper } from '../wallPrint.ts';
import { sheetContent, type NoneReads, type SheetReads, type StateReads } from './sheetContent.ts';
import { buildSheetPdf } from './sheetPdf.ts';

/** The texts each document of a sheet was given to scan for its faces, in their order, and each line the writing of a sheet received, with its face and its language. */
const seen = vi.hoisted(() => ({ scans: [] as (readonly ScannedText[])[], written: [] as ScannedText[] }));
vi.mock('../pdf.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('../pdf.ts')>();
  return {
    ...real,
    registerReducedFaces: (...args: Parameters<typeof real.registerReducedFaces>) => {
      seen.scans.push(args[2]);
      return real.registerReducedFaces(...args);
    },
    writingOf: (...args: Parameters<typeof real.writingOf>) => {
      const writing = real.writingOf(...args);
      return { measure: writing.measure, write: (...line: Parameters<typeof writing.write>) => { seen.written.push({ text: line[0], face: line[3].face, language: line[3].language }); writing.write(...line); } };
    },
  };
});

/** The reduced font of the build and the names of its faces in the document, as the module of the faces gives them. */
const [REDUCED, FACES] = Object.entries(pdfFontFaces).flatMap(([font, faces]) => (faces === undefined ? [] : [[font, faces] as const]))[0] ?? ['', undefined];
const NAMES = { regular: FACES?.regular.name ?? '', bold: FACES?.bold.name ?? '' };

type Tree = Record<string, unknown>;

/** Two trees of texts merged, the second over the first, as the fragments are merged into the language files. */
function merged(base: Tree, over: Tree): Tree {
  const result: Tree = { ...base };
  for (const [key, value] of Object.entries(over)) {
    const below = result[key];
    const nested = typeof value === 'object' && value !== null && typeof below === 'object' && below !== null;
    result[key] = nested ? merged(below as Tree, value as Tree) : value;
  }
  return result;
}

const TEXTS: Readonly<Record<string, Tree>> = { fr: merged(merged(fr, t5fr), t6fr), en: merged(merged(en, t5en), t6en), ja: merged(merged(ja, t5ja), t6ja) };

/** The texts of a language without the order of the sign-off block. */
const withoutOrder = (texts: Tree): Tree => ({ ...texts, locale: Object.fromEntries(Object.entries(texts['locale'] as Tree).filter(([key]) => key !== 'signoff_order')) });

/** The texts of a language as the interface reads them once the fragments of the lot are merged, the order of the sign-off block given, absent (null) or that of its file; the texts given over them. */
async function writingIn(language: string, order?: string | null, over: Tree = {}): Promise<StreamWriting> {
  const texts = TEXTS[language] ?? {};
  const ordered = order === undefined ? texts : order === null ? withoutOrder(texts) : merged(texts, { locale: { signoff_order: order } });
  const translation = merged(ordered, over);
  const instance = i18next.createInstance().use(OnePass);
  await instance.init({ lng: language, resources: { [language]: { translation } }, interpolation: { escapeValue: false }, returnNull: false });
  return { language, workdayHours: 7, t: (key, options) => instance.t(key, options) };
}

/** A white pixel; the image of a map, four times as wide as high. */
const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const MAP: MapImage = { dataUrl: PIXEL, width: 2000, height: 500 };
const DATE = new Date('2026-12-18T10:00:00Z');

/** A line given to the drawer, with the language it was asked to draw it in. */
interface Spoken {
  readonly text: string;
  readonly language: string | undefined;
}

/** The width in millimetres of a line drawn in these tests, and a drawer that keeps the lines it is given and their language. */
const wide = (text: string, size: number): number => graphemesOf(text).length * size * 0.36;
function drawer(): { readonly drawn: string[]; readonly spoken: Spoken[]; readonly draw: LineDrawer } {
  const drawn: string[] = [];
  const spoken: Spoken[] = [];
  const draw: LineDrawer = (text, size, _bold, _grey, language) => {
    drawn.push(text);
    spoken.push({ text, language });
    return { dataUrl: PIXEL, width: wide(text, size), height: 5, baseline: 4 };
  };
  return { drawn, spoken, draw };
}

/** The spaces the formatters write, made plain. */
const plain = (text: string): string => text.replace(/[\u00a0\u202f]/g, ' ');

const stateOf = (comparison = milestoneComparison()): StateReads => ({
  kind: 'state', comparison, beforeMap: sheetSideMap(comparison.before, 120.5, true), afterMap: sheetSideMap(comparison.after, 98.25, true),
});
const noneOf = (): NoneReads => ({ kind: 'none', snapshots: snapshotsOf(), present: presentComparison(), currentMap: sheetSideMap(sideOf(null), 98.25, true) });

interface Ask {
  readonly language?: string;
  readonly paper?: Paper;
  readonly signoff?: boolean;
  readonly order?: string | null;
  readonly rate?: number;
  readonly currency?: string;
  readonly qualitative?: string;
  readonly milestones?: readonly MilestoneView[];
  readonly project?: typeof SHEET_PROJECT;
  readonly title?: string;
  readonly image?: MapImage;
  readonly texts?: Tree;
  readonly wide?: WideMeasure;
}

/** A sheet as the file was written: its page, the lines drawn with their language, the faces of the reduced fonts read from the source, each `font/face`. */
interface Sheet {
  readonly pdf: string;
  readonly page: PdfPage;
  readonly drawn: readonly string[];
  readonly spoken: readonly Spoken[];
  readonly faces: readonly string[];
}

/** The sheet of the reads given, written with the source of the fonts of the tests, the scans and the lines written kept from this sheet alone. */
async function sheetOf(reads: SheetReads, ask: Ask = {}): Promise<Sheet> {
  const language = ask.language ?? 'fr';
  const writing = await writingIn(language, ask.order, ask.texts);
  const content = sheetContent(reads, {
    project: ask.project ?? SHEET_PROJECT, milestones: ask.milestones ?? SHEET_MILESTONES, writing, shown: language, date: DATE, rate: ask.rate ?? null,
    currency: ask.currency ?? null, qualitative: ask.qualitative ?? '',
  });
  const { drawn, spoken, draw } = drawer();
  const image = ask.image ?? MAP;
  const source = fontSource();
  seen.scans.length = 0;
  seen.written.length = 0;
  const blob = await buildSheetPdf(
    { content, paper: ask.paper ?? 'a3', signoff: ask.signoff ?? false, date: DATE, title: ask.title ?? 'CONGES - feuille de synthèse' },
    { fonts: source, writing, image: () => Promise.resolve(image), draw, wide: ask.wide ?? wide },
  );
  expect(blob.type).toBe('application/pdf');
  const pdf = new TextDecoder('latin1').decode(await blob.arrayBuffer());
  const [page] = pdfPages(pdf);
  if (page === undefined) throw new Error('no page');
  return { pdf, page, drawn, spoken, faces: source.reads };
}

const textsOf = (page: PdfPage): string[] => page.texts.map((text) => plain(text.text));

/** The lines of a file read back, their runs joined. */
const linesOf = (pdf: string): string[] => pdfLines(pdf).flat().map((line) => plain(line.text));

/** The texts of a page among those wanted, from left to right. */
const leftToRight = (page: PdfPage, wanted: readonly string[]): string[] => [...page.texts].filter((text) => wanted.includes(text.text)).sort((a, b) => a.x - b.x).map((text) => text.text);

/** The languages a text was drawn in, each once. */
const drawnIn = (spoken: readonly Spoken[], text: string): (string | undefined)[] => [...new Set(spoken.filter((line) => line.text === text).map((line) => line.language))];

/** The images of maps on a page: a line drawn by the drawer of these tests is 5 mm high, a thumbnail higher. */
const mapsOf = (page: PdfPage): PdfPage['images'] => page.images.filter((image) => image.height > 5 + 1e-3);

/** A rectangle ruled or shaded on the page, in millimetres from its top left corner. */
interface Rule {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly filled: boolean;
}

/** The rectangles of the first page, as jsPDF writes them (`x y w h re`, the height counted down). */
function rulesOf(pdf: string, page: PdfPage): Rule[] {
  return [...pdf.matchAll(/(-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) re\n([fS])/g)].map((match) => {
    const [x, y, width, height] = [1, 2, 3, 4].map((index) => Number(match[index]) / POINT) as [number, number, number, number];
    return { x, y: page.height - y, width, height: -height, filled: match[5] === 'f' };
  });
}

/** Two hundred pain points, open on both sides. */
const MANY = Array.from({ length: 200 }, (_, index) => painPointLine(index + 1, `Irritant ${String(index + 1)}`, { lost_hours_per_month: (index % 7) + 1 }));

describe('the page of the sheet (§ 2.8)', () => {
  it('the sheet is one page, A3 or A4 landscape, with two hundred pain points (and N more)', async () => {
    for (const paper of ['a3', 'a4'] as const) {
      const { pdf, page } = await sheetOf(stateOf(milestoneComparison({ before_pain_points: MANY, after_pain_points: MANY })), { paper, signoff: true });
      expect(pdfPages(pdf)).toHaveLength(1);
      expect([page.width, page.height].map((side) => Math.round(side * 10) / 10)).toEqual([PAPERS[paper].width, PAPERS[paper].height]);
      const texts = textsOf(page);
      // The causes, the countermeasures and the next steps: each cut, its rest counted.
      const more = texts.flatMap((text) => /^et (\d+) autres?$/.exec(text)?.[1] ?? []).map(Number);
      expect(more).toHaveLength(3);
      const codes = texts.filter((text) => /^CONGES-I\d{3}/.test(text)).length;
      expect(codes + more.reduce((sum, count) => sum + count, 0)).toBe(3 * MANY.length);
      // Nothing under the room of the footer but the footer.
      const footer = `Généré par ${PRODUCT_NAME}`;
      expect(page.texts.filter((text) => text.y > page.height - PDF_MARGIN - 6).map((text) => text.text)).toEqual([footer]);
      expect(rulesOf(pdf, page).filter((rule) => rule.y + rule.height > page.height - PDF_MARGIN - 6 + 1e-6)).toEqual([]);
    }
  });

  it('the classification is read top right', async () => {
    for (const paper of ['a3', 'a4'] as const) {
      const { page } = await sheetOf(stateOf(), { paper, signoff: true });
      const classification = page.texts.find((text) => text.text === 'Classification : Confidentiel');
      expect([classification?.face, classification?.size, classification?.grey]).toEqual([PDF_FACES.bold, 10, 0.314]);
      expect(classification?.y).toBeCloseTo(PDF_MARGIN + 11, 3);
      expect(classification?.x).toBeGreaterThan(page.width / 2);
      // Over the sign-off block, as on the PDF of a map; the date above it.
      const date = page.texts.find((text) => text.text === DATE.toLocaleString('fr', { dateStyle: 'long', timeStyle: 'short' }));
      expect(date?.y).toBeCloseTo(PDF_MARGIN + 4, 3);
      expect(date?.x).toBeGreaterThan(page.width / 2);
    }
  });

  it('the title and the creator are those of the other PDFs', async () => {
    const { pdf } = await sheetOf(stateOf());
    expect([pdfInfo(pdf, 'Title'), pdfInfo(pdf, 'Creator')]).toEqual(['CONGES - feuille de synthèse', PRODUCT_NAME]);
    expect(pdfOutline(pdf)).toEqual([]);
    const japanese = await sheetOf(stateOf(), { language: 'ja', title: 'CONGES - 改善報告書' });
    expect(pdfInfo(japanese.pdf, 'Title')).toBe('CONGES - 改善報告書');
  });

  it('the image of the thumbnail is written in proportion in the left column; a photo has none', async () => {
    for (const image of [MAP, { ...MAP, width: 500, height: 2000 }]) {
      const { page } = await sheetOf(stateOf(), { paper: 'a4', image });
      expect(mapsOf(page)).toHaveLength(1);
      const [placed] = mapsOf(page);
      expect((placed?.width ?? 0) / (placed?.height ?? 1)).toBeCloseTo(image.width / image.height, 3);
      expect(placed?.x).toBeCloseTo(PDF_MARGIN + 1.5, 3);
      expect((placed?.x ?? 0) + (placed?.width ?? 0)).toBeLessThan(PAPERS.a4.width / 2);
    }
    // A photo keeps no map (318, point 1).
    expect(mapsOf((await sheetOf({ kind: 'photo', photo: photoOf(), present: presentComparison() })).page)).toEqual([]);
  });
});

describe('the sign-off block (§ 2.8, ADR 134)', () => {
  it('the signoff block follows the order of the language file, its boxes empty, the last milestone named, omitted without milestone', async () => {
    const cells = ['Rédigé', 'Vérifié', 'Approuvé', 'Date : 18 décembre 2026', 'Dernier jalon : Après l’atelier'];
    expect(leftToRight((await sheetOf(stateOf(), { signoff: true })).page, cells)).toEqual(cells);
    const { pdf, page } = await sheetOf(stateOf(), { signoff: true, order: 'milestone|approved|checked|drafted|date' });
    expect(leftToRight(page, cells)).toEqual([cells[4], cells[2], cells[1], cells[0], cells[3]]);
    // Five cells ruled at the top right, the three to sign ruled off under their head; nothing written nor drawn under it.
    const top = PDF_MARGIN + 13;
    const row = rulesOf(pdf, page).filter((rule) => Math.abs(rule.y - top) < 1e-3);
    expect(row).toHaveLength(5);
    const signed = row.filter((rule) => Math.abs(rule.width - 22) < 1e-3);
    expect(signed).toHaveLength(3);
    const inside = (x: number, y: number) => signed.some((rule) => x > rule.x && x < rule.x + rule.width && y > rule.y + 4.5 && y < rule.y + rule.height);
    expect(page.texts.filter((text) => inside(text.x, text.y))).toEqual([]);
    expect(page.images.filter((image) => inside(image.x, image.y))).toEqual([]);
    // Without a milestone, its cell is omitted; without the block asked, none of its texts.
    const without = await sheetOf(stateOf(), { signoff: true, milestones: [] });
    expect(leftToRight(without.page, cells)).toEqual(cells.slice(0, 4));
    expect(rulesOf(without.pdf, without.page).filter((rule) => Math.abs(rule.y - top) < 1e-3)).toHaveLength(4);
    expect(textsOf((await sheetOf(stateOf())).page).filter((text) => cells.includes(text))).toEqual([]);
  });

  it('a faulty order in the language file, absent or of four tokens, gives the base order', async () => {
    const cells = ['Rédigé', 'Vérifié', 'Approuvé', 'Date : 18 décembre 2026', 'Dernier jalon : Après l’atelier'];
    for (const order of [null, 'drafted|checked|approved|date', 'milestone|milestone|approved|checked|drafted', 'date|milestone|approved|checked|signed']) {
      expect(leftToRight((await sheetOf(stateOf(), { signoff: true, order })).page, cells)).toEqual(cells);
    }
  });

  it('words of the cell of the milestone without {{name}}, or with it twice, give the cell as one text in the language of the interface', async () => {
    // A Japanese interface, the milestone named in French: the words and the name would be two texts in two languages.
    const milestones = [{ ...AFTER_WORKSHOP, name: 'Zeta' }];
    // Each cell ends with a sign no font carries (U+22EF): drawn whole, the language it is drawn in is read (lot 3, task 3.6 bis).
    for (const [words, cell] of [['最新のマイルストーン ⋯', '最新のマイルストーン ⋯'], ['{{name}}／{{name}} ⋯', 'Zeta／Zeta ⋯']] as const) {
      const { page, spoken } = await sheetOf(stateOf(), { language: 'ja', signoff: true, milestones, texts: { improvement_sheet: { signoff: { milestone: words } } } });
      expect(drawnIn(spoken, cell)).toEqual(['ja']);
      expect([spoken.filter((line) => line.text.includes('Zeta') && line.text !== cell), textsOf(page).filter((text) => text.includes('Zeta'))]).toEqual([[], []]);
    }
  });
});

describe('the languages of the sheet (B5, B8)', () => {
  it('the text reads back in French, English and Japanese', async () => {
    const french = textsOf((await sheetOf(stateOf(), { signoff: true, rate: 45, currency: 'EUR', qualitative: 'Moins de relances.' })).page);
    expect(french).toEqual(expect.arrayContaining([
      'CONGES - Congés', 'Classification : Confidentiel', 'Thème', 'État des lieux', 'Causes', 'Mesures', 'Effet', 'Suite', 'Indicateur', 'Avant', 'Après', 'Écart',
      'Effet quantitatif', 'Charge : avant 120,5 h, après 98,3 h', 'Effet qualitatif', 'Moins de relances.', 'Rédigé', 'Vérifié', 'Approuvé', 'Date : 18 décembre 2026',
      'Dernier jalon : Après l’atelier', 'Irritant', 'Étape', 'Action', 'Responsable', 'Échéance', 'État', `Généré par ${PRODUCT_NAME}`,
    ]));
    expect(french.some((text) => text.startsWith('Heures gagnées : '))).toBe(true);
    expect(french.some((text) => text.startsWith('Gain : ') && text.includes(' €'))).toBe(true);
    const english = textsOf((await sheetOf(stateOf(), { language: 'en', signoff: true })).page);
    expect(english).toEqual(expect.arrayContaining([
      'CONGES - Leave', 'Classification: Confidential', 'Theme', 'Current situation', 'Causes', 'Countermeasures', 'Effect', 'Next steps', 'Indicator', 'Before',
      'After', 'Prepared', 'Checked', 'Approved', 'Date: December 18, 2026', 'Last milestone:', 'Après l’atelier', `Generated by ${PRODUCT_NAME}`,
    ]));
    // In Japanese, every line of the interface is written as text in the reduced font (lot 3, task 3.6 bis), none drawn.
    const japanese = await sheetOf(stateOf(), { language: 'ja', signoff: true });
    expect(linesOf(japanese.pdf)).toEqual(expect.arrayContaining([
      'CONGES - 休暇', 'テーマ', '現状把握', '主な問題点', '対策', '効果', '今後の進め方', '定量効果', '作成', '確認', '承認', '日付：2026年12月18日', '前', '後',
    ]));
    // The cell of the last milestone: its words in Japanese on one line, then the name of the milestone in French on its own line, all written.
    const lines = linesOf(japanese.pdf);
    expect(lines[lines.indexOf('Après l’atelier') - 1]).toBe('最新のマイルストーン：');
    expect(japanese.drawn).toEqual([]);
    expect(textsOf(japanese.page)).toEqual(expect.arrayContaining(['CONGES-I002 Saisie en double', 'CONGES-I008 Missing receipt']));
  });

  it('each line drawn is drawn in the language of its text: a Japanese interface with French names, a French interface with a Japanese name', async () => {
    const after = [
      painPointLine(2, 'Relance ⋯ manuelle', { step: { code: 'CONGES-E004', number: 4, label: '申請を入力 ⋯', language: 'ja' } }),
      painPointLine(3, 'Saisie ≒ double'),
    ];
    const reads = stateOf(milestoneComparison({ after_pain_points: after }));
    // The Japanese lines end with a sign no font carries (U+22EF): drawn whole, as the reduced font would otherwise write them (lot 3, task 3.6 bis).
    const texts = { improvement_sheet: { blocks: { theme: 'テーマ ⋯' }, signoff: { milestone: '最新のマイルストーン ⋯：{{name}}' } } };
    const japanese = await sheetOf(reads, { language: 'ja', signoff: true, texts });
    expect([drawnIn(japanese.spoken, 'テーマ ⋯'), drawnIn(japanese.spoken, '最新のマイルストーン ⋯：'), drawnIn(japanese.spoken, '申請を入力 ⋯')]).toEqual([['ja'], ['ja'], ['ja']]);
    expect([drawnIn(japanese.spoken, 'CONGES-I002 Relance ⋯ manuelle'), drawnIn(japanese.spoken, 'CONGES-I003 Saisie ≒ double')]).toEqual([['fr'], ['fr']]);
    expect([...new Set(japanese.spoken.map((line) => line.language))].sort()).toEqual(['fr', 'ja']);
    // A project written in Japanese, its last milestone named in Japanese: the name drawn in Japanese, the French words of the cell written.
    const project = { ...SHEET_PROJECT, source_language: 'ja', name_translations: { fr: 'Congés' } };
    const french = await sheetOf(reads, { signoff: true, project, milestones: [{ ...AFTER_WORKSHOP, name: '改善後 ⋯' }] });
    expect(drawnIn(french.spoken, '改善後 ⋯')).toEqual(['ja']);
    expect(textsOf(french.page)).toContain('Dernier jalon :');
    expect([...new Set(french.spoken.map((line) => line.language))].sort()).toEqual(['fr', 'ja']);
  });

});

describe('the sentences of the sheet read back (§ 2.8)', () => {
  it('the sentence of the open pain points of a photo and « and N more » read back as written in French', async () => {
    const photo = textsOf((await sheetOf({ kind: 'photo', photo: photoOf(), present: presentComparison() })).page).join(' ');
    expect(photo).toContain('5 irritants ouverts, 18,5 h perdues par mois. Leur liste n’est pas disponible pour une photo.');
    // The causes of a list long enough to keep 1 234 rows unwritten: the rows the column keeps, then as many more.
    const lines = (count: number) => Array.from({ length: count }, (_, index) => painPointLine(index + 1, `Irritant ${String(index + 1)}`, { lost_hours_per_month: 1 }));
    const causesMore = async (count: number): Promise<string[]> => {
      const { page } = await sheetOf(stateOf(milestoneComparison({ before_pain_points: lines(count), after_pain_points: [] })));
      return page.texts.filter((text) => text.x < page.width / 2 && /^et .+ autres?$/.test(text.text)).map((text) => plain(text.text));
    };
    const first = await causesMore(1300);
    expect(first).toHaveLength(1);
    const kept = 1300 - Number((first[0] ?? '').replace(/\D/g, ''));
    expect(kept).toBeGreaterThan(3);
    expect(await causesMore(kept + 1234)).toEqual(['et 1 234 autres']);
  });
});

describe('the signs of money and the lines Inter lacks (B5)', () => {
  it('￥ reads as text in a Japanese PDF when the reduced font carries it, ¥ in an English PDF', async () => {
    const english = await sheetOf(stateOf(), { language: 'en', rate: 45, currency: 'JPY' });
    expect(textsOf(english.page).filter((text) => text.includes('¥'))).toEqual([expect.stringMatching(/^Saving: ¥[\d,]+ a year, at ¥45 an hour$/)]);
    expect(english.drawn.filter((text) => text.includes('¥'))).toEqual([]);
    // The reduced font carries U+FFE5 (lot 3): its line is written as text, its sign kept (B5), none drawn.
    const japanese = await sheetOf(stateOf(), { language: 'ja', rate: 45, currency: 'JPY' });
    expect(linesOf(japanese.pdf).filter((text) => /[¥￥]/.test(text))).toEqual([expect.stringMatching(/^削減額：年あたり ￥[\d,]+（時間単価 ￥45）$/)]);
    expect(japanese.drawn.filter((text) => /[¥￥]/.test(text))).toEqual([]);
  });

  it('a line Inter lacks is drawn whole', async () => {
    // The step given in Chinese, which no reduced font of the build writes: drawn whole, as a Japanese one was before the lot 3.
    const long = '申請を入力して上長へ回付する'.repeat(3);
    const after = [
      painPointLine(2, 'Relance ⋯ manuelle', { step: { code: 'CONGES-E004', number: 4, label: long, language: 'zh' } }),
      painPointLine(3, 'Saisie ≒ double'),
    ];
    const { page, drawn } = await sheetOf(stateOf(milestoneComparison({ after_pain_points: after })));
    // Each such line is given to the drawer whole; a step too long for its cell laid on its two lines, the second cut with an ellipsis, each measured as drawn.
    expect(drawn).toEqual(expect.arrayContaining(['CONGES-I002 Relance ⋯ manuelle', 'CONGES-I003 Saisie ≒ double']));
    const step = drawn.filter((text) => long.includes(text.replace(/…$/, '')));
    expect(step.map((line) => line.endsWith('…'))).toEqual([false, true]);
    expect(long.startsWith(step.join('').slice(0, -1))).toBe(true);
    // Its cell ends where the column of the action begins, both read on their heads.
    const headAt = (text: string): number => page.texts.find((written) => plain(written.text) === text)?.x ?? Number.NaN;
    for (const line of step) expect(wide(line, 9)).toBeLessThanOrEqual(headAt('Action') - headAt('Étape'));
    expect(textsOf(page).filter((text) => /[⋯≒�]/.test(text) || beyondInter(text))).toEqual([]);
  });
});

describe('the scan of the sheet (ADR 154, point 4; lot 3, task 3.6 bis)', () => {
  const japaneseAsk: Ask = { language: 'ja', signoff: true, rate: 45, currency: 'JPY', qualitative: '問い合わせが減った。' };

  it('the scan holds every text the sheet writes, with its language and its weight', async () => {
    const { faces } = await sheetOf(stateOf(), japaneseAsk);
    const scan = seen.scans.at(-1) ?? [];
    const written = seen.written.filter((line) => line.text !== '');
    expect(written.length).toBeGreaterThan(40);
    for (const line of written) expect(scan, JSON.stringify(line)).toContainEqual(line);
    // The parts and the languages it reads: a title of a block in bold, a line in English, the footer, laid without being measured.
    const footer = (await writingIn('ja')).t('export.footer', { name: PRODUCT_NAME });
    expect(written).toEqual(expect.arrayContaining([
      { text: 'テーマ', face: 'bold', language: 'ja' }, { text: 'CONGES-I008 Missing receipt', face: 'regular', language: 'en' }, { text: footer, face: 'regular', language: 'ja' },
    ]));
    // Each face read once, whatever the number of layouts.
    expect(faces).toEqual([`${REDUCED}/regular`, `${REDUCED}/bold`]);
  });

  it('the two-pass scan holds every text the last layout writes: a list cut short, its line « and N more », and a row the last layout keeps that the first one left out', async () => {
    // A theme in Japanese the first layout measures as drawn, seven times as wide as the reduced font writes it: three lines, one in the last layout, which keeps more causes.
    const project = { ...SHEET_PROJECT, source_language: 'ja', name: '休暇', name_translations: { fr: 'Congés' }, description: '申請を入力して上長へ回付し承認を得る。' };
    // The causes, open before, dealt with since under another description: the table of the countermeasures measures them under it, the list of the causes alone under theirs.
    const lines = (count: number, description: string, open: boolean) =>
      Array.from({ length: count }, (_, index) => painPointLine(index + 1, `${description} ${String(index + 1)}`, { lost_hours_per_month: 1, open, status: open ? 'reported' : 'implemented' }));
    const reads = stateOf(milestoneComparison({ before_pain_points: lines(300, 'Irritant', true), after_pain_points: lines(300, 'Traité', false) }));
    const { pdf } = await sheetOf(reads, { project, wide: (text, size) => graphemesOf(text).length * size * 2.5 });
    const [, first = []] = seen.scans;
    const last = seen.scans.at(-1) ?? [];
    expect(seen.scans.length).toBeGreaterThan(2);
    const written = seen.written.filter((line) => line.text !== '');
    for (const line of written) expect(last, JSON.stringify(line)).toContainEqual(line);
    const firstTexts = new Set(first.map((scanned) => scanned.text));
    // The causes cut short: their « and N more » and a row of the last layout, neither laid by the first.
    const more = written.filter((line) => /^et .+ autres?$/.test(line.text));
    expect(more.filter((line) => !firstTexts.has(line.text))).toHaveLength(1);
    expect(written.filter((line) => /^CONGES-I\d{3}/.test(line.text) && !firstTexts.has(line.text)).length).toBeGreaterThan(0);
    expect(linesOf(pdf)).toContain('申請を入力して上長へ回付し承認を得る。');
  });

  it('a Japanese sheet writes its texts as text: its only image is its thumbnail', async () => {
    const { pdf, page, drawn, faces } = await sheetOf(stateOf(), japaneseAsk);
    expect(drawn).toEqual([]);
    expect(page.images).toHaveLength(1);
    expect(mapsOf(page)).toHaveLength(1);
    // Inter and the two faces of the reduced font, each written once.
    expect(faces).toEqual([`${REDUCED}/regular`, `${REDUCED}/bold`]);
    expect(pdf.match(/\/FontFile2 \d+ 0 R/g)).toHaveLength(4);
    expect(linesOf(pdf)).toEqual(expect.arrayContaining(['CONGES - 休暇', 'テーマ', '問い合わせが減った。', '申請を入力', `${PRODUCT_NAME} で作成`]));
    const title = pdfLines(pdf).flat().find((line) => line.text === 'テーマ');
    expect(title?.runs.map((run) => run.face)).toEqual([NAMES.bold]);
  });

  it('a reduced face that cannot be read fails the sheet: no line is drawn in its stead and no file is made', async () => {
    const writing = await writingIn('ja');
    const content = sheetContent(stateOf(), { project: SHEET_PROJECT, milestones: SHEET_MILESTONES, writing, shown: 'ja', date: DATE, rate: null, currency: null, qualitative: '' });
    const { drawn, draw } = drawer();
    const unreadable: PdfFontSource = { ...fontSource(), reducedFace: () => Promise.reject(new Error('The face cannot be read.')) };
    seen.written.length = 0;
    const sheet = buildSheetPdf({ content, paper: 'a3', signoff: true, date: DATE, title: 'CONGES - 改善報告書' }, { fonts: unreadable, writing, image: () => Promise.resolve(MAP), draw, wide });
    await expect(sheet).rejects.toThrow('The face cannot be read.');
    expect([drawn, seen.written]).toEqual([[], []]);
  });
});

/** The fingerprint of a file, its creation date and its identifier set aside, as the references of the lot 2 take it (pdfFingerprints.test.ts). */
const fingerprint = (pdf: string): string =>
  createHash('sha256').update(Buffer.from(pdf.replace(/\/CreationDate \(D:[^)]*\)/g, '/CreationDate ()').replace(/\/ID \[[^\]]*\]/g, '/ID []'), 'latin1')).digest('hex');

/** The lines of a side with their Japanese step given in Chinese, which no reduced font of the build writes: drawn whole, before the lot 3 as after it. */
const stepsInChinese = (lines: typeof BEFORE_PAIN_POINTS): (typeof BEFORE_PAIN_POINTS)[number][] =>
  lines.map((line) => (line.step?.language === 'ja' ? { ...line, step: { ...line.step, language: 'zh' } } : line));

describe('the bytes of the sheet before the runs of fonts (lot 3, task 3.5)', () => {
  it('a French sheet and an English sheet keep their bytes', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: DATE });
    try {
      // Their one Japanese text, the step of a line, given in Chinese: the reduced font writes Japanese as text since the task 3.6 bis, which changes the bytes of a sheet that holds it.
      const reads = stateOf(milestoneComparison({ before_pain_points: stepsInChinese(BEFORE_PAIN_POINTS), after_pain_points: stepsInChinese(AFTER_PAIN_POINTS) }));
      const french = await sheetOf(reads, { signoff: true, rate: 45, currency: 'EUR', qualitative: 'Moins de relances.' });
      const english = await sheetOf(reads, { language: 'en', signoff: true, rate: 45, currency: 'USD' });
      // The whole source given, no reduced face read.
      expect([french.faces, english.faces]).toEqual([[], []]);
      // Read on main before the code of the task 3.5 (commit 47161f6), frozen, read again before the code of the task 3.6 bis with the step in Chinese: the same bytes.
      expect([fingerprint(french.pdf), fingerprint(english.pdf)]).toEqual(['33bf342edf1ae1dc925a1693ce36db0176dcaa176f279b8d1c4fdb1121b7bb2e', '69af92efcbbfa3038ea5fb2705ffa306a6e62c89385a03fdf2f17fc494a6507d']);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('none, the proposal of an improvement (ADR 156 point 6)', () => {
  it('with no before state the band reads the banner of the proposal, the situation twelve indicators and their values in one column, and the page ends after the measures', async () => {
    const writing = await writingIn('fr');
    const rows = indicatorValuesOf(CURRENT_BY_ROLE, writing) ?? [];
    expect(rows).toHaveLength(12);
    const { pdf, page } = await sheetOf(noneOf(), { qualitative: 'Ignoré sans état d’avant.', rate: 45, currency: 'EUR' });
    const texts = textsOf(page);
    expect(texts).toContain('Aucun : proposition d’amélioration');
    // The twelve names and the twelve values, an unknown one by the word unknown; one column of figures.
    for (const row of rows) expect(texts).toEqual(expect.arrayContaining([plain(row.name), plain(row.value ?? 'inconnu')]));
    expect(texts.filter((text) => text === 'inconnu')).toHaveLength(2);
    expect(texts).toEqual(expect.arrayContaining(['Indicateur', 'Valeur']));
    // Neither before nor after nor gap, no sign, neither effect nor next steps.
    const refused = /^(Avant|Après|Écart|Effet|Effet quantitatif|Effet qualitatif|Suite)$|^(Avant|Après) :|[+−]|Ignoré|Gain|Charge :/;
    expect(texts.filter((text) => refused.test(text))).toEqual([]);
    expect(texts).toEqual(expect.arrayContaining(['Thème', 'État des lieux', 'Causes', 'Mesures']));
    // Four frames, each ruled and shaded; on the right only the countermeasures, nothing under them.
    const rules = rulesOf(pdf, page);
    expect(rules).toHaveLength(8);
    const right = rules.filter((rule) => rule.x > page.width / 2);
    expect(right).toHaveLength(2);
    const end = Math.max(...right.map((rule) => rule.y + rule.height));
    expect(page.texts.filter((text) => text.x > page.width / 2 && text.y > end && text.y < page.height - PDF_MARGIN - 6)).toEqual([]);
    expect(mapsOf(page)).toHaveLength(1);
  });
});
