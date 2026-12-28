// workbookRoundTrip.test.tsx
// The workbook of the translations of the 3.6 through the dialog, from its download to its report (lot 13, cadrage 6.2): every kind of text in reading order, corrected by hand and brought back with its field, a translation « to review » confirmed as it is; a workbook of the 3.5.0; the part of the project; the lines the host refuses, corrected and brought back again; a text of Arabic that starts as a formula; the refusals of the host, never silent; how far each language is written, the map, the sheets and the notes apart.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type ExcelJS from 'exceljs';
import type { Schema } from '../../api/client.ts';
import { KeyboardProvider } from '../../shared/keyboard/KeyboardContext.tsx';
import type { ProjectLanguages } from '../../shared/state/processLanguage.ts';
import { detailedTexts, everyText, OPERATION, SHEET, STEP_NOTE, textOf, TOOL } from '../../test/detailedTranslations.ts';
import { captureDownloads } from '../../test/downloads.ts';
import { callsTo, fakeApi, type FakeReply, type FakeRoutes } from '../../test/fakeApi.ts';
import { bytesOf, detailOf, loadWorkbookTexts, opened, PROJECT, STEP, textsOf } from '../../test/translations.ts';
import { TranslationsDialog } from './TranslationsDialog.tsx';

const LIST_PATH = `/api/projects/${PROJECT}/translations`;
const [GET, PUT] = [`GET ${LIST_PATH}`, `PUT ${LIST_PATH}`];

// exceljs reads and writes a workbook slowly in jsdom, more under the whole suite: the waits for it are wider.
const SLOW = { timeout: 5_000 };
const LONG = { timeout: 20_000 };

/** The columns of the languages in the sample: the origin, then the language translated. */
const [ORIGIN, TARGET] = [8, 9];

const COVERAGE: ProjectLanguages = { origin: 'fr', total: 5, written: { fr: 5, en: 5 }, sheets: { total: 8, written: { fr: 8, en: 0 } }, notes: { total: 0, written: {} }, stale: { en: 2 } };

function openDialog(routes: FakeRoutes, { languages = ['fr', 'en'], coverage = COVERAGE, assistant = false } = {}) {
  const onImported = vi.fn();
  const sent = fakeApi({ [`GET /api/projects/${PROJECT}`]: detailOf(null), ...routes });
  render(<KeyboardProvider><TranslationsDialog project={{ id: PROJECT, code: 'VIS' }} languages={languages} coverage={coverage} onImported={onImported} onClose={vi.fn()}
    {...(assistant ? { onAssistant: vi.fn() } : {})} /></KeyboardProvider>);
  return { sent, onImported };
}

const capture = { files: [] as { readonly name: string; readonly content: unknown }[], restore: (): void => undefined };

/** Downloads the workbook as chosen in the dialog, and opens it as a person would. */
async function downloaded(): Promise<ExcelJS.Workbook> {
  const before = capture.files.length;
  await userEvent.click(screen.getByTestId('translations-download'));
  await waitFor(() => { expect([capture.files.length, screen.getByTestId('translations-download')]).toEqual([before + 1, expect.toBeEnabled()]); }, SLOW);
  return opened(capture.files.at(-1)?.content as Blob);
}

const textsIn = (book: ExcelJS.Workbook) => book.getWorksheet('Traductions') as ExcelJS.Worksheet;
/** The line of the text whose key is given. */
function lineOf(book: ExcelJS.Workbook, key: string): number {
  let found = 0;
  textsIn(book).eachRow((row, line) => { if (row.getCell(1).text === key) found = line; });
  return found;
}
const fileOf = async (book: ExcelJS.Workbook) => new File([await bytesOf(book)], 'VIS_traductions.xlsx');
const bringBack = async (file: File) => userEvent.upload(screen.getByTestId('translations-file'), file);
type RowsSent = { readonly rows: readonly Schema<'TranslationRowBody'>[] };

beforeEach(async () => {
  await loadWorkbookTexts();
  const downloads = captureDownloads();
  Object.assign(capture, { files: downloads.files, restore: () => { downloads.restore(); } });
});

