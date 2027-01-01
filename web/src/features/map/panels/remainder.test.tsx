// remainder.test.tsx
// The panel of the remainder and the dialog of what was stored: its sections, the choice « Affecter à… », the deletion, « Terminer », the sheet read only, a reader, the keys (annex B 2.9, B-2.5-04).

import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Schema } from '../../../api/client.ts';
import { i18next, loadLanguage } from '../../../shared/i18n/i18n.ts';
import { settleTexts, showEditor } from '../../../test/editor.tsx';
import { callsTo, fakeApi } from '../../../test/fakeApi.ts';
import { frameOf, PROJECT_ID, replyOf, sampleMap, stepOf } from '../../../test/maps.ts';
import { EMPTY_RULES, rulesStore } from '../../rules/rulesStore.ts';

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const remainder: Partial<Schema<'FrameView'>> = {
  documents: [{ id: 'o', name: 'Devis', direction: 'output', used_by: ['VIS-E004'] }, { id: 'i', name: 'Demande', direction: 'input', used_by: [] }],
  usages: [{ document_id: 'u', name: 'Bon de commande', producer_code: 'VIS-E001' }],
  pain_points: [{ id: 'p', code: 'IRR-001', description: 'Ressaisie', status: 'reported' }],
};

/** A map whose frame holds s2 and a new step s5 with the remainder, unless told otherwise. */
function framed(overrides: Partial<Schema<'MapView'>> = {}): Schema<'MapView'> {
  const map = sampleMap({ dissolution: frameOf(['s5', 's2'], remainder), ...overrides });
  return { ...map, steps: [...map.steps, stepOf('s5', 'l2', 1, { code: 'VIS-E005', label: 'Chiffrer' })] };
}

/** The map shown, its panel opened by the label of the frame, found in the workspace of this editor. */
async function openPanel(overrides: Partial<Schema<'MapView'>> = {}) {
  const shown = await showEditor(framed(overrides));
  fireEvent.click(within(shown.canvas).getByTestId('dissolution-label'));
  return { ...shown, panel: within(shown.canvas.closest('.map-workspace') as HTMLElement).getByTestId('remainder-panel') };
}

