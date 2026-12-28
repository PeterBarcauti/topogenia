// workbook.test.ts
// The workbook of the translations built in the browser: texts and hidden keys with their field, one column per configured language, the translations of today and those to review, layout, instruction and glossary of the project, sheet of control (B-5-07 to B-5-13, B-8.1-45; lot 13, cadrage 6.2).

import ExcelJS from 'exceljs';
import { i18next, type Translate } from '../../../shared/i18n/i18n.ts';
import { detailedTexts, everyText, OPERATION, PAIN_POINT, SHEET, textOf, TOOL } from '../../../test/detailedTranslations.ts';
import { bytesOf, commentOf, FLOW, flowCommentOf, loadWorkbookTexts, opened, PROJECT, STEP, textsOf, french as t } from '../../../test/translations.ts';
import { buildWorkbook, CONTROL_SHEET, instructionOf, instructionText } from './workbook.ts';
import { readWorkbook } from './workbookReader.ts';
import { COMMENT_TYPE, FLOW_COMMENT_TYPE } from './workbookRows.ts';

/** The columns of the languages in the sample: the French of origin, then English. */
const [FR, EN, ES] = [8, 9, 10];

beforeEach(loadWorkbookTexts);

describe('the sheet of the texts (B-5-07, B-5-08, B-5-09)', () => {
  it('one row a text: hidden key with its field, item, field, code, context, the original in the column of its language and the other empty', async () => {
    const sheet = (await opened(await buildWorkbook(textsOf(), null, t))).getWorksheet('Traductions');
    expect(sheet?.getRow(1).values).toEqual([undefined, 'id', 'given', 'Élément', 'Champ', 'Code', 'Contexte', 'État', 'FR', 'EN']);
    expect([1, 2, 3].map((column) => sheet?.getColumn(column).hidden)).toEqual([true, true, false]);
    expect(sheet?.getRow(2).values).toEqual([undefined, `project:${PROJECT}:name`, expect.stringMatching(/^fr=[0-9a-z.]+$/), 'Projet', 'Nom', 'VIS', undefined, undefined, 'Visites']);
    expect(sheet?.getRow(3).values).toEqual([undefined, `step:${STEP}:label`, expect.stringMatching(/^fr=[0-9a-z.]+$/), 'Étape', 'Libellé', 'VIS-E001', 'Visites / Commercial', undefined, 'Saisir la commande']);
    expect([sheet?.getRow(4).getCell(FR).value, sheet?.getRow(4).getCell(EN).value]).toEqual([null, 'yes']);
    expect(sheet?.getRow(4).getCell(3).value).toBe('Flèche');
    expect(sheet?.rowCount).toBe(4);
  });

  it('a comment of presentation is a row after the texts of its step, its original on its lines in the column of its language, its translation of today beside (ADR 099 revised; cadrage 6.2)', async () => {
    const blob = await buildWorkbook(textsOf(['fr', 'en'], 'all', [commentOf()]), null, t);
    const sheet = (await opened(blob)).getWorksheet('Traductions');
    expect(sheet?.rowCount).toBe(5);
    expect(sheet?.getRow(4).values).toEqual([undefined, `${COMMENT_TYPE}:${STEP}`, expect.stringMatching(/^fr=[0-9a-z.]+\|en=[0-9a-z.]+$/), 'Commentaire de présentation', undefined, 'VIS-E001', 'Visites / Commercial', undefined,
      'Le commercial saisit la commande.\nIl la confirme au client.', 'Visits enters the order.\nThey confirm it to the customer.']);
    // Filled and brought back, the row is sent with its type, its step and its lines.
    const book = await opened(blob);
    const filled = book.getWorksheet('Traductions');
    if (filled !== undefined) filled.getRow(4).getCell(EN).value = 'Visits enters the order.\nThey confirm it.';
    const read = await readWorkbook(await bytesOf(book), PROJECT);
    expect(read.unknownKeys).toEqual([]);
    expect(read.rows.find((row) => row.line === 4)).toEqual({ line: 4, type: 'presentation_comment', id: STEP, field: null, original: null,
      translations: { fr: 'Le commercial saisit la commande.\nIl la confirme au client.', en: 'Visits enters the order.\nThey confirm it.' } });
  });

  it('one column a configured language (AR-29): a third language is a third column, empty, inside the filter', async () => {
    const sheet = (await opened(await buildWorkbook(textsOf(['fr', 'en', 'es']), null, t))).getWorksheet('Traductions');
    expect(sheet?.getRow(1).values).toEqual([undefined, 'id', 'given', 'Élément', 'Champ', 'Code', 'Contexte', 'État', 'FR', 'EN', 'ES']);
    expect([3, 4].map((row) => sheet?.getRow(row).getCell(ES).value)).toEqual([null, null]);
    expect(sheet?.autoFilter).toBe('C1:J1');
  });

  it('pane frozen under the header, filter from the item to the last language, languages wrapped, header in bold', async () => {
    const sheet = (await opened(await buildWorkbook(textsOf(), null, t))).getWorksheet('Traductions');
    expect(sheet?.views[0]).toMatchObject({ state: 'frozen', ySplit: 1 });
    expect(sheet?.autoFilter).toBe('C1:I1');
    expect([FR, EN].map((column) => sheet?.getColumn(column).alignment?.wrapText)).toEqual([true, true]);
    expect(sheet?.getRow(1).font.bold).toBe(true);
  });

  it('in English the headers, the items and the sheets follow the language of the interface', async () => {
    const english: Translate = (key, options) => i18next.getFixedT('en')(key, options);
    const book = await opened(await buildWorkbook(textsOf(), null, english));
    expect(book.worksheets.map((sheet) => sheet.name)).toEqual(['Translations', 'Instruction', CONTROL_SHEET]);
    expect(book.getWorksheet('Translations')?.getRow(1).values).toEqual([undefined, 'id', 'given', 'Item', 'Field', 'Code', 'Context', 'Status', 'FR', 'EN']);
    expect(book.getWorksheet('Translations')?.getRow(4).getCell(3).value).toBe('Arrow');
  });
});