afterEach(() => {
  capture.restore();
  vi.unstubAllGlobals();
});

describe('the round trip of a workbook of the 3.6 (cadrage 6.2)', () => {
  it('every text in reading order; three cells corrected by hand come back with their field, the translation « à revoir » as it was is sent and confirmed, the rest stays at home', LONG, async () => {
    const { sent, onImported } = openDialog({ [GET]: { json: detailedTexts('all') }, [PUT]: { json: { written: 4, ignored: [], unchanged: 0 } } });
    await userEvent.click(screen.getByTestId('translations-scope-all'));
    const book = await downloaded();
    expect(screen.getByTestId('translations-status')).toHaveTextContent('22 textes à traduire');
    const items: string[] = [];
    textsIn(book).eachRow((row, line) => { if (line > 1) items.push([3, 4, 5].map((column) => row.getCell(column).text).filter((text) => text !== '').join(' ')); });
    expect(items).toEqual([
      'Projet Nom VIS', 'Projet Description VIS', 'Couloir Nom VIS-C01',
      'Étape Libellé VIS-E001', 'Fiche Acteur VIS-E001', 'Fiche Finalité VIS-E001', 'Fiche Description libre VIS-E001', 'Opération Texte VIS-E001 #1', 'Document Nom VIS-E001',
      'Irritant Description VIS-I01', 'Irritant Action VIS-I01', 'Note Texte VIS-E001', 'Commentaire de présentation VIS-E001',
      'Étape Libellé VIS-E002', 'Commentaire de présentation VIS-E002',
      'Flèche Libellé VIS-E001 > VIS-E002', 'Note Texte VIS-E001 > VIS-E002', 'Commentaire de relais VIS-E001 > VIS-E002',
      'Résumé de carte Libellé VIS', 'Irritant Description VIS-I02', 'Note Texte VIS', 'Outil Nom',
    ]);
    const [step, purpose, operation, tool] = [`step:${STEP}:label`, `sheet:${SHEET}:purpose`, `operation:${OPERATION}:text`, `tool:${TOOL}:name`].map((key) => lineOf(book, key));
    if (step === undefined || purpose === undefined || operation === undefined || tool === undefined) throw new Error('Four lines expected.');
    expect(textsIn(book).getRow(purpose).getCell(7).value).toBe('À revoir : EN');
    textsIn(book).getRow(step).getCell(TARGET).value = 'Key in the order';
    textsIn(book).getRow(operation).getCell(TARGET).value = 'Open the portal';
    textsIn(book).getRow(tool).getCell(TARGET).value = 'Customer portal';
    await bringBack(await fileOf(book));
    expect(await screen.findByTestId('translations-report', undefined, SLOW)).toHaveTextContent('4 traductions enregistrées.');
    const body = callsTo(sent, 'PUT', LIST_PATH)[0]?.body as RowsSent & { readonly scope: string };
    expect(body.scope).toBe('all');
    expect(body.rows.filter((row) => 'en' in (row.translations ?? {}))).toEqual([
      { line: step, type: 'step', id: STEP, field: 'label', original: null, translations: { fr: 'Saisir la commande', en: 'Key in the order' } },
      { line: purpose, type: 'sheet', id: SHEET, field: 'purpose', original: null, translations: { fr: 'Enregistrer la commande.', en: 'Record the order.' } },
      { line: operation, type: 'operation', id: OPERATION, field: 'text', original: null, translations: { fr: 'Ouvrir le portail', en: 'Open the portal' } },
      { line: tool, type: 'tool', id: TOOL, field: 'name', original: null, translations: { fr: 'Portail client', en: 'Customer portal' } },
    ]);
    expect(screen.getByTestId('translations-confirmed')).toHaveTextContent('1 traduction à revoir rapportée telle quelle : confirmée.');
    expect(screen.getByTestId('translations-untouched')).toHaveTextContent('5 traductions du classeur n’ont pas changé : laissées telles quelles.');
    expect(onImported).toHaveBeenCalledTimes(1);
  });

  it('a translation « à revoir » whose line the host leaves aside is not said confirmed; a workbook brought back as it was changed nothing', LONG, async () => {
    const texts = everyText().filter((text) => text.field === 'purpose' || text.type === 'lane');
    const list = { ...detailedTexts('all', texts), comments: [], flow_comments: [] };
    openDialog({ [GET]: { json: list }, [PUT]: { json: { written: 0, ignored: [{ line: 3, reason: 'TEXTE_MODIFIE' }], unchanged: 0 } } });
    await bringBack(await fileOf(await downloaded()));
    const report = await screen.findByTestId('translations-report', undefined, SLOW);
    expect(report).toHaveTextContent('Rien n’a changé : 0 traduction écrite.');
    expect(screen.queryByTestId('translations-confirmed')).not.toBeInTheDocument();
    expect(screen.getByTestId('translations-untouched')).toHaveTextContent('1 traduction du classeur n’a pas changé : laissée telle quelle.');
  });

  it('a scope that leaves texts out: the places of the comments are read in the whole project, asked beside; without a comment, nothing more is asked', LONG, async () => {
    // Without the label of the first step nor its note, the comment of that step still comes before the second step.
    const missing = detailedTexts('missing', everyText().filter((_, index) => index !== 3 && index !== 11));
    const { sent } = openDialog({ [GET]: [{ json: missing }, { json: detailedTexts('all') }, { json: { ...missing, comments: [], flow_comments: [] } }] });
    const book = await downloaded();
    const codes: string[] = [];
    textsIn(book).eachRow((row) => codes.push(`${row.getCell(3).text} ${row.getCell(5).text}`));
    expect(codes.slice(11, 14)).toEqual(['Commentaire de présentation VIS-E001', 'Étape VIS-E002', 'Commentaire de présentation VIS-E002']);
    expect(callsTo(sent, 'GET', LIST_PATH).map((call) => [call.query.get('scope'), call.query.get('languages')])).toEqual([['missing', 'fr,en'], ['all', 'fr,en']]);
    await downloaded();
    expect(callsTo(sent, 'GET', LIST_PATH).map((call) => call.query.get('scope'))).toEqual(['missing', 'all', 'missing']);
  });

  it('the instruction copied is the one of the workbook chosen, with what « À revoir » asks for', async () => {
    const writeText = vi.fn((text: string) => Promise.resolve(text));
    openDialog({ [GET]: { json: detailedTexts() } });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    await userEvent.click(screen.getByTestId('translations-copy'));
    await userEvent.click(screen.getByTestId('translations-scope-auto'));
    await userEvent.click(screen.getByTestId('translations-copy'));
    await waitFor(() => { expect(writeText).toHaveBeenCalledTimes(2); });
    expect(writeText.mock.calls.map(([text]) => text.includes('Colonne État'))).toEqual([false, true]);
  });
});

