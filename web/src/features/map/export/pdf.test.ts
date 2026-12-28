// pdf.test.ts
// The PDF of a map read back: A3 landscape, title, breadcrumb, date, classification, image fitted to the page, footer, creator, texts in Inter written into the file whatever the language; the pages of the value stream (B-2.14-13 to B-2.14-19, B-2.14-31, S-4.1-08, AR-52, spec 3.0 section 15.4).

import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import fontCoverage from 'virtual:font-coverage';
import { PRODUCT_NAME } from '../../../shared/i18n/i18n.ts';
import { french } from '../../../test/translations.ts';
import { graphemesOf } from '../../../shared/text/lineBreak.ts';
import { canvasMeasure } from '../model/textSize.ts';
import { drawLine } from '../state/actions/exports.ts';
import { fontSource, interFonts, pdfInfo, pdfPages, pdfTexts, POINT, type PdfImage } from '../../../test/pdf.ts';
import {
  beyondInter, buildPdf, drawnWhole, drawnWidth, ellipsized, fitted, fontSetOf, fontTables, imagePlacement, interOf, PDF_FACES, PDF_MARGIN, registerFonts, STREAM_PAGE, streamPlacement, writingOf,
  type LineDrawer, type PdfHeader, type StreamPdfContent,
} from './pdf.ts';
import { buildWallPdf } from './wallPdf.ts';
import { wallPlan } from './wallPrint.ts';

/** A white pixel. */
const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const HEADER: PdfHeader = {
  title: 'VIS - Clôture – mensuelle', subtitle: 'Visites > Clôture', date: '28 octobre 2026 à 14:05', classification: 'Classification : Confidentiel', footer: `Généré par ${PRODUCT_NAME}`,
};

/** The file as jsPDF wrote it, one character a byte. */
async function pdfOf(header: PdfHeader = HEADER, image = { dataUrl: PIXEL, width: 2000, height: 500 }): Promise<string> {
  const blob = await buildPdf(image, header, fontSource());
  expect(blob.type).toBe('application/pdf');
  return new TextDecoder('latin1').decode(await blob.arrayBuffer());
}

describe('the letters Inter lacks (ADR 083)', () => {
  it('are found in Chinese and Japanese, not in the Latin, Greek and Cyrillic scripts', () => {
    expect(['销售流程', '販売プロセス', 'Português', 'Ελληνικά', 'Українська', 'Čeština – Türkçe'].map(beyondInter)).toEqual([true, true, false, false, false, false]);
  });

  it('a line of them is drawn as an image at its place, right aligned on the right; the others stay text', async () => {
    const drawn: string[] = [];
    const draw = (text: string, size: number, bold: boolean, grey: boolean) => {
      drawn.push(`${text}|${String(size)}|${String(bold)}|${String(grey)}`);
      return { dataUrl: PIXEL, width: 30, height: 6, baseline: 5 };
    };
    const header = { ...HEADER, title: 'VIS - 销售流程', classification: '分类：内部' };
    const blob = await buildPdf({ dataUrl: PIXEL, width: 2000, height: 500 }, header, fontSource(), draw);
    const pdf = new TextDecoder('latin1').decode(await blob.arrayBuffer());
    expect(drawn).toEqual(['VIS - 销售流程|16|true|false', '分类：内部|10|true|true']);
    expect(pdfTexts(pdf).map((text) => text.text)).toEqual([HEADER.subtitle, HEADER.date, HEADER.footer]);
    // Three images: the two lines and the map; the classification ends on the right margin.
    expect(pdf.match(/\/I\d+ Do/g)).toHaveLength(3);
    const placements = [...pdf.matchAll(/([\d.]+) 0 0 ([\d.]+) ([\d.]+) ([\d.]+) cm\n\/I\d+ Do/g)].map((match) => Number(match[3]) / POINT);
    expect(placements).toContainEqual(expect.closeTo(PDF_MARGIN, 3));
    expect(placements).toContainEqual(expect.closeTo(420 - PDF_MARGIN - 30, 3));
  });
});

