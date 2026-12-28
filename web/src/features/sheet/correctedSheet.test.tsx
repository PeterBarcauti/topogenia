// correctedSheet.test.tsx
// The translation of a text of the sheet corrected and confirmed from the sheet read in the language shown (3.6, lot 13, task 13.25): each text by the one route of the host with the version of what bears it, a translation to review confirmed in one click, the actor that follows its lane and an empty text never offered, a refusal said in the dialog with the typing kept.

import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Schema } from '../../api/client.ts';
import { callsTo, heldReply, type SentCall } from '../../test/fakeApi.ts';
import { PROJECT_ID } from '../../test/maps.ts';
import { mountSheet } from '../../test/sheetPanel.tsx';
import { contentOf, documentOf, inputOf, sheetViewOf } from '../../test/sheets.ts';
import { EXCEL, frenchSheet, inFrench, PORTAL, readTranslated, ROLES, translationOf } from '../../test/translatedSheet.tsx';

const route = (type: string, id: string) => `/api/projects/${PROJECT_ID}/translations/${type}/${id}`;
const written = { json: { type: 'sheet', id: 'f1', field: 'purpose', language: 'fr', original: 'Vérifier', translations: {}, version: 7, written: 1 } };
const sentTo = (sent: readonly SentCall[], path: string) => callsTo(sent, 'PUT', path).map((call) => [call.body, call.headers.get('If-Match')]);
const type = (testId: string, value: string) => {
  fireEvent.change(screen.getByTestId(testId), { target: { value } });
};
const press = (name: string) => {
  fireEvent.click(screen.getByRole('button', { name }));
};

beforeEach(inFrench);

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('a translation to review', () => {
  it('is confirmed in one click, its text unchanged, with the version of the sheet; the sheet is read again without its mark', async () => {
    const confirmed = frenchSheet({ translations: { ja: { actor: null, purpose: translationOf('依頼を確認する'), tools: null, free_text: null, procedure: [] } } });
    const { sent, record } = await readTranslated(frenchSheet(), {
      'GET /api/steps/s2/sheet': [{ json: frenchSheet() }, { json: confirmed }], [`PUT ${route('sheet', 'f1')}`]: written,
    });
    expect(screen.getByTestId('sheet-read-purpose')).toHaveTextContent('À revoir');
    press('Confirmer la traduction : Finalité');
    await waitFor(() => {
      expect(screen.getByTestId('sheet-read-purpose')).not.toHaveTextContent('À revoir');
    });
    expect(sentTo(sent, route('sheet', 'f1'))).toEqual([[{ field: 'purpose', translations: { ja: '依頼を確認する' } }, '"7"']]);
    // The canvas and the plan read the same texts: the map is read again.
    expect(record.events).toContain('map');
  });

  it('is confirmed from its dialog too, whose « Enregistrer » waits for a change', async () => {
    const { sent } = await readTranslated(frenchSheet(), { [`PUT ${route('sheet', 'f1')}`]: written });
    press('Corriger la traduction : Finalité');
    expect(screen.getByTestId('manual-translations')).toHaveTextContent('Traductions de « Finalité »');
    expect(screen.getByTestId('manual-translations-original')).toHaveTextContent('Vérifier la demande');
    expect(screen.getByTestId('manual-translations')).toHaveTextContent('À revoir : le texte d’origine a changé depuis.');
    expect(screen.getByTestId('manual-translations-save')).toBeDisabled();
    fireEvent.click(screen.getByTestId('manual-translations-confirm-ja'));
    await waitFor(() => {
      expect(screen.queryByTestId('manual-translations')).toBeNull();
    });
    expect(sentTo(sent, route('sheet', 'f1'))).toEqual([[{ field: 'purpose', translations: { ja: '依頼を確認する' } }, '"7"']]);
  });
});