describe('a workbook of the 3.5.0 brought back (cadrage 3.3)', () => {
  it('its rows, whose keys have two parts, are sent without a field, each with its line and its texts', LONG, async () => {
    const { sent } = openDialog({ [PUT]: { json: { written: 7, ignored: [{ line: 6, reason: 'SANS_TRADUCTION' }], unchanged: 0 } } });
    await bringBack(new File([new Uint8Array(readFileSync(join(import.meta.dirname, '../../test/oracle/translations-3.5.0.xlsx')))], 'VIS_traductions.xlsx'));
    expect(await screen.findByTestId('translations-report', undefined, SLOW)).toHaveTextContent('7 traductions enregistrées.');
    const { scope, rows } = callsTo(sent, 'PUT', LIST_PATH)[0]?.body as RowsSent & { readonly scope: string };
    expect(scope).toBe('auto');
    expect(rows.map((row) => [row.line, row.type, row.field, row.translations?.en])).toEqual([
      [2, 'project', null, 'Visits'], [3, 'map', null, 'Prepare the visit'], [4, 'lane', null, 'Sales'], [5, 'step', null, 'Enter the order'], [6, 'flow', null, 'yes'],
      [7, 'summary', null, 'From the request to the visit.'], [8, 'presentation_comment', null, 'Sales enters the order.\nThey confirm it to the customer.'],
      [9, 'flow_presentation_comment', null, 'The order goes to the manager.\nApproved the same day.'],
    ]);
    expect(screen.queryByTestId('translations-untouched')).not.toBeInTheDocument();
  });
});

