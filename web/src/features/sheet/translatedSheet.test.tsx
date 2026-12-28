// translatedSheet.test.tsx
// The sheet read in the language the maps of the project are shown in, the interface in another one (3.6, lot 13, task 13.25): each text in its translation with its language, or as it was written with the mark of its language; the tools in the tint of their name of origin; the texts isolated from the direction of the page; what each role sees and is offered; a sheet that cannot be read says why in its panel.

import { fireEvent, screen, within } from '@testing-library/react';
import { callsTo } from '../../test/fakeApi.ts';
import { mountSheet } from '../../test/sheetPanel.tsx';
import { contentOf, documentOf, painPointOf, sheetViewOf } from '../../test/sheets.ts';
import { frenchSheet, inFrench, NO_PERMISSION, readTranslated, ROLES, translationOf } from '../../test/translatedSheet.tsx';
import { toolTint } from './model/tools.ts';

const validated = { number: 2, validated_at: '2026-12-01T10:00:00Z', validated_by: '0190a1b2-0000-7000-8000-00000000c001' };
/** The texts an element shows, each with the language it declares or takes from an element above it, « page » without one. */
const spoken = (root: HTMLElement) => [...root.querySelectorAll('bdi, [dir="auto"]')].map((text) => [text.textContent, text.closest(':not(html)[lang]')?.getAttribute('lang') ?? 'page']);
const marks = (root: HTMLElement) => within(root).queryAllByTestId('origin-mark').map((mark) => [mark.textContent, mark.getAttribute('title')]);
const buttonsOf = (root: HTMLElement) => within(root).queryAllByRole('button', { name: new RegExp('^(Corriger|Confirmer) la traduction') }).map((button) => button.getAttribute('aria-label'));

beforeEach(inFrench);

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the sheet read in the language shown of the process, the interface in French', () => {
  it('each text in its translation with its language, or as it was written with the mark of its language', async () => {
    await readTranslated(frenchSheet());
    expect(spoken(screen.getByTestId('sheet-read-purpose'))).toEqual([['依頼を確認する', 'ja']]);
    expect(marks(screen.getByTestId('sheet-read-purpose'))).toEqual([]);
    expect(spoken(screen.getByTestId('sheet-read-actor'))).toEqual([['Assistante', 'page']]);
    expect(marks(screen.getByTestId('sheet-read-actor'))).toEqual([['FR', 'Langue d’origine : français']]);
    const operations = within(screen.getByTestId('sheet-read-procedure')).getAllByRole('listitem');
    expect(operations.map((operation) => [spoken(operation), marks(operation)])).toEqual([
      [[['入力する', 'ja'], ['ポータル', 'ja']], []], [[['Classer', 'page']], [['FR', 'Langue d’origine : français']]],
    ]);
    // The nature is a word of the interface.
    expect(operations[1]).toHaveTextContent('Contrôler');
  });

  it('the tools in the tint of their name of origin, the ones not translated marked', async () => {
    await readTranslated(frenchSheet());
    const pills = [...screen.getByTestId('sheet-tool-pills').querySelectorAll('.tool-pill')];
    expect(pills.map((pill) => [pill.querySelector('bdi')?.textContent, pill.className.split(' ').at(-1)])).toEqual([
      ['Excel', `is-tint-${String(toolTint('Excel'))}`], ['ポータル', `is-tint-${String(toolTint('Portail'))}`],
    ]);
    expect(toolTint('ポータル')).not.toBe(toolTint('Portail'));
    expect(pills.map((pill) => marks(pill as HTMLElement).length)).toEqual([1, 0]);
  });

  it('the documents, the pain points and their action in the language shown', async () => {
    await readTranslated(frenchSheet());
    const input = screen.getByTestId('input-d1');
    expect(spoken(input)).toEqual([['見積書', 'ja'], ['手入力のやり直し', 'ja'], ['Relier les deux fichiers', 'page']]);
    expect(input).toHaveTextContent('signalé : 手入力のやり直し');
    expect(input).toHaveTextContent('Action : Relier les deux fichiers');
    expect(marks(input)).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Copier le nom « 見積書 »' })).toBeInTheDocument();
    expect(spoken(screen.getByTestId('output-d2'))).toEqual([['Facture', 'page']]);
  });

  it('the pain points of the step without a document too', async () => {
    const point = painPointOf('p2', { description: 'Attente du retour', source_language: 'fr' });
    await readTranslated(frenchSheet({ step_pain_points: [point], pain_point_translations: { p2: { description: { ja: translationOf('返事待ち') }, action: {} } } }));
    expect(spoken(screen.getByTestId('step-pain-p2'))).toEqual([['返事待ち', 'ja']]);
  });

  it('an operation and a tool in Arabic are isolated from the direction of the page, translated or not', async () => {
    const content = contentOf({ procedure: [{ id: 'o1', text: 'Saisir', tool: 'Portail', nature: null }], tools: 'Portail' });
    const arabic = { actor: null, purpose: null, tools: translationOf('البوابة'), free_text: null, procedure: [{ text: translationOf('إدخال (1) الطلب'), tool: translationOf('البوابة') }] };
    const { unmount } = await readTranslated(frenchSheet({ content, translations: { ar: arabic } }), {}, {}, 'ar');
    expect(spoken(screen.getByTestId('sheet-read-procedure'))).toEqual([['إدخال (1) الطلب', 'ar'], ['البوابة', 'ar']]);
    expect(spoken(screen.getByTestId('sheet-read-tools'))).toEqual([['البوابة', 'ar']]);
    unmount();
    // The sheet written in Arabic, read in its own language beside an interface in French.
    const own = contentOf({ actor: 'مساعد', purpose: 'مراجعة', free_text: 'ملاحظة', tools: 'البوابة', procedure: [{ id: 'o1', text: 'إدخال', tool: 'البوابة', nature: null }] });
    mountSheet({ 'GET /api/steps/s2/sheet': { json: sheetViewOf({ ...ROLES.reader, permissions: NO_PERMISSION, validated, language: 'ar', content: own }) } });
    const read = await screen.findByTestId('sheet-read');
    // The actor twice: the summary of the key facts says it when no number is filled.
    expect(spoken(read)).toEqual([['مساعد', 'ar'], ['مساعد', 'ar'], ['مراجعة', 'ar'], ['إدخال', 'ar'], ['البوابة', 'ar'], ['البوابة', 'ar'], ['ملاحظة', 'ar']]);
    expect(marks(read)).toEqual([]);
  });

});