describe('the PDF A3 landscape (B-2.14-13 to B-2.14-18, S-4.1-08)', () => {
  it('an A3 landscape page; the title in Inter bold 16, then the breadcrumb, the date on the right, the classification under it, the footer in 8 pt', async () => {
    const pdf = await pdfOf();
    expect(pdf).toMatch(/\/MediaBox \[0 0 1190\.5\d* 841\.8\d*\]/);
    const [title, subtitle, date, classification, footer] = pdfTexts(pdf);
    expect([title?.text, title?.face, title?.size]).toEqual(['VIS - Clôture – mensuelle', PDF_FACES.bold, 16]);
    expect([subtitle?.text, subtitle?.face, subtitle?.size]).toEqual(['Visites > Clôture', PDF_FACES.regular, 10]);
    expect([date?.text, date?.face, classification?.text, classification?.face]).toEqual(['28 octobre 2026 à 14:05', PDF_FACES.regular, 'Classification : Confidentiel', PDF_FACES.bold]);
    expect([footer?.text, footer?.face, footer?.size]).toEqual([`Généré par ${PRODUCT_NAME}`, PDF_FACES.regular, 8]);
    expect(title?.x).toBeCloseTo(PDF_MARGIN, 3);
    expect(title?.y).toBeCloseTo(PDF_MARGIN + 4, 3);
    expect(subtitle?.y).toBeCloseTo(PDF_MARGIN + 11, 3);
    expect(footer?.y).toBeCloseTo(297 - PDF_MARGIN + 2, 3);
  });

  it('the date and the classification end on the right margin; the texts in grey', async () => {
    const [, subtitle, date, classification] = pdfTexts(await pdfOf());
    // The widths of the texts in Inter 10, regular and bold, as jsPDF measures them.
    const { jsPDF } = await import('jspdf');
    const measure = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a3' });
    const fonts = interFonts();
    const width = (face: 'regular' | 'bold', text: string) => {
      measure.addFileToVFS(`${face}.ttf`, fonts[face]);
      measure.addFont(`${face}.ttf`, face, 'normal');
      measure.setFont(face, 'normal');
      measure.setFontSize(10);
      return measure.getTextWidth(text);
    };
    expect((date?.x ?? 0) + width('regular', HEADER.date)).toBeCloseTo(420 - PDF_MARGIN, 3);
    expect((classification?.x ?? 0) + width('bold', HEADER.classification)).toBeCloseTo(420 - PDF_MARGIN, 3);
    expect(classification?.y).toBeCloseTo(PDF_MARGIN + 11, 3);
    expect([subtitle?.grey, date?.grey]).toEqual([0.314, 0.314]);
  });

  it('the image of the map fills the room between the header and the footer; its title and its creator in the information', async () => {
    const pdf = await pdfOf();
    const [, width = 0, height = 0, x = 0, y = 0] = /([\d.]+) 0 0 ([\d.]+) ([\d.]+) ([\d.]+) cm\n\/I0 Do/.exec(pdf)?.map(Number) ?? [];
    // 2000 × 500 in a room of 396 × 250 mm: the width fills it, the height follows (99 mm), the top under the header (29 mm).
    expect([width / POINT, height / POINT, x / POINT, 297 - (y + height) / POINT]).toEqual([expect.closeTo(396, 3), expect.closeTo(99, 3), expect.closeTo(PDF_MARGIN, 3), expect.closeTo(29, 3)]);
    expect([pdfInfo(pdf, 'Creator'), pdfInfo(pdf, 'Title')]).toEqual([PRODUCT_NAME, 'VIS - Clôture – mensuelle']);
  });
});

describe('the place of the image (B-2.14-17)', () => {
  it('a wide map takes the width, a high one the height, the proportions kept, from the left margin under the header', () => {
    const page = { width: 420, height: 297 };
    expect(imagePlacement(page, { width: 3960, height: 500 })).toEqual({ x: 12, y: 29, width: 396, height: 50 });
    const high = imagePlacement(page, { width: 500, height: 1000 });
    expect([high.x, high.y, high.height, high.width]).toEqual([12, 29, 297 - 29 - 12 - 6, (297 - 29 - 12 - 6) / 2]);
  });
});

describe('the texts in Inter, written into the file (B-2.14-19, AR-52)', () => {
  it('prints the letters of every language configured and the fine typography as written, in the two faces of Inter only', async () => {
    const header: PdfHeader = {
      title: 'KSG - Księgowość i płatności', subtitle: 'Muhasebe › Ödeme ağı « été »', date: '28 października 2026', classification: 'Sınıflandırma : Gizli',
      footer: '“Oui” \u2014 c’est fait…',
    };
    const pdf = await pdfOf(header);
    expect(pdfTexts(pdf).map((text) => text.text)).toEqual([header.title, header.subtitle, header.date, header.classification, header.footer]);
    // Every text drawn in Inter; jsPDF writes each face once, with the glyphs used only: the file weighs less than half the two faces.
    expect(new Set(pdfTexts(pdf).map((text) => text.face))).toEqual(new Set(Object.values(PDF_FACES)));
    expect(pdf.match(/\/FontFile2 \d+ 0 R/g)).toHaveLength(2);
    expect(pdf.length).toBeLessThan((interFonts().regular.length + interFonts().bold.length) / 2);
    expect(pdfInfo(pdf, 'Title')).toBe(header.title);
  });
});