describe('the panel of the remainder (B-2.9-24 to B-2.9-28)', () => {
  it('is docked on the right of the canvas, titled with the dissolved step, its sections in order', async () => {
    const { panel } = await openPanel();
    expect(panel).toHaveClass('side-panel');
    // In its frame, which resizes and folds (spec 3.0 section 15.2).
    expect(panel.closest('.side-dock')?.parentElement).toHaveClass('map-workspace');
    expect(within(panel).getByRole('heading', { level: 2 })).toHaveTextContent('Reliquat de VIS-E009 « Préparer la commande »');
    expect(within(panel).getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)).toEqual(['Documents produits et reçus', 'Documents reçus d’autres étapes', 'Irritants']);
    expect(within(panel).getByTestId('remainder-document-o')).toHaveTextContent('Devis · produit · utilisé par VIS-E004');
    expect(within(panel).getByTestId('remainder-document-i')).toHaveTextContent('Demande · reçu de l’extérieur');
    expect(within(panel).getByTestId('remainder-usage-u')).toHaveTextContent('Bon de commande · produit par VIS-E001');
    expect(within(panel).getByTestId('remainder-pain_point-p')).toHaveTextContent('Ressaisie · IRR-001');
  });

  it('shows the sheet read only: its fields, its procedure and its free text; nothing for an empty sheet', async () => {
    const content: Schema<'SheetContent'> = {
      actor: 'Assistante', purpose: null, tools: 'Calc', frequency: 'weekly', duration_minutes: 90, procedure: [{ text: 'Saisir', tool: 'Calc', nature: null }], free_text: 'Vérifier le stock.',
    };
    const sheet: Schema<'RemainderSheetView'> = { status: 'draft', content, is_draft: true, validated: null, clarification_request: null };
    const { panel } = await openPanel({ dissolution_sheet: sheet });
    const section = within(panel).getByTestId('remainder-sheet');
    expect([...section.querySelectorAll('dt, dd')].map((item) => item.textContent)).toEqual(['Acteur', 'Assistante', 'Outils', 'Calc', 'Fréquence', 'Hebdomadaire', 'Durée par exécution', '90 minutes']);
    expect([...section.querySelectorAll('.duration-value')].map((item) => item.textContent)).toEqual(['90 minutes']);
    expect([within(section).getByRole('listitem').textContent, within(section).getByText('Vérifier le stock.').tagName]).toEqual(['Saisir · Calc', 'P']);
    const empty = { ...sheet, content: { ...sheet.content, actor: null, tools: null, frequency: null, duration_minutes: null, procedure: [], free_text: ' ' } };
    const again = await openPanel({ dissolution_sheet: empty });
    expect(within(again.panel).queryByTestId('remainder-sheet')).toBeNull();
  });

  it('shows the duration as the sheet read shows it, its bounds after it, then the lead time (Makigami M5; audit 3.1 V3, U8)', async () => {
    const content: Schema<'SheetContent'> = {
      actor: null, purpose: null, tools: null, frequency: null, duration_minutes: 12.5, duration_min_minutes: 10, duration_max_minutes: 25,
      lead_time: { value: 2, unit: 'day' }, procedure: [], free_text: null,
    };
    const { panel } = await openPanel({ dissolution_sheet: { status: 'validated', content, is_draft: false, validated: null, clarification_request: null } });
    const section = within(panel).getByTestId('remainder-sheet');
    expect([...section.querySelectorAll('dt, dd')].map((item) => item.textContent)).toEqual(['Durée par exécution', '12,5 minutes (10 à 25 minutes)', 'Délai', '2 jours ouvrés']);
    expect([...section.querySelectorAll('.duration-value')].map((item) => item.textContent)).toEqual(['12,5 minutes (10 à 25 minutes)']);
    // The bounds or the lead time alone are a sheet to show.
    const bounds = await openPanel({ dissolution_sheet: { status: 'validated', content: { ...content, duration_minutes: null, duration_min_minutes: null, lead_time: null }, is_draft: false, validated: null, clarification_request: null } });
    expect(within(within(bounds.panel).getByTestId('remainder-sheet')).getByText('au plus 25 minutes').tagName).toBe('DD');
  });

  it('is not modal: Escape closes it, the other shortcuts still work on the canvas (B-2.5-04)', async () => {
    const { editor } = await openPanel();
    await userEvent.keyboard('v');
    expect(editor.store.getState().tool).toBe('select');
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByTestId('remainder-panel')).toBeNull();
  });

  it('Escape that closes the confirmation of a deletion leaves the panel open: the release of the key is no second Escape', async () => {
    const { panel } = await openPanel({ dissolution: frameOf(['s2'], { documents: [{ id: 'o', name: 'Devis', direction: 'output', used_by: [] }] }) });
    await userEvent.click(within(panel).getByTestId('remainder-delete-o'));
    expect(screen.getByTestId('remainder-delete-confirm')).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect([screen.queryByTestId('remainder-delete-confirm'), screen.queryByTestId('remainder-panel')].map((part) => part === null)).toEqual([true, false]);
  });

  it('closes with the frame (B-2.9-40)', async () => {
    const { editor } = await openPanel();
    act(() => {
      editor.store.setState({ map: sampleMap() });
    });
    expect(screen.queryByTestId('remainder-panel')).toBeNull();
  });
});

describe('the choice « Affecter à… » (B-2.9-29 to B-2.9-31)', () => {
  it('offers the steps of the frame then the others, in the reading order, without start nor end; the map for a pain point only', async () => {
    const { panel } = await openPanel();
    const groups = (id: string) => [...within(panel).getByTestId(`remainder-assign-${id}`).querySelectorAll('optgroup')].map((group) => [group.label, [...group.querySelectorAll('option')].map((option) => option.textContent)]);
    expect(groups('o')).toEqual([['Étapes du cadre', ['VIS-E002 · Vérifier la demande', 'VIS-E005 · Chiffrer']], ['Autres étapes', ['VIS-E003 · Conforme ?']]]);
    const options = (id: string) => [...within(panel).getByTestId<HTMLSelectElement>(`remainder-assign-${id}`).options].map((option) => option.textContent);
    expect([options('o').at(0), options('o').at(-1), options('p').at(-1)]).toEqual(['Affecter à…', 'VIS-E003 · Conforme ?', 'La carte (sans étape)']);
  });

  it('sends the element to the step chosen, or to the map', async () => {
    const sent = fakeApi({ 'POST /api/dissolutions/d1/assign': { json: { ...replyOf(framed()), frame: null } } });
    const { panel } = await openPanel();
    await userEvent.selectOptions(within(panel).getByTestId('remainder-assign-p'), 'map');
    expect(callsTo(sent, 'POST', '/api/dissolutions/d1/assign')[0]?.body).toEqual({ kind: 'pain_point', object_id: 'p', step_id: null, from_step_id: null });
    await userEvent.selectOptions(within(panel).getByTestId('remainder-assign-o'), 's2');
    expect(callsTo(sent, 'POST', '/api/dissolutions/d1/assign')[1]?.body).toEqual({ kind: 'document', object_id: 'o', step_id: 's2', from_step_id: null });
  });
});