describe('the panel out of the language of the sheet', () => {
  it('the text is read only out of its language: no field, the way back to it for who may fill the sheet', async () => {
    const { onShow } = await readTranslated(frenchSheet());
    expect(screen.queryByTestId('sheet-body')).toBeNull();
    expect(screen.getByTestId('sheet-panel').querySelectorAll('input, textarea, select')).toHaveLength(0);
    expect(screen.getByTestId('sheet-translated')).toHaveTextContent('Fiche affichée en japonais. Son texte d’origine se modifie en français.');
    fireEvent.click(screen.getByRole('button', { name: 'Afficher en français' }));
    expect(onShow).toHaveBeenCalledWith('fr');
    // The validation is no text: it stays.
    expect(screen.getByTestId('sheet-validate')).toBeInTheDocument();
  });

  it('a clarification asked, which is never translated, is marked with the language of the sheet', async () => {
    const { unmount } = await readTranslated(frenchSheet({ clarification_request: 'Précisez le délai' }));
    const note = screen.getByText('Précisez le délai').closest('.sheet-clarification') as HTMLElement;
    expect(marks(note)).toEqual([['FR', 'Langue d’origine : français']]);
    unmount();
    mountSheet({ 'GET /api/steps/s2/sheet': { json: frenchSheet({ clarification_request: 'Précisez le délai' }) } });
    expect(marks((await screen.findByText('Précisez le délai')).closest('.sheet-clarification') as HTMLElement)).toEqual([]);
  });

  it('a clarification is removed from any language, and written again in the language of the sheet alone', async () => {
    const asked = { clarification_request: 'Précisez le délai', permissions: { fill: true, validate: true, request_clarification: true, assign: true } };
    const { unmount } = await readTranslated(frenchSheet(asked));
    expect(screen.getByTestId('sheet-clarification-withdraw')).toBeEnabled();
    expect(screen.queryByTestId('sheet-clarification-edit')).toBeNull();
    unmount();
    mountSheet({ 'GET /api/steps/s2/sheet': { json: frenchSheet(asked) } });
    expect(await screen.findByTestId('sheet-clarification-edit')).toBeInTheDocument();
    expect(screen.getByTestId('sheet-clarification-withdraw')).toBeEnabled();
  });

  it('a validated sheet with nothing changed since is said validated, never a draft', async () => {
    await readTranslated(frenchSheet({ status: 'validated', validated }));
    expect(screen.getByTestId('sheet-read-validated')).toHaveTextContent('Version validée le 01/12/2026');
    expect(screen.queryByTestId('sheet-read-draft')).toBeNull();
  });

  it('in the language of the sheet, the form as before, without a mark nor a correction', async () => {
    mountSheet({ 'GET /api/steps/s2/sheet': { json: frenchSheet() } }, { translation: { projectId: 'pr1', language: 'fr', languages: ['fr', 'ja'], preferred: ['ja'], onShow: vi.fn() } });
    const body = await screen.findByTestId('sheet-body');
    expect(screen.getByTestId('sheet-purpose')).toHaveValue('Vérifier la demande');
    expect([marks(body), buttonsOf(body), screen.queryByTestId('sheet-translated')]).toEqual([[], [], null]);
  });
});

