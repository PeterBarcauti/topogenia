// pdfRunsWrite.test.ts
// The PDF of a map written in runs of fonts, read back (ADR 154, points 3 to 5): a Japanese map in text, a Japanese name in a French PDF, a line of two runs right aligned, a figure of the value stream, a line cut by the width of its runs, a Chinese line left an image, the recomposition the scan shares with the writing, a PDF without the reduced font kept byte for byte, a face not read drawing its line, a face that cannot be read failing the PDF.

import { createHash } from 'node:crypto';
import { jsPDF } from 'jspdf';
import fontCoverage from 'virtual:font-coverage';
import pdfFontFaces from 'virtual:pdf-fonts';
import { i18next, loadLanguage, PRODUCT_NAME } from '../../../shared/i18n/i18n.ts';
import { fontSource, pdfLines, pdfPages, POINT, type PdfLine } from '../../../test/pdf.ts';
import { buildPdf, fontSetOf, fontTables, interOf, PDF_FACES, registerFonts, registerReducedFaces, writingOf, type LineDrawer, type PdfHeader, type StreamPdfContent } from './pdf.ts';
import { runsOf } from './pdfRuns.ts';

// The language files as they read once the fragments of the task are merged: locale.pdf_fonts given to French, English and Japanese.
vi.mock('virtual:language-data', async (original) => (await import('../../../test/pdf.ts')).withPdfFonts(await original()));

/** A white pixel, the image of the map. */
const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const IMAGE = { dataUrl: PIXEL, width: 2000, height: 500 };

/** The width in millimetres of a line drawn in these tests, and a drawer that keeps the lines it is given with their language. */
const wide = (text: string, size: number): number => Array.from(text).length * size * 0.36;
function drawer(): { readonly drawn: string[]; readonly languages: (string | undefined)[]; readonly draw: LineDrawer } {
  const [drawn, languages]: [string[], (string | undefined)[]] = [[], []];
  return { drawn, languages, draw: (text, size, _bold, _grey, language) => { drawn.push(text); languages.push(language); return { dataUrl: PIXEL, width: wide(text, size), height: 5, baseline: 4 }; } };
}

/** The name in the document of a face of the reduced font, as the module of the faces gives it. */
const [REDUCED, FACES] = Object.entries(pdfFontFaces).flatMap(([font, faces]) => (faces === undefined ? [] : [[font, faces] as const]))[0] ?? ['', undefined];
const NAMES = { regular: FACES?.regular.name ?? '', bold: FACES?.bold.name ?? '' };

/** The text of a file, one character a byte. */
const textOf = async (blob: Blob): Promise<string> => new TextDecoder('latin1').decode(await blob.arrayBuffer());

/** The runs of a line read back, as their face and their text. */
const runsIn = (line: PdfLine | undefined): string[][] => (line?.runs ?? []).map((run) => [run.face, run.text]);

/** The line of a page whose text is the one given. */
const lineOf = (lines: readonly PdfLine[] | undefined, text: string): PdfLine | undefined => lines?.find((line) => line.text === text);

