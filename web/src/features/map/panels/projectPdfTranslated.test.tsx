// projectPdfTranslated.test.tsx
// The PDF of a French project shown in Japanese, asked from its dialog as a person does (lot 13, 13.28): the sheets, the plan, the rules and the description in Japanese, one field left in French written so, no mark of a translation; the Japanese font read only when a text asks it; what the host gives to a reader or to a contributor of another lane written and nothing more; an Arabic project written without a fault; a free text of 30 000 characters over its pages; a refusal of the host or a font that cannot be read said in the dialog, nothing saved, the button back.

import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { i18next, loadLanguage } from '../../../shared/i18n/i18n.ts';
import type { PmapDocument, PmapSheet } from '../../../shared/pmap.ts';
import { captureDownloads } from '../../../test/downloads.ts';
import { memoryStorage, renderMapScreen, sourceOf } from '../../../test/editor.tsx';
import { callsTo, fakeApi, type FakeRoutes, type SentCall } from '../../../test/fakeApi.ts';
import { MAP_ID, PROJECT_ID } from '../../../test/maps.ts';
import { pdfLines, pdfPages, type PdfLine } from '../../../test/pdf.ts';
import { MARKS, serveFonts, stubDrawing, TRANSLATED_COPY, TRANSLATED_DETAIL, TRANSLATED_MAP, TRANSLATED_RULES, translatedRoutes, UNTRANSLATED } from '../../../test/translatedProject.ts';
import { PDF_MARGIN } from '../export/pdf.ts';
import { createMapEditor } from '../state/editor.ts';

const PMAP = `/api/maps/${MAP_ID}/pmap`;
const RULES = `/api/projects/${PROJECT_ID}/rules`;
const PLAN = `/api/maps/${MAP_ID}/action-plan`;

let downloads: ReturnType<typeof captureDownloads>;

beforeEach(async () => {
  await i18next.changeLanguage('fr');
  await loadLanguage('ja');
  downloads = captureDownloads();
  stubDrawing();
});

