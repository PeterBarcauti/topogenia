// documentPages.test.ts
// The pages « Documents » of the PDF of the project read back (3.7, lot A, D10): none unless asked, the file then the same to the byte; asked, after every other page, an image a page in the order of the steps then the images of the map, each under its step, its name and its document, whole and fitted without distortion on a sheet turned as it is; the bytes asked one at a time; an image that cannot be read or written said by a line, the others written; the contents and the bookmarks; names in Japanese and in Chinese written in their faces.

import type { Schema } from '../../../../api/client.ts';
import { i18next, loadLanguage } from '../../../../shared/i18n/i18n.ts';
import { PMAP_FORMAT } from '../../../../shared/pmap.ts';
import { laneOf, mapOf, stepOf } from '../../../../test/maps.ts';
import { fontSource, pdfOutline, pdfPages, type PdfPage } from '../../../../test/pdf.ts';
import { PIXEL_JPEG, plainPng } from '../../../../test/pictures.ts';
import { imageOf } from '../../../../test/workshopNotes.ts';
import type { LinkedImage } from '../../documents/imageApi.ts';
import { PDF_FACES, PDF_MARGIN, type MapImage } from '../pdf.ts';
import type { DocumentPicture } from './documentPages.ts';
import { buildProjectPdf, copySheets, type ProjectPdfChoice, type ProjectPdfContent, type ProjectPdfMap, type ProjectPdfProgress, type ProjectPdfTools } from './projectPdf.ts';

type MapView = Schema<'MapView'>;

const t = i18next.getFixedT('fr');
beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const IMAGE: MapImage = { dataUrl: PIXEL, width: 2000, height: 500 };
const NONE: ProjectPdfChoice = { sheets: false, raci: false, stream: false, plan: false };
const WITH: ProjectPdfChoice = { ...NONE, documents: true };
const ALL: ProjectPdfChoice = { sheets: true, raci: true, stream: true, plan: true, documents: true };

const lanes = [laneOf('l1', 0, { name: 'Accueil' })];
const order: Schema<'DocumentMarkerView'> = { document_id: 'd1', name: 'Bon de commande', direction: 'output', language: 'fr', translations: {} };
const image = (id: string, link: Partial<LinkedImage> = {}): LinkedImage => ({ ...imageOf(id), ...link });
const MAIN = (attachments: LinkedImage[]): MapView => mapOf({
  id: 'm0', name: 'Visites', lanes, attachments,
  steps: [
    stepOf('a', 'l1', 0, { code: 'VIS-E001', label: 'Accueillir', sub_map_id: 'm1', sub_map_empty: false, markers: { documents: [order], pain_points: [] } }),
    stepOf('b', 'l1', 1, { code: 'VIS-E002', label: 'Facturer', markers: { documents: [{ ...order, direction: 'input' }], pain_points: [] } }),
  ],
  raci: [{ step_id: 'a', lane_id: 'l1', role: 'A' }],
});
const DETAIL = (attachments: LinkedImage[]): MapView => mapOf({
  id: 'm1', name: 'Accueillir', parent_step_id: 'a', depth: 2, lanes, attachments, steps: [stepOf('c', 'l1', 0, { code: 'VIS-E003', label: 'Contrôler' })],
});
const entry = (view: MapView, path: string): ProjectPdfMap => ({ view, name: view.name, title: `VIS - ${view.name}`, path, image: () => Promise.resolve(IMAGE) });

/** The pictures of the tests by the identifier of their image: wide, tall, a JPEG. */
const WIDE: DocumentPicture = { data: plainPng(400, 200), format: 'PNG', width: 400, height: 200 };
const TALL: DocumentPicture = { data: plainPng(300, 900), format: 'PNG', width: 300, height: 900 };
const HUGE: DocumentPicture = { data: plainPng(2400, 1200), format: 'PNG', width: 2400, height: 1200 };
const PHOTO: DocumentPicture = { data: PIXEL_JPEG, format: 'JPEG', width: 1, height: 1 };

const contentOf = (maps: readonly ProjectPdfMap[], choice: ProjectPdfChoice, more: Partial<ProjectPdfContent> = {}): ProjectPdfContent => ({
  facts: { name: 'Visites clients', code: 'VIS', classification: 'Classification : Confidentiel', date: '21 novembre 2026', description: null, summary: null, scope: null },
  choice, maps, sheets: new Map(), plan: null, depthCut: false, ...more,
});

/** A reader of pictures that tells what it was asked, and how many readings ran at once at most. */
function readerOf(pictures: Readonly<Record<string, DocumentPicture | Error>>) {
  const asked: string[] = [];
  let [running, abreast] = [0, 0];
  const picture = async (shown: LinkedImage): Promise<DocumentPicture> => {
    asked.push(shown.id);
    running += 1;
    abreast = Math.max(abreast, running);
    await new Promise((resolve) => { setTimeout(resolve, 2); });
    running -= 1;
    const found = pictures[shown.id];
    if (found === undefined || found instanceof Error) throw found ?? new Error('no such picture');
    return found;
  };
  return { picture, asked, abreast: () => abreast };
}

