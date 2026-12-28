// wallPdf.test.ts
// The PDF of the poster read back (Makigami M9): a sheet of the paper chosen for each page, landscape; each image asked in the order of the pages and placed in its area; the marks drawn; under each page the title with the classification and the name with its rank, in Inter, the name measured as it is written or drawn (ADR 148); the creator; the window of the image SVG.

import { i18next, loadLanguage, PRODUCT_NAME } from '../../../shared/i18n/i18n.ts';
import { french } from '../../../test/translations.ts';
import { graphemesOf } from '../../../shared/text/lineBreak.ts';
import { fontSource, interFonts, pdfInfo, pdfLines, pdfPages, pdfTexts, POINT } from '../../../test/pdf.ts';
import { fontTables, type LineDrawer } from './pdf.ts';
import { buildWallPdf, windowSvg, type WallTexts } from './wallPdf.ts';
import { PAPERS, printedArea, WALL_MARGIN, WALL_OVERLAP, wallPlan, type WallPage } from './wallPrint.ts';

// The language files as they read once the fragments of the task 3.5 are merged: locale.pdf_fonts given to French, English and Japanese.
vi.mock('virtual:language-data', async (original) => (await import('../../../test/pdf.ts')).withPdfFonts(await original()));

// The tables of the fonts counted at each reading; the rest of the module unchanged.
vi.mock('./pdf.ts', async (original) => {
  const actual = await original<typeof import('./pdf.ts')>();
  const tables = vi.fn(actual.fontTables);
  return { ...actual, fontTables: tables };
});

/** A white pixel. */
const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const TEXTS: WallTexts = { title: 'VIS - Clôture mensuelle', classification: 'Classification : Confidentiel', t: french };

/** The file of a plan as jsPDF wrote it, one character a byte, and the pages the painter was asked for. */
async function pdfOf(plan = wallPlan({ width: 1000, height: 600 }, 'a4', 2), texts = TEXTS): Promise<{ pdf: string; painted: string[] }> {
  const painted: string[] = [];
  const blob = await buildWallPdf(plan, (page: WallPage) => {
    painted.push(page.name);
    return Promise.resolve(PIXEL);
  }, texts, fontSource());
  expect(blob.type).toBe('application/pdf');
  return { pdf: new TextDecoder('latin1').decode(await blob.arrayBuffer()), painted };
}

/** The width of a text in Inter regular 8, as jsPDF measures it, in millimetres. */
async function regularWidth(text: string): Promise<number> {
  const { jsPDF } = await import('jspdf');
  const ruler = new jsPDF({ unit: 'mm' });
  ruler.addFileToVFS('regular.ttf', interFonts().regular);
  ruler.addFont('regular.ttf', 'regular', 'normal');
  ruler.setFont('regular', 'normal');
  ruler.setFontSize(8);
  return ruler.getTextWidth(text);
}

/** The size of each sheet, in whole millimetres, read from its box. */
const sheetsOf = (pdf: string): number[][] =>
  [...pdf.matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)].map((match) => [Math.round(Number(match[1]) / POINT), Math.round(Number(match[2]) / POINT)]);

