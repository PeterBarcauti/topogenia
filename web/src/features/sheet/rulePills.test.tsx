// rulePills.test.tsx
// The rules a sheet cites as pills: approved full, proposed and retired marked, retired struck, a number absent from the rule set dotted and named rule to define; each pill a button reached by Tab, its accessible name the number and the state.

import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { i18next } from '../../shared/i18n/i18n.ts';
import type { KnownRule } from './model/ruleIds.ts';
import { RulePills } from './RulePills.tsx';

const RULES: readonly KnownRule[] = [
  { id: 'ACH-001', title: 'Achat validé', status: 'approved' },
  { id: 'ACH-002', title: 'Achat proposé', status: 'proposed' },
  { id: 'ACH-003', title: 'Ancien achat', status: 'retired' },
];
const known = (id: string) => RULES.find((rule) => rule.id === id);
const CITED = ['ACH-001', 'ACH-002', 'ACH-003', 'ASSUR-7'];

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

describe('the pills of the rules', () => {
  it('the accessible name says the number and the state', () => {
    render(<RulePills ids={CITED} known={known} />);
    expect(screen.getAllByRole('button').map((pill) => pill.getAttribute('aria-label'))).toEqual([
      'Règle ACH-001, approuvée', 'Règle ACH-002, proposée', 'Règle ACH-003, retirée', 'Règle ASSUR-7, à définir',
    ]);
  });

  it('an unknown number is dotted and named rule to define', () => {
    render(<RulePills ids={CITED} known={known} />);
    const unknown = screen.getByRole('button', { name: 'Règle ASSUR-7, à définir' });
    expect(unknown).toHaveTextContent('ASSUR-7Règle à définir');
    expect(unknown).toHaveStyle({ borderStyle: 'dashed' });
    expect(unknown).toHaveClass('is-unknown');
    expect(screen.getByRole('button', { name: 'Règle ACH-001, approuvée' })).toHaveStyle({ borderStyle: 'solid' });
  });

  it('approved is full, proposed is marked, retired is struck and marked', () => {
    render(<RulePills ids={CITED} known={known} />);
    expect(screen.getByRole('button', { name: 'Règle ACH-001, approuvée' }).textContent).toBe('ACH-001');
    expect(screen.getByRole('button', { name: 'Règle ACH-002, proposée' })).toHaveTextContent('ACH-002proposée');
    const retired = screen.getByRole('button', { name: 'Règle ACH-003, retirée' });
    expect(retired).toHaveTextContent('ACH-003retirée');
    expect(retired.querySelector('s')?.textContent).toBe('ACH-003');
  });

  it('each pill is reached by Tab', async () => {
    const user = userEvent.setup();
    render(<RulePills ids={CITED} known={known} />);
    const pills = screen.getAllByRole('button');
    for (const pill of pills) {
      await user.tab();
      expect(pill).toHaveFocus();
    }
  });

  it('a click or Enter on a pill opens it, the one open says so', async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    render(<RulePills ids={CITED} known={known} openId="ACH-002" onOpen={onOpen} />);
    fireEvent.click(screen.getByRole('button', { name: 'Règle ACH-001, approuvée' }));
    expect(onOpen).toHaveBeenLastCalledWith('ACH-001', expect.any(HTMLButtonElement));
    screen.getByRole('button', { name: 'Règle ASSUR-7, à définir' }).focus();
    await user.keyboard('{Enter}');
    expect(onOpen).toHaveBeenLastCalledWith('ASSUR-7', expect.any(HTMLButtonElement));
    expect(screen.getByRole('button', { name: 'Règle ACH-002, proposée' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: 'Règle ACH-001, approuvée' })).toHaveAttribute('aria-expanded', 'false');
  });

  it('nothing is drawn without a number, the order of the sheet kept', () => {
    const { container, rerender } = render(<RulePills ids={[]} known={known} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<RulePills ids={['ASSUR-7', 'ACH-001']} known={known} />);
    expect(screen.getAllByRole('button').map((pill) => pill.dataset.testid)).toEqual(['sheet-rule-ASSUR-7', 'sheet-rule-ACH-001']);
  });
});