/** The pages of the value stream: a few lines of each section, the mention of a long label to cut. */
const STREAM: StreamPdfContent = {
  title: 'Flux de valeur · VIS - Visites',
  subtitle: '4/5 étapes chiffrées · Base : 7 h/jour · 151,67 h/ETP/mois',
  sections: [
    { title: 'Bilan', lines: [{ text: 'Charge', figures: ['≥ 106,2 h/mois'] }, { text: '0,70 ETP', grey: true, indent: true }] },
    { title: 'Chemin principal', lines: [{ text: 'VIS-E002 Vérifier la demande', figures: ['2 j', '20 min'] }] },
    { title: 'Contrôle', lines: [{ text: 'Durée manquante', figures: ['1'], bold: true }, { text: `VIS-E003 ${'Contrôler '.repeat(20)}`, indent: true }] },
  ],
};

describe('the pages of the value stream (spec 3.0 section 15.4)', () => {
  it('flows the sections down three columns, then onto a new page, a section title never alone at the foot of a column', () => {
    const many: StreamPdfContent = { ...STREAM, sections: [{ title: 'Contrôle', lines: Array.from({ length: 150 }, (_, index) => ({ text: String(index) })) }, { title: 'Fin', lines: [{ text: 'x' }] }] };
    const placed = streamPlacement(many, { width: 420, height: 297 });
    const width = (420 - 2 * PDF_MARGIN - 2 * STREAM_PAGE.gap) / 3;
    expect(placed[0]).toMatchObject({ page: 0, x: PDF_MARGIN, y: STREAM_PAGE.top + STREAM_PAGE.section, heading: true });
    expect(placed[1]?.y).toBeCloseTo(STREAM_PAGE.top + STREAM_PAGE.section + STREAM_PAGE.line, 6);
    expect(new Set(placed.map((line) => line.x))).toEqual(new Set([PDF_MARGIN, PDF_MARGIN + width + STREAM_PAGE.gap, PDF_MARGIN + 2 * (width + STREAM_PAGE.gap)]));
    expect(Math.max(...placed.map((line) => line.page))).toBe(1);
    expect(placed.every((line) => line.y <= 297 - PDF_MARGIN - 6)).toBe(true);
    // The title « Fin » goes with its line.
    const end = placed.findIndex((line) => line.line.text === 'Fin');
    expect([placed[end]?.page, placed[end]?.x]).toEqual([placed[end + 1]?.page, placed[end + 1]?.x]);
    // 46 lines leave room for a title, not for its line: the title goes to the top of the next column with it.
    const tight = streamPlacement({ ...STREAM, sections: [{ title: 'A', lines: Array.from({ length: 46 }, (_, index) => ({ text: String(index) })) }, { title: 'Fin', lines: [{ text: 'x' }] }] },
      { width: 420, height: 297 });
    const title = tight.find((line) => line.line.text === 'Fin');
    expect([title?.x, title?.y]).toEqual([tight.at(-1)?.x, STREAM_PAGE.top + STREAM_PAGE.section]);
    expect(title?.x).toBeGreaterThan(PDF_MARGIN);
  });

  it('adds a page after the map: its title, the line under it, the sections, the figures on the right of their column, a long text cut, the footer', async () => {
    const blob = await buildPdf({ dataUrl: PIXEL, width: 2000, height: 500 }, HEADER, fontSource(), undefined, STREAM);
    const pdf = new TextDecoder('latin1').decode(await blob.arrayBuffer());
    expect(pdf.match(/\/Type \/Page[^s]/g)).toHaveLength(2);
    const texts = pdfTexts(pdf).slice(5);
    expect(texts.slice(0, 3).map((text) => [text.text, text.face, text.size])).toEqual([
      [STREAM.title, PDF_FACES.bold, 16], [STREAM.subtitle, PDF_FACES.regular, 10], [HEADER.footer, PDF_FACES.regular, 8],
    ]);
    expect(texts.map((text) => text.text)).toEqual(expect.arrayContaining(['Bilan', 'Charge', '≥ 106,2 h/mois', '0,70 ETP', '2 j', '20 min', 'Durée manquante']));
    const cut = texts.find((text) => text.text.startsWith('VIS-E003'));
    expect(cut?.text.endsWith('…')).toBe(true);
    // Set in under its group, in the first column: the sections follow each other down the columns.
    expect(cut?.x).toBeCloseTo(PDF_MARGIN + STREAM_PAGE.indent, 3);
    expect([texts.find((text) => text.text === '0,70 ETP')?.grey, texts.find((text) => text.text === 'Charge')?.grey]).toEqual([0.314, 0]);
  });
});

/** The width in millimetres of a line drawn in these tests: a grapheme 0.36 of its size in points. */
const wide = (text: string, size: number): number => graphemesOf(text).length * size * 0.36;

/** A drawer that keeps the lines it is given, each drawn as wide as the measure above. */
function drawer(): { readonly drawn: string[]; readonly draw: LineDrawer } {
  const drawn: string[] = [];
  return { drawn, draw: (text, size) => { drawn.push(text); return { dataUrl: PIXEL, width: wide(text, size), height: 5, baseline: 4 }; } };
}

/** The text of a file, one character a byte. */
const textOf = async (blob: Blob): Promise<string> => new TextDecoder('latin1').decode(await blob.arrayBuffer());