describe('the deletion and « Terminer » (B-2.9-32, B-2.9-36, B-2.9-37, AR-122)', () => {
  it('asks before deleting for good, naming the uses removed with it', async () => {
    const sent = fakeApi({ 'POST /api/dissolutions/d1/remove': { json: { ...replyOf(framed()), frame: null } } });
    const { panel } = await openPanel();
    await userEvent.click(within(panel).getByRole('button', { name: 'Supprimer « Devis »' }));
    const confirm = screen.getByTestId('remainder-delete-confirm');
    expect(within(confirm).getByText('Cette suppression est définitive. Utilisé par VIS-E004 : ces usages seront retirés aussi.')).toBeInTheDocument();
    await userEvent.click(screen.getByTestId('remainder-delete-confirm-confirm'));
    expect(callsTo(sent, 'POST', '/api/dissolutions/d1/remove').map((call) => call.body)).toEqual([{ kind: 'document', object_id: 'o' }]);
  });

  it('asks it in Japanese, the sentences without a space between them (task 2.22)', async () => {
    fakeApi({});
    const { panel } = await openPanel();
    await userEvent.click(within(panel).getByRole('button', { name: 'Supprimer « Devis »' }));
    await loadLanguage('ja');
    await act(async () => { await i18next.changeLanguage('ja'); });
    expect(within(screen.getByTestId('remainder-delete-confirm')).getByText('この削除は元に戻せません。VIS-E004 が使用しています。これらの使用も削除されます。')).toBeInTheDocument();
  });

  it('« Terminer » with its help stores the rest and says where it went; « Fermer le cadre » when nothing is left', async () => {
    const arrangements = [
      { kind: 'document', object_id: 'o', name: 'Devis', step_id: 's5', step_code: 'VIS-E005' }, { kind: 'usage', object_id: 'u', name: 'Bon de commande', step_id: null, step_code: 'VIS-E002' },
      { kind: 'pain_point', object_id: 'p', name: 'IRR-001 Ressaisie', step_id: null, step_code: null }, { kind: 'document', object_id: 'i', name: 'Demande', step_id: null, step_code: null },
    ];
    fakeApi({ 'POST /api/dissolutions/d1/finish': { json: { ...replyOf(sampleMap()), arrangements } } });
    const { panel } = await openPanel();
    const finish = within(panel).getByTestId('remainder-finish');
    expect([finish.textContent, finish.getAttribute('title')]).toEqual(['Terminer', expect.stringContaining('documents produits à la dernière étape du cadre')]);
    await userEvent.click(finish);
    const dialog = await screen.findByTestId('arrangements');
    expect(within(dialog).getByRole('heading')).toHaveTextContent('Reliquat de VIS-E009 rangé');
    expect(within(dialog).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Devis → VIS-E005', 'Bon de commande : déjà reçu par VIS-E002', 'IRR-001 Ressaisie → la carte (sans étape)', 'Demande : supprimé (aucune étape sur la carte)',
    ]);
    expect([within(dialog).queryByTestId('arrangements-auto'), document.activeElement]).toEqual([null, within(dialog).getByTestId('arrangements-done')]);
    const empty = await openPanel({ dissolution: frameOf(['s2', 's5']) });
    expect(within(empty.panel).getByTestId('remainder-finish')).toHaveTextContent('Fermer le cadre');
    expect([within(empty.panel).getByText('Rien à ventiler.').tagName, within(empty.panel).queryAllByRole('heading', { level: 3 })]).toEqual(['P', []]);
  });

  it('a reader sees the remainder without the choices nor the buttons', async () => {
    const { panel } = await openPanel({ rights: { structure: false, role: 'reader' } });
    expect(within(panel).getByTestId('remainder-document-o')).toHaveTextContent('Devis');
    expect([within(panel).queryAllByRole('combobox'), within(panel).queryByTestId('remainder-finish'), within(panel).queryByRole('button', { name: 'Supprimer « Devis »' })]).toEqual([[], null, null]);
  });

  it('a frame stored on its own says so first', async () => {
    const arrangements = [{ kind: 'pain_point', object_id: 'p', name: 'IRR-001 Ressaisie', step_id: 's2', step_code: 'VIS-E002' }];
    fakeApi({ 'POST /api/dissolutions/d1/finish': { json: { ...replyOf(sampleMap()), arrangements } } });
    await showEditor(sampleMap({ dissolution: frameOf(['s2'], remainder) }));
    const dialog = await screen.findByTestId('arrangements');
    expect(within(dialog).getByTestId('arrangements-auto')).toHaveTextContent('Il ne reste qu’une étape (ou aucune) dans le cadre');
    expect(within(dialog).getByRole('listitem')).toHaveTextContent('IRR-001 Ressaisie → VIS-E002');
  });
});