afterEach(() => {
  downloads.restore();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** The map shown in a language, its dialog open, the host and the fonts answering as asked. */
async function dialogOf(shown: string, routes: FakeRoutes = {}, refused: Parameters<typeof serveFonts>[0] = {}): Promise<{ sent: SentCall[]; fonts: ReturnType<typeof serveFonts>; dialog: HTMLElement }> {
  const sent = fakeApi(translatedRoutes(routes));
  const fonts = serveFonts(refused);
  const editor = createMapEditor({ source: sourceOf(TRANSLATED_MAP), storage: memoryStorage() });
  renderMapScreen({ mapId: MAP_ID, editor });
  await screen.findByTestId('map-canvas');
  act(() => {
    editor.store.getState().show({ language: shown, origin: 'fr', locked: false });
    editor.floating.getState().open({ kind: 'project-pdf' });
  });
  sent.length = 0;
  return { sent, fonts, dialog: screen.getByTestId('project-pdf') };
}

const create = async (dialog: HTMLElement): Promise<void> => {
  await userEvent.click(within(dialog).getByTestId('project-pdf-confirm'));
};

/** The only file saved, read back once: its lines page by page, their texts, its whole text without its blanks, the number of its images. */
interface Read {
  readonly pages: PdfLine[][];
  readonly texts: readonly string[];
  readonly whole: string;
  readonly images: number;
}
async function savedText(): Promise<string> {
  await vi.waitFor(() => { expect(downloads.files).toHaveLength(1); }, { timeout: 90_000, interval: 100 });
  return new TextDecoder('latin1').decode(await downloads.files[0]?.content.arrayBuffer());
}
async function saved(): Promise<Read> {
  const pdf = await savedText();
  const pages = pdfLines(pdf);
  const texts = pages.flat().map((line) => line.text);
  return { pages, texts, whole: squeezed(texts.join('')), images: pdfPages(pdf).flatMap((page) => page.images).length };
}
const squeezed = (text: string): string => text.replace(/\s/g, '');

describe('the PDF of a French project shown in Japanese', { timeout: 120_000 }, () => {
  /** The document made once for the tests that read it: its writing and its reading are long. */
  let made: Promise<Read & { readonly sent: readonly SentCall[]; readonly asked: ReturnType<typeof serveFonts>['asked']; readonly closed: boolean }> | undefined;
  const japanese = () => (made ??= (async () => {
    const { sent, fonts, dialog } = await dialogOf('ja');
    await create(dialog);
    return { ...await saved(), sent, asked: fonts.asked, closed: screen.queryByTestId('project-pdf') === null };
  })());

  it('writes the sheets, the plan, the rules and the description in Japanese, and in French the field not translated', async () => {
    const { texts, whole, sent, closed } = await japanese();
    expect(texts).toEqual(expect.arrayContaining(['給与', '毎月の給与計算。', '担当者', '時間表を開く', '二十五日までに行う。', '勤務時間表', '会計担当', '給与ソフト, Excel']));
    // The plan: a description and an action in Japanese, an action left in French, the owner as written.
    expect(texts).toEqual(expect.arrayContaining(['二重入力', '抽出を読む', '提出の遅れ', 'Service paie']));
    expect(whole).toContain(squeezed(UNTRANSLATED.purpose));
    expect(whole).toContain(squeezed(UNTRANSLATED.action));
    // Nothing of what is translated is left in French.
    for (const french of ['Gestionnaire', 'Ouvrir le relevé', 'Avant le 25 du mois.', 'Comptable', 'La paie du mois.', 'Saisie en double', 'Relevé en retard', 'Logiciel de paie']) expect(whole, french).not.toContain(squeezed(french));
    // The rules in the language of the process, and not in that of the interface.
    expect(callsTo(sent, 'GET', RULES).map((call) => call.query.get('language'))).toEqual(['ja']);
    expect(texts).toEqual(expect.arrayContaining([`PRET-001 ${TRANSLATED_RULES.titles.ja}`, TRANSLATED_RULES.texts.ja]));
    // The titles are those of the interface.
    expect(texts).toEqual(expect.arrayContaining(['Acteur', 'Finalité', 'Déroulé', 'Plan d’actions', 'Annexe : règles citées']));
    // The copy is asked for a pdf, never for the 3.5; the dialog closes once the file is saved.
    expect(callsTo(sent, 'GET', PMAP).map((call) => call.query.toString())).toEqual(['purpose=pdf']);
    expect(closed).toBe(true);
  });

  it('writes no mark of a translation nor of a review, never « undefined », and no box for a character', async () => {
    const { whole, images } = await japanese();
    for (const word of [...MARKS, 'undefined', 'null', '\u25A1', '\uFFFD']) expect(whole, word).not.toContain(squeezed(word));
    // Every text is read back by the table of its font: a character without a glyph would be missing from it; and none is drawn, the map alone is an image.
    expect(images).toBe(1);
  });

  it('reads the Japanese font only when a text asks it, once a face, after the content', async () => {
    const { asked } = await japanese();
    expect(asked.map((face) => face.reduced)).toEqual([false, false, true, true]);
    expect(Math.min(...asked.filter((face) => face.reduced).map((face) => face.after))).toBeGreaterThanOrEqual(5);
  });

  it('shown in French, writes the French texts and never reads the Japanese font', async () => {
    const { sent, fonts, dialog } = await dialogOf('fr', { [`GET ${RULES}`]: { json: TRANSLATED_RULES.fr } });
    await create(dialog);
    expect((await saved()).texts).toEqual(expect.arrayContaining(['Gestionnaire', UNTRANSLATED.purpose, 'Ouvrir le relevé', 'La paie du mois.', 'Logiciel de paie, Excel']));
    expect(fonts.asked.map((face) => face.reduced)).toEqual([false, false]);
    expect(callsTo(sent, 'GET', RULES).map((call) => call.query.get('language'))).toEqual(['fr']);
  });

  it('without the sheets, the description is still in Japanese: read with the view of the map, no event of export', async () => {
    const { sent, dialog } = await dialogOf('ja');
    await userEvent.click(within(dialog).getByTestId('project-pdf-sheets'));
    await create(dialog);
    expect((await saved()).texts).toContain('毎月の給与計算。');
    expect(callsTo(sent, 'GET', PMAP).map((call) => call.query.toString())).toEqual(['purpose=view']);
  });
});

describe('what the host gives, and nothing more', { timeout: 120_000 }, () => {
  /** The copy the host writes for a person who may not read a draft, after the origin of the project went from French to Japanese: the validated sheet alone, in the language of the file. */
  const VALIDATED: PmapSheet = { actor: '担当者', actor_translations: { fr: 'Gestionnaire' }, purpose: 'Établir la paie du mois' };
  const DRAFT = 'BROUILLON SECRET';
  const TURNED: PmapDocument = {
    ...TRANSLATED_COPY, project: { ...TRANSLATED_COPY.project, name: '給与', language: 'ja', translations: { fr: 'Paie' }, description: '毎月の給与計算。', description_translations: { fr: 'La paie du mois.' } },
    map: { lanes: [], steps: [{ id: 'PAI-E001', lane: 'c1', label: '勤務時間を入力する', sheet: VALIDATED }] },
  };

  it.each([['reader', 'ja', '担当者'], ['reader', 'fr', 'Gestionnaire'], ['contributor', 'ja', '担当者'], ['contributor', 'fr', 'Gestionnaire']] as const)(
    'a %s of another lane, the project turned to Japanese, shown in %s: the validated text, no word of the draft, the draft asked nowhere', async (role, shown, actor) => {
      const { sent, dialog } = await dialogOf(shown, {
        [`GET /api/projects/${PROJECT_ID}`]: { json: { ...TRANSLATED_DETAIL, role, source_language: 'ja', name: '給与', name_translations: { fr: 'Paie' }, description: '毎月の給与計算。' } },
        [`GET ${PMAP}`]: { text: JSON.stringify(TURNED) },
        // What the page must never read for a file: the sheet of a step, which holds the draft for those who may see it.
        'GET /api/steps/a/sheet': { json: { content: { free_text: DRAFT } } },
      });
      await create(dialog);
      const { texts, whole } = await saved();
      expect(texts).toEqual(expect.arrayContaining([actor, 'Établir la paie du mois']));
      expect(whole).not.toContain(squeezed(DRAFT));
      expect(sent.filter((call) => call.path.startsWith('/api/steps/'))).toEqual([]);
      expect(callsTo(sent, 'GET', PMAP).every((call) => call.query.get('compatible_35') === null)).toBe(true);
    });
});

describe('the texts that are hard to write', { timeout: 120_000 }, () => {
  it('an Arabic translation is written without a fault, its lines drawn as they are read', async () => {
    const sheet: PmapSheet = { ...TRANSLATED_COPY.map.steps?.[0]?.sheet, actor: 'Gestionnaire', actor_translations: { ar: 'مدير الرواتب' }, tools: 'Excel', rules: [] };
    const { dialog } = await dialogOf('ar', { [`GET ${PMAP}`]: { text: JSON.stringify({ ...TRANSLATED_COPY, map: { lanes: [], steps: [{ id: 'PAI-E001', lane: 'c1', label: 'x', sheet }] } }) } });
    await create(dialog);
    const { texts, images } = await saved();
    // Its purpose has no Arabic translation: written in French, as text; the Arabic line is one more image than the map.
    expect(texts).toContain(UNTRANSLATED.purpose);
    expect(texts).not.toContain('Gestionnaire');
    expect(images).toBeGreaterThan(1);
  });

  it('a translated free text of 30 000 characters runs over its pages whole, its title repeated, nothing past the foot', async () => {
    const sentence = '作業の前に時間表を確認して、担当者に渡します。';
    const long = Array.from({ length: Math.ceil(30_000 / sentence.length) }, () => sentence).join('').slice(0, 30_000);
    const sheet: PmapSheet = { free_text: 'Texte.', free_text_translations: { ja: long } };
    const { dialog } = await dialogOf('ja', { [`GET ${PMAP}`]: { text: JSON.stringify({ ...TRANSLATED_COPY, map: { lanes: [], steps: [{ id: 'PAI-E001', lane: 'c1', label: 'x', sheet }] } }) } });
    await userEvent.click(within(dialog).getByTestId('project-pdf-plan'));
    await create(dialog);
    // Read text by text, not joined into lines: each line of the body is one run of the Japanese font.
    const pages = pdfPages(await savedText()).map((page) => page.texts);
    const holding = pages.filter((page) => page.some((text) => text.size === 10 && text.text.includes('時間表')));
    expect(holding.length).toBeGreaterThan(5);
    const body = holding.flatMap((page) => page.filter((text) => text.size === 10 && text.y > PDF_MARGIN + 17 && text.y < 297 - PDF_MARGIN - 6).map((text) => text.text)).join('');
    expect(body).toHaveLength(long.length);
    expect(body).toBe(long);
    expect(holding.slice(1).every((page) => page.some((text) => text.text.endsWith('(suite)')))).toBe(true);
  });
});

describe('a failure stops the export before any file and is said in the dialog', { timeout: 120_000 }, () => {
  const failed = async (dialog: HTMLElement, message: string | RegExp) => {
    expect(await within(dialog).findByRole('alert', undefined, { timeout: 60_000 })).toHaveTextContent(message);
    expect(downloads.files).toEqual([]);
    expect(within(dialog).queryByRole('progressbar')).toBeNull();
    expect(within(dialog).getByTestId('project-pdf-confirm')).toBeEnabled();
  };

  it.each([
    ['the copy', PMAP, 403, 'ACCES_REFUSE', 'Cette carte ne vous est pas ouverte.'],
    ['the plan', PLAN, 404, 'INTROUVABLE', 'La carte est introuvable.'],
    ['the rules', RULES, 503, 'INDISPONIBLE', 'Le serveur est occupé.'],
    ['the project', `/api/projects/${PROJECT_ID}`, 404, 'INTROUVABLE', 'Le projet est introuvable.'],
  ] as const)('%s refused by the host: its message, nothing saved, the button back', async (_what, path, status, code, message) => {
    const { dialog } = await dialogOf('ja', { [`GET ${path}`]: { refused: status, code, message } });
    await create(dialog);
    await failed(dialog, message);
  });

  it.each([404, 503])('the Japanese font answered by %i: no document of empty boxes, the failure said, then the file once the font is back', async (status) => {
    const { fonts, dialog } = await dialogOf('ja', {}, { reduced: status });
    await create(dialog);
    await failed(dialog, 'L’export a échoué. Réessayer dans un instant.');
    fonts.heal();
    await create(dialog);
    expect((await saved()).texts).toContain('担当者');
  });
});