/** The right edge of an image of a page, in millimetres. */
const rightOf = (image: PdfImage | undefined): number => (image === undefined ? Infinity : image.x + image.width);

/** A map whose header, one line of each section and the poster carry only what Inter writes: Latin, Greek and Cyrillic letters, the spaces and the typography of the languages configured. */
const CARRIED_HEADER: PdfHeader = {
  title: 'KSG - Księgowość i płatności · Ελληνικά · Українська', subtitle: 'Muhasebe › Ödeme ağı « été »\u00A0· Čeština – Türkçe', date: '28 października 2026',
  classification: 'Sınıflandırma\u202F: Gizli', footer: '“Oui” \u2014 c’est fait… ≥ 3 h → 5\u00A0%',
};
const CARRIED_STREAM: StreamPdfContent = {
  title: 'Flux de valeur · KSG', subtitle: 'Ροή αξίας · Потік цінності', sections: [{
    title: 'Kontrola', lines: [
      { text: `KSG-E001 ${'Zatwierdzić wniosek klienta końcowego '.repeat(4)}`, figures: ['2 j', '≥ 20 min'] }, { text: 'Ελέγχω την αίτηση', figures: ['1 ώ.'] },
      { text: 'Перевірити заявку', grey: true, indent: true },
    ],
  }],
};
const CARRIED_WALL = { t: french, title: `KSG - ${'Księgowość i płatności '.repeat(10)}`, classification: 'Sınıflandırma\u202F: Gizli' };

/** The fingerprint of a file, its creation date and its identifier set aside, as the references of the lot 2 take it. */
const fingerprint = (pdf: string): string =>
  createHash('sha256').update(Buffer.from(pdf.replace(/\/CreationDate \(D:[^)]*\)/g, '/CreationDate ()').replace(/\/ID \[[^\]]*\]/g, '/ID []'), 'latin1')).digest('hex');

describe('the guard of a character Inter does not carry (ADR 148, point 4)', () => {
  it('a line Inter carries whole is written as in 3.5, byte for byte', async () => {
    const { drawn, draw } = drawer();
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-07T08:00:00Z') });
    try {
      const map = await textOf(await buildPdf({ dataUrl: PIXEL, width: 2000, height: 500 }, CARRIED_HEADER, fontSource(), draw, CARRIED_STREAM));
      const poster = await textOf(await buildWallPdf(wallPlan({ width: 1000, height: 600 }, 'a4', 2), () => Promise.resolve(PIXEL), CARRIED_WALL, fontSource(), draw));
      expect(drawn).toEqual([]);
      // Their long lines cut by the measure of jsPDF, as before.
      expect(pdfTexts(map).some((text) => text.text.startsWith('KSG-E001 Zatwierdzić') && text.text.endsWith('…'))).toBe(true);
      // The fingerprints of the two files as the sources of the 3.6 before the task 2.7 wrote them (the 3.5 for these lines).
      expect([fingerprint(map), fingerprint(poster)]).toEqual(['220db6bfa4d61671f619de3a08a985d876e319341e8fa40d630742b6e06f7cc9', '7b8d901c51f0c06826db9d6f9f7193d315bca2ec8a3e1b7bf796b5489364b3fe']);
    } finally {
      vi.useRealTimers();
    }
  });

  /** The lines of a map written with the drawer, and the texts left in the file. */
  async function drawnHeader(header: PdfHeader): Promise<{ readonly drawn: string[]; readonly texts: string[] }> {
    const { drawn, draw } = drawer();
    const pdf = await textOf(await buildPdf({ dataUrl: PIXEL, width: 2000, height: 500 }, header, fontSource(), draw, null, wide));
    return { drawn, texts: pdfTexts(pdf).map((text) => text.text) };
  }

  it('a line with U+22EF is drawn whole', async () => {
    // Out of the ranges of today and out of Inter: jsPDF would have left it out; likewise the sign Japanese texts write for « nearly equal » (U+2252).
    const { drawn, texts } = await drawnHeader({ ...HEADER, title: 'VIS - Étapes \u22EF suite', subtitle: 'Visites > Durée \u2252 3 h' });
    expect(drawn).toEqual(['VIS - Étapes \u22EF suite', 'Visites > Durée \u2252 3 h']);
    expect(texts).toEqual([HEADER.date, HEADER.classification, HEADER.footer]);
  });

  it('a line with U+1F12F is drawn whole', async () => {
    // Inter carries it only past the base plane, in a sub-table jsPDF does not read.
    const { drawn, texts } = await drawnHeader({ ...HEADER, title: 'VIS - Licence \u{1F12F} libre' });
    expect(drawn).toEqual(['VIS - Licence \u{1F12F} libre']);
    expect(texts).toEqual([HEADER.subtitle, HEADER.date, HEADER.classification, HEADER.footer]);
  });

  it('A, a tab, B is drawn whole and never cut after A', async () => {
    const { drawn, texts } = await drawnHeader({ ...HEADER, subtitle: 'A\tB', footer: 'Généré\u0007 par' });
    expect(drawn).toEqual(['A\tB', 'Généré\u0007 par']);
    expect(texts).toEqual([HEADER.title, HEADER.date, HEADER.classification]);
  });

  it('the answers of beyondInter are kept; the table adds lines to draw, it never takes one away', async () => {
    const lines = ['销售流程', '販売プロセス', 'Português', 'Ελληνικά', 'Українська', 'Čeština – Türkçe', 'A \u25CE B', 'A\tB', '\u22EF', '\u{1F12F}'];
    expect(lines.map(beyondInter)).toEqual([true, true, false, false, false, false, false, false, false, false]);
    const carried = interOf(await fontTables());
    expect(lines.map((line) => drawnWhole(line, carried))).toEqual([true, true, false, false, false, false, true, true, true, true]);
    // The table is the one the build serves for Inter.
    expect(carried).toEqual(fontCoverage.inter);
  });

  it('a decomposed accent is written composed and a soft hyphen is not written', async () => {
    const { drawn, texts } = await drawnHeader({ ...HEADER, title: 'VIS - Re\u0301sume\u0301 des co\u00ADtisations', subtitle: 'Visites > Cl\u006F\u0302ture' });
    expect(drawn).toEqual([]);
    expect(texts.slice(0, 2)).toEqual(['VIS - Résumé des cotisations', 'Visites > Clôture']);
    // A kana written decomposed is drawn recomposed, a Chinese line without its soft hyphen; a mark that composes with nothing keeps its line drawn.
    const asian = await drawnHeader({ ...HEADER, title: 'VIS - \u304B\u3099\u304D\u3099', subtitle: '销售\u00AD流程', footer: 'Ver\u0336ifier' });
    expect(asian.drawn).toEqual(['VIS - \u304C\u304E', '销售流程', 'Ver\u0336ifier']);
    // The measure takes the text as it is written.
    const { jsPDF } = await import('jspdf');
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a3' });
    registerFonts(doc, interFonts());
    const writing = writingOf(doc, interOf(await fontTables()), drawer().draw, wide, { fonts: fontSetOf(await fontTables()), names: {} });
    expect(writing.measure('Re\u0301sume\u0301 co\u00ADtisations', 'regular', 10)).toBe(writing.measure('Résumé cotisations', 'regular', 10));
    expect(writing.measure('\u304B\u3099', 'regular', 10)).toBe(wide('\u304C', 10));
  });

});