describe('the comments of presentation of the flows in the sheet of the texts (ADR 099, lot J10)', () => {
  it('the comment of presentation of a flow is a row after the label of its flow, named as it, its type its own (ADR 099, lot J10; cadrage 6.2)', async () => {
    const blob = await buildWorkbook(textsOf(['fr', 'en'], 'all', [commentOf()], [flowCommentOf()]), null, t);
    const sheet = (await opened(blob)).getWorksheet('Traductions');
    expect(sheet?.rowCount).toBe(6);
    expect(sheet?.getRow(4).getCell(1).value).toBe(`${COMMENT_TYPE}:${STEP}`);
    expect(sheet?.getRow(6).values).toEqual([undefined, `${FLOW_COMMENT_TYPE}:${FLOW}`, expect.stringMatching(/^fr=[0-9a-z.]+\|en=[0-9a-z.]+$/), 'Commentaire de relais', undefined, 'VIS-E001 > VIS-E002', 'Saisir la commande > Valider', undefined,
      'La commande part chez le responsable.\nIl la valide le jour même.', 'The order goes to the manager.']);
    // The label of the flow is another row, with the same code: the hidden key tells them apart.
    expect([sheet?.getRow(5).getCell(1).value, sheet?.getRow(5).getCell(5).value]).toEqual([`flow:${FLOW}:label`, 'VIS-E001 > VIS-E002']);
    // Filled and brought back, the row is sent with its type, its flow and its lines.
    const book = await opened(blob);
    const filled = book.getWorksheet('Traductions');
    if (filled !== undefined) filled.getRow(6).getCell(EN).value = 'The order goes to the manager.\nApproved the same day.';
    const read = await readWorkbook(await bytesOf(book), PROJECT);
    expect(read.unknownKeys).toEqual([]);
    expect(read.rows.at(-1)).toEqual({ line: 6, type: 'flow_presentation_comment', id: FLOW, field: null, original: null,
      translations: { fr: 'La commande part chez le responsable.\nIl la valide le jour même.', en: 'The order goes to the manager.\nApproved the same day.' } });
  });

  it('the comments of the flows alone still make their rows, after the texts', async () => {
    const sheet = (await opened(await buildWorkbook(textsOf(['fr', 'en'], 'all', [], [flowCommentOf()]), null, t))).getWorksheet('Traductions');
    expect([sheet?.rowCount, sheet?.getRow(5).getCell(3).value]).toEqual([5, 'Commentaire de relais']);
    const english: Translate = (key, options) => i18next.getFixedT('en')(key, options);
    const inEnglish = (await opened(await buildWorkbook(textsOf(['fr', 'en'], 'all', [], [flowCommentOf()]), null, english))).getWorksheet('Translations');
    expect(inEnglish?.getRow(5).getCell(3).value).toBe('Handoff comment');
  });
});