describe('a map written in runs of fonts (ADR 154, point 3)', () => {
  it('a Japanese map PDF writes its title, path, date, classification and footer as text, read back', async () => {
    await loadLanguage('ja');
    const header: PdfHeader = {
      title: 'VIS - 業務プロセス：受注・出荷', subtitle: '業務プロセス > 受注・出荷', date: '2026年12月18日 10:00', classification: '機密区分：社内限り',
      footer: i18next.getFixedT('ja')('export.footer', { name: PRODUCT_NAME }), languages: { title: 'ja', subtitle: 'ja', texts: 'ja' },
    };
    const { drawn, draw } = drawer();
    const source = fontSource();
    const pdf = await textOf(await buildPdf(IMAGE, header, source, draw, null, wide));
    const [lines] = pdfLines(pdf);
    expect(lines?.map((line) => line.text)).toEqual([header.title, header.subtitle, header.date, header.classification, header.footer]);
    expect(drawn).toEqual([]);
    // Its only image is the map; the two faces of the reduced font read, each once, and written beside Inter.
    expect(pdfPages(pdf)[0]?.images).toHaveLength(1);
    expect([...source.reads].sort()).toEqual([`${REDUCED}/bold`, `${REDUCED}/regular`]);
    expect(pdf.match(/\/FontFile2 \d+ 0 R/g)).toHaveLength(4);
    expect(runsIn(lines?.[0])).toEqual([[PDF_FACES.bold, 'VIS'], [NAMES.bold, ' - 業務プロセス：受注・出荷']]);
  });

  it('a French PDF carries a Japanese name as text in two runs', async () => {
    const header: PdfHeader = {
      title: '東京本社', subtitle: 'Visites > Clôture 東京', date: '18 décembre 2026 à 10:00', classification: 'Classification : Interne', footer: `Généré par ${PRODUCT_NAME}`,
      languages: { title: 'ja', subtitle: 'fr', texts: 'fr' },
    };
    const stream: StreamPdfContent = { title: 'Flux de valeur · VIS', subtitle: 'Base : 7 h/jour', language: 'fr', sections: [{ title: 'Bilan', lines: [{ text: 'ERP登録', figures: ['2 j'] }] }] };
    const { drawn, draw } = drawer();
    const pages = pdfLines(await textOf(await buildPdf(IMAGE, header, fontSource(), draw, stream, wide)));
    expect(drawn).toEqual([]);
    expect(runsIn(lineOf(pages[0], '東京本社'))).toEqual([[NAMES.bold, '東京本社']]);
    expect(runsIn(lineOf(pages[0], 'Visites > Clôture 東京'))).toEqual([[PDF_FACES.regular, 'Visites > Clôture'], [NAMES.regular, ' 東京']]);
    expect(runsIn(lineOf(pages[1], 'ERP登録'))).toEqual([[PDF_FACES.regular, 'ERP'], [NAMES.regular, '登録']]);
    // The texts of the interface around them stay in Inter, one run each.
    expect(runsIn(lineOf(pages[0], header.date))).toEqual([[PDF_FACES.regular, header.date]]);
  });

  it('a right-aligned line of two runs ends on the right margin', async () => {
    const header: PdfHeader = { title: 'VIS - Visites', subtitle: 'Visites', date: '2026年12月18日', classification: 'Classification : 社外秘', footer: 'F', languages: { texts: 'fr' } };
    const [lines] = pdfLines(await textOf(await buildPdf(IMAGE, header, fontSource(), drawer().draw, null, wide)));
    const classification = lineOf(lines, header.classification);
    expect(runsIn(classification)).toEqual([[PDF_FACES.bold, 'Classification'], [NAMES.bold, ' : 社外秘']]);
    expect((classification?.x ?? 0) + (classification?.width ?? 0)).toBeCloseTo(420 - 12, 2);
    // A line of one run in the reduced font is right aligned by the call of today.
    const date = lineOf(lines, header.date);
    expect([runsIn(date), (date?.x ?? 0) + (date?.width ?? 0)]).toEqual([[[NAMES.regular, header.date]], expect.closeTo(420 - 12, 2)]);
  });

  it('a value stream figure ≥ 3 日 is written as text, in the runs pdfRuns gives', async () => {
    const stream: StreamPdfContent = { title: '価値の流れ', subtitle: '基準：1日7時間', language: 'ja', titleLanguage: 'ja', sections: [{ title: '合計', lines: [{ text: '待ち時間', figures: ['≥ 3 日'] }] }] };
    const header: PdfHeader = { title: 'VIS', subtitle: 'V', date: 'D', classification: 'C', footer: 'F' };
    const { drawn, draw } = drawer();
    const [, lines] = pdfLines(await textOf(await buildPdf(IMAGE, header, fontSource(), draw, stream, wide)));
    const expected = (runsOf('≥ 3 日', 'ja', fontSetOf(fontCoverage)) ?? []).map((run) => [run.font === null ? PDF_FACES.regular : NAMES.regular, run.text]);
    expect(expected).toEqual([[PDF_FACES.regular, '≥'], [NAMES.regular, ' 3 日']]);
    expect(runsIn(lineOf(lines, '≥ 3 日'))).toEqual(expected);
    expect(drawn).toEqual([]);
  });

  it('fitted cuts a line of two runs by the width of its runs', async () => {
    const title = `VIS - Clôture ${'東京本社'.repeat(40)}`;
    const header: PdfHeader = { title, subtitle: 'V', date: '18 décembre 2026 à 10:00', classification: 'C', footer: 'F', languages: { title: 'fr', texts: 'fr' } };
    const { drawn, draw } = drawer();
    const [lines] = pdfLines(await textOf(await buildPdf(IMAGE, header, fontSource(), draw, null, wide)));
    const cut = lines?.[0];
    expect(drawn).toEqual([]);
    expect([cut?.text.endsWith('…'), title.startsWith(cut?.text.slice(0, -1) ?? '-')]).toEqual([true, true]);
    // The ellipsis stays in the run under way; the line, measured by the /W of its two fonts, ends before the date, by its room of 6 mm.
    expect(runsIn(cut).map(([face]) => face)).toEqual([PDF_FACES.bold, NAMES.bold]);
    expect(cut?.runs.at(-1)?.text.endsWith('…')).toBe(true);
    const date = lineOf(lines, header.date);
    expect((cut?.x ?? 0) + (cut?.width ?? Infinity)).toBeLessThanOrEqual((date?.x ?? 0) - 6 + 0.01);
    // One grapheme more would pass it: the cut is the longest that holds.
    expect((cut?.x ?? 0) + (cut?.width ?? 0) + (cut?.runs.at(-1)?.size ?? 0) / 72 * 25.4).toBeGreaterThan((date?.x ?? 0) - 6);
  });
});