describe('the PDF of the poster (Makigami M9)', () => {
  it('has a sheet landscape of the paper chosen for each page, each image asked in the order of the pages', async () => {
    const { pdf, painted } = await pdfOf();
    expect(painted).toEqual(['A1', 'A2', 'B1', 'B2']);
    expect(pdf.match(/\/Type \/Page\b/g)).toHaveLength(4);
    expect(sheetsOf(pdf)).toEqual(Array(4).fill([PAPERS.a4.width, PAPERS.a4.height]));
    const a3 = await pdfOf(wallPlan({ width: 3000, height: 600 }, 'a3', 3));
    expect(a3.painted).toEqual(['A1', 'A2', 'A3']);
    expect(sheetsOf(a3.pdf)).toEqual(Array(3).fill([PAPERS.a3.width, PAPERS.a3.height]));
    expect(pdfInfo(a3.pdf, 'Creator')).toBe(PRODUCT_NAME);
    expect(pdfInfo(a3.pdf, 'Title')).toBe('VIS - Clôture mensuelle');
  });

  it('places each image in its area and draws its marks', async () => {
    const plan = wallPlan({ width: 1000, height: 600 }, 'a4', 2);
    const { pdf } = await pdfOf(plan);
    const images = [...pdf.matchAll(/([\d.]+) 0 0 ([\d.]+) ([\d.]+) ([\d.]+) cm\n\/I\d+ Do/g)].map((match) => match.slice(1, 5).map(Number));
    expect(images).toHaveLength(4);
    plan.pages.forEach((page, index) => {
      const [width = 0, height = 0, x = 0] = images[index] ?? [];
      expect(width / POINT).toBeCloseTo(page.area.width, 1);
      expect(height / POINT).toBeCloseTo(page.area.height, 1);
      expect(x / POINT).toBeCloseTo(WALL_MARGIN, 1);
    });
    const lines = pdf.match(/[\d.]+ [\d.]+ m\n[\d.]+ [\d.]+ l\nS/g) ?? [];
    expect(lines).toHaveLength(plan.pages.reduce((sum, page) => sum + page.marks.length, 0));
  });

  it('writes under each page the title with the classification and the name of the page with its rank, in Inter', async () => {
    const { pdf } = await pdfOf();
    const texts = pdfTexts(pdf, PAPERS.a4.height);
    expect(texts.filter((text) => text.face === 'Inter-Bold').map((text) => text.text)).toEqual(['A1 (1/4)', 'A2 (2/4)', 'B1 (3/4)', 'B2 (4/4)']);
    const lines = texts.filter((text) => text.face === 'Inter-Regular');
    expect(lines.map((text) => text.text)).toEqual(Array(4).fill('VIS - Clôture mensuelle · Classification : Confidentiel'));
    const room = printedArea('a4');
    for (const text of texts) expect(text.y).toBeCloseTo(WALL_MARGIN + room.height + 4.5, 1);
    expect(lines[0]?.x).toBeCloseTo(WALL_MARGIN + 2, 1);
  });

  it('cuts a long title so that it never reaches the name of the page, left of the strip of the right neighbour', async () => {
    const { pdf } = await pdfOf(wallPlan({ width: 1000, height: 600 }, 'a4', 2), { title: `VIS - ${'Une carte au nom très long '.repeat(12)}`, classification: 'Classification : Interne', t: french });
    const [title] = pdfTexts(pdf, PAPERS.a4.height).filter((text) => text.face === 'Inter-Regular');
    expect(title?.text.endsWith('…')).toBe(true);
    expect(title?.text.length).toBeLessThan(250);
    const name = pdfTexts(pdf, PAPERS.a4.height).find((text) => text.face === 'Inter-Bold');
    expect(name?.x).toBeLessThan(WALL_MARGIN + printedArea('a4').width - WALL_OVERLAP);
  });

  it('the name of a page of the poster is measured as it is drawn: the line of the title, drawn or written, stops before it', async () => {
    // A line drawn: a grapheme 0.36 of its size in points, in millimetres; the name of each page drawn too, by a character Inter lacks.
    const wide = (text: string, size: number) => graphemesOf(text).length * size * 0.36;
    const drawn: string[] = [];
    const draw = (text: string, size: number) => {
      drawn.push(text);
      return { dataUrl: PIXEL, width: wide(text, size), height: 5, baseline: 4 };
    };
    const plan = wallPlan({ width: 1000, height: 600 }, 'a4', 2);
    const named = { ...plan, pages: plan.pages.map((page) => ({ ...page, name: `${page.name} ${'第一面'.repeat(8)}` })) };
    for (const texts of [{ title: `VIS - ${'販売プロセスの確認'.repeat(10)}`, classification: '分類：社外秘', t: french }, { title: `VIS - ${'Une carte au nom très long '.repeat(12)}`, classification: 'Classification : Interne', t: french }]) {
      const blob = await buildWallPdf(named, () => Promise.resolve(PIXEL), texts, fontSource(), draw, wide);
      for (const page of pdfPages(new TextDecoder('latin1').decode(await blob.arrayBuffer()))) {
        // The page painted, then the name of the page right aligned, then the line of the title when it is drawn.
        const [, name, line] = page.images;
        const written = page.texts.find((text) => text.face === 'Inter-Regular');
        expect(name?.x).toBeCloseTo(WALL_MARGIN + printedArea('a4').width - WALL_OVERLAP - 2 - (name?.width ?? 0), 3);
        const end = line === undefined ? (written?.x ?? 0) + await regularWidth(written?.text ?? '') : line.x + line.width;
        expect(end).toBeLessThanOrEqual((name?.x ?? 0) - 6 + 0.001);
      }
    }
    expect(drawn.filter((text) => text.startsWith('VIS - ')).every((text) => text.endsWith('…'))).toBe(true);
  });
});