describe('what each role sees and is offered (grid of the roles)', () => {
  /** The validated version, as the host gives it to who does not see the draft: no identifier, no version, no witness of the sheet. */
  const published = frenchSheet({
    ...ROLES.reader, permissions: NO_PERMISSION, validated, sheet_id: null, version: null,
    content: contentOf({ purpose: 'Vérifier', tools: 'Portail', procedure: [{ text: 'Saisir', tool: null, nature: null }] }),
    translations: { ja: { actor: null, purpose: translationOf('確認する'), tools: translationOf('ポータル'), free_text: null, procedure: [{ text: translationOf('入力する'), tool: null }] } },
  });

  it('the facilitator corrects every text of the sheet, its tools, its documents and its pain points, never an empty one', async () => {
    await readTranslated(frenchSheet());
    expect(buttonsOf(screen.getByTestId('sheet-panel'))).toEqual([
      'Corriger la traduction : Acteur', 'Confirmer la traduction : Finalité', 'Corriger la traduction : Finalité',
      'Corriger la traduction : Devis', 'Confirmer la traduction : VIS-I001', 'Corriger la traduction : VIS-I001', 'Corriger la traduction : VIS-I001 · Action décidée',
      'Corriger la traduction : Opération 1', 'Corriger la traduction : Opération 2',
      'Corriger la traduction : Facture', 'Corriger la traduction : Excel', 'Corriger la traduction : Portail',
    ]);
    expect(screen.queryByTestId('sheet-read-free')).toBeNull();
  });

  it('the contributor of the lane corrects the texts of his sheet, not the names of tools, nor the document of another step', async () => {
    await readTranslated(frenchSheet({ ...ROLES.contributor }));
    expect(buttonsOf(screen.getByTestId('sheet-panel'))).toEqual([
      'Corriger la traduction : Acteur', 'Confirmer la traduction : Finalité', 'Corriger la traduction : Finalité',
      'Confirmer la traduction : VIS-I001', 'Corriger la traduction : VIS-I001', 'Corriger la traduction : VIS-I001 · Action décidée',
      'Corriger la traduction : Opération 1', 'Corriger la traduction : Opération 2', 'Corriger la traduction : Facture',
    ]);
    expect(screen.getAllByTestId('stale-mark')).toHaveLength(2);
  });

  it.each([['the contributor of another lane', ROLES.otherLane], ['the reader', ROLES.reader]])('%s reads the validated version, without a word, a mark « À revoir » nor a gesture of the draft', async (_who, role) => {
    await readTranslated({ ...published, ...role });
    const panel = screen.getByTestId('sheet-panel');
    expect(screen.getByTestId('sheet-read-purpose')).toHaveTextContent('確認する');
    expect([buttonsOf(panel), screen.queryAllByTestId('stale-mark'), screen.queryByTestId('sheet-translated'), screen.queryByTestId('sheet-foot-text')]).toEqual([[], [], null, null]);
    // The pain point read by all keeps its translation, its witness « to review » not shown.
    expect(screen.getByTestId('input-d1')).toHaveTextContent('手入力のやり直し');
  });

  it('beside the view in BPMN 2.0 the facilitator reads the translations and corrects nothing', async () => {
    await readTranslated(frenchSheet(), {}, { readOnly: true });
    expect(screen.getByTestId('sheet-read-purpose')).toHaveTextContent('依頼を確認する');
    expect([buttonsOf(screen.getByTestId('sheet-panel')), screen.queryAllByTestId('stale-mark'), screen.queryByTestId('sheet-translated')]).toEqual([[], [], null]);
  });

  it('a document of the step is the only one its contributor corrects', async () => {
    const own = documentOf('d9', { name: 'Bordereau', step_id: 's2', direction: 'input' });
    await readTranslated(frenchSheet({ ...ROLES.contributor, inputs: [{ document: own, producer: null, near: false, used: true, use: null }], pain_points: [] }));
    expect(buttonsOf(screen.getByTestId('input-d9'))).toEqual(['Corriger la traduction : Bordereau']);
  });
});

describe('a sheet that cannot be read', () => {
  it('says why in its panel, with no draft invented, and is read again when asked', async () => {
    const { sent, record } = mountSheet({ 'GET /api/steps/s2/sheet': [{ refused: 503, code: 'BASE_INDISPONIBLE', message: 'La base ne répond pas.' }, { json: sheetViewOf() }] });
    expect(await screen.findByRole('alert')).toHaveTextContent('La base ne répond pas.');
    expect([screen.queryByTestId('sheet-body'), screen.queryByTestId('sheet-read'), screen.queryByTestId('sheet-loading')]).toEqual([null, null, null]);
    expect(record.notes).toEqual([['La base ne répond pas.', 'error']]);
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    await screen.findByTestId('sheet-body');
    expect(callsTo(sent, 'GET', '/api/steps/s2/sheet')).toHaveLength(2);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