/** Whether every one of the five parameters of writingOf is asked: false as soon as one of them, the faces registered last, may be left out. */
type FiveAsked = Parameters<typeof writingOf> extends [unknown, unknown, unknown, unknown, unknown] ? true : false;

describe('the faces registered asked of every writing (lot 3, task 3.6 bis)', () => {
  it('writingOf asks the registered faces: a call with four arguments does not compile', () => {
    // Read by `npx tsc -b`: were the faces registered optional, FiveAsked would be false and this line would not compile.
    const fiveAsked: FiveAsked = true;
    expect(fiveAsked).toBe(true);
  });
});

describe('the table of the characters of Inter (ADR 148, point 4)', () => {
  it('the table of the characters is read by import() when a PDF is made, never with the application', () => {
    const src = join(import.meta.dirname, '..', '..', '..');
    const sources = (folder: string): string[] => readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
      const path = join(folder, entry.name);
      if (entry.isDirectory()) return entry.name === 'test' ? [] : sources(path);
      return /\.tsx?$/.test(entry.name) && !/\.(test|d)\.tsx?$/.test(entry.name) ? [path] : [];
    });
    const naming = sources(src).filter((path) => readFileSync(path, 'utf8').includes("'virtual:font-coverage'"));
    expect(naming.map((path) => relative(src, path).split('\\').join('/'))).toEqual(['features/map/export/pdf.ts']);
    const text = readFileSync(naming[0] ?? '', 'utf8');
    expect([text.includes("await import('virtual:font-coverage')"), /from 'virtual:font-coverage'/.test(text)]).toEqual([true, false]);
  });
});