describe('the tables of the fonts of a poster (reprise r1)', () => {
  it('are read once a poster', async () => {
    vi.mocked(fontTables).mockClear();
    await pdfOf();
    expect(vi.mocked(fontTables)).toHaveBeenCalledTimes(1);
  });
});

describe('the footer of a poster written in runs of fonts (ADR 154, point 5)', () => {
  it('the footer of a poster of a Japanese map is text, cut before the page name by the width of its runs', async () => {
    await loadLanguage('ja');
    const drawn: string[] = [];
    const draw: LineDrawer = (text, size) => {
      drawn.push(text);
      return { dataUrl: PIXEL, width: graphemesOf(text).length * size * 0.36, height: 5, baseline: 4 };
    };
    const title = `VIS - ${'業務プロセス：受注・出荷'.repeat(10)}`;
    const texts: WallTexts = { title, classification: '機密区分：社内限り', titleLanguage: 'ja', language: 'ja', t: i18next.getFixedT('ja') };
    const pdf = new TextDecoder('latin1').decode(await (await buildWallPdf(wallPlan({ width: 1000, height: 600 }, 'a4', 2), () => Promise.resolve(PIXEL), texts, fontSource(), draw)).arrayBuffer());
    expect(drawn).toEqual([]);
    for (const [index, lines] of pdfLines(pdf).entries()) {
      const [name, footer] = lines;
      expect([name?.text, name?.runs.map((run) => run.face)]).toEqual([`${['A1', 'A2', 'B1', 'B2'][index] ?? ''} (${String(index + 1)}/4)`, ['Inter-Bold']]);
      // Its two runs, Inter then the reduced font, the ellipsis in the second; its end before the name of the page by 6 mm, read by the /W of its fonts.
      expect(footer?.runs.map((run) => run.face)).toEqual(['Inter-Regular', 'NotoSansJP-Regular']);
      expect([footer?.text.endsWith('…'), title.startsWith(footer?.text.slice(0, -1) ?? '-')]).toEqual([true, true]);
      expect((footer?.x ?? 0) + (footer?.width ?? Infinity)).toBeLessThanOrEqual((name?.x ?? 0) - 6 + 0.01);
      expect((footer?.x ?? 0) + (footer?.width ?? 0) + 8 * 25.4 / 72).toBeGreaterThan((name?.x ?? 0) - 6);
    }
  });
});