describe('« À revoir »', () => {
  /** Everything to review: the purpose, both documents, the pain point, the tool. */
  const toReview = (rights: Partial<Schema<'SheetView'>>) => frenchSheet({
    ...rights, cited_tools: [EXCEL, { ...PORTAL, translations: { ja: translationOf('ポータル', true) } }],
    document_translations: { d1: { ja: translationOf('見積書', true) }, d2: { ja: translationOf('請求書', true) } },
  });
  const marks = () => screen.queryAllByText(new RegExp('^À revoir')).length;
  const confirmations = () => screen.queryAllByRole('button', { name: new RegExp('^Confirmer la traduction') }).map((button) => button.getAttribute('aria-label') ?? button.textContent);

  it('is told to a contributor on what he may confirm alone: neither a tool nor the document of another step', async () => {
    await readTranslated(toReview(ROLES.contributor));
    expect(confirmations()).toEqual(['Finalité', 'VIS-I001', 'Facture'].map((name) => `Confirmer la traduction : ${name}`));
    expect(marks()).toBe(3);
    expect(screen.getByTestId('sheet-tool-pills')).not.toHaveTextContent('À revoir');
  });

  it('is told to the facilitator on each of them, each with its button', async () => {
    await readTranslated(toReview(ROLES.facilitator));
    expect(confirmations()).toHaveLength(5);
    expect(marks()).toBe(5);
  });
});

describe('a tool', () => {
  it('to review is confirmed from its pill, by the version of the tool', async () => {
    const stale = { ...PORTAL, translations: { ja: translationOf('ポータル', true) } };
    const { sent } = await readTranslated(frenchSheet({ cited_tools: [EXCEL, stale] }), { [`PUT ${route('tool', 't2')}`]: written });
    const pills = [...screen.getByTestId('sheet-tool-pills').querySelectorAll('.tool-pill')];
    expect(pills.map((pill) => pill.textContent.includes('À revoir'))).toEqual([false, true]);
    press('Confirmer la traduction : Portail');
    await waitFor(() => {
      expect(sentTo(sent, route('tool', 't2'))).toEqual([[{ field: 'name', translations: { ja: 'ポータル' } }, '"4"']]);
    });
  });
});

describe('what is never offered', () => {
  it('the actor named as its lane follows it: read only, said in a few words, no button; an empty text has none either', async () => {
    const content = contentOf({ actor: 'Commercial', purpose: null, free_text: null });
    const translations = { ja: { actor: translationOf('営業'), purpose: null, tools: null, free_text: null, procedure: [] } };
    await readTranslated(frenchSheet({ content, translations, inputs: [], outputs: [], cited_tools: [] }));
    expect(screen.getByTestId('sheet-read-actor')).toHaveTextContent('営業');
    expect(screen.getByTestId('sheet-read-actor')).toHaveTextContent('Suit le nom du couloir, qui se traduit sur la carte.');
    expect(screen.queryAllByRole('button', { name: new RegExp('la traduction') })).toEqual([]);
    expect([screen.queryByTestId('sheet-read-purpose'), screen.queryByTestId('sheet-read-free')]).toEqual([null, null]);
  });

  it('the actor whose name differs by one space or by its case is a text of its own', async () => {
    await readTranslated(frenchSheet({ content: contentOf({ actor: 'commercial' }) }));
    expect(screen.getByRole('button', { name: 'Corriger la traduction : Acteur' })).toBeInTheDocument();
    expect(screen.getByTestId('sheet-read-actor')).not.toHaveTextContent('Suit le nom du couloir');
  });
});

