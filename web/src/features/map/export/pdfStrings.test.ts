// pdfStrings.test.ts
// The title and the bookmarks of a PDF read back as a strict reader reads them: a string whose literal form would carry a bare line end is written in hexadecimal, any other string keeps the bytes of jsPDF, the retouch of the title keeps the table of addresses true, and the three PDFs of the exports go through one function.

import { jsPDF } from 'jspdf';
import type { Schema } from '../../../api/client.ts';
import { PRODUCT_NAME, i18next } from '../../../shared/i18n/i18n.ts';
import { laneOf, mapOf, stepOf } from '../../../test/maps.ts';
import { fontSource, pdfInfo, pdfOutline } from '../../../test/pdf.ts';
import { buildPdf } from './pdf.ts';
import * as strings from './pdfStrings.ts';
import { buildProjectPdf, type ProjectPdfContent } from './project/projectPdf.ts';
import { buildWallPdf } from './wallPdf.ts';
import { wallPlan } from './wallPrint.ts';

vi.mock('./pdfStrings.ts', async (original) => {
  const real = await original<typeof import('./pdfStrings.ts')>();
  return { ...real, pdfBlob: vi.fn(real.pdfBlob) };
});

const { pdfBlob, retouchTitle } = strings;

/** A white pixel. */
const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const IMAGE = { dataUrl: PIXEL, width: 2000, height: 500 };

/** Strings of a family: their UTF-16 bytes carry a bare line end (4E 0D, 30 0D, FF 0D, 01 0D, 4E 0A), Japanese, Chinese and Latin. */
const BARE = ['不名」工程図 － 第3版', '过程图：不名」上下', 'Čeština č'];
/** Strings of the same scripts whose bytes carry none, and plain ASCII. */
const PLAIN = ['Procédure de réception : étape « contrôle » A\\B (v2)', 'Monthly closing (2026)', '工程図 第3版', ''];

const textOf = (bytes: Uint8Array): string => new TextDecoder('latin1').decode(bytes);
const bytesOf = async (blob: Blob): Promise<Uint8Array> => new Uint8Array(await blob.arrayBuffer());

/** The file with its creation date and identifier set aside (jsPDF draws them from the clock and from chance). */
const withoutVolatile = (pdf: string): string => pdf.replace(/\/CreationDate \(D:[^)]*\)/g, '/CreationDate ()').replace(/\/ID \[[^\]]*\]/g, '/ID []');

/** A document of several pages, one bookmark each, as the exports write them. */
function documentOf(title: string, pages: number): jsPDF {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a3' });
  doc.setProperties({ title, creator: PRODUCT_NAME });
  for (let page = 1; page <= pages; page++) {
    if (page > 1) doc.addPage();
    doc.text(`Page ${String(page)}`, 20, 30);
    doc.outline.add(null, `${title} ${String(page)}`, { pageNumber: page });
  }
  return doc;
}

/** Reads the table of addresses as a strict reader: startxref on the word xref, each entry in use on the `n 0 obj` of its object. */
function tableErrors(bytes: Uint8Array): string[] {
  const text = textOf(bytes);
  const start = /startxref\s+(\d+)\s+%%EOF\s*$/.exec(text.slice(-128));
  if (start === null) return ['no startxref'];
  const position = Number(start[1]);
  const head = /^xref\r?\n0 (\d+)\r?\n/.exec(text.slice(position, position + 40));
  if (head === null) return ['startxref does not point to the word xref'];
  const errors: string[] = [];
  for (let id = 0; id < Number(head[1]); id++) {
    const entry = text.slice(position + head[0].length + id * 20, position + head[0].length + id * 20 + 20);
    if (entry.endsWith('n \n') && !text.startsWith(`${String(id)} 0 obj`, Number(entry.slice(0, 10)))) errors.push(`object ${String(id)}`);
  }
  return errors;
}