describe('the window of the image SVG', () => {
  const svg = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="500" viewBox="0 0 1200 500" font-family="\'Inter Variable\', Inter">',
    '<title>VIS</title>', '<rect width="1200" height="500" fill="#fff"/>', '<g transform="translate(24 24)"><rect x="1" y="2" width="3" height="4"/></g>', '</svg>', '',
  ].join('\n');

  it('gives the root the size in pixels and the view of the window, stretched to it; the rest unchanged', () => {
    const seen = windowSvg(svg, { x: 590.123, y: 0, width: 610, height: 250.5 }, { width: 2400, height: 986 });
    expect(seen.split('\n')[1]).toBe('<svg xmlns="http://www.w3.org/2000/svg" width="2400" height="986" viewBox="590.12 0 610 250.5" preserveAspectRatio="none" font-family="\'Inter Variable\', Inter">');
    expect(seen.split('\n').filter((_, index) => index !== 1)).toEqual(svg.split('\n').filter((_, index) => index !== 1));
  });
});

describe('the language of the lines drawn under a page of the poster (B8)', () => {
  it('the line of the title takes the language of the name of the map, the name of the page that of the interface', async () => {
    const drawnIn: Record<string, string | undefined> = {};
    const draw: LineDrawer = (text, size, _bold, _grey, language) => {
      drawnIn[text] = language;
      return { dataUrl: PIXEL, width: graphemesOf(text).length * size * 0.36, height: 5, baseline: 4 };
    };
    const plan = wallPlan({ width: 1000, height: 600 }, 'a4', 2);
    const named = { ...plan, pages: plan.pages.map((page) => ({ ...page, name: `${page.name} \u22EF` })) };
    const texts: WallTexts = { title: 'VIS - 販売プロセス \u22EF', classification: 'Classification : Interne', titleLanguage: 'ja', language: 'fr', t: french };
    await buildWallPdf(named, () => Promise.resolve(PIXEL), texts, fontSource(), draw);
    const names = named.pages.map((page) => [`${page.name} (${String(page.number)}/${String(named.pages.length)})`, 'fr']);
    expect(drawnIn).toEqual(Object.fromEntries([['VIS - 販売プロセス \u22EF · Classification : Interne', 'ja'], ...names]));
  });

  it('without a language given, the lines are drawn as before: none is told', async () => {
    const drawnIn: (string | undefined)[] = [];
    const draw: LineDrawer = (text, size, _bold, _grey, language) => {
      drawnIn.push(language);
      return { dataUrl: PIXEL, width: graphemesOf(text).length * size * 0.36, height: 5, baseline: 4 };
    };
    await buildWallPdf(wallPlan({ width: 1000, height: 600 }, 'a4', 2), () => Promise.resolve(PIXEL), { title: 'VIS - 販売', classification: '分類', t: french }, fontSource(), draw);
    expect(drawnIn.length).toBeGreaterThan(0);
    expect(drawnIn.every((language) => language === undefined)).toBe(true);
  });
});

describe('the line of the title under a page of the poster, by the language of the texts (task 2.22, reprise c)', () => {
  it('joins the title and the classification by the Japanese middle dot without a space in Japanese, the line written as text', async () => {
    await loadLanguage('ja');
    const drawn: string[] = [];
    const draw: LineDrawer = (text, size) => {
      drawn.push(text);
      return { dataUrl: PIXEL, width: graphemesOf(text).length * size * 0.36, height: 5, baseline: 4 };
    };
    const texts: WallTexts = { title: 'VIS - 販売プロセス', classification: '機密区分：社内限り', titleLanguage: 'ja', language: 'ja', t: i18next.getFixedT('ja') };
    const blob = await buildWallPdf(wallPlan({ width: 1000, height: 600 }, 'a4', 2), () => Promise.resolve(PIXEL), texts, fontSource(), draw);
    expect(drawn).toEqual([]);
    // Each page: the name of the page, then the line of the title, read back in its runs.
    const footers = pdfLines(new TextDecoder('latin1').decode(await blob.arrayBuffer())).map(([, footer]) => footer?.text);
    expect(footers).toEqual(Array(4).fill('VIS - 販売プロセス・機密区分：社内限り'));
  });
});

