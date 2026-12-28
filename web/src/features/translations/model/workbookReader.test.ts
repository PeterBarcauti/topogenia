// workbookReader.test.ts
// The workbook brought back: sorted and completed as by Copilot, every form of cell, the refusals, the keys it did not write, the report by reason (B-5-16 to B-5-21, B-5-23); a workbook refused before it is read whole in the page (CYB-01); the texts of the 3.6 by their field, the cells brought back as they were given, a workbook of the 3.5.0, 100 000 rows (lot 13, cadrage 3.3 and 6.2).

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ExcelJS from 'exceljs';
import { buildWorkbook, CONTROL_SHEET } from './workbook.ts';
import { cellText, parseKey, readWorkbook, WorkbookError } from './workbookReader.ts';
import { lineRanges, linesByReason } from './report.ts';
import { forgedWorkbook, guardRangeWalks, guardRowWalks, row, spyLoads, zerosDeflated } from '../../../test/forgedWorkbook.ts';
import { detailedTexts, everyText, OPERATION, PAIN_POINT, SHEET, textOf, TOOL } from '../../../test/detailedTranslations.ts';
import { bytesOf, FLOW, french, loadWorkbookTexts, opened, PROJECT, STEP, textsOf } from '../../../test/translations.ts';

/** The columns of the languages in the sample: the French of origin, then English. */
const [FR, EN, ES] = [8, 9, 10];

beforeEach(loadWorkbookTexts);

async function downloaded(languages?: readonly string[], scope?: string): Promise<ExcelJS.Workbook> {
  return opened(await buildWorkbook(textsOf(languages, scope), null, french));
}

const texts = (book: ExcelJS.Workbook) => book.getWorksheet('Traductions') as ExcelJS.Worksheet;
const control = (book: ExcelJS.Workbook) => book.getWorksheet(CONTROL_SHEET) as ExcelJS.Worksheet;

describe('the rows read back by their hidden key (B-5-20, B-5-21)', () => {
  it('completed and sorted as by Copilot: each translation goes back to its object with its line in the file', async () => {
    const book = await downloaded();
    const sheet = texts(book);
    sheet.getRow(2).getCell(EN).value = 'Visits';
    sheet.getRow(3).getCell(EN).value = { richText: [{ text: 'Enter ' }, { text: 'the order' }] };
    sheet.getRow(4).getCell(FR).value = 'oui';
    const values = [2, 3, 4].map((line) => sheet.getRow(line).values);
    [4, 3, 2].forEach((line, index) => {
      sheet.getRow(line).values = values[index] ?? [];
    });
    const read = await readWorkbook(await bytesOf(book), PROJECT);
    expect(read.scope).toBe('missing');
    expect(read.rows).toEqual([
      { line: 2, type: 'flow', id: FLOW, field: 'label', original: null, translations: { fr: 'oui', en: 'yes' } },
      { line: 3, type: 'step', id: STEP, field: 'label', original: null, translations: { fr: 'Saisir la commande', en: 'Enter the order' } },
      { line: 4, type: 'project', id: PROJECT, field: 'name', original: null, translations: { fr: 'Visites', en: 'Visits' } },
    ]);
    expect(read.unknownKeys).toEqual([]);
  });

  it('a formula gives its result, a number its digits; an empty or blank cell is not sent; the languages follow the control', async () => {
    const book = await downloaded(['fr', 'en', 'es']);
    const sheet = texts(book);
    sheet.getRow(2).getCell(EN).value = { formula: 'UPPER("visits")', result: 'VISITS' };
    sheet.getRow(2).getCell(ES).value = '   ';
    sheet.getRow(3).getCell(ES).value = 42;
    const read = await readWorkbook(await bytesOf(book), PROJECT);
    expect(read.rows.map((row) => row.translations)).toEqual([{ fr: 'Visites', en: 'VISITS' }, { fr: 'Saisir la commande', es: '42' }, { en: 'yes' }]);
  });

  it('a row without key is passed over; a key the workbook did not write is given back with its line', async () => {
    const book = await downloaded();
    const sheet = texts(book);
    sheet.addRow([null, null, 'Étape', 'Libellé', 'VIS-E009', '', '', 'Ligne ajoutée', 'Added row']);
    sheet.getRow(3).getCell(1).value = 'step:not-an-identifier';
    sheet.getRow(4).getCell(1).value = `sheet:${FLOW}`;
    const read = await readWorkbook(await bytesOf(book), PROJECT);
    expect(read.rows.map((row) => row.line)).toEqual([2]);
    expect(read.unknownKeys).toEqual([3, 4]);
  });

  it('the scope comes from the sheet of control; one changed by hand is read as « missing »', async () => {
    expect((await readWorkbook(await bytesOf(await downloaded(['fr', 'en'], 'all')), PROJECT)).scope).toBe('all');
    const book = await downloaded(['fr', 'en'], 'auto');
    control(book).getRow(2).getCell(2).value = 'everything';
    expect((await readWorkbook(await bytesOf(book), PROJECT)).scope).toBe('missing');
  });
});