describe('what stays drawn, and the scan that shares the writing (ADR 154, points 2 and 4)', () => {
  it('a Chinese line in a Japanese PDF stays an image', async () => {
    // Every character of 業務流程 is in the reduced font: its language alone keeps it drawn.
    const header: PdfHeader = { title: '業務プロセス', subtitle: '業務流程', date: '2026年12月18日', classification: '销售流程', footer: 'F', languages: { title: 'ja', subtitle: 'zh', texts: 'ja' } };
    const { drawn, languages, draw } = drawer();
    const [lines] = pdfLines(await textOf(await buildPdf(IMAGE, header, fontSource(), draw, null, wide)));
    expect(drawn).toEqual(['業務流程', '销售流程']);
    expect(languages).toEqual(['zh', 'ja']);
    expect(lines?.map((line) => line.text)).toEqual(['業務プロセス', '2026年12月18日', 'F']);
  });

  it('a decomposed kana is written composed in the reduced font and a soft hyphen is not written, the scan asking the face the writing uses', async () => {
    const header: PdfHeader = { title: '\u304B\u3099\u304D\u3099', subtitle: '受注\u00AD出荷', date: 'D', classification: 'C', footer: 'F', languages: { title: 'ja', subtitle: 'ja', texts: 'fr' } };
    const { drawn, draw } = drawer();
    const source = fontSource();
    const [lines] = pdfLines(await textOf(await buildPdf(IMAGE, header, source, draw, null, wide)));
    expect(drawn).toEqual([]);
    expect([runsIn(lines?.[0]), runsIn(lines?.[1])]).toEqual([[[NAMES.bold, '\u304C\u304E']], [[NAMES.regular, '受注出荷']]]);
    expect([...source.reads].sort()).toEqual([`${REDUCED}/bold`, `${REDUCED}/regular`]);
  });
});

