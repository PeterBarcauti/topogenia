// workbook.test.ts
// The workbook of a map: its three sheets (steps, links, RACI matrix) in the language shown, then the file built and read back: frozen bold headers on their colour, filter, empty cells, letters on their colour, names of sheets, creator, classification printed (B-2.14-20 to B-2.14-28, B-2.14-31, S-4.1-08).

import ExcelJS from 'exceljs';
import { i18next, PRODUCT_NAME } from '../../../shared/i18n/i18n.ts';
import { flowOf, laneOf, sampleMap, stepOf } from '../../../test/maps.ts';
import { french as t } from '../../../test/translations.ts';
import { workbookSheets as readTableSheets } from '../../project/files/tableRead.ts';
import { argbOf, buildMapWorkbook, sheetName, workbookSheets, type WorkbookLook } from './workbook.ts';

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

/** The sample map with a third lane, roles given, a detailed step, and its steps given out of their reading order. */
function raciMap() {
  const map = sampleMap({ raci_letters: 'ASCI' });
  return {
    ...map,
    lanes: [...map.lanes, laneOf('l3', 2, { name: 'Direction' })],
    steps: [...map.steps.slice(2), ...map.steps.slice(0, 2).map((step) => (step.id === 's2' ? { ...step, sub_map_id: 'sub', sub_map_empty: false } : step))],
    raci: [
      { step_id: 's2', lane_id: 'l3', role: 'A' as const }, { step_id: 's2', lane_id: 'l2', role: 'C' as const },
      // Given out of the order of the lanes: the sheet puts them back in it.
      { step_id: 's3', lane_id: 'l3', role: 'S' as const }, { step_id: 's3', lane_id: 'l2', role: 'S' as const },
    ],
  };
}

describe('the sheet « Étapes » (B-2.14-21, B-2.14-22)', () => {
  it('every step in the reading order, start and end included: code, path, label, type, lane R, one column a letter, detailed, next steps', () => {
    const [steps] = workbookSheets(raciMap(), 'fr', t);
    expect(steps?.name).toBe('Étapes');
    expect(steps?.headers).toEqual(['Code', 'Chemin', 'Étape', 'Type', 'Réalise', 'Approuve', 'Soutient', 'Consulté', 'Informé', 'Détaillée', 'Étapes suivantes']);
    expect(steps?.rows).toEqual([
      ['VIS-E001', 'Visites › Étape s1', 'Demande reçue', 'Début', 'Commercial', '', '', '', '', '', 'VIS-E002'],
      ['VIS-E002', 'Visites › Étape s2', 'Vérifier la demande', 'Étape', 'Commercial', 'Direction', '', 'Comptabilité', '', 'Oui', 'VIS-E003'],
      ['VIS-E003', 'Visites › Étape s3', 'Conforme ?', 'Décision', 'Commercial', '', 'Comptabilité, Direction', '', '', '', 'VIS-E002, VIS-E004'],
      ['VIS-E004', 'Visites › Étape s4', 'Facture émise', 'Fin', 'Comptabilité', '', '', '', '', '', ''],
    ]);
  });

  it('a letter a step carries on a map whose setting leaves it out keeps its column, at its place: no role is lost in the sheet (3.7, E.4)', () => {
    const [steps, , matrix] = workbookSheets({ ...raciMap(), raci_letters: 'ACI' }, 'fr', t);
    expect(steps?.headers).toEqual(['Code', 'Chemin', 'Étape', 'Type', 'Réalise', 'Approuve', 'Soutient', 'Consulté', 'Informé', 'Détaillée', 'Étapes suivantes']);
    expect(steps?.rows[2]).toEqual(['VIS-E003', 'Visites › Étape s3', 'Conforme ?', 'Décision', 'Commercial', '', 'Comptabilité, Direction', '', '', '', 'VIS-E002, VIS-E004']);
    expect(matrix?.rows).toEqual([['VIS-E002', 'Vérifier la demande', 'R', 'C', 'A'], ['VIS-E003', 'Conforme ?', 'R', 'S', 'S']]);
  });

  it('a map set to ACI without any S keeps its columns of the 3.6', () => {
    const map = raciMap();
    const [steps] = workbookSheets({ ...map, raci_letters: 'ACI', raci: map.raci.filter((role) => role.role !== 'S') }, 'fr', t);
    expect(steps?.headers).toEqual(['Code', 'Chemin', 'Étape', 'Type', 'Réalise', 'Approuve', 'Consulté', 'Informé', 'Détaillée', 'Étapes suivantes']);
  });

  it('the letters are those of the map, the names in the language shown', () => {
    const [steps] = workbookSheets(sampleMap(), 'en', t);
    expect(steps?.headers.slice(4, 8)).toEqual(['Réalise', 'Approuve', 'Consulté', 'Informé']);
    expect(steps?.rows[1]?.slice(2, 5)).toEqual(['Check the request', 'Étape', 'Visits']);
  });
});