describe('a line drawn is measured as it is drawn (ADR 148, point 4)', () => {
  it('ellipsized counts graphemes', () => {
    // A measure of ten a code point: a cut by code points would part a kana from its mark, an ideograph from its selector, an emoji from its modifier.
    const byPoint = (text: string) => Array.from(text).length * 10;
    expect(ellipsized('\u304B\u309A\u304D\u309A\u304F\u309A', 45, byPoint)).toBe('\u304B\u309A…');
    expect(ellipsized('\u845B\u{E0100}\u845B\u{E0100}\u845B\u{E0100}', 45, byPoint)).toBe('\u845B\u{E0100}…');
    expect(ellipsized('\u{1F44D}\u{1F3FD}'.repeat(3), 45, byPoint)).toBe('\u{1F44D}\u{1F3FD}…');
    // A French text as before: the spaces before the ellipsis left out.
    expect([ellipsized('Valider la demande', 85, byPoint), ellipsized('Valider la demande', 105, byPoint)]).toEqual(['Valider…', 'Valider l…']);
  });

  it('fitted cuts a drawn line to the width by its drawn measure, counting graphemes, and never overlaps the figures or the page name', async () => {
    const { jsPDF } = await import('jspdf');
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a3' });
    registerFonts(doc, interFonts());
    const writing = writingOf(doc, interOf(await fontTables()), drawer().draw, (text) => Array.from(text).length * 3, { fonts: fontSetOf(await fontTables()), names: {} });
    for (const unit of ['\u304B\u309A', '\u845B\u{E0100}']) expect(fitted(writing, unit.repeat(20), 50, 'regular', 9)).toBe(`${unit.repeat(7)}…`);
    // A line that holds stays whole; a Latin line is measured by jsPDF in Inter, as before.
    expect(fitted(writing, '\u304B\u309A'.repeat(5), 50, 'regular', 9)).toBe('\u304B\u309A'.repeat(5));
    expect(fitted(writing, 'Valider', 50, 'regular', 9)).toBe('Valider');
    // In the value stream the line ends before its figures; under each page of the poster, before the name of the page.
    const japanese = `VIS-E003 ${'申請書の内容を確認する'.repeat(6)}`;
    const { draw } = drawer();
    const stream: StreamPdfContent = { ...STREAM, sections: [{ title: 'Chemin principal', lines: [{ text: japanese, figures: ['2 j', '20 min'] }] }] };
    const page = pdfPages(await textOf(await buildPdf({ dataUrl: PIXEL, width: 2000, height: 500 }, HEADER, fontSource(), draw, stream, wide)))[1];
    const figure = page?.texts.find((text) => text.text === '2 j');
    expect(rightOf(page?.images[0])).toBeLessThanOrEqual(figure?.x ?? -Infinity);
    const poster = pdfPages(await textOf(await buildWallPdf(wallPlan({ width: 1000, height: 600 }, 'a4', 2), () => Promise.resolve(PIXEL), { title: `VIS - ${'販売プロセス'.repeat(12)}`, classification: '分類：社外秘', t: french }, fontSource(), draw, wide)));
    for (const sheet of poster) {
      const name = sheet.texts.find((text) => text.face === PDF_FACES.bold);
      expect(rightOf(sheet.images.at(-1))).toBeLessThanOrEqual(name?.x ?? -Infinity);
    }
  });

  it('a long Japanese step name in the value stream stays before its two figures', async () => {
    const japanese = `VIS-E003 ${'申請書の内容を確認して承認する'.repeat(4)}`;
    const chinese = `VIS-E004 ${'审核申请内容并批准'.repeat(6)}`;
    const { drawn, draw } = drawer();
    const stream: StreamPdfContent = { ...STREAM, sections: [{ title: 'Chemin principal', lines: [{ text: japanese, figures: ['2 j', '20 min'] }, { text: chinese, figures: ['1 j', '5 min'], indent: true }] }] };
    const [, page] = pdfPages(await textOf(await buildPdf({ dataUrl: PIXEL, width: 2000, height: 500 }, HEADER, fontSource(), draw, stream, wide)));
    expect(drawn.map((line) => [line.slice(0, 9), line.endsWith('…')])).toEqual([['VIS-E003 ', true], ['VIS-E004 ', true]]);
    // Each image ends before the first of its figures, written in Inter on the right of the column.
    [['2 j', 0], ['1 j', 1]].forEach(([first, rank]) => {
      const figure = page?.texts.find((text) => text.text === first);
      expect(rightOf(page?.images[Number(rank)]), String(first)).toBeLessThanOrEqual(figure?.x ?? -Infinity);
    });
    expect(japanese.startsWith((drawn[0] ?? '').slice(0, -1))).toBe(true);
  });

  it('the title and the path of a map page stop before the date and the classification', async () => {
    const { drawn, draw } = drawer();
    const header = { ...HEADER, title: `VIS - ${'販売プロセスの各ステップ'.repeat(6)}`, subtitle: `${'销售流程'.repeat(12)} > ${'審査'.repeat(40)}` };
    const [page] = pdfPages(await textOf(await buildPdf({ dataUrl: PIXEL, width: 2000, height: 500 }, header, fontSource(), draw, null, wide)));
    const date = page?.texts.find((text) => text.text === HEADER.date);
    const classification = page?.texts.find((text) => text.text === HEADER.classification);
    expect(drawn.every((line) => line.endsWith('…'))).toBe(true);
    expect(rightOf(page?.images[0])).toBeLessThanOrEqual(date?.x ?? -Infinity);
    expect(rightOf(page?.images[1])).toBeLessThanOrEqual(classification?.x ?? -Infinity);
    // A French title too long for the room is cut before the date as well, measured in Inter; a short one is never abridged.
    const long = `VIS - ${'Clôture mensuelle des comptes '.repeat(12)}`;
    const [title, , dated] = pdfTexts(await textOf(await buildPdf({ dataUrl: PIXEL, width: 2000, height: 500 }, { ...HEADER, title: long }, fontSource(), draw, null, wide)));
    expect([title?.text.endsWith('…'), long.startsWith(title?.text.slice(0, -1) ?? '')]).toEqual([true, true]);
    const { jsPDF } = await import('jspdf');
    const ruler = new jsPDF({ unit: 'mm' });
    registerFonts(ruler, interFonts());
    ruler.setFont(PDF_FACES.bold, 'normal');
    ruler.setFontSize(16);
    expect((title?.x ?? 0) + ruler.getTextWidth(title?.text ?? '')).toBeLessThanOrEqual(dated?.x ?? -Infinity);
    expect(pdfTexts(await textOf(await buildPdf({ dataUrl: PIXEL, width: 2000, height: 500 }, HEADER, fontSource(), draw, null, wide)))[0]?.text).toBe(HEADER.title);
  });
});