describe('the amended rule written, the scan and the writing alike (ADR 154, amendment of 20/12/2026; reprise r1)', () => {
  it('a code glued to its letters and a unit of signs alone are written in the runs pdfRuns gives, each line as wide as it is measured', async () => {
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a3' });
    const source = fontSource();
    registerFonts(doc, source);
    const texts = ['VIS-E001 受注確認', '9:00～17:00', 'ステップ（A1）の承認', '−￥45,000'];
    const registered = await registerReducedFaces(doc, source, texts.map((text) => ({ text, face: 'regular', language: 'ja' })), fontCoverage);
    const writing = writingOf(doc, interOf(await fontTables()), drawer().draw, wide, registered);
    const measured = texts.map((text, index) => {
      writing.write(text, 20, 20 + 10 * index, { face: 'regular', size: 12, grey: false, language: 'ja' });
      return writing.measure(text, 'regular', 12, 'ja');
    });
    const [lines] = pdfLines(new TextDecoder('latin1').decode(doc.output('arraybuffer')));
    expect(lines?.map((line) => runsIn(line))).toEqual([
      [[PDF_FACES.regular, 'VIS-E001'], [NAMES.regular, ' 受注確認']], [[NAMES.regular, '9:00～17:00']],
      [[NAMES.regular, 'ステップ（'], [PDF_FACES.regular, 'A1'], [NAMES.regular, '）の承認']], [[NAMES.regular, '−￥45,000']],
    ]);
    // Read by the /W of its fonts, each line within a thousandth of its size a glyph of the width measured.
    for (const [index, line] of (lines ?? []).entries()) expect(Math.abs(line.width - (measured[index] ?? 0))).toBeLessThanOrEqual(Array.from(line.text).length * 12 / 1000 / POINT);
  });

  it('a number glued behind a word is written with the letter after it, a code keeps its number (reprise r2), each line as wide as it is measured', async () => {
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a3' });
    const source = fontSource();
    registerFonts(doc, source);
    const texts = ['ERP2026年', 'ERP3件', 'A4サイズ', 'VIS-E001受注確認'];
    const registered = await registerReducedFaces(doc, source, texts.map((text) => ({ text, face: 'regular', language: 'ja' })), fontCoverage);
    const writing = writingOf(doc, interOf(await fontTables()), drawer().draw, wide, registered);
    const measured = texts.map((text, index) => {
      writing.write(text, 20, 20 + 10 * index, { face: 'regular', size: 12, grey: false, language: 'ja' });
      return writing.measure(text, 'regular', 12, 'ja');
    });
    const [lines] = pdfLines(new TextDecoder('latin1').decode(doc.output('arraybuffer')));
    expect(lines?.map((line) => runsIn(line))).toEqual([
      [[PDF_FACES.regular, 'ERP'], [NAMES.regular, '2026年']], [[PDF_FACES.regular, 'ERP'], [NAMES.regular, '3件']],
      [[PDF_FACES.regular, 'A4'], [NAMES.regular, 'サイズ']], [[PDF_FACES.regular, 'VIS-E001'], [NAMES.regular, '受注確認']],
    ]);
    for (const [index, line] of (lines ?? []).entries()) expect(Math.abs(line.width - (measured[index] ?? 0))).toBeLessThanOrEqual(Array.from(line.text).length * 12 / 1000 / POINT);
  });

  it('no line of a map and of its value stream is drawn for want of a face, and no face is read for nothing: the title of a value stream without a language of its own is drawn, untold, at the scan as at the writing', async () => {
    const header: PdfHeader = { title: 'VIS - Visites', subtitle: '業務プロセス > 受注', date: '2026年12月18日', classification: 'Classification', footer: 'F', languages: { subtitle: 'ja', texts: 'ja' } };
    // A Japanese value stream whose title has no language of its own: the one text in bold the reduced font could write.
    const stream: StreamPdfContent = {
      title: '価値の流れ・VIS - 受注', subtitle: '基準：1日7時間', language: 'ja',
      sections: [{ title: 'Summary', lines: [{ text: '待ち時間', figures: ['≥ 3 日'] }, { text: 'VIS-E001 受注確認', figures: ['9:00～17:00'] }] }],
    };
    const { drawn, languages, draw } = drawer();
    const source = fontSource();
    const pages = pdfLines(await textOf(await buildPdf(IMAGE, header, source, draw, stream, wide)));
    expect([drawn, languages]).toEqual([[stream.title], [undefined]]);
    // A line drawn has no runs in the language it is drawn in: none is drawn because the scan missed its face.
    expect(drawn.map((text, index) => runsOf(text, languages[index], fontSetOf(fontCoverage)))).toEqual([null]);
    const reduced = new Set(pages.flat().flatMap((line) => line.runs.map((run) => run.face)).filter((face) => face === NAMES.regular || face === NAMES.bold));
    expect([...source.reads].sort()).toEqual([...reduced].map((face) => `${REDUCED}/${face === NAMES.bold ? 'bold' : 'regular'}`).sort());
  });

  it('a language given with blanks round it is read at the scan as at the writing: its text is written, never drawn for want of its face', async () => {
    const header: PdfHeader = { title: '業務プロセス', subtitle: 'V', date: 'D', classification: 'C', footer: 'F', languages: { title: ' ja ', texts: 'fr' } };
    const { drawn, draw } = drawer();
    const source = fontSource();
    const [lines] = pdfLines(await textOf(await buildPdf(IMAGE, header, source, draw, null, wide)));
    expect([drawn, runsIn(lines?.[0]), source.reads]).toEqual([[], [[NAMES.bold, '業務プロセス']], [`${REDUCED}/bold`]]);
  });
});

/** The fingerprint of a file, its creation date and its identifier set aside, as the references of the lot 2 take it. */
const fingerprint = (pdf: string): string =>
  createHash('sha256').update(Buffer.from(pdf.replace(/\/CreationDate \(D:[^)]*\)/g, '/CreationDate ()').replace(/\/ID \[[^\]]*\]/g, '/ID []'), 'latin1')).digest('hex');