describe('the sheet « Liens » (B-2.14-23)', () => {
  it('from, its step, to, its step, label in the language shown, in the reading order of the sources then of the targets', () => {
    const map = sampleMap({ flows: [flowOf('f9', 's3', 's4', { label: 'oui', translations: { en: 'yes' } }), ...sampleMap().flows.filter((flow) => flow.id !== 'f3'), flowOf('fx', 's2', 'gone')] });
    const [, flows] = workbookSheets(map, 'fr', t);
    expect([flows?.name, flows?.headers]).toEqual(['Liens', ['De', 'Étape', 'Vers', 'Étape', 'Libellé']]);
    expect(flows?.rows).toEqual([
      ['VIS-E001', 'Demande reçue', 'VIS-E002', 'Vérifier la demande', ''],
      ['VIS-E002', 'Vérifier la demande', 'VIS-E003', 'Conforme ?', ''],
      ['VIS-E003', 'Conforme ?', 'VIS-E002', 'Vérifier la demande', 'non'],
      ['VIS-E003', 'Conforme ?', 'VIS-E004', 'Facture émise', 'oui'],
    ]);
    expect(workbookSheets(map, 'en', t)[1]?.rows[3]?.[4]).toBe('yes');
  });
});

describe('the sheet « Matrice RACI » (B-2.14-24, B-2.14-25)', () => {
  it('the steps with content only, the lanes in columns, the letters centred', () => {
    const [, , matrix] = workbookSheets(raciMap(), 'fr', t);
    expect([matrix?.name, matrix?.headers]).toEqual(['Matrice RACI', ['Code', 'Étape', 'Commercial', 'Comptabilité', 'Direction']]);
    expect(matrix?.rows).toEqual([['VIS-E002', 'Vérifier la demande', 'R', 'C', 'A'], ['VIS-E003', 'Conforme ?', 'R', 'S', 'S']]);
    expect(matrix?.letters).toEqual([2, 3, 4]);
  });
});

describe('the names of the sheets and the colours (B-2.14-25, B-2.14-26, B-2.14-28)', () => {
  it('a name of sheet without the characters Excel refuses, 31 characters at most', () => {
    expect(sheetName('Étapes : mars/avril [v2]?*\\')).toBe('Étapes   mars avril  v2    ');
    expect(sheetName('x'.repeat(40))).toHaveLength(31);
  });

  it('a colour of a token in ARGB: #RGB, #RRGGBB, rgb(); any other value gives no fill', () => {
    expect([argbOf(' #d5f0e3 '), argbOf('#fab'), argbOf('rgb(245, 245, 247)'), argbOf('rgba(0, 10, 255, 1)')]).toEqual(['FFD5F0E3', 'FFFFAABB', 'FFF5F5F7', 'FF000AFF']);
    expect([argbOf(''), argbOf('var(--lane-3-pastel)'), argbOf('rgb(256, 0, 0)'), argbOf('rgba(0, 0, 0, .5)'), argbOf('#12345')]).toEqual([null, null, null, null, null]);
  });
});

const LOOK: WorkbookLook = { header: 'FFF5F5F7', letters: { R: 'FFD5F0E3', A: 'FFD9E9FA', S: 'FFFCE3D4' } };

