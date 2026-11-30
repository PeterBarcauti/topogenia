// sheetRules.test.tsx
// The rules of a sheet read against the rule set of the project (lot 4, B3): a pill opens its definition in the sheet, one at a time, Escape closes it and gives the focus back; a rule to define offers the load to the facilitator only; the proposals of the field are the rules of the project; a sheet saved that cites other rules reads the rule set again; a definition goes with its pill taken away; a retired rule is proposed last, said retired.

import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { i18next } from '../../shared/i18n/i18n.ts';
import { openSheetOf, showEditor } from '../../test/editor.tsx';
import { callsTo, fakeApi } from '../../test/fakeApi.ts';
import { PROJECT_ID, sampleMap } from '../../test/maps.ts';
import { renderSheet } from '../../test/sheetPanel.tsx';
import { contentOf, sheetViewOf } from '../../test/sheets.ts';
import type { RulesView } from '../rules/model/rulesTypes.ts';
import { EMPTY_RULES, rulesStore } from '../rules/rulesStore.ts';

const VIEW: RulesView = {
  project_version: 12, language: 'fr',
  rule_set: { loaded_at: '2026-11-28T09:15:00Z', source_name: 'prets.json', generated_at: null, default_language: 'fr', count: 2 },
  rules: [
    {
      id: 'PRET-001', status: 'approved', title: { language: 'fr', text: 'Prêt d’une œuvre' }, text: { language: 'fr', text: 'Toute sortie demande un constat.' },
      example: null, source_version: 2, approved_by: null, approved_on: null, updated_on: null, url: null, steps: [],
    },
    {
      id: 'PRET-002', status: 'retired', title: { language: 'fr', text: 'Retour d’une œuvre' }, text: { language: 'fr', text: 'Le retour se constate.' },
      example: null, source_version: null, approved_by: null, approved_on: null, updated_on: null, url: null, steps: [],
    },
  ],
  unknown: [{ id: 'ASSUR-7', steps: [] }], retired_still_cited: [],
};
const ROUTES = { 'GET /api/projects/p1/rules': { json: VIEW } };
const reader = { fill: false, validate: false, request_clarification: false, assign: false };
const validated = { number: 1, validated_at: '2026-10-21T08:00:00Z', validated_by: '0190a1b2-0000-7000-8000-00000000c001' };
const link = (canLoad: boolean, onLoad = vi.fn()) => ({ rules: { projectId: 'p1', canLoad, onLoad } });

/** A sheet read by a reader that cites a rule of the project and a number without a rule. */
const readSheet = (canLoad = false, onLoad = vi.fn()) =>
  renderSheet(sheetViewOf({ status: 'validated', is_draft: false, validated, permissions: reader, content: contentOf({ rule_ids: ['PRET-001', 'ASSUR-7'] }) }), ROUTES, link(canLoad, onLoad));

const pill = (name: string) => screen.findByRole('button', { name });