/** The language a drawer or a measure was asked for, by the text of the line. */
type Asked = Record<string, string | undefined>;

/** What a canvas was told of a text: the language, the font and the rendering its pen had then. */
interface Told {
  readonly text: string;
  readonly lang: string;
  readonly font: string;
  readonly rendering: string;
}

/** A canvas that keeps what it is told; it gives its state back, as a browser does, when its size is set. */
function pen(): { readonly measured: Told[]; readonly filled: Told[]; readonly langs: string[] } {
  const state = { lang: 'inherit', font: '', rendering: 'auto' };
  const [measured, filled, langs]: [Told[], Told[], string[]] = [[], [], []];
  const told = (text: string): Told => ({ text, ...state });
  const context = {
    get lang() { return state.lang; },
    set lang(value: string) { langs.push(value); state.lang = value; },
    get font() { return state.font; },
    set font(value: string) { state.font = value; },
    get textRendering() { return state.rendering; },
    set textRendering(value: string) { state.rendering = value; },
    fillStyle: '',
    textBaseline: '',
    measureText: (text: string) => { measured.push(told(text)); return { width: 50 } as TextMetrics; },
    fillText: (text: string) => { filled.push(told(text)); },
  };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(PIXEL);
  vi.spyOn(HTMLCanvasElement.prototype, 'width', 'set').mockImplementation(() => { Object.assign(state, { lang: 'inherit', font: '', rendering: 'auto' }); });
  return { measured, filled, langs };
}

describe('the language of a line drawn (B8, decision 148)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('the canvas of a drawn line carries the language of its text, for its measure and for its writing, after its size is set', () => {
    const canvas = pen();
    drawLine('販売プロセス', 10, false, false, 'ja');
    drawLine('销售流程', 10, true, true, 'zh');
    expect(canvas.measured.map((line) => [line.text, line.lang])).toEqual([['販売プロセス', 'ja'], ['销售流程', 'zh']]);
    expect(canvas.filled.map((line) => [line.text, line.lang])).toEqual([['販売プロセス', 'ja'], ['销售流程', 'zh']]);
  });

  it('a line without a language is drawn as before: the pen is told none', () => {
    const canvas = pen();
    drawLine('販売プロセス', 10, false, false);
    drawLine('販売プロセス', 10, false, false, undefined);
    expect(canvas.langs.every((language) => language === 'inherit')).toBe(true);
    expect(canvas.filled.map((line) => line.lang)).toEqual(['inherit', 'inherit']);
  });

  it('a line is drawn in the font and the rendering the browser measures it in', () => {
    const canvas = pen();
    canvasMeasure()('販売', { size: 40, weight: 700 }, 'ja');
    drawLine('販売', 10, true, false, 'ja');
    canvasMeasure()('販売', { size: 40, weight: 400 }, 'ja');
    drawLine('販売', 10, false, false, 'ja');
    expect(canvas.filled[0]?.font).toBe(canvas.measured[0]?.font);
    expect(canvas.filled[1]?.font).toBe(canvas.measured[2]?.font);
    expect(canvas.filled.map((line) => line.rendering)).toEqual(['optimizeLegibility', 'optimizeLegibility']);
  });

  it('the picture of a line is as wide as its measure: both are given the same font, rendering and language', () => {
    // A canvas whose width depends on what it is told: the font, the rendering and the language.
    let stored = 0;
    const state = { lang: 'inherit', font: '', rendering: 'auto' };
    const context = {
      get lang() { return state.lang; }, set lang(value: string) { state.lang = value; },
      get font() { return state.font; }, set font(value: string) { state.font = value; },
      get textRendering() { return state.rendering; }, set textRendering(value: string) { state.rendering = value; },
      fillStyle: '', textBaseline: '', fillText: () => undefined,
      measureText: (text: string) => ({ width: text.length * (state.font.includes('Segoe UI Variable') ? 7 : 5) + (state.rendering === 'optimizeLegibility' ? 3 : 0) + (state.lang === 'ja' ? 11 : 0) }) as TextMetrics,
    };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(PIXEL);
    vi.spyOn(HTMLCanvasElement.prototype, 'width', 'set').mockImplementation((value: number) => { stored = value; Object.assign(state, { lang: 'inherit', font: '', rendering: 'auto' }); });
    vi.spyOn(HTMLCanvasElement.prototype, 'width', 'get').mockImplementation(() => stored);
    const measure = drawnWidth(canvasMeasure());
    for (const language of ['ja', 'zh', undefined]) {
      const drawn = drawLine('申請書の内容を確認して承認する', 9, false, false, language);
      expect(drawn?.width).toBeCloseTo(measure('申請書の内容を確認して承認する', 9, false, language), 9);
    }
  });

});