describe('the weight, a face missing, a face that cannot be read (ADR 154, point 4)', () => {
  it('a PDF without a character that a reduced face carries and Inter does not never reads a reduced face and keeps its bytes', async () => {
    const header: PdfHeader = {
      title: 'CONGES - Clôture à 45 ¥ · Ελληνικά', subtitle: 'Congés > Clôture « été »', date: '18 décembre 2026 à 10:00', classification: 'Classification : Interne',
      footer: `Généré par ${PRODUCT_NAME}`, languages: { title: 'fr', subtitle: 'fr', texts: 'fr' },
    };
    const stream: StreamPdfContent = {
      title: 'Flux de valeur · CONGES', subtitle: 'Base : 7 h/jour', language: 'fr', titleLanguage: 'fr',
      sections: [{ title: 'Bilan', lines: [{ text: 'Charge', figures: ['≥ 3 h/mois'] }, { text: 'Gain à 45 ¥ l’heure', figures: ['−2 h'] }] }],
    };
    const source = fontSource();
    const pdf = await textOf(await buildPdf(IMAGE, header, source, () => ({ dataUrl: PIXEL, width: 10, height: 5, baseline: 4 }), stream, () => 10));
    expect(source.reads).toEqual([]);
    expect(pdf.match(/\/FontFile2 \d+ 0 R/g)).toHaveLength(2);
    // Read on main before the code of the task 3.5 (commit 47161f6), with the faces of Inter alone.
    expect(fingerprint(pdf)).toBe('b42b320c790d7c1129c29519f5b95fa90281f13a27e543a8c80ea6f8412ac24c');
  });

  it('a line whose face was not read is drawn, never blank', async () => {
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a3' });
    const source = fontSource();
    registerFonts(doc, source);
    // The texts scanned ask the regular face alone.
    const registered = await registerReducedFaces(doc, source, [{ text: '受注', face: 'regular', language: 'ja' }], fontCoverage);
    expect(source.reads).toEqual([`${REDUCED}/regular`]);
    const { drawn, draw } = drawer();
    const writing = writingOf(doc, interOf(await fontTables()), draw, wide, registered);
    writing.write('業務プロセス', 20, 20, { face: 'bold', size: 12, grey: false, language: 'ja' });
    writing.write('業務プロセス', 20, 40, { face: 'regular', size: 12, grey: false, language: 'ja' });
    expect([writing.measure('業務プロセス', 'bold', 12, 'ja'), drawn]).toEqual([wide('業務プロセス', 12), ['業務プロセス']]);
    const pdf = new TextDecoder('latin1').decode(doc.output('arraybuffer'));
    expect(pdfLines(pdf)[0]?.map((line) => runsIn(line))).toEqual([[[NAMES.regular, '業務プロセス']]]);
    expect(pdfPages(pdf)[0]?.images).toHaveLength(1);
  });

  it('the faces asked are read at once, then registered in their order whatever the order their reads end in', async () => {
    const header: PdfHeader = { title: '業務プロセス', subtitle: '受注', date: 'D', classification: 'C', footer: 'F', languages: { title: 'ja', subtitle: 'ja', texts: 'fr' } };
    const build = async (order: readonly ('regular' | 'bold')[]): Promise<string> => {
      const inner = fontSource();
      const given = new Map<string, () => void>();
      const reducedFace = (font: string, face: 'regular' | 'bold'): Promise<string> => new Promise((resolve, reject) => {
        given.set(face, () => {
          inner.reducedFace(font, face).then(resolve, reject);
        });
      });
      const pdf = buildPdf(IMAGE, header, { ...inner, reducedFace }, drawer().draw, null, wide);
      // Both faces are asked before either is given.
      await vi.waitFor(() => {
        expect([...given.keys()].sort()).toEqual(['bold', 'regular']);
      });
      for (const face of order) given.get(face)?.();
      return fingerprint(await textOf(await pdf));
    };
    expect(await build(['bold', 'regular'])).toBe(await build(['regular', 'bold']));
  });

  it('a reduced face that cannot be read fails the PDF: no line is drawn in its stead and no file is made', async () => {
    const header: PdfHeader = { title: '業務プロセス', subtitle: 'V', date: 'D', classification: 'C', footer: 'F', languages: { title: 'ja', texts: 'fr' } };
    const { drawn, draw } = drawer();
    const source = { ...fontSource(), reducedFace: () => Promise.reject(new Error('The font file cannot be read (404).')) };
    await expect(buildPdf(IMAGE, header, source, draw, null, wide)).rejects.toThrow('The font file cannot be read (404).');
    expect(drawn).toEqual([]);
  });
});