beforeEach(async () => {
  await i18next.changeLanguage('fr');
  rulesStore.setState({ ...EMPTY_RULES });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the rules of a sheet and their definition', () => {
  it('the pills take the state of the rule set read in the language of the interface', async () => {
    const { sent } = await readSheet();
    expect(await pill('Règle PRET-001, approuvée')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Règle ASSUR-7, à définir' })).toBeInTheDocument();
    expect(callsTo(sent, 'GET', '/api/projects/p1/rules').map((call) => call.query.get('language'))).toEqual(['fr']);
  });

  it('a click on a pill shows its definition in the sheet', async () => {
    await readSheet();
    fireEvent.click(await pill('Règle PRET-001, approuvée'));
    expect(screen.getByTestId('rule-definition')).toHaveTextContent('Toute sortie demande un constat.');
    expect(screen.getByRole('button', { name: 'Règle PRET-001, approuvée' })).toHaveAttribute('aria-expanded', 'true');
    // One at a time: another pill shows its own, a second click closes it.
    fireEvent.click(screen.getByRole('button', { name: 'Règle ASSUR-7, à définir' }));
    expect(screen.queryByTestId('rule-definition')).toBeNull();
    expect(screen.getByTestId('sheet-rule-unknown')).toHaveTextContent('ASSUR-7 Règle à définir');
    fireEvent.click(screen.getByRole('button', { name: 'Règle ASSUR-7, à définir' }));
    expect(screen.queryByTestId('sheet-rule-unknown')).toBeNull();
  });

  it('Escape closes it and gives the focus back to the pill, the sheet staying open', async () => {
    const user = userEvent.setup();
    const { record } = await readSheet();
    const approved = await pill('Règle PRET-001, approuvée');
    approved.focus();
    await user.keyboard('{Enter}');
    expect(screen.getByTestId('rule-definition')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByTestId('rule-definition')).toBeNull();
    expect(approved).toHaveFocus();
    expect(record.events).not.toContain('close');
    await user.keyboard('{Escape}');
    expect(record.events).toContain('close');
  });

  it('a rule to define offers the load to the facilitator only', async () => {
    const shown = await readSheet(false);
    fireEvent.click(await pill('Règle ASSUR-7, à définir'));
    expect(screen.queryByRole('button', { name: 'Charger un fichier de règles…' })).toBeNull();
    shown.unmount();
    await readSheet(true);
    fireEvent.click(await pill('Règle ASSUR-7, à définir'));
    expect(screen.getByRole('button', { name: 'Charger un fichier de règles…' })).toBeInTheDocument();
    // A rule of the rule set offers its definition, never the load.
    fireEvent.click(screen.getByRole('button', { name: 'Règle PRET-001, approuvée' }));
    expect(screen.queryByRole('button', { name: 'Charger un fichier de règles…' })).toBeNull();
  });

  it('the shortcut opens the dialog of the load', async () => {
    const onLoad = vi.fn();
    await readSheet(true, onLoad);
    fireEvent.click(await pill('Règle ASSUR-7, à définir'));
    fireEvent.click(screen.getByRole('button', { name: 'Charger un fichier de règles…' }));
    expect(onLoad).toHaveBeenCalledTimes(1);
  });

  it('the proposals of the field come from the rules of the project', async () => {
    await renderSheet(sheetViewOf({ status: 'draft', content: contentOf({ rule_ids: ['PRET-001'] }) }), ROUTES, link(false));
    await pill('Règle PRET-001, approuvée');
    fireEvent.change(screen.getByRole('combobox', { name: 'Règles appliquées' }), { target: { value: 'pret' } });
    await waitFor(() => {
      expect(within(screen.getByRole('listbox', { name: 'Règles du référentiel' })).getAllByRole('option').map((option) => option.textContent)).toEqual(['PRET-002Retour d’une œuvreretirée']);
    });
  });

  it('the field alone is named sheet-rules, the block of the rules sheet-rules-applied (cross review 2, R2-5)', async () => {
    await renderSheet(sheetViewOf({ status: 'draft', content: contentOf({ rule_ids: ['PRET-001'] }) }), ROUTES, link(false));
    await pill('Règle PRET-001, approuvée');
    expect(screen.getAllByTestId('sheet-rules')).toEqual([screen.getByRole('combobox', { name: 'Règles appliquées' })]);
    expect(screen.getByTestId('sheet-rules-applied')).toContainElement(screen.getByTestId('sheet-rules'));
  });

  it('a sheet without its map reads no rule set: every number is a rule to define', async () => {
    const { sent } = await renderSheet(sheetViewOf({ status: 'validated', is_draft: false, validated, permissions: reader, content: contentOf({ rule_ids: ['PRET-001'] }) }));
    expect(screen.getByRole('button', { name: 'Règle PRET-001, à définir' })).toBeInTheDocument();
    expect(callsTo(sent, 'GET', '/api/projects/p1/rules')).toEqual([]);
  });
});

describe('the rules of a sheet opened from the map', () => {
  /** The map shown for the role given, the sheet of s2 open, citing a number without a rule. */
  async function openFromTheMap(structure: boolean) {
    fakeApi({
      'GET /api/steps/s2/sheet': { json: sheetViewOf({ permissions: reader, status: 'validated', is_draft: false, validated, content: contentOf({ rule_ids: ['ASSUR-7'] }) }) },
      [`GET /api/projects/${PROJECT_ID}`]: { json: { members: [], sharing_group_label: null } },
      [`GET /api/projects/${PROJECT_ID}/rules`]: { json: { ...VIEW, unknown: [] } },
    });
    const shown = await showEditor(sampleMap({ rights: { structure, role: structure ? 'facilitator' : 'contributor' } }));
    openSheetOf(shown.canvas, 's2');
    fireEvent.click(await pill('Règle ASSUR-7, à définir'));
    return shown;
  }

  it('the shortcut of a rule to define opens the dialog of the load for the facilitator', async () => {
    const { editor } = await openFromTheMap(true);
    fireEvent.click(screen.getByRole('button', { name: 'Charger un fichier de règles…' }));
    expect(editor.floating.getState().floating).toEqual({ kind: 'rules-load' });
    expect(await screen.findByRole('dialog', { name: 'Charger un fichier de règles' })).toBeInTheDocument();
  });

  it('a contributor is offered no load', async () => {
    await openFromTheMap(false);
    expect(screen.getByTestId('sheet-rule-unknown')).toHaveTextContent('ASSUR-7 Règle à définir');
    expect(screen.queryByRole('button', { name: 'Charger un fichier de règles…' })).toBeNull();
  });
});

describe('the rule set read again after a sheet saved (cross review 1, defect 1)', () => {
  const STEP = { step_id: '0190a1b2-0000-7000-8000-0000000000a2', map_id: '0190a1b2-0000-7000-8000-0000000000b1', code: 'E2', label: 'Facturer' };
  const savedCiting = (ruleIds: string[]) => ({ json: sheetViewOf({ status: 'draft', version: 1, content: contentOf({ rule_ids: ruleIds }) }) });
  const typeRule = (number: string) => {
    const field = screen.getByRole('combobox', { name: 'Règles appliquées' });
    fireEvent.change(field, { target: { value: number } });
    fireEvent.keyDown(field, { key: 'Enter' });
  };

  it('a sheet saved that cites another rule reads the rule set again: the counts of the panel follow', async () => {
    const after: RulesView = { ...VIEW, rules: VIEW.rules.map((rule) => (rule.id === 'PRET-001' ? { ...rule, steps: [STEP] } : rule)) };
    const routes = { 'GET /api/projects/p1/rules': [{ json: VIEW }, { json: after }], 'PUT /api/steps/s2/sheet': savedCiting(['PRET-001']) };
    const { sent } = await renderSheet(sheetViewOf({ status: 'draft' }), routes, link(false));
    await waitFor(() => {
      expect(rulesStore.getState().view).not.toBeNull();
    });
    typeRule('PRET-001');
    await waitFor(() => {
      expect(rulesStore.getState().view?.rules.find((rule) => rule.id === 'PRET-001')?.steps).toEqual([STEP]);
    }, { timeout: 4000 });
    expect(callsTo(sent, 'GET', '/api/projects/p1/rules').map((call) => call.query.get('language'))).toEqual(['fr', 'fr']);
  });

  it('a sheet saved whose rules did not change reads nothing again', async () => {
    const routes = { 'GET /api/projects/p1/rules': { json: VIEW }, 'PUT /api/steps/s2/sheet': savedCiting(['PRET-001']) };
    const { sent } = await renderSheet(sheetViewOf({ status: 'draft', content: contentOf({ rule_ids: ['PRET-001'] }) }), routes, link(false));
    await pill('Règle PRET-001, approuvée');
    fireEvent.change(screen.getByTestId('sheet-purpose'), { target: { value: 'Facturer' } });
    await waitFor(() => {
      expect(callsTo(sent, 'PUT', '/api/steps/s2/sheet')).toHaveLength(1);
    }, { timeout: 4000 });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(callsTo(sent, 'GET', '/api/projects/p1/rules')).toHaveLength(1);
  });
});

describe('the definition and the proposals of the field (cross review 2, R2-4, R2-10)', () => {
  const editable = () => renderSheet(sheetViewOf({ status: 'draft', content: contentOf({ rule_ids: ['PRET-001'] }) }),
    { ...ROUTES, 'PUT /api/steps/s2/sheet': { json: sheetViewOf({ status: 'draft' }) } }, link(false));

  it('a definition open whose pill is taken away closes with it: the rule cited again opens nothing, Escape goes to the sheet', async () => {
    const { record } = await editable();
    fireEvent.click(await pill('Règle PRET-001, approuvée'));
    expect(screen.getByTestId('rule-definition')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('sheet-rule-remove-0'));
    expect(screen.queryByTestId('rule-definition')).toBeNull();
    const field = screen.getByRole('combobox', { name: 'Règles appliquées' });
    fireEvent.change(field, { target: { value: 'PRET-001' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(await pill('Règle PRET-001, approuvée')).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId('rule-definition')).toBeNull();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    fireEvent.keyUp(document.body, { key: 'Escape' });
    expect(record.events).toContain('close');
  });

  it('a retired rule is proposed last, said retired', async () => {
    const retiredFirst: RulesView = { ...VIEW, rules: [...VIEW.rules].reverse().map((rule) => (rule.status === 'retired' ? { ...rule, id: 'PRET-000' } : rule)) };
    await renderSheet(sheetViewOf({ status: 'draft' }), { 'GET /api/projects/p1/rules': { json: retiredFirst } }, link(false));
    await waitFor(() => {
      expect(rulesStore.getState().view).not.toBeNull();
    });
    fireEvent.change(screen.getByRole('combobox', { name: 'Règles appliquées' }), { target: { value: 'pret' } });
    await waitFor(() => {
      expect(within(screen.getByRole('listbox', { name: 'Règles du référentiel' })).getAllByRole('option').map((option) => option.textContent))
        .toEqual(['PRET-001Prêt d’une œuvre', 'PRET-000Retour d’une œuvreretirée']);
    });
  });
});

describe('a number typed and not ended when the sheet goes away (cross review 2, R2-11)', () => {
  const routes = { 'GET /api/projects/p1/rules': { json: VIEW }, 'PUT /api/steps/s2/sheet': { json: sheetViewOf({ status: 'draft', version: 1 }) } };
  const rulesSent = (sent: Awaited<ReturnType<typeof renderSheet>>['sent']) => callsTo(sent, 'PUT', '/api/steps/s2/sheet').map((call) => (call.body as { rules: string[] }).rules);
  const typeInField = (text: string) => {
    fireEvent.change(screen.getByRole('combobox', { name: 'Règles appliquées' }), { target: { value: text } });
  };

  it('a number typed whole, the caret still in the field, is cited when the sheet goes away with no blur', async () => {
    const { sent, unmount } = await renderSheet(sheetViewOf({ status: 'draft' }), routes, link(false));
    typeInField('ASSUR-7');
    unmount();
    await waitFor(() => {
      expect(rulesSent(sent)).toEqual([['ASSUR-7']]);
    });
  });

  it('a search by a title is dropped without a word when the sheet goes away, the rest saved', async () => {
    const { sent, unmount } = await renderSheet(sheetViewOf({ status: 'draft' }), routes, link(false));
    fireEvent.change(screen.getByTestId('sheet-purpose'), { target: { value: 'Facturer' } });
    typeInField('prêt');
    unmount();
    await waitFor(() => {
      expect(rulesSent(sent)).toEqual([[]]);
    });
  });

  it('Escape in the field with no proposal leaves the field, citing the number, then closes the sheet', async () => {
    const { sent, record, unmount } = await renderSheet(sheetViewOf({ status: 'draft' }), routes, link(false));
    const field = screen.getByRole('combobox', { name: 'Règles appliquées' });
    field.focus();
    typeInField('ASSUR-7');
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(record.events).toContain('close');
    unmount();
    await waitFor(() => {
      expect(rulesSent(sent)).toEqual([['ASSUR-7']]);
    });
  });
});