describe('the part of the project (cadrage 6.2)', () => {
  const itemsOf = (book: ExcelJS.Workbook): string[] => {
    const items = new Set<string>();
    textsIn(book).eachRow((row, line) => { if (line > 1) items.add([row.getCell(3).text, row.getCell(4).text].filter((text) => text !== '').join(' ')); });
    return [...items];
  };

  it('« Tout » first; the map alone is the workbook of the 3.5, comments included; the sheets with the description of the project and the tools; the notes', LONG, async () => {
    openDialog({ [GET]: { json: detailedTexts('all') } });
    expect(screen.getByRole('radio', { name: 'Tout · tout le projet' })).toBeChecked();
    expect(within(screen.getByTestId('translations-content')).getAllByRole('radio').map((choice) => choice.getAttribute('value'))).toEqual(['map', 'sheets', 'notes', 'all']);
    await userEvent.click(screen.getByRole('radio', { name: 'Carte seule · noms, étapes, flèches, résumés et commentaires de présentation' }));
    expect(itemsOf(await downloaded())).toEqual(['Projet Nom', 'Couloir Nom', 'Étape Libellé', 'Commentaire de présentation', 'Flèche Libellé', 'Commentaire de relais', 'Résumé de carte Libellé']);
    expect(screen.getByTestId('translations-status')).toHaveTextContent('9 textes à traduire');
    await userEvent.click(screen.getByTestId('translations-content-sheets'));
    expect(itemsOf(await downloaded())).toEqual(['Projet Description', 'Fiche Acteur', 'Fiche Finalité', 'Fiche Description libre', 'Opération Texte', 'Document Nom', 'Irritant Description', 'Irritant Action', 'Outil Nom']);
    await userEvent.click(screen.getByTestId('translations-content-notes'));
    expect(itemsOf(await downloaded())).toEqual(['Note Texte']);
    expect(screen.getByTestId('translations-status')).toHaveTextContent('3 textes à traduire');
  });

  it('a part without a text: « Rien à traduire pour ce choix. », no file', async () => {
    openDialog({ [GET]: { json: textsOf() } });
    await userEvent.click(screen.getByTestId('translations-content-notes'));
    await userEvent.click(screen.getByTestId('translations-download'));
    await waitFor(() => { expect(screen.getByRole('status')).toHaveTextContent('Rien à traduire pour ce choix.'); });
    expect(capture.files).toEqual([]);
    expect(screen.getByTestId('translations-download')).toBeEnabled();
  });

  it('more rows than the host takes back: said before any workbook is built, no file', LONG, async () => {
    const many = { ...detailedTexts('all', Array.from({ length: 100_001 }, () => textOf('note', STEP_NOTE, 'text', 'VIS', 'Visites', 'x'))), comments: [], flow_comments: [] };
    openDialog({ [GET]: { json: many } });
    await userEvent.click(screen.getByTestId('translations-download'));
    expect(await screen.findByRole('alert', undefined, SLOW)).toHaveTextContent('Ce classeur serait trop gros pour être rapporté ensuite.');
    expect(capture.files).toEqual([]);
  });
});