describe('the workbooks refused (B-5-16 to B-5-19)', () => {
  const refusal = async (data: ArrayBuffer, project = PROJECT) => (await readWorkbook(data, project).catch((error: unknown) => error)) as WorkbookError;

  it('another project, a workbook without the sheet of control, of the 1.x, or whose sheet of texts was renamed, a file that is no workbook', async () => {
    expect((await refusal(await bytesOf(await downloaded()), STEP)).code).toBe('FICHIER_AUTRE_PROJET');
    const older = new ExcelJS.Workbook();
    older.addWorksheet('Traductions').addRow(['id', 'Élément', 'Code', 'Contexte', 'FR', 'EN']);
    older.addWorksheet('Ariane', { state: 'veryHidden' }).addRow(['projet', PROJECT]);
    expect((await refusal(await bytesOf(older))).code).toBe('FICHIER_SANS_FEUILLE_PROJET');
    const renamed = await downloaded();
    texts(renamed).name = 'Feuil1';
    expect((await refusal(await bytesOf(renamed))).code).toBe('FICHIER_SANS_FEUILLE_PROJET');
    const unreadable = await refusal(new TextEncoder().encode('pas un classeur').slice().buffer);
    expect([unreadable instanceof WorkbookError, unreadable.code]).toEqual([true, 'FICHIER_ILLISIBLE']);
  });

  it('a sheet of control without its project or its languages is no sheet of control', async () => {
    for (const row of [1, 3]) {
      const book = await downloaded();
      control(book).getRow(row).getCell(2).value = null;
      expect((await refusal(await bytesOf(book))).code).toBe('FICHIER_SANS_FEUILLE_PROJET');
    }
  });
});

describe('the cells and the keys', () => {
  it('reads text, rich text, formula, link, number, boolean; a date or an error is no text', () => {
    expect([cellText(' a '), cellText(''), cellText(null), cellText(undefined), cellText(3.5), cellText(false)]).toEqual(['a', null, null, null, '3.5', 'false']);
    expect(cellText({ richText: [{ text: ' A' }, { text: 'b ' }] })).toBe('Ab');
    expect(cellText({ formula: 'A1', result: 7 })).toBe('7');
    expect(cellText({ text: 'lien', hyperlink: 'http://localhost/' })).toBe('lien');
    expect([cellText(new Date(0)), cellText({ error: '#N/A' })]).toEqual([null, null]);
  });

  it('a key is a known type and an identifier of the contract', () => {
    expect(parseKey(`lane:${STEP}`)).toEqual({ type: 'lane', id: STEP, field: null });
    expect(parseKey(`presentation_comment:${STEP}`)).toEqual({ type: 'presentation_comment', id: STEP, field: null });
    expect(parseKey(`flow_presentation_comment:${FLOW}`)).toEqual({ type: 'flow_presentation_comment', id: FLOW, field: null });
    expect([parseKey(STEP), parseKey(`:${STEP}`), parseKey(`Step:${STEP}`), parseKey('map:12'), parseKey(`map:${STEP}x`)]).toEqual([null, null, null, null, null]);
  });

  it('a key of the 3.6 names the field of its text; a type of the 3.6 without one, a field no one knows, a comment with one or a fourth part is no key', () => {
    expect(parseKey(`sheet:${SHEET}:free_text`)).toEqual({ type: 'sheet', id: SHEET, field: 'free_text' });
    expect(parseKey(`project:${PROJECT}:description`)).toEqual({ type: 'project', id: PROJECT, field: 'description' });
    const kinds = ['sheet', 'operation', 'document', 'pain_point', 'note', 'tool'];
    expect(kinds.map((kind) => parseKey(`${kind}:${TOOL}`))).toEqual(kinds.map(() => null));
    expect([parseKey(`sheet:${SHEET}:`), parseKey(`sheet:${SHEET}:colour`), parseKey(`presentation_comment:${STEP}:text`), parseKey(`tool:${TOOL}:name:x`)]).toEqual([null, null, null, null]);
  });
});