describe('the rules of the frozen sheet (lot 4, B2)', () => {
  it('the frozen sheet of a dissolved step shows its pills', async () => {
    const content: Schema<'SheetContent'> = {
      actor: null, purpose: null, tools: null, frequency: null, duration_minutes: null, procedure: [], free_text: null, rule_ids: ['PRET-001', 'ASSUR-7'],
    };
    const { panel } = await openPanel({ dissolution_sheet: { status: 'draft', content, is_draft: true, validated: null, clarification_request: null } });
    const rules = within(panel).getByTestId('remainder-rules');
    expect(within(rules).getByRole('heading').textContent).toBe('Règles appliquées');
    expect(within(rules).getAllByRole('button').map((pill) => pill.getAttribute('aria-label'))).toEqual(['Règle PRET-001, à définir', 'Règle ASSUR-7, à définir']);
  });

  it('its pills take the state of the rule set of the project, a number without a rule staying to define (lot 4, B3)', async () => {
    rulesStore.setState({ ...EMPTY_RULES });
    const rule = {
      id: 'PRET-001', status: 'approved', title: { language: 'fr', text: 'Prêt d’une œuvre' }, text: { language: 'fr', text: 'Un constat d’état.' }, example: null,
      source_version: 2, approved_by: null, approved_on: null, updated_on: null, url: null, steps: [],
    };
    const sent = fakeApi({ [`GET /api/projects/${PROJECT_ID}/rules`]: { json: { project_version: 3, language: 'fr', rule_set: null, rules: [rule], unknown: [], retired_still_cited: [] } } });
    const content: Schema<'SheetContent'> = {
      actor: null, purpose: null, tools: null, frequency: null, duration_minutes: null, procedure: [], free_text: null, rule_ids: ['PRET-001', 'ASSUR-7'],
    };
    const { panel } = await openPanel({ dissolution_sheet: { status: 'draft', content, is_draft: true, validated: null, clarification_request: null } });
    const rules = within(panel).getByTestId('remainder-rules');
    expect(await within(rules).findByRole('button', { name: 'Règle PRET-001, approuvée' })).toBeInTheDocument();
    expect(within(rules).getByRole('button', { name: 'Règle ASSUR-7, à définir' })).toBeInTheDocument();
    expect(callsTo(sent, 'GET', `/api/projects/${PROJECT_ID}/rules`).map((call) => call.query.get('language'))).toEqual(['fr']);
  });
});