describe('the language of a line written (B8, decision 148)', () => {
  it('the drawn width is measured in the language of the text', () => {
    const asked: (string | undefined)[] = [];
    const measure = drawnWidth((_text, _font, language) => {
      asked.push(language);
      return 99.4;
    });
    measure('販売', 10, false, 'ja');
    measure('销售', 10, false, 'zh');
    measure('販売', 10, false);
    expect(asked).toEqual(['ja', 'zh', undefined]);
  });

  it('the writing gives its drawer and its measure the language of each line, none when it is empty, blank or not given', async () => {
    const { jsPDF } = await import('jspdf');
    const doc = new jsPDF({ unit: 'mm' });
    registerFonts(doc, interFonts());
    const [drawnIn, measuredIn]: [Asked, Asked] = [{}, {}];
    const draw: LineDrawer = (text, size, _bold, _grey, language) => {
      drawnIn[text] = language;
      return { dataUrl: PIXEL, width: wide(text, size), height: 5, baseline: 4 };
    };
    const writing = writingOf(doc, interOf(await fontTables()), draw, (text, size, _bold, language) => {
      measuredIn[text] = language;
      return wide(text, size);
    }, { fonts: fontSetOf(await fontTables()), names: {} });
    const line = { face: 'regular', size: 10, grey: false } as const;
    writing.write('販売プロセス', 10, 10, { ...line, language: 'ja' });
    writing.write('销售流程', 10, 20, { ...line, language: 'zh' });
    writing.write('受注管理', 10, 30, { ...line, language: '' });
    writing.write('注文管理', 10, 40, { ...line, language: '   ' });
    writing.write('発注管理', 10, 50, line);
    writing.measure('販売プロセス', 'regular', 10, 'ja');
    writing.measure('受注管理', 'regular', 10, ' ');
    writing.measure('注文管理', 'regular', 10);
    expect(drawnIn).toEqual({ 販売プロセス: 'ja', 销售流程: 'zh', 受注管理: undefined, 注文管理: undefined, 発注管理: undefined });
    expect(measuredIn).toEqual({ 販売プロセス: 'ja', 受注管理: undefined, 注文管理: undefined });
  });

  it('a Japanese map exported under a French interface draws its step names in ja and the interface texts in fr', async () => {
    const drawnIn: Asked = {};
    const draw: LineDrawer = (text, size, _bold, _grey, language) => {
      drawnIn[text] = language;
      return { dataUrl: PIXEL, width: wide(text, size), height: 5, baseline: 4 };
    };
    const header: PdfHeader = {
      title: 'VIS - 販売プロセス \u22EF', subtitle: '販売 > 受注 \u22EF', date: '28 octobre 2026', classification: 'Classification : \u22EF', footer: 'Généré \u22EF',
      languages: { title: 'ja', subtitle: 'ja', texts: 'fr' },
    };
    const stream: StreamPdfContent = {
      title: 'Flux · 販売プロセス \u22EF', titleLanguage: 'ja', subtitle: 'Base \u22EF', language: 'fr',
      sections: [{ title: 'Chemin \u22EF', lines: [{ text: 'VIS-E001 受注確認 \u22EF', figures: ['2 j \u22EF'], language: 'ja' }, { text: 'Délai \u22EF' }] }],
    };
    await buildPdf({ dataUrl: PIXEL, width: 2000, height: 500 }, header, fontSource(), draw, stream, wide);
    expect(drawnIn).toEqual({
      'VIS - 販売プロセス \u22EF': 'ja', '販売 > 受注 \u22EF': 'ja', 'Classification : \u22EF': 'fr', 'Généré \u22EF': 'fr',
      'Flux · 販売プロセス \u22EF': 'ja', 'Base \u22EF': 'fr', 'Chemin \u22EF': 'fr', 'VIS-E001 受注確認 \u22EF': 'ja', '2 j \u22EF': 'fr', 'Délai \u22EF': 'fr',
    });
  });
});