describe('the report by reason (B-5-23)', () => {
  it('reasons in a fixed order, lines sorted, keys not written and unknown reasons counted with the items not found', () => {
    const ignored = [
      { line: 9, reason: 'SANS_TRADUCTION' }, { line: 4, reason: 'TEXTE_MODIFIE' }, { line: 2, reason: 'SANS_TRADUCTION' }, { line: 7, reason: 'AUTRE' },
    ];
    expect(linesByReason(ignored, [5])).toEqual([
      { reason: 'OBJET_INTROUVABLE', lines: [5, 7] }, { reason: 'TEXTE_MODIFIE', lines: [4] }, { reason: 'SANS_TRADUCTION', lines: [2, 9] },
    ]);
    expect(linesByReason([], [])).toEqual([]);
  });

  it('three lines or more that follow each other are said by their first and their last', () => {
    expect(lineRanges([5, 7])).toEqual(['5', '7']);
    expect(lineRanges([2, 3, 5, 6, 7, 9])).toEqual(['2', '3', '5-7', '9']);
    expect(lineRanges([])).toEqual([]);
  });
});

describe('a workbook refused before it is read whole in the page (CYB-01)', () => {
  const MEGABYTE = 1024 * 1024;
  const unreadable = new WorkbookError('FICHIER_ILLISIBLE');
  let unguard: () => void = () => undefined;
  let loads: ReturnType<typeof spyLoads> | null = null;
  beforeEach(() => {
    unguard = guardRowWalks();
    loads = spyLoads();
  });
  afterEach(() => {
    unguard();
    loads?.mockRestore();
  });

  it('a sheet of control whose row is numbered in the billions: unreadable in less than a second, the sheet never walked', async () => {
    const control = (rows: string) => forgedWorkbook([{ name: 'Traductions', rows: row(1, ['A1', 'id']) }, { name: CONTROL_SHEET, rows: row(1, ['A1', 'projet'], ['B1', PROJECT]) + rows }]);
    await expect(readWorkbook(control(''), PROJECT)).rejects.toThrow(new WorkbookError('FICHIER_SANS_FEUILLE_PROJET'));
    const started = performance.now();
    await expect(readWorkbook(control(row(3_000_000_000, ['A3000000000', 'x'])), PROJECT)).rejects.toThrow(unreadable);
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it('a file over 10 MB, or an archive whose entry inflates past 64 MB while its directory declares 1 KB: unreadable, never given to exceljs', async () => {
    const bomb = await zerosDeflated(64 * MEGABYTE + 1);
    const hidden = forgedWorkbook([{ name: CONTROL_SHEET, rows: '' }], [{ name: 'xl/media/image1.bin', method: 8, packed: bomb, size: 1024, crc: 0 }]);
    for (const data of [new ArrayBuffer(10 * MEGABYTE + 1), hidden]) await expect(readWorkbook(data, PROJECT)).rejects.toThrow(unreadable);
    expect(loads).not.toHaveBeenCalled();
  });

  it('a sheet of control with columns, a merge and a validation over the whole grid, a name on it: read in less than a second, refused for its content only', async () => {
    const restore = guardRangeWalks();
    try {
      const after = '<mergeCells count="1"><mergeCell ref="A1:XFD1048576"/></mergeCells><dataValidations count="1"><dataValidation type="list" sqref="A1:XFD1048576"><formula1>"a"</formula1></dataValidation></dataValidations>';
      const book = forgedWorkbook([{ name: CONTROL_SHEET, rows: row(1, ['A1', 'projet'], ['B1', PROJECT]), before: '<cols><col min="1" max="2000000000" width="9"/></cols>', after }],
        [], undefined, `<definedNames><definedName name="Tout">'${CONTROL_SHEET}'!$A$1:$XFD$1048576</definedName></definedNames>`);
      const started = performance.now();
      await expect(readWorkbook(book, PROJECT)).rejects.toThrow(new WorkbookError('FICHIER_SANS_FEUILLE_PROJET'));
      expect(performance.now() - started).toBeLessThan(1000);
    } finally {
      restore();
    }
  });
});

const given = async (scope: string, list = detailedTexts(scope)) => opened(await buildWorkbook(list, null, french));
/** The line of a text in the workbook, by the start of its key. */
const lineOf = (book: ExcelJS.Workbook, key: string): number => {
  let found = 0;
  texts(book).eachRow((row, line) => { if (row.getCell(1).text.startsWith(key)) found = line; });
  return found;
};
const read = async (book: ExcelJS.Workbook) => readWorkbook(await bytesOf(book), PROJECT);

describe('the cells brought back as they were given (lot 13, cadrage 6.2)', () => {
  it('three cells corrected, one text never touched: the corrections are sent with their field, what did not change is counted and stays at home', async () => {
    const book = await given('all');
    const [step, operation, action] = [lineOf(book, 'step:'), lineOf(book, 'operation:'), lineOf(book, `pain_point:${PAIN_POINT}:action`)];
    const first = lineOf(book, `step:${STEP}`);
    texts(book).getRow(first).getCell(EN).value = 'Key in the order';
    texts(book).getRow(operation).getCell(EN).value = 'Open the portal';
    texts(book).getRow(action).getCell(EN).value = 'Link both tools';
    const back = await read(book);
    const filled = back.rows.filter((sent) => sent.translations?.en !== undefined);
    expect(filled.map(({ line, type, id, field, translations }) => [line, type, id, field, translations?.en])).toEqual([
      [first, 'step', STEP, 'label', 'Key in the order'],
      [lineOf(book, `sheet:${SHEET}:purpose`), 'sheet', SHEET, 'purpose', 'Record the order.'],
      [operation, 'operation', OPERATION, 'text', 'Open the portal'],
      [action, 'pain_point', PAIN_POINT, 'action', 'Link both tools'],
    ]);
    expect(step).toBeGreaterThan(0);
    // The name of the project, the lane, the actor and the two comments: brought back as given, never sent.
    expect(back.untouched).toBe(5);
    expect(back.rows.some((sent) => sent.type === 'project' && sent.field === 'name')).toBe(false);
  });

  it('a translation « à revoir » brought back as it is goes to the host, which confirms it, unless the scope protects it', async () => {
    for (const [scope, sent] of [['all', true], ['auto', true], ['missing', false]] as const) {
      const book = await given(scope);
      const purpose = lineOf(book, `sheet:${SHEET}:purpose`);
      const back = await read(book);
      expect(back.rows.find((candidate) => candidate.line === purpose)?.translations).toEqual(sent ? { fr: 'Enregistrer la commande.', en: 'Record the order.' } : undefined);
      expect(back.confirmed).toEqual(sent ? [purpose] : []);
    }
  });

  it('a cell emptied is never sent: its row is, and the host says it has no translation', async () => {
    const book = await given('all');
    const line = lineOf(book, `step:${STEP}`);
    texts(book).getRow(line).getCell(EN).value = null;
    expect((await read(book)).rows.find((candidate) => candidate.line === line)?.translations).toEqual({ fr: 'Saisir la commande' });
  });

  it('a cell copied by Excel with other line ends or a space after it did not change', async () => {
    const list = detailedTexts('all', [textOf('note', TOOL, 'text', 'VIS', 'Visites', 'Un\nDeux', ['One\nTwo', 'manual'])]);
    const book = await given('all', { ...list, comments: [], flow_comments: [] });
    texts(book).getRow(2).getCell(EN).value = 'One\r\nTwo ';
    const back = await read(book);
    expect([back.rows, back.untouched]).toEqual([[], 1]);
  });
});

describe('the originals of a workbook brought back (lot 13, cadrage 6.2)', () => {
  it('an original written with the line ends of Windows, which a workbook does not keep, is sent back as it was', async () => {
    const list = detailedTexts('missing', [textOf('sheet', SHEET, 'free_text', 'VIS-E001', 'Visites / Commercial', 'Un\r\nDeux'), textOf('note', TOOL, 'text', 'VIS', 'Visites', 'Un\nDeux')]);
    const back = await read(await given('missing', { ...list, comments: [], flow_comments: [] }));
    expect(back.rows.map((sent) => sent.translations)).toEqual([{ fr: 'Un\r\nDeux' }, { fr: 'Un\nDeux' }]);
  });

  it('an original corrected or emptied in the workbook is not passed over in silence: its row is sent, the host says that its text changed', async () => {
    const book = await given('all');
    const [step, lane] = [lineOf(book, `step:${STEP}`), lineOf(book, 'lane:')];
    texts(book).getRow(step).getCell(FR).value = 'Saisir la commande client';
    texts(book).getRow(lane).getCell(FR).value = null;
    const back = await read(book);
    expect(back.rows.filter((sent) => sent.line === step || sent.line === lane).map((sent) => [sent.line, sent.translations])).toEqual([[lane, {}], [step, { fr: 'Saisir la commande client' }]]);
  });

  it('the original of each row is kept for the report, that of a key changed among them', async () => {
    const book = await given('all');
    const line = lineOf(book, 'tool:');
    texts(book).getRow(line).getCell(1).value = 'tool:12';
    const back = await read(book);
    expect([back.originals.get(2), back.originals.get(line)]).toEqual(['Visites', 'Portail client']);
    expect(back.unknownKeys).toEqual([line]);
    expect(back.originals.size).toBe(everyText().length + 3);
  });

  it('the column of the first language changed by hand into no column: the workbook is refused, nothing is read beside', async () => {
    for (const value of ['x', '4', '1.5', '-1']) {
      const book = await given('all');
      control(book).getRow(5).getCell(2).value = value;
      await expect(read(book)).rejects.toThrow(new WorkbookError('FICHIER_SANS_FEUILLE_PROJET'));
    }
  });
});

describe('a workbook of the 3.5.0 (lot 13, cadrage 3.3)', () => {
  it('read as the 3.5.0 wrote it: its languages from its fifth column, each row without a field, everything filled sent', async () => {
    const back = await readWorkbook(new Uint8Array(readFileSync(join(import.meta.dirname, '../../../test/oracle/translations-3.5.0.xlsx'))).buffer, PROJECT);
    expect([back.scope, back.unknownKeys, back.untouched, back.confirmed]).toEqual(['auto', [], 0, []]);
    expect(back.rows.map((sent) => [sent.line, sent.type, sent.field, sent.original])).toEqual([
      [2, 'project', null, null], [3, 'map', null, null], [4, 'lane', null, null], [5, 'step', null, null], [6, 'flow', null, null], [7, 'summary', null, null],
      [8, 'presentation_comment', null, null], [9, 'flow_presentation_comment', null, null],
    ]);
    expect(back.rows[3]).toEqual({ line: 5, type: 'step', id: STEP, field: null, original: null, translations: { fr: 'Saisir la commande', en: 'Enter the order' } });
  });
});

describe('the rows of a workbook of translations (lot 13, cadrage 3.3)', () => {
  const book = (last: number) => {
    const names = [['project', PROJECT], ['scope', 'all'], ['languages', 'fr,en'], ['sheet', 'Traductions']] as const;
    return forgedWorkbook([
      { name: 'Traductions', rows: row(1, ['A1', 'id']) + row(last, [`A${String(last)}`, `step:${STEP}`], [`E${String(last)}`, 'Valider'], [`F${String(last)}`, 'Approve']) },
      { name: CONTROL_SHEET, rows: names.map(([name, value], index) => row(index + 1, [`A${String(index + 1)}`, name], [`B${String(index + 1)}`, value])).join('') },
    ]);
  };

  it('a row past the 20 000 of the 3.5 is read, up to the 100 000 the host takes; one more row is unreadable', { timeout: 30_000 }, async () => {
    expect((await readWorkbook(book(20_002), PROJECT)).rows.map((sent) => sent.line)).toEqual([20_002]);
    expect((await readWorkbook(book(100_001), PROJECT)).rows.map((sent) => sent.line)).toEqual([100_001]);
    await expect(readWorkbook(book(100_002), PROJECT)).rejects.toThrow(new WorkbookError('FICHIER_ILLISIBLE'));
  });
});