describe('the lines the host refuses (A-2.14-22)', () => {
  it('a name of tool with a semicolon or an ideographic comma: its line, its original and why; the same file corrected is brought back at once', LONG, async () => {
    const tools = ['Portail client', 'Messagerie'].map((name, index) => textOf('tool', index === 0 ? TOOL : STEP_NOTE, 'name', '', '', name));
    const list = { ...detailedTexts('all', tools), comments: [], flow_comments: [] };
    const refusal: FakeReply = {
      refused: 400, code: 'TRADUCTIONS_INVALIDES', message: 'Le classeur contient des traductions invalides.',
      details: { errors: [2, 3].map((line) => ({ line, language: 'en', code: 'VALEUR_INVALIDE', max: 300, message: `L${String(line)} : La valeur du champ EN n'est pas valide.` })) },
    };
    const { sent, onImported } = openDialog({ [GET]: { json: list }, [PUT]: [refusal, { json: { written: 2, ignored: [], unchanged: 0 } }] });
    const book = await downloaded();
    textsIn(book).getRow(2).getCell(TARGET).value = 'Portal; customer';
    textsIn(book).getRow(3).getCell(TARGET).value = 'メール、社内';
    const file = await fileOf(book);
    await bringBack(file);
    expect(await screen.findByRole('alert', undefined, SLOW)).toHaveTextContent('Le classeur contient des traductions invalides.');
    const lines = within(screen.getByTestId('translations-errors')).getAllByRole('listitem');
    expect(lines.map((line) => line.querySelector('bdi')?.textContent)).toEqual(['Portail client', 'Messagerie']);
    expect(lines[1]).toHaveTextContent(new RegExp("^L3 : La valeur du champ EN n'est pas valide\\..*Un nom d’outil ne contient ni virgule, ni point-virgule, ni retour à la ligne\\.$"));
    expect(screen.getByRole('dialog', { name: 'Traduire le projet' })).toBeInTheDocument();
    expect(onImported).not.toHaveBeenCalled();
    // The field is emptied: the browser gives the file of the same name again.
    expect([screen.getByTestId<HTMLInputElement>('translations-file').value, screen.getByTestId('translations-import')]).toEqual(['', expect.toBeEnabled()]);
    await bringBack(file);
    expect(await screen.findByTestId('translations-report', undefined, SLOW)).toHaveTextContent('2 traductions enregistrées.');
    expect(screen.queryByTestId('translations-errors')).not.toBeInTheDocument();
    expect(callsTo(sent, 'PUT', LIST_PATH)).toHaveLength(2);
  });

  it('hundreds of lines refused: the first ones in full, the numbers of the others', LONG, async () => {
    const errors = Array.from({ length: 205 }, (_, index) => ({ line: index + 2, message: `L${String(index + 2)} : trop long.` }));
    openDialog({ [GET]: { json: detailedTexts() }, [PUT]: { refused: 400, code: 'TRADUCTIONS_INVALIDES', message: 'Refus.', details: { errors } } });
    await bringBack(await fileOf(await downloaded()));
    const list = await screen.findByTestId('translations-errors', undefined, SLOW);
    expect(within(list).getAllByRole('listitem')).toHaveLength(201);
    expect(within(list).getAllByRole('listitem').at(-1)).toHaveTextContent('Et 5 autres : lignes 202-206');
  });
});

describe('a text written from right to left (AR-130)', () => {
  it('an Arabic original that starts as a formula stays a text in the workbook, comes back as it was, and is isolated in the report', LONG, async () => {
    const original = '=أداة 12';
    const list = { ...detailedTexts('all', [{ ...textOf('tool', TOOL, 'name', '', '', original), language: 'ar' }]), languages: ['ar', 'en'], comments: [], flow_comments: [] };
    const coverage = { ...COVERAGE, origin: 'ar', written: { ar: 5, en: 5 } };
    const { sent } = openDialog({ [GET]: { json: list }, [PUT]: { json: { written: 0, ignored: [{ line: 2, reason: 'TEXTE_MODIFIE' }], unchanged: 0 } } }, { languages: ['ar', 'en'], coverage });
    const book = await downloaded();
    const cell = textsIn(book).getRow(2).getCell(ORIGIN);
    expect([cell.value, cell.formula, cell.numFmt]).toEqual([original, undefined, '@']);
    textsIn(book).getRow(2).getCell(TARGET).value = '= Tool 12';
    await bringBack(await fileOf(book));
    const group = await screen.findByTestId('translations-ignored-TEXTE_MODIFIE', undefined, SLOW);
    expect((callsTo(sent, 'PUT', LIST_PATH)[0]?.body as RowsSent).rows[0]?.translations).toEqual({ ar: original, en: '= Tool 12' });
    expect(group.tagName).toBe('DETAILS');
    expect(within(group).getByText('1 ligne ignorée, texte modifié depuis le téléchargement : lignes 2')).toBeInTheDocument();
    expect(within(group).getByRole('listitem', { hidden: true })).toHaveTextContent(`Ligne 2 : ${original}`);
    expect(group.querySelector('bdi')?.textContent).toBe(original);
  });
});