/** The workbook of the sample map built, then opened again as Excel would. */
async function opened(look: WorkbookLook = LOOK, map = raciMap()) {
  const blob = await buildMapWorkbook(workbookSheets(map, 'fr', t), { title: 'Visites', classification: 'Classification : Interne & sensible' }, look);
  expect(blob.type).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await blob.arrayBuffer());
  return book;
}

describe('the workbook built (B-2.14-20, B-2.14-26, B-2.14-27, B-2.14-31, S-4.1-08)', () => {
  it('three sheets; headers frozen, bold, on the colour of the tables, with a filter; the classification printed on each', { timeout: 15_000 }, async () => {
    const book = await opened();
    expect(book.worksheets.map((sheet) => sheet.name)).toEqual(['Étapes', 'Liens', 'Matrice RACI']);
    for (const sheet of book.worksheets) {
      expect(sheet.views[0]).toMatchObject({ state: 'frozen', ySplit: 1 });
      expect(sheet.getCell('A1').font.bold).toBe(true);
      expect((sheet.getCell('B1').fill as { fgColor?: { argb?: string } }).fgColor?.argb).toBe('FFF5F5F7');
      expect(sheet.autoFilter).toBeTruthy();
      expect(sheet.headerFooter.oddHeader).toBe('&RClassification : Interne && sensible');
    }
    expect([book.getWorksheet('Étapes')?.autoFilter, book.getWorksheet('Liens')?.autoFilter, book.getWorksheet('Matrice RACI')?.autoFilter]).toEqual(['A1:K1', 'A1:E1', 'A1:E1']);
    expect([book.creator, book.title]).toEqual([PRODUCT_NAME, 'Visites']);
  });

  it('an empty text is an empty cell; the letters are centred on their colour, in bold, a letter without colour left plain', { timeout: 15_000 }, async () => {
    const book = await opened();
    const steps = book.getWorksheet('Étapes');
    expect([steps?.getCell('F2').value, steps?.getCell('K5').value, steps?.getCell('J3').value]).toEqual([null, null, 'Oui']);
    const matrix = book.getWorksheet('Matrice RACI');
    expect(matrix?.getRow(2).values).toEqual([undefined, 'VIS-E002', 'Vérifier la demande', 'R', 'C', 'A']);
    const colour = (cell: string) => (matrix?.getCell(cell).fill as { fgColor?: { argb?: string } } | undefined)?.fgColor?.argb;
    expect([colour('C2'), colour('E2'), colour('D3'), colour('D2')]).toEqual(['FFD5F0E3', 'FFD9E9FA', 'FFFCE3D4', undefined]);
    // exceljs types every cell with an alignment; a cell never aligned is read back without one.
    const horizontal = (cell: string) => (matrix?.getCell(cell).alignment as { readonly horizontal?: string } | undefined)?.horizontal;
    expect([matrix?.getCell('E2').font.bold, matrix?.getCell('D2').font.bold, horizontal('E2'), horizontal('B2')]).toEqual([true, undefined, 'center', undefined]);
  });

  it('a lane named as a letter keeps the colour of the headers in the matrix', { timeout: 15_000 }, async () => {
    const map = raciMap();
    const book = await opened(LOOK, { ...map, lanes: map.lanes.map((lane) => (lane.id === 'l3' ? { ...lane, name: 'A' } : lane)) });
    const matrix = book.getWorksheet('Matrice RACI');
    expect([matrix?.getCell('E1').value, (matrix?.getCell('E1').fill as { fgColor?: { argb?: string } }).fgColor?.argb]).toEqual(['A', 'FFF5F5F7']);
  });

  it('a header without colour leaves its fill out', { timeout: 15_000 }, async () => {
    const book = await opened({ header: null, letters: {} });
    const fillOf = (sheet: string, cell: string) => book.getWorksheet(sheet)?.getCell(cell).fill as { pattern?: string; fgColor?: unknown } | undefined;
    expect([fillOf('Liens', 'A1')?.pattern, fillOf('Liens', 'A1')?.fgColor, fillOf('Matrice RACI', 'C2')?.fgColor]).toEqual(['none', undefined, undefined]);
  });

  it('every text cell has the text format of Excel so formula prefixes never run, while numbers stay numbers and texts read back whole (AR-130, P1-INT-03)', { timeout: 15_000 }, async () => {
    const hostile = sampleMap({
      lanes: [laneOf('l1', 0, { name: '=WEBSERVICE(A1)' }), laneOf('l2', 1, { name: '@SUM(1)' })],
      steps: [
        stepOf('s1', 'l1', 0, { type: 'task', label: '+cmd' }),
        stepOf('s2', 'l2', 1, { type: 'task', label: '-2+3' }),
        stepOf('s3', 'l1', 2, { type: 'task', label: '\t=1+1' }),
      ],
      flows: [flowOf('f1', 's1', 's2', { label: '\r=HYPERLINK(A1)' })],
    });
    const sheets = [
      ...workbookSheets(hostile, 'fr', t),
      { name: 'Bilan', headers: ['Indicateur', 'Valeur'], rows: [['Débit', 141.25], ['Contrôle', '=ALERTE()']], widths: [20, 14] },
    ];
    const blob = await buildMapWorkbook(sheets, { title: 'Visites', classification: 'Interne' }, LOOK);
    const book = new ExcelJS.Workbook();
    const bytes = await blob.arrayBuffer();
    await book.xlsx.load(bytes);

    const steps = book.getWorksheet('Étapes');
    const links = book.getWorksheet('Liens');
    const matrix = book.getWorksheet('Matrice RACI');
    const summary = book.getWorksheet('Bilan');
    for (const cell of [steps?.getCell('A1'), steps?.getCell('C2'), steps?.getCell('C3'), steps?.getCell('C4'), steps?.getCell('E2'), links?.getCell('E2'), matrix?.getCell('C1'), matrix?.getCell('D1'), summary?.getCell('B1'), summary?.getCell('B3')]) {
      expect([cell?.type, cell?.formula, cell?.numFmt]).toEqual([ExcelJS.ValueType.String, undefined, '@']);
    }
    // XML 1.0 normalises a leading CR into LF in a shared string; the cell stays a plain text in text format.
    expect([steps?.getCell('C2').value, steps?.getCell('C3').value, steps?.getCell('C4').value, links?.getCell('E2').value, matrix?.getCell('C1').value])
      .toEqual(['+cmd', '-2+3', '\t=1+1', '\n=HYPERLINK(A1)', '=WEBSERVICE(A1)']);
    expect([summary?.getCell('B2').type, summary?.getCell('B2').value, summary?.getCell('B2').numFmt]).toEqual([ExcelJS.ValueType.Number, 141.25, undefined]);

    const reopened = await readTableSheets(bytes);
    expect(reopened[0]?.rows[1]?.[2]).toBe('+cmd');
    expect(reopened[0]?.rows[2]?.[2]).toBe('-2+3');
  });
});