async function pdfOf(content: ProjectPdfContent, tools: Partial<ProjectPdfTools> = {}): Promise<string> {
  const blob = await buildProjectPdf(content, { fonts: fontSource(), t, language: 'fr', shown: 'fr', ...tools });
  return new TextDecoder('latin1').decode(await blob.arrayBuffer());
}
const steady = (pdf: string): string => pdf.replace(/\/CreationDate \(D:[^)]*\)/g, '/CreationDate ()').replace(/\/ID \[[^\]]*\]/g, '/ID []');
const textsOf = (page: PdfPage | undefined): string[] => (page?.texts ?? []).map((text) => text.text);
const titleOf = (page: PdfPage | undefined): string => page?.texts.find((text) => text.size === 16 && text.face === PDF_FACES.bold)?.text ?? '';
const shapeOf = (page: PdfPage | undefined): string => (page === undefined ? '' : `${String(Math.round(page.width))}x${String(Math.round(page.height))}`);

const LINKED = [image('free', { name: 'Plan du site.png' }), image('i2', { step_id: 'b', name: 'Facture.png' }), image('i1', { step_id: 'a', document_id: 'd1', name: 'Bon.png' })];
const PICTURES = { i1: WIDE, i2: TALL, free: PHOTO, i3: WIDE };

describe('the pages « Documents », an option', () => {
  it('not asked, the document is the same to the byte with or without images on its maps, and no image is read', async () => {
    const reader = readerOf(PICTURES);
    const bare = steady(await pdfOf(contentOf([entry(MAIN([]), 'Visites')], NONE)));
    const withImages = steady(await pdfOf(contentOf([entry(MAIN(LINKED), 'Visites')], NONE), { picture: reader.picture }));
    expect(withImages).toBe(bare);
    expect(steady(await pdfOf(contentOf([entry(MAIN(LINKED), 'Visites')], { ...NONE, documents: false }), { picture: reader.picture }))).toBe(bare);
    expect(reader.asked).toEqual([]);
  });

  it('asked on a project without image, nothing is added: no page, no line of the contents', async () => {
    const bare = steady(await pdfOf(contentOf([entry(MAIN([]), 'Visites')], NONE)));
    expect(steady(await pdfOf(contentOf([entry(MAIN([]), 'Visites')], WITH)))).toBe(bare);
  });
});