describe('a correction by the route of the host', () => {
  const cases: readonly [string, string, string, string, string][] = [
    ['Corriger la traduction : Acteur', 'sheet', 'f1', 'actor', '"7"'],
    ['Corriger la traduction : Opération 2', 'operation', 'o2', 'text', '"7"'],
    ['Corriger la traduction : Facture', 'document', 'd2', 'name', '"5"'],
    ['Corriger la traduction : VIS-I001', 'pain_point', 'p1', 'description', '"6"'],
    ['Corriger la traduction : VIS-I001 · Action décidée', 'pain_point', 'p1', 'action', '"6"'],
    ['Corriger la traduction : Portail', 'tool', 't2', 'name', '"4"'],
  ];
  it.each(cases)('%s', async (button, kind, id, field, version) => {
    const { sent } = await readTranslated(frenchSheet(), { [`PUT ${route(kind, id)}`]: written });
    press(button);
    type('manual-translations-ja', '  新しい訳 ');
    fireEvent.click(screen.getByTestId('manual-translations-save'));
    await waitFor(() => {
      expect(screen.queryByTestId('manual-translations')).toBeNull();
    });
    expect(sentTo(sent, route(kind, id))).toEqual([[{ field, translations: { ja: '新しい訳' } }, version]]);
  });

  it('a field emptied deletes the translation: the host reads an empty text as none', async () => {
    const { sent } = await readTranslated(frenchSheet(), { [`PUT ${route('sheet', 'f1')}`]: written });
    press('Corriger la traduction : Finalité');
    type('manual-translations-ja', '');
    fireEvent.click(screen.getByTestId('manual-translations-save'));
    await waitFor(() => {
      expect(sentTo(sent, route('sheet', 'f1'))).toEqual([[{ field: 'purpose', translations: { ja: '' } }, '"7"']]);
    });
  });

  it('a long text takes several lines and the bound of its field', async () => {
    await readTranslated(frenchSheet({ content: contentOf({ purpose: 'Vérifier', free_text: 'Notes\nsur deux lignes' }) }));
    press('Corriger la traduction : Description libre de l’étape');
    const field = screen.getByTestId('manual-translations-ja');
    expect([field.tagName, field.getAttribute('maxlength'), field.getAttribute('lang')]).toEqual(['TEXTAREA', '30000', 'ja']);
  });
});

describe('beside the sheet', () => {
  it('Escape closes the dialog and leaves the sheet open', async () => {
    const { record } = await readTranslated(frenchSheet());
    await userEvent.click(screen.getByRole('button', { name: 'Corriger la traduction : Finalité' }));
    await userEvent.keyboard('{Escape}');
    expect([screen.queryByTestId('manual-translations'), screen.queryByTestId('sheet-read') !== null, record.events]).toEqual([null, true, []]);
  });

  it('in the form, a document written in another language is corrected after what is typed has left', async () => {
    const quote = documentOf('d1', { name: '見積書', source_language: 'ja', version: 3 });
    const view = frenchSheet({ inputs: [inputOf(quote, { used: true })], pain_points: [], document_translations: { d1: { fr: translationOf('Offre') } } });
    const { sent } = mountSheet({
      'GET /api/steps/s2/sheet': { json: view }, 'PUT /api/steps/s2/sheet': { json: { ...view, version: 8 } }, [`PUT ${route('document', 'd1')}`]: written,
    }, { translation: { projectId: PROJECT_ID, language: 'fr', languages: ['fr', 'ja'], preferred: ['fr'], onShow: vi.fn() } });
    fireEvent.change(await screen.findByTestId('sheet-purpose'), { target: { value: 'Contrôler la demande' } });
    expect(screen.getByRole('checkbox', { name: 'Utiliser « Offre »' }).closest('label')?.querySelector('button')).toBeNull();
    press('Corriger la traduction : 見積書');
    type('manual-translations-fr', 'Devis');
    fireEvent.click(screen.getByTestId('manual-translations-save'));
    await waitFor(() => {
      expect(screen.queryByTestId('manual-translations')).toBeNull();
    });
    expect(sent.filter((call) => call.method === 'PUT').map((call) => call.path)).toEqual(['/api/steps/s2/sheet', route('document', 'd1')]);
    expect(sentTo(sent, route('document', 'd1'))).toEqual([[{ field: 'name', translations: { fr: 'Devis' } }, '"3"']]);
  });
});