describe('the sheet of control (B-5-12)', () => {
  it('very hidden, named after the product, it holds the project, the scope, the languages, the sheet of the texts and the column of its first language', async () => {
    const book = await opened(await buildWorkbook(textsOf(['fr', 'en'], 'auto'), null, t));
    const control = book.getWorksheet(CONTROL_SHEET);
    expect(control?.state).toBe('veryHidden');
    expect(CONTROL_SHEET).toBe(i18next.t('app.name'));
    const rows: unknown[] = [];
    control?.eachRow((row) => rows.push(row.values));
    expect(rows).toEqual([[undefined, 'project', PROJECT], [undefined, 'scope', 'auto'], [undefined, 'languages', 'fr,en'], [undefined, 'sheet', 'Traductions'], [undefined, 'first_language', '8']]);
  });

  it('the creator of the workbook is the product, from the key of its name (B-2.14-31)', async () => {
    const book = await opened(await buildWorkbook(textsOf(['fr', 'en'], 'auto'), null, t));
    expect(book.creator).toBe(i18next.t('app.name'));
  });
});

describe('the instruction and the glossary of the project (B-5-10, B-5-11, B-8.1-45)', () => {
  const glossary = 'clôture mensuelle = monthly closing\n\nrapprochement = reconciliation';

  it('the instruction names the language columns; the glossary follows it, one term a row, in the sheet « Consigne »', async () => {
    const sheet = (await opened(await buildWorkbook(textsOf(['fr', 'en', 'es']), glossary, t))).getWorksheet('Consigne');
    const cells: string[] = [];
    sheet?.eachRow((row) => cells.push(row.getCell(1).text));
    expect(cells[0]).toBe('Consigne pour Copilot (ou une autre IA)');
    expect(cells[1]).toContain('colonnes de langue (FR, EN, ES)');
    expect(cells).toContain('Respecter le glossaire du projet, donné à la suite de cette consigne.');
    expect(cells.slice(-3)).toEqual(['Glossaire du projet', 'clôture mensuelle = monthly closing', 'rapprochement = reconciliation']);
    expect(sheet?.getRow(1).font.bold).toBe(true);
  });

  it('the instruction asks to fill only the empty cells, translating the text of the same row into the language of the column (B-5-10)', async () => {
    const sheet = (await opened(await buildWorkbook(textsOf(), null, t))).getWorksheet('Consigne');
    const cells: string[] = [];
    sheet?.eachRow((row) => cells.push(row.getCell(1).text));
    expect(cells).toContain('Compléter les cellules de langue vides, en traduisant le texte d’origine de la même ligne dans la langue de la colonne.');
  });

  it('the instruction gives the bound of a comment of presentation and asks to keep its line breaks (ADR 099 revised)', () => {
    expect(instructionOf(['fr', 'en'], null, t).paragraphs.at(-1)).toContain('Commentaires de présentation : 500 caractères au plus, en gardant les retours à la ligne.');
  });

  it('without a glossary, neither the sentence that cites it nor its title: nothing is written in the code', async () => {
    const sheet = (await opened(await buildWorkbook(textsOf(), '  \n ', t))).getWorksheet('Consigne');
    const cells: string[] = [];
    sheet?.eachRow((row) => cells.push(row.getCell(1).text));
    expect(cells.join('\n')).not.toMatch(/glossaire/i);
    expect(cells.join('\n')).not.toMatch(/rapprochement|monthly closing/);
    expect(instructionOf(['fr', 'en'], null, t).glossary).toEqual([]);
  });

  it('the text copied for Copilot is the instruction, then the title and the terms of the glossary', () => {
    const text = instructionText(instructionOf(['fr', 'en'], glossary, t), t);
    expect(text.split('\n').slice(0, 1)).toEqual(['Dans la feuille « Traductions », chaque ligne porte le texte d’origine dans l’une des colonnes de langue (FR, EN).']);
    expect(text.endsWith('\n\nGlossaire du projet\nclôture mensuelle = monthly closing\nrapprochement = reconciliation')).toBe(true);
    expect(instructionText(instructionOf(['fr', 'en'], null, t), t)).not.toContain('Glossaire');
  });
});

