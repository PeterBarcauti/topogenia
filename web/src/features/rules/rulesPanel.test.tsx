// rulesPanel.test.tsx
// The panel of the rule set (lot 4, 2.2): the head of the rule set or « No rule set », the numbers cited without a rule and the retired still cited first, the search, the list with its states and counts, a rule unfolded with its definition and its steps, the load and the removal for the facilitator only, the keyboard.

import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { i18next, loadLanguage } from '../../shared/i18n/i18n.ts';
import type { Rule, RuleSetHead, RulesView, RuleStep } from './model/rulesTypes.ts';
import { RulesPanel } from './RulesPanel.tsx';

const stepOf = (n: number, label: string): RuleStep => ({ step_id: `0193a1b2-0000-7000-8000-00000000010${String(n)}`, map_id: '0193a1b2-0000-7000-8000-000000000010', code: `MUS-E00${String(n)}`, label });

const ruleOf = (id: string, title: string, change: Partial<Rule> = {}): Rule => ({
  id, status: 'approved', title: { language: 'fr', text: title }, text: { language: 'fr', text: `Texte de ${id}` }, example: null,
  source_version: null, approved_by: null, approved_on: null, updated_on: null, url: null, steps: [], ...change,
});

const HEAD: RuleSetHead = { loaded_at: '2026-11-28T09:15:00.1234567Z', source_name: 'règles des prêts.json', generated_at: '2026-11-24T10:00:00.125+02:00', default_language: 'fr', count: 3 };

const VIEW: RulesView = {
  project_version: 12, language: 'fr',
  rule_set: HEAD,
  rules: [
    ruleOf('PRET-001', 'Prêt d’une œuvre', { source_version: 2, steps: [stepOf(1, 'Préparer le prêt')] }),
    ruleOf('PRET-002', 'Retour d’une œuvre', { status: 'proposed' }),
    ruleOf('pret-002', 'Ancien retour', { status: 'retired', source_version: 1, steps: [stepOf(4, 'Recevoir l’œuvre'), stepOf(5, 'Ranger l’œuvre')] }),
  ],
  unknown: [{ id: 'ASSUR-7', steps: [stepOf(1, 'Préparer le prêt')] }],
  retired_still_cited: ['pret-002'],
};

const EMPTY: RulesView = { project_version: 3, language: 'fr', rule_set: null, rules: [], unknown: [], retired_still_cited: [] };

function show(view: RulesView, canLoad = false) {
  const props = { onLoad: vi.fn(), onRemove: vi.fn(), onStep: vi.fn(), onClose: vi.fn() };
  render(<RulesPanel view={view} canLoad={canLoad} {...props} />);
  return props;
}

const rowNames = () => screen.getAllByTestId(/^rules-row-/).map((row) => row.getAttribute('data-testid'));

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

describe('the head of the panel', () => {
  it('without a rule set the panel says so and offers the load to the facilitator only', async () => {
    const props = show(EMPTY, true);
    expect(screen.getByTestId('rules-panel')).toHaveTextContent('Aucun référentiel de règles.');
    await userEvent.click(screen.getByRole('button', { name: 'Charger un fichier de règles…' }));
    expect(props.onLoad).toHaveBeenCalledTimes(1);
    // Nothing to remove without a rule set, and no search over an empty list.
    expect([screen.queryByTestId('rules-remove'), screen.queryByTestId('rules-search')]).toEqual([null, null]);
  });

  it('the unknown numbers and the retired still cited come first', async () => {
    const props = show(VIEW);
    const body = screen.getByTestId('rules-panel').textContent;
    const unknownAt = body.indexOf('Numéros cités sans règle');
    const retiredAt = body.indexOf('Retirées encore citées');
    expect([unknownAt >= 0, retiredAt > unknownAt, body.indexOf('Fichier :') > retiredAt]).toEqual([true, true, true]);
    const unknown = screen.getByTestId('rules-unknown');
    expect(unknown).toHaveTextContent('ASSUR-7');
    await userEvent.click(within(unknown).getByRole('button', { name: /MUS-E001/ }));
    expect(props.onStep).toHaveBeenCalledWith(stepOf(1, 'Préparer le prêt'));
    expect(screen.getByTestId('rules-retired-cited')).toHaveTextContent('pret-002');
  });

  it('nothing is said of the numbers cited when there is none', () => {
    show({ ...VIEW, unknown: [], retired_still_cited: [] });
    expect([screen.queryByTestId('rules-unknown'), screen.queryByTestId('rules-retired-cited')]).toEqual([null, null]);
  });

  it('the head shows the file name, the date of the load and generated_at as written', () => {
    show(VIEW);
    const head = screen.getByTestId('rules-head');
    expect(head).toHaveTextContent('Fichier : règles des prêts.json');
    expect(head).toHaveTextContent('Chargé le 28/11/2026');
    expect(head).toHaveTextContent('Produit le 2026-11-24T10:00:00.125+02:00');
    expect(head).toHaveTextContent('3 règles');
  });

  it('a file without a name is said unnamed, and no date of production is said when the file gives none', () => {
    show({ ...VIEW, rule_set: { ...HEAD, source_name: null, generated_at: null, count: 1 } });
    const head = screen.getByTestId('rules-head');
    expect(head).toHaveTextContent('Fichier : sans nom');
    expect(head).toHaveTextContent('1 règle');
    expect(head).not.toHaveTextContent('Produit le');
  });

});