/** The first bytes of a JPEG (FF D8 FF E0) and a pixel after them, as a data address: the picture the sheet « Carte » is given. */
const JPEG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';

const MAP_SHEET = { name: 'Carte', dataUrl: JPEG, width: 640, height: 320 };

/** The workbook of the sample map and its sheet « Carte », opened again as Excel would. */
async function withPicture(picture: typeof MAP_SHEET | null = MAP_SHEET) {
  const blob = await buildMapWorkbook(workbookSheets(raciMap(), 'fr', t), { title: 'Visites', classification: 'Classification : Interne & sensible' }, LOOK, picture ?? undefined);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await blob.arrayBuffer());
  return { book, blob };
}

describe('the sheet « Carte » of the workbook (B7)', () => {
  it('the map sheet comes last and moves no sheet', { timeout: 15_000 }, async () => {
    const { book } = await withPicture();
    expect(book.worksheets.map((sheet) => sheet.name)).toEqual(['Étapes', 'Liens', 'Matrice RACI', 'Carte']);
    const sheets = [...workbookSheets(raciMap(), 'fr', t), { name: 'Bilan', headers: ['A'], rows: [['x']], widths: [10] }];
    const blob = await buildMapWorkbook(sheets, { title: 'Visites', classification: 'Interne' }, LOOK, MAP_SHEET);
    const more = new ExcelJS.Workbook();
    await more.xlsx.load(await blob.arrayBuffer());
    expect(more.worksheets.map((sheet) => sheet.name)).toEqual(['Étapes', 'Liens', 'Matrice RACI', 'Bilan', 'Carte']);
    // The data sheets are those of a workbook without the picture, cell for cell.
    const plain = new ExcelJS.Workbook();
    await plain.xlsx.load(await (await buildMapWorkbook(workbookSheets(raciMap(), 'fr', t), { title: 'Visites', classification: 'Classification : Interne & sensible' }, LOOK)).arrayBuffer());
    for (const sheet of plain.worksheets) expect(book.getWorksheet(sheet.name)?.getRows(1, 6)?.map((row) => row.values)).toEqual(sheet.getRows(1, 6)?.map((row) => row.values));
  });

  it('it carries the classification in its print header and in its first cell, the picture under it', { timeout: 15_000 }, async () => {
    const { book } = await withPicture();
    const sheet = book.getWorksheet('Carte');
    expect(sheet?.headerFooter.oddHeader).toBe('&RClassification : Interne && sensible');
    expect(sheet?.getCell('A1').value).toBe('Classification : Interne & sensible');
    const [image] = sheet?.getImages() ?? [];
    expect(image?.range.tl).toMatchObject({ nativeCol: 0, nativeRow: 2 });
    // exceljs reads the extent of a picture back although its type leaves it out.
    const { ext } = (image?.range ?? {}) as { ext?: { width: number; height: number } };
    expect([ext?.width, ext?.height]).toEqual([640, 320]);
  });

  it('the image is a JPEG declared as such: the medium of the workbook, its extension, its first bytes', { timeout: 15_000 }, async () => {
    const { book } = await withPicture();
    const { media } = book.model;
    expect(media.map((medium) => [medium.type, medium.extension])).toEqual([['image', 'jpeg']]);
    // The type of exceljs for a buffer is empty: it is read as the bytes it is.
    const bytes = media[0]?.buffer as unknown as Uint8Array | undefined;
    expect([...(bytes?.slice(0, 3) ?? [])]).toEqual([0xff, 0xd8, 0xff]);
  });

  it('the sheet prints on one landscape page, with no filter and no frozen row', { timeout: 15_000 }, async () => {
    const sheet = (await withPicture()).book.getWorksheet('Carte');
    expect(sheet?.pageSetup).toMatchObject({ orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 1 });
    expect(sheet?.autoFilter).toBeFalsy();
    expect(sheet?.views ?? []).not.toContainEqual(expect.objectContaining({ state: 'frozen' }));
  });

  it('without a picture the workbook is the one of the 3.5: no sheet, no medium', { timeout: 15_000 }, async () => {
    const { book } = await withPicture(null);
    expect(book.worksheets.map((sheet) => sheet.name)).toEqual(['Étapes', 'Liens', 'Matrice RACI']);
    expect(book.model.media).toEqual([]);
  });

  it('a workbook with the image of the worst case measured stays under five megabytes', { timeout: 30_000 }, async () => {
    // The worst case of the measure M11: a JPEG of 4.59 MiB (12 000 x 11 334 px). Bytes that do not compress, so that the file
    // holds them as they are: the workbook adds a few kilobytes, not the base64 of the picture twice.
    const size = Math.round(4.59 * 1024 * 1024);
    const bytes = new Uint8Array(size);
    let seed = 12345;
    for (let index = 0; index < size; index += 1) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      bytes[index] = seed >>> 24;
    }
    bytes.set([0xff, 0xd8, 0xff, 0xe0]);
    let binary = '';
    for (let index = 0; index < size; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
    const { blob, book } = await withPicture({ ...MAP_SHEET, dataUrl: `data:image/jpeg;base64,${btoa(binary)}`, width: 12_000, height: 11_334 });
    expect(blob.size).toBeLessThan(5 * 1024 * 1024);
    expect(blob.size).toBeGreaterThan(size);
    expect(book.model.media[0]?.buffer).toHaveLength(size);
  });
});