describe('the elements, the steps offered and the procedure of the remainder, by the language of the screen (task 2.22, reprise c)', () => {
  it('join their facts by the Japanese middle dot without a space in Japanese', async () => {
    await loadLanguage('ja');
    await i18next.changeLanguage('ja');
    const content: Schema<'SheetContent'> = { actor: 'Assistante', purpose: null, tools: 'Calc', frequency: null, duration_minutes: null, procedure: [{ text: 'Saisir', tool: 'Calc', nature: null }], free_text: null };
    const { panel } = await openPanel({ dissolution_sheet: { status: 'draft', content, is_draft: true, validated: null, clarification_request: null } });
    expect(within(panel).getByTestId('remainder-document-o')).toHaveTextContent('Devis・作成・VIS-E004 が使用');
    expect(within(panel).getByTestId('remainder-document-i')).toHaveTextContent('Demande・外部から受領');
    expect(within(panel).getByTestId('remainder-usage-u')).toHaveTextContent('Bon de commande・VIS-E001 が作成');
    expect(within(panel).getByTestId('remainder-pain_point-p')).toHaveTextContent('Ressaisie・IRR-001');
    expect([...within(panel).getByTestId<HTMLSelectElement>('remainder-assign-o').options].slice(1).map((option) => option.textContent))
      .toEqual(['VIS-E002・Vérifier la demande', 'VIS-E005・Chiffrer', 'VIS-E003・Conforme ?']);
    expect(within(within(panel).getByTestId('remainder-sheet')).getByRole('listitem').textContent).toBe('Saisir・Calc');
  });
});

describe('the steps offered by « Affecter à… » keep the language of the interface, the map shown in Japanese (task 2.22, reprise c r1)', () => {
  it('a Japanese label after its code, joined by the middle dot between spaces of the French interface: a list of choices follows the interface', async () => {
    await loadLanguage('ja');
    const map = framed();
    const shown = await showEditor({ ...map, steps: map.steps.map((step) => (step.id === 's5' ? { ...step, label: '見積作成', source_language: 'ja' } : step)) });
    act(() => {
      shown.editor.store.getState().show({ language: 'ja', origin: 'fr', locked: false });
    });
    fireEvent.click(within(shown.canvas).getByTestId('dissolution-label'));
    await settleTexts();
    const panel = within(shown.canvas.closest('.map-workspace') as HTMLElement).getByTestId('remainder-panel');
    expect([...within(panel).getByTestId<HTMLSelectElement>('remainder-assign-o').options].slice(1).map((option) => option.textContent))
      .toEqual(['VIS-E002 · Vérifier la demande', 'VIS-E005 · 見積作成', 'VIS-E003 · Conforme ?']);
  });
});

describe('the lines of the remainder keep the language of the interface, whatever the language the map is shown in (task 2.22, reprise c r1 bis)', () => {
  /** The panel of the remainder, its elements as given, the interface and the map shown in the languages given. */
  async function panelIn(screenLanguage: string, shown: string, elements: Partial<Schema<'FrameView'>> = {}): Promise<HTMLElement> {
    await loadLanguage('ja');
    await i18next.changeLanguage(screenLanguage);
    const opened = await showEditor(framed({ dissolution: frameOf(['s5', 's2'], { ...remainder, ...elements }) }));
    act(() => {
      opened.editor.store.getState().show({ language: shown, origin: 'fr', locked: false });
    });
    fireEvent.click(within(opened.canvas).getByTestId('dissolution-label'));
    await settleTexts();
    return within(opened.canvas.closest('.map-workspace') as HTMLElement).getByTestId('remainder-panel');
  }

  /** The name of an element of the remainder and what is said of it, as written on its line. */
  const lineOf = (panel: HTMLElement, id: string) => panel.querySelector(`[data-testid="remainder-${id}"] .remainder-name`)?.textContent;

  it('a name and what is said of it: the middle dot between spaces of the French interface after a Japanese name, the map shown in Japanese', async () => {
    const panel = await panelIn('fr', 'ja', { usages: [{ document_id: 'u', name: '注文書', producer_code: 'VIS-E001' }] });
    expect(lineOf(panel, 'usage-u')).toBe('注文書 · produit par VIS-E001');
  });

  it('a name and what is said of it: the Japanese middle dot of the Japanese interface, the map shown in French', async () => {
    expect(lineOf(await panelIn('ja', 'fr'), 'usage-u')).toBe('Bon de commande・VIS-E001 が作成');
  });

  it('what is said of a document: the middle dot between spaces of the French interface, the map shown in Japanese', async () => {
    const panel = await panelIn('fr', 'ja', { documents: [{ id: 'o', name: '見積書', direction: 'output', used_by: ['VIS-E004'] }] });
    expect(lineOf(panel, 'document-o')).toBe('見積書 · produit · utilisé par VIS-E004');
  });

  it('what is said of a document: the Japanese middle dot of the Japanese interface, the map shown in French', async () => {
    expect(lineOf(await panelIn('ja', 'fr'), 'document-o')).toBe('Devis・作成・VIS-E004 が使用');
  });
});