describe('formula neutralization and round-trip integrity (AR-130, P1-INT-03)', () => {
  it('marks every text column and glossary cell with the text format of Excel, empty translation columns included', async () => {
    const base = textsOf(['fr', 'en'], 'all', [{ ...commentOf(), original: '- Saisir la commande\n- Confirmer au client' }], [{ ...flowCommentOf(), original: '\t=1+1' }]);
    const [first, second, third] = base.texts;
    if (first === undefined || second === undefined || third === undefined) throw new Error('Expected three sample texts.');
    const list = {
      ...base,
      texts: [
        { ...first, original: '=WEBSERVICE(A1)' },
        { ...second, context: '@SUM(1)', original: '+2 jours' },
        { ...third, original: '\r=HYPERLINK(A1)' },
      ],
    };
    const book = await opened(await buildWorkbook(list, '=formule = formula\n- puce = bullet', t));
    const texts = book.getWorksheet('Traductions');
    const instruction = book.getWorksheet('Consigne');
    const control = book.getWorksheet(CONTROL_SHEET);

    for (const cell of [texts?.getCell('A2'), texts?.getCell('F3'), texts?.getCell('H2'), texts?.getCell('H3'), texts?.getCell('H4'), texts?.getCell('I5'), texts?.getCell('H6'), instruction?.getCell('A1'), instruction?.getCell(`A${String(instruction.rowCount)}`), control?.getCell('B1'), control?.getCell('B4')]) {
      expect([cell?.type, cell?.formula, cell?.numFmt]).toEqual([ExcelJS.ValueType.String, undefined, '@']);
    }
    // Empty target language cells also carry the text format so a translator typing "- item" or "= net" stays in text mode.
    expect([texts?.getCell('I2').value, texts?.getCell('I2').numFmt, texts?.getCell('H5').value, texts?.getCell('H5').numFmt]).toEqual([null, '@', null, '@']);
  });

  it('preserves originals and translations starting with -, +, = or @ across export and re-import without triggering TEXTE_MODIFIE', async () => {
    const bulletFr = '- Le commercial saisit la commande.\n- Il la confirme.';
    const bulletEn = '- Sales enters the order.\n- Confirms it.';
    const base = textsOf(['fr', 'en'], 'all', [{ ...commentOf(), original: bulletFr }]);
    const [first, second, third] = base.texts;
    if (first === undefined || second === undefined || third === undefined) throw new Error('Expected three sample texts.');
    const list = {
      ...base,
      texts: [
        { ...first, original: '= Montant HT + TVA' },
        { ...second, original: '+2 jours ouvrés' },
        { ...third, original: '@approver' },
      ],
    };
    const book = await opened(await buildWorkbook(list, null, t));
    const sheet = book.getWorksheet('Traductions');
    if (sheet === undefined) throw new Error('Expected Traductions worksheet.');
    sheet.getRow(2).getCell(EN).value = '= Net amount + VAT';
    sheet.getRow(3).getCell(EN).value = '+2 business days';
    sheet.getRow(4).getCell(EN).value = bulletEn;
    sheet.getRow(5).getCell(FR).value = '@valideur';

    const read = await readWorkbook(await bytesOf(book), PROJECT);
    expect(read.unknownKeys).toEqual([]);
    expect(read.rows.map((row) => row.translations)).toEqual([
      { fr: '= Montant HT + TVA', en: '= Net amount + VAT' },
      { fr: '+2 jours ouvrés', en: '+2 business days' },
      { fr: bulletFr, en: bulletEn },
      { fr: '@valideur', en: '@approver' },
    ]);
  });
});