describe('the pages « Documents », asked', () => {
  it('come after every other page, an image a page: those of the steps in the order of the steps of each map, then the images of the map', async () => {
    const SHEETS = copySheets({ format: PMAP_FORMAT, version: '1.5', project: { name: 'Visites' }, map: { lanes: [], steps: [{ id: 'VIS-E001', lane: 'c1', label: 'Accueillir', sheet: { actor: 'Gestionnaire', purpose: 'Accueillir' } }] } });
    const reader = readerOf(PICTURES);
    const maps = [entry(MAIN(LINKED), 'Visites'), entry(DETAIL([image('i3', { step_id: 'c', name: 'Badge.png' })]), 'Visites > Accueillir')];
    const without = pdfPages(await pdfOf(contentOf(maps, { ...ALL, documents: false }, { sheets: SHEETS })));
    const pages = pdfPages(await pdfOf(contentOf(maps, ALL, { sheets: SHEETS }), { picture: reader.picture }));
    expect(pages).toHaveLength(without.length + 4);
    expect(pages.slice(0, without.length).map(titleOf)).toEqual(without.map(titleOf));
    const added = pages.slice(without.length);
    expect(added.map(titleOf)).toEqual(['Documents · VIS - Visites', 'Documents · VIS - Visites', 'Documents · VIS - Visites', 'Documents · VIS - Accueillir']);
    expect(added.map((page) => textsOf(page).filter((text) => text.endsWith('.png')))).toEqual([['Bon.png'], ['Facture.png'], ['Plan du site.png'], ['Badge.png']]);
    expect(reader.asked).toEqual(['i1', 'i2', 'free', 'i3']);
  });

  it('say of each image the code and the label of each step that shows it, its name, the document of the sheet; of an image of the map, that it is one', async () => {
    const pages = pdfPages(await pdfOf(contentOf([entry(MAIN(LINKED), 'Visites')], WITH), { picture: readerOf(PICTURES).picture })).slice(3);
    expect(pages.map((page) => textsOf(page).filter((text) => !/^(Documents ·|Visites$|Classification|Généré|Page )/.test(text)))).toEqual([
      ['Étape', 'VIS-E001 Accueillir', 'VIS-E002 Facturer', 'Image', 'Bon.png', 'Document', 'Bon de commande'],
      ['Étape', 'VIS-E002 Facturer', 'Image', 'Facture.png'],
      ['Image de la carte', 'Image', 'Plan du site.png'],
    ]);
    // The classification and the number of the last pass are on these pages too.
    expect(pages.every((page) => textsOf(page).includes('Classification : Confidentiel') && textsOf(page).some((text) => /^Page \d+ sur 6$/.test(text)))).toBe(true);
  });

  it('write the image whole, fitted to the room of the sheet without distortion, on an A4 turned as the image is; a small one is never enlarged past its own size', async () => {
    const maps = [entry(MAIN([image('i1', { step_id: 'a' }), image('i2', { step_id: 'b', name: 'b.png' }), image('big', { name: 'c.png' })]), 'Visites')];
    const pages = pdfPages(await pdfOf(contentOf(maps, WITH), { picture: readerOf({ ...PICTURES, big: HUGE }).picture })).slice(3);
    expect(pages.map(shapeOf)).toEqual(['297x210', '210x297', '297x210']);
    for (const [index, picture] of [WIDE, TALL, HUGE].entries()) {
      const page = pages[index];
      const [drawn] = page?.images ?? [];
      if (page === undefined || drawn === undefined) throw new Error('no image on the page');
      expect(page.images).toHaveLength(1);
      expect(drawn.width / drawn.height).toBeCloseTo(picture.width / picture.height, 3);
      expect(drawn.x).toBeGreaterThanOrEqual(PDF_MARGIN - 0.01);
      expect(drawn.x + drawn.width).toBeLessThanOrEqual(page.width - PDF_MARGIN + 0.01);
      expect(drawn.y + drawn.height).toBeLessThanOrEqual(page.height - PDF_MARGIN - 6 + 0.01);
      expect(drawn.y).toBeGreaterThan(Math.max(...page.texts.filter((text) => text.size === 10 && text.y < 100).map((text) => text.y)));
    }
    // 400 pixels at 96 to the inch are 105.83 mm: not enlarged; 2 400 pixels fill the width of the room.
    expect(pages[0]?.images[0]?.width).toBeCloseTo(400 * 25.4 / 96, 2);
    expect(pages[2]?.images[0]?.width).toBeCloseTo(297 - 2 * PDF_MARGIN, 2);
  });

  it('write a JPEG as a JPEG and a PNG as a PNG', async () => {
    const pages = pdfPages(await pdfOf(contentOf([entry(MAIN(LINKED), 'Visites')], WITH), { picture: readerOf(PICTURES).picture })).slice(3);
    expect(pages.map((page) => page.images.map((drawn) => drawn.filter))).toEqual([['FlateDecode'], ['FlateDecode'], ['DCTDecode']]);
  });

});

describe('the pages « Documents », their reading and their place', () => {
  it('ask the bytes one image at a time, never abreast, and once for an image several steps show', async () => {
    const many = Array.from({ length: 12 }, (_, index) => image(`n${String(index)}`, { step_id: index % 2 === 0 ? 'a' : 'b', name: `n${String(index)}.png` }));
    const twice = [image('t1', { step_id: 'a', name: 'Ecran.png' }), image('t2', { step_id: 'b', name: 'Ecran.png' })];
    const reader = readerOf(Object.fromEntries([...many, ...twice].map((shown) => [shown.id, WIDE])));
    const steps: ProjectPdfProgress[] = [];
    const pages = pdfPages(await pdfOf(contentOf([entry(MAIN([...many, ...twice]), 'Visites')], WITH), { picture: reader.picture, progress: (step) => steps.push(step) }));
    expect([reader.abreast(), reader.asked.length, reader.asked.includes('t2'), pages.length]).toEqual([1, 13, false, 3 + 13]);
    expect(textsOf(pages.find((page) => textsOf(page).includes('Ecran.png')))).toEqual(expect.arrayContaining(['VIS-E001 Accueillir', 'VIS-E002 Facturer']));
    expect(steps.filter((step) => step.kind === 'picture')).toEqual(Array.from({ length: 13 }, (_, index) => ({ kind: 'picture', index: index + 1, total: 13 })));
  });

  it('say by a line an image that cannot be read, or whose bytes are no image, and write the others: the export does not fall', async () => {
    const broken: DocumentPicture = { data: new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]), format: 'PNG', width: 10, height: 10 };
    const reader = readerOf({ i1: new Error('refused by the host'), i2: broken, free: PHOTO });
    const pages = pdfPages(await pdfOf(contentOf([entry(MAIN(LINKED), 'Visites')], WITH), { picture: reader.picture })).slice(3);
    const said = 'Image illisible : elle n’a pas pu être écrite dans ce PDF.';
    expect(pages.map((page) => [textsOf(page).includes(said), page.images.length])).toEqual([[true, 0], [true, 0], [false, 1]]);
    expect(textsOf(pages[0])).toEqual(expect.arrayContaining(['VIS-E001 Accueillir', 'Bon.png']));
    // Without a reader at all, every image is said unreadable: nothing is invented.
    const none = pdfPages(await pdfOf(contentOf([entry(MAIN(LINKED), 'Visites')], WITH))).slice(3);
    expect(none.map((page) => [textsOf(page).includes(said), page.images.length])).toEqual([[true, 0], [true, 0], [true, 0]]);
  });

  it('are in the contents, linked to their first page, and in the bookmarks, after the maps', async () => {
    const pdf = await pdfOf(contentOf([entry(MAIN(LINKED), 'Visites')], WITH), { picture: readerOf(PICTURES).picture });
    const pages = pdfPages(pdf);
    const contents = textsOf(pages[1]);
    expect(contents.slice(contents.indexOf('Documents'), contents.indexOf('Documents') + 2)).toEqual(['Documents', '4']);
    expect(pages[1]?.links).toEqual([3, 4]);
    expect(pdfOutline(pdf).map((bookmark) => [bookmark.title, bookmark.page])).toEqual([['Visites', 3], ['Documents', 4]]);
  });

  it('hear the abandon between two images: nothing more is read, no file is made', async () => {
    const controller = new AbortController();
    const reader = readerOf(PICTURES);
    const picture = async (shown: LinkedImage) => {
      const found = await reader.picture(shown);
      controller.abort();
      return found;
    };
    await expect(pdfOf(contentOf([entry(MAIN(LINKED), 'Visites')], WITH), { picture, signal: controller.signal })).rejects.toThrow();
    expect(reader.asked).toEqual(['i1']);
  });
});