describe('the list of the rules', () => {
  it('each rule shows its number title state version and the count of its steps', () => {
    show(VIEW);
    expect(rowNames()).toEqual(['rules-row-PRET-001', 'rules-row-PRET-002', 'rules-row-pret-002']);
    const rows = screen.getAllByTestId(/^rules-row-/).map((row) => row.textContent);
    expect(rows[0]).toMatch(/PRET-001.*Prêt d’une œuvre.*Approuvée.*Version 2.*Utilisée par 1 étape$/);
    expect(rows[1]).toMatch(/PRET-002.*Retour d’une œuvre.*Proposée.*Utilisée par 0 étape/);
    expect(rows[2]).toMatch(/pret-002.*Ancien retour.*Retirée.*Version 1.*Utilisée par 2 étapes$/);
  });

  it('a rule unfolded shows its definition and its steps, a step leads to its sheet', async () => {
    const props = show(VIEW);
    expect(screen.queryByTestId('rule-definition')).toBeNull();
    const row = screen.getByTestId('rules-row-pret-002');
    await userEvent.click(row);
    expect(row).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByTestId('rule-text')).toHaveTextContent('Texte de pret-002');
    const steps = screen.getByTestId('rules-steps-pret-002');
    expect(within(steps).getAllByRole('button').map((button) => button.textContent)).toEqual(['MUS-E004 Recevoir l’œuvre', 'MUS-E005 Ranger l’œuvre']);
    await userEvent.click(within(steps).getByRole('button', { name: /MUS-E005/ }));
    expect(props.onStep).toHaveBeenCalledWith(stepOf(5, 'Ranger l’œuvre'));
    // A second click folds it; one rule open at a time.
    await userEvent.click(screen.getByTestId('rules-row-PRET-001'));
    expect([screen.getAllByTestId('rule-definition').length, row.getAttribute('aria-expanded')]).toEqual([1, 'false']);
    await userEvent.click(screen.getByTestId('rules-row-PRET-001'));
    expect(screen.queryByTestId('rule-definition')).toBeNull();
  });

  it('the search keeps the rules whose number or title holds the text', async () => {
    show(VIEW);
    const search = screen.getByRole('searchbox', { name: 'Rechercher une règle' });
    await userEvent.type(search, 'RETOUR');
    expect(rowNames()).toEqual(['rules-row-PRET-002', 'rules-row-pret-002']);
    await userEvent.clear(search);
    await userEvent.type(search, 'pret-001');
    expect(rowNames()).toEqual(['rules-row-PRET-001']);
  });

});

describe('the gestures of the panel', () => {
  it('a reader and a contributor see neither load nor removal', () => {
    show(VIEW, false);
    expect([screen.queryByTestId('rules-load'), screen.queryByTestId('rules-remove')]).toEqual([null, null]);
  });

  it('the facilitator loads or removes from the foot of the panel', async () => {
    const props = show(VIEW, true);
    await userEvent.click(screen.getByRole('button', { name: 'Retirer le référentiel' }));
    await userEvent.click(screen.getByRole('button', { name: 'Charger un fichier de règles…' }));
    expect([props.onRemove.mock.calls.length, props.onLoad.mock.calls.length]).toEqual([1, 1]);
  });

  it('the list is reached by the keyboard and Escape folds the rule open', async () => {
    show(VIEW);
    const first = screen.getByTestId('rules-row-PRET-001');
    first.focus();
    await userEvent.keyboard('{Enter}');
    expect(first).toHaveAttribute('aria-expanded', 'true');
    await userEvent.tab();
    expect(document.activeElement?.getAttribute('data-testid')).toMatch(/^rules-step-/);
    await userEvent.keyboard('{Escape}');
    expect([first.getAttribute('aria-expanded'), document.activeElement]).toEqual(['false', first]);
    await userEvent.tab();
    expect(document.activeElement).toBe(screen.getByTestId('rules-row-PRET-002'));
  });

  it('a refusal of the reading is said in the panel', () => {
    render(<RulesPanel view={null} error="Ce projet n’existe pas." canLoad={false} onLoad={vi.fn()} onRemove={vi.fn()} onStep={vi.fn()} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Ce projet n’existe pas.');
  });

  it('the cross closes the panel', async () => {
    const props = show(VIEW);
    await userEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });
});

describe('the facts of the head of the panel, by the language of the screen (task 2.22, reprise c)', () => {
  afterEach(async () => {
    await i18next.changeLanguage('fr');
  });

  /** The line of the head under the name of the file: the day of the load, the date the file gives of itself, the count of rules. */
  const facts = () => screen.getByTestId('rules-head').querySelector('.field-hint')?.textContent;

  it('a middle dot between spaces in French, as the 3.5 wrote it, with the date of production and without', () => {
    show(VIEW);
    const both = facts();
    cleanup();
    show({ ...VIEW, rule_set: { ...HEAD, generated_at: null, count: 1 } });
    expect([both, facts()]).toEqual(['Chargé le 28/11/2026 · Produit le 2026-11-24T10:00:00.125+02:00 · 3 règles', 'Chargé le 28/11/2026 · 1 règle']);
  });

  it('the Japanese middle dot without a space in Japanese', async () => {
    await loadLanguage('ja');
    await i18next.changeLanguage('ja');
    show(VIEW);
    expect(facts()).toBe('2026/11/28 に読み込み・2026-11-24T10:00:00.125+02:00 に作成・ルール 3 件');
  });
});