describe('a refusal of the host is never silent (M-PAGE-3)', () => {
  const REFUSALS = [
    [403, 'ACCES_REFUSE', 'Accès refusé.'], [404, 'INTROUVABLE', 'Projet introuvable.'], [413, 'REQUETE_TROP_GROSSE', 'La requête est trop grosse.'], [503, 'BASE_INDISPONIBLE', 'La base ne répond pas.'],
  ] as const;

  it.each(REFUSALS)('%i %s at the download: its message, no file, the controls given back', async (refused, code, message) => {
    openDialog({ [GET]: { refused, code, message } });
    await userEvent.click(screen.getByTestId('translations-download'));
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(capture.files).toEqual([]);
    expect([screen.getByTestId('translations-download'), screen.getByTestId('translations-import'), screen.getByTestId('translations-content')]).toEqual([expect.toBeEnabled(), expect.toBeEnabled(), expect.toBeEnabled()]);
  });

  it.each(REFUSALS)('%i %s when the workbook is brought back: its message, no report, the map not read again, the controls given back', LONG, async (refused, code, message) => {
    const { onImported } = openDialog({ [GET]: { json: detailedTexts() }, [PUT]: { refused, code, message } });
    await bringBack(await fileOf(await downloaded()));
    expect(await screen.findByRole('alert', undefined, SLOW)).toHaveTextContent(message);
    expect(screen.queryByTestId('translations-report')).not.toBeInTheDocument();
    expect(onImported).not.toHaveBeenCalled();
    await waitFor(() => { expect(screen.getByTestId('translations-import')).toBeEnabled(); });
  });
});

describe('how far a language is written (cadrage 3.2)', () => {
  it('the map, the sheets and the notes apart, with what is to review, for the languages of the workbook', async () => {
    openDialog({}, { languages: ['fr', 'en', 'pt'] });
    const table = screen.getByRole('table', { name: 'Textes traduits' });
    const cells = () => within(table).getAllByRole('row').map((row) => [...row.children].map((cell) => cell.textContent.replace(/\s/gu, ' ')));
    expect(cells()).toEqual([['Langue', 'Carte', 'Fiches', 'Notes', 'À revoir'], ['English', '100 %', '0 %', 'aucun texte', '2']]);
    await userEvent.click(screen.getByTestId('translations-language-pt'));
    expect(cells()[2]).toEqual(['Português', '0 %', '0 %', 'aucun texte', '0']);
  });

  it('a card of the assistant never shows the map alone as the whole: the sheets beside, and what is to review', () => {
    openDialog({}, { assistant: true });
    expect(screen.getByTestId('translations-assistant-en').textContent.replace(/\s/gu, ' ')).toContain('Carte : 100 % · Fiches : 0 % · À revoir : 2');
  });

  it('a language whose sheets or notes alone are translated is ticked for the workbook', () => {
    openDialog({}, { languages: ['fr', 'en', 'pt', 'es'], coverage: { ...COVERAGE, written: { fr: 5 }, sheets: { total: 8, written: { fr: 8, pt: 1 } }, notes: { total: 3, written: { fr: 3, es: 1 } } } });
    expect(['en', 'pt', 'es'].map((code) => screen.getByTestId<HTMLInputElement>(`translations-language-${code}`).checked)).toEqual([false, true, true]);
  });
});