describe('the texts of the 3.6 in the sheet (lot 13, cadrage 6.2)', () => {
  const sheetOf = async (list: ReturnType<typeof detailedTexts>) => (await opened(await buildWorkbook(list, null, t))).getWorksheet('Traductions') as ExcelJS.Worksheet;

  it('each kind of text by its item and its field, its key of three segments, a tool without code nor context', async () => {
    const sheet = await sheetOf(detailedTexts());
    const seen = (line: number) => [1, 3, 4, 5, 6].map((column) => sheet.getRow(line).getCell(column).value);
    expect(sheet.rowCount).toBe(1 + everyText().length + 3);
    expect(seen(3)).toEqual([`project:${PROJECT}:description`, 'Projet', 'Description', 'VIS', null]);
    expect(seen(6)).toEqual([`sheet:${SHEET}:actor`, 'Fiche', 'Acteur', 'VIS-E001', 'Visites / Commercial']);
    expect([seen(7)[2], seen(8)[2]]).toEqual(['Finalité', 'Description libre']);
    expect(seen(9)).toEqual([`operation:${OPERATION}:text`, 'Opération', 'Texte', 'VIS-E001 #1', 'Visites / Commercial']);
    expect(seen(11).slice(0, 4)).toEqual([`pain_point:${PAIN_POINT}:description`, 'Irritant', 'Description', 'VIS-I01']);
    expect(seen(12).slice(0, 4)).toEqual([`pain_point:${PAIN_POINT}:action`, 'Irritant', 'Action', 'VIS-I01']);
    expect(seen(sheet.rowCount)).toEqual([`tool:${TOOL}:name`, 'Outil', 'Nom', null, null]);
  });

  it('« Tout »: every translation of today in its cell; the state says « À revoir » with the languages concerned, blank elsewhere', async () => {
    const sheet = await sheetOf(detailedTexts('all'));
    const seen = (line: number) => [sheet.getRow(line).getCell(7).value, sheet.getRow(line).getCell(EN).value];
    expect([seen(2), seen(3), seen(4), seen(5)]).toEqual([[null, 'Visits'], [null, null], [null, 'Sales'], [null, 'Enter the order']]);
    expect(seen(7)).toEqual(['À revoir : EN', 'Record the order.']);
  });

  it('« Sans traduction manuelle »: the translations typed by hand, those to review among them; the automatic ones left empty, to be made again', async () => {
    const sheet = await sheetOf(detailedTexts('auto'));
    const english = (line: number) => sheet.getRow(line).getCell(EN).value;
    expect([2, 4, 5, 6, 7].map(english)).toEqual(['Visits', null, 'Enter the order', null, 'Record the order.']);
    // The comment of the step was written by the assistant, the one of the flow by hand.
    expect([14, 19].map((line) => [sheet.getRow(line).getCell(3).value, english(line)])).toEqual([['Commentaire de présentation', null], ['Commentaire de relais', 'The order goes to the manager.']]);
  });

  it('« Sans traduction »: a text with one of its languages lacking shows the translation of the other', async () => {
    const list = { ...detailedTexts('missing', [textOf('tool', TOOL, 'name', '', '', 'Portail client', ['Customer portal', 'auto'])]), languages: ['fr', 'en', 'es'], comments: [], flow_comments: [] };
    const sheet = await sheetOf(list);
    expect([FR, EN, ES].map((column) => sheet.getRow(2).getCell(column).value)).toEqual(['Portail client', 'Customer portal', null]);
  });

  it('« Sans traduction »: a translation to review of another language is shown without its state, which this workbook cannot change', async () => {
    const row = { ...textOf('step', STEP, 'label', 'VIS-E001', 'Visites / Commercial', 'Saisir la commande', ['Enter the order', 'manual']), stale: ['en'] };
    const states = await Promise.all((['missing', 'auto', 'all'] as const).map(async (scope) => {
      const sheet = await sheetOf({ ...detailedTexts(scope, [row]), languages: ['fr', 'en', 'es'], comments: [], flow_comments: [] });
      return [sheet.getRow(2).getCell(7).value, sheet.getRow(2).getCell(EN).value];
    }));
    expect(states).toEqual([[null, 'Enter the order'], ['À revoir : EN', 'Enter the order'], ['À revoir : EN', 'Enter the order']]);
  });

  it('a free text of 30 000 characters keeps every one of them, wrapped, in a cell of text', async () => {
    const long = `${'Première ligne.\n'.repeat(1874)}${'x'.repeat(16)}`;
    expect(long).toHaveLength(30_000);
    const list = detailedTexts('all', [{ ...textOf('sheet', SHEET, 'free_text', 'VIS-E001', 'Visites / Commercial', long, [long.replaceAll('Première', 'Aufgabe:'), 'manual']) }]);
    const sheet = await sheetOf({ ...list, comments: [], flow_comments: [] });
    const cells = [FR, EN].map((column) => sheet.getRow(2).getCell(column));
    expect(cells.map((cell) => cell.value)).toEqual([long, long.replaceAll('Première', 'Aufgabe:')]);
    expect(cells.map((cell) => [cell.numFmt, cell.alignment.wrapText])).toEqual([['@', true], ['@', true]]);
  });
});

describe('the instruction for the texts of the 3.6 (lot 13, cadrage 6.2)', () => {
  const said = (scope: 'missing' | 'auto' | 'all', content: 'map' | 'sheets' | 'notes' | 'all') => instructionOf(['fr', 'en'], null, t, { scope, content }).paragraphs.join('\n');

  it('a cell already filled is kept or corrected; « À revoir » is explained where bringing a translation back confirms it', () => {
    expect(said('missing', 'all')).toContain('la garder telle quelle, ou la corriger si elle est fausse');
    expect([said('missing', 'all'), said('auto', 'all'), said('all', 'all')].map((text) => text.includes('Colonne État'))).toEqual([false, true, true]);
  });

  it('the lengths of the sheets and of the notes, and the names of tools, unless the map alone is given', () => {
    expect(said('missing', 'sheets')).toContain('30 000 pour la description libre');
    expect(said('missing', 'all')).toContain('Nom d’outil : ni virgule, ni point-virgule, ni retour à la ligne.');
    expect(said('all', 'map')).not.toContain('description libre');
  });
});