const lanes = [laneOf('l1', 0, { name: 'Accueil' })];
const mapNamed = (name: string): Schema<'MapView'> => mapOf({ id: 'm0', name, lanes, steps: [stepOf('a', 'l1', 0, { code: 'VIS-E001', label: 'Accueillir' })] });
const projectOf = (code: string, name: string): ProjectPdfContent => ({
  facts: { name: 'Visites', code, classification: 'Classification : Confidentiel', date: '21 novembre 2026', description: 'Un parcours.', summary: null, scope: null },
  choice: { sheets: false, raci: false, stream: false, plan: false },
  maps: [{ view: mapNamed(name), name, title: `VIS - ${name}`, path: name, image: () => Promise.resolve(IMAGE) }], sheets: new Map(), plan: null, depthCut: false,
});
const projectBlob = (code: string, name: string): Promise<Blob> => buildProjectPdf(projectOf(code, name), { fonts: fontSource(), t: i18next.getFixedT('fr'), language: 'fr', shown: 'fr' });
const mapBlob = (title: string): Promise<Blob> => buildPdf(IMAGE, { title, subtitle: 'A', date: 'D', classification: 'C', footer: 'F' }, fontSource());
const wallBlob = (title: string): Promise<Blob> => buildWallPdf(wallPlan({ width: 1000, height: 600 }, 'a4', 2), () => Promise.resolve(PIXEL), { title, classification: 'C', t: i18next.getFixedT('fr') }, fontSource());

describe('the title and the bookmarks of a PDF', () => {
  it.each(BARE)('a title and a bookmark with 不名」, č and － read back right with the end-of-line rule: %s', async (text) => {
    for (const make of [mapBlob, wallBlob]) expect(pdfInfo(textOf(await bytesOf(await make(text))), 'Title')).toBe(text);
    const project = textOf(await bytesOf(await projectBlob(text, text)));
    expect(pdfInfo(project, 'Title')).toBe(`${text} - ${i18next.getFixedT('fr')('project_pdf.file')}`);
    expect(pdfOutline(project).map((mark) => mark.title)).toContain(text);
    const doc = textOf(await bytesOf(pdfBlob(documentOf(text, 3), text)));
    expect(pdfInfo(doc, 'Title')).toBe(text);
    expect(pdfOutline(doc).map((mark) => mark.title)).toEqual([1, 2, 3].map((page) => `${text} ${String(page)}`));
  });

  it.each(PLAIN)('a string without a carriage return or line feed byte keeps the bytes of jsPDF: %s', async (text) => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-07T08:00:00Z') });
    try {
      const stock = textOf(new Uint8Array(documentOf(text, 3).output('arraybuffer')));
      const safe = textOf(await bytesOf(pdfBlob(documentOf(text, 3), text)));
      expect(withoutVolatile(safe)).toBe(withoutVolatile(stock));
      expect(safe).not.toMatch(/\/Title <|\/Title \(\)/);
    } finally {
      vi.useRealTimers();
    }
  });

  it('the retouch raises an error on an unexpected end of file', () => {
    const file = new Uint8Array(documentOf(BARE[0] ?? '', 2).output('arraybuffer'));
    const text = textOf(file);
    const cases = [file.subarray(0, file.length - 30), file.subarray(0, 200), new Uint8Array(0), new TextEncoder().encode(text.replace(/startxref\s+\d+/, 'startxref 3')), new TextEncoder().encode(text.replace('/Producer', '/Maker'))];
    for (const broken of cases) expect(() => retouchTitle(broken, BARE[0] ?? '')).toThrow(/^PDF: /);
    expect(retouchTitle(file.subarray(0, 200), 'ASCII title')).toEqual(file.subarray(0, 200));
  });

  it('the three PDFs go through the same function', async () => {
    const calls = vi.mocked(pdfBlob);
    calls.mockClear();
    await mapBlob('不名」');
    await wallBlob('不名」');
    await projectBlob('不名」', '不名」');
    expect(calls).toHaveBeenCalledTimes(3);
    expect(calls.mock.calls.map((call) => call[1])).toEqual(['不名」', '不名」', `不名」 - ${i18next.getFixedT('fr')('project_pdf.file')}`]);
  });

  it('after the retouch, the offset after startxref points at the word xref and each entry in use at the n 0 obj of its object', async () => {
    const files = [await mapBlob(BARE[0] ?? ''), await wallBlob(BARE[1] ?? ''), await projectBlob(BARE[2] ?? '', BARE[0] ?? ''), pdfBlob(documentOf(BARE[0] ?? '', 150), BARE[0] ?? '')];
    for (const file of files) expect(tableErrors(await bytesOf(file))).toEqual([]);
    const stock = new Uint8Array(documentOf(BARE[0] ?? '', 150).output('arraybuffer'));
    expect(tableErrors(stock)).toEqual([]);
    expect((await bytesOf(files[3] as Blob)).length).toBeGreaterThan(stock.length);
  });
});