describe('a refusal (never silent, never a typing lost)', () => {
  it('is said in the dialog, which stays open with what was typed, its buttons given back', async () => {
    const answer = heldReply();
    const { sent, record } = await readTranslated(frenchSheet(), { [`PUT ${route('sheet', 'f1')}`]: answer.reply });
    press('Corriger la traduction : Finalité');
    type('manual-translations-ja', '新しい訳');
    fireEvent.click(screen.getByTestId('manual-translations-save'));
    expect(screen.getByTestId('manual-translations-save')).toBeDisabled();
    await act(async () => {
      answer.give({ refused: 403, code: 'ACCES_REFUSE', message: 'Votre rôle ne permet pas ce geste.' });
      await Promise.resolve();
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('Votre rôle ne permet pas ce geste.');
    expect(screen.getByTestId('manual-translations')).toContainElement(screen.getByRole('alert'));
    expect(screen.getByTestId('manual-translations-ja')).toHaveValue('新しい訳');
    expect(screen.getByTestId('manual-translations-save')).toBeEnabled();
    expect(record.notes).toEqual([]);
    expect(callsTo(sent, 'GET', '/api/steps/s2/sheet')).toHaveLength(1);
  });

  it('a conflict reads the sheet again under the dialog: what was typed leaves with the new version, a language left as it was is not sent back', async () => {
    const before = frenchSheet({ translations: { en: textOnly('Check'), ja: textOnly('確認') } });
    const after = frenchSheet({ version: 9, translations: { en: textOnly('Check the request'), ja: textOnly('確認') } });
    const { sent } = await readTranslated(before, {
      'GET /api/steps/s2/sheet': [{ json: before }, { json: after }],
      [`PUT ${route('sheet', 'f1')}`]: [{ refused: 409, code: 'CONFLIT_VERSION', message: 'La fiche a changé entre-temps.' }, written],
    });
    press('Corriger la traduction : Finalité');
    type('manual-translations-ja', '新しい訳');
    fireEvent.click(screen.getByTestId('manual-translations-save'));
    expect(await screen.findByRole('alert')).toHaveTextContent('La fiche a changé entre-temps.');
    await waitFor(() => {
      expect(screen.getByTestId('manual-translations-en')).toHaveValue('Check the request');
    });
    expect(screen.getByTestId('manual-translations-ja')).toHaveValue('新しい訳');
    fireEvent.click(screen.getByTestId('manual-translations-save'));
    await waitFor(() => {
      expect(screen.queryByTestId('manual-translations')).toBeNull();
    });
    expect(sentTo(sent, route('sheet', 'f1'))).toEqual([
      [{ field: 'purpose', translations: { ja: '新しい訳' } }, '"7"'], [{ field: 'purpose', translations: { ja: '新しい訳' } }, '"9"'],
    ]);
  });

  it('a text gone while its dialog is open leaves the dialog with what was typed', async () => {
    const emptied = sheetViewOf({ ...ROLES.facilitator, language: 'fr', sheet_id: 'f1', version: 8, content: contentOf({ actor: 'Assistante' }) });
    await readTranslated(frenchSheet(), {
      'GET /api/steps/s2/sheet': [{ json: frenchSheet() }, { json: emptied }],
      [`PUT ${route('sheet', 'f1')}`]: { refused: 409, code: 'CONFLIT_VERSION', message: 'La fiche a changé entre-temps.' },
    });
    press('Corriger la traduction : Finalité');
    type('manual-translations-ja', '新しい訳');
    fireEvent.click(screen.getByTestId('manual-translations-save'));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByTestId('sheet-read-purpose')).toBeNull();
    });
    expect(screen.getByTestId('manual-translations-ja')).toHaveValue('新しい訳');
  });

  it('a confirmation refused is said in a notification, its mark kept', async () => {
    const { record } = await readTranslated(frenchSheet(), { [`PUT ${route('sheet', 'f1')}`]: { refused: 400, code: 'VALEUR_INVALIDE', message: 'Traduction refusée.' } });
    press('Confirmer la traduction : Finalité');
    await waitFor(() => {
      expect(record.notes).toEqual([['Traduction refusée.', 'error']]);
    });
    expect(screen.getByTestId('sheet-read-purpose')).toHaveTextContent('À revoir');
  });
});

/** The translations of a sheet whose purpose alone is translated. */
function textOnly(purpose: string): Schema<'SheetTranslationView'> {
  return { actor: null, purpose: translationOf(purpose), tools: null, free_text: null, procedure: [] };
}