describe('the names written in the faces of their writing (ADR 154)', () => {
  const wide = (text: string, size: number): number => Array.from(text).length * size * 0.36;
  const viewIn = (language: string, name: string, label: string, document: string): MapView => mapOf({
    id: 'm0', name: 'Visites', lanes, languages: { origin: language, total: 0, written: {} },
    attachments: [image('i1', { step_id: 'a', document_id: 'd1', name })] as Schema<'AttachmentView'>[],
    steps: [stepOf('a', 'l1', 0, { code: 'VIS-E001', label, source_language: language, markers: { documents: [{ ...order, name: document, language }], pain_points: [] } })],
  });

  it('a Japanese project writes the label of the step, the name of the image and the name of the document as text, in the face its scan asked: the only image of the page is the picture', async () => {
    await loadLanguage('ja');
    const view = viewIn('ja', '\u6ce8\u6587\u66f8\u306e\u753b\u9762.png', '\u53d7\u4ed8\u3059\u308b', '\u6ce8\u6587\u66f8');
    const drawn: string[] = [];
    const pdf = await pdfOf(contentOf([entry(view, 'Visites')], WITH), {
      picture: readerOf(PICTURES).picture, language: 'ja', shown: 'ja', t: i18next.getFixedT('ja'), wide,
      draw: (text) => { drawn.push(text); return { dataUrl: PIXEL, width: 10, height: 5, baseline: 4 }; },
    });
    const page = pdfPages(pdf)[3];
    const written = textsOf(page).join('');
    for (const part of ['\u6ce8\u6587\u66f8\u306e\u753b\u9762', '.png', '\u53d7\u4ed8\u3059\u308b', '\u30b9\u30c6\u30c3\u30d7', '\u753b\u50cf', '\u6587\u66f8']) expect(written).toContain(part);
    expect(written).not.toContain('\ufffd');
    expect([drawn, page?.images.length]).toEqual([[], 1]);
  });

  it('a Chinese project, whose writing has no reduced face, gives these lines to the drawer with their language, as the other pages do', async () => {
    await loadLanguage('zh');
    const view = viewIn('zh', '\u8ba2\u5355\u5c4f\u5e55.png', '\u63a5\u5f85\u8bbf\u5ba2', '\u8ba2\u8d27\u5355');
    const told = new Map<string, string | undefined>();
    await pdfOf(contentOf([entry(view, 'Visites')], WITH), {
      picture: readerOf(PICTURES).picture, language: 'zh', shown: 'zh', t: i18next.getFixedT('zh'), wide,
      draw: (text, _size, _bold, _grey, language) => { told.set(text, language); return { dataUrl: PIXEL, width: 10, height: 5, baseline: 4 }; },
    });
    expect(['\u8ba2\u5355\u5c4f\u5e55.png', 'VIS-E001 \u63a5\u5f85\u8bbf\u5ba2', '\u8ba2\u8d27\u5355'].map((text) => told.get(text))).toEqual(['zh', 'zh', 'zh']);
  });
});
