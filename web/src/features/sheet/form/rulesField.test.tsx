// rulesField.test.tsx
// The field of the rules a sheet applies: a number added by Enter, a comma or leaving the field, the last taken by Backspace, a cross on each pill; the proposals of the rule set chosen by the keyboard or the mouse; a fault said under the field, the number kept as typed; while a conversion is open, a proposal clicked cites nothing, and the arrows and Escape are its own (1.10 r2), a conversion of one character emptied right after the focus back, its compositionupdate first (Blink), still open for Enter (1.10 r2 bis), Japanese and Chinese compositions simulated.

import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { i18next } from '../../../shared/i18n/i18n.ts';
import type { KnownRule } from '../model/ruleIds.ts';
import { RulesField } from './RulesField.tsx';

const RULES: readonly KnownRule[] = [
  { id: 'PRET-001', title: 'Prêt d’une œuvre', status: 'approved' },
  { id: 'PRET-002', title: 'Retour d’une œuvre', status: 'proposed' },
  { id: 'ASSUR-1', title: 'Assurance du prêt', status: 'retired' },
];
const known = (id: string) => RULES.find((rule) => rule.id === id);

/** The field as a sheet holds it, every change written back and kept for the test. */
function Held({ start = [], seen, error }: { start?: readonly string[]; seen: (ids: readonly string[]) => void; error?: string }) {
  const [value, setValue] = useState<readonly string[]>(start);
  return <RulesField value={value} known={known} choices={RULES} error={error} onChange={(ids) => { setValue(ids); seen(ids); }} />;
}

const field = () => screen.getByRole('combobox', { name: 'Règles appliquées' });
const pills = () => [...screen.getByTestId('sheet-rules-field').querySelectorAll('.rule-pill')].map((pill) => pill.getAttribute('aria-label'));

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

describe('the field of the rules', () => {
  it('Enter a comma or leaving the field adds a number, Backspace takes the last', async () => {
    const user = userEvent.setup();
    const seen = vi.fn();
    render(<Held seen={seen} />);
    await user.type(field(), 'PRET-009{Enter}');
    expect(seen).toHaveBeenLastCalledWith(['PRET-009']);
    expect(field()).toHaveValue('');
    await user.type(field(), 'ASSUR-7,');
    expect(seen).toHaveBeenLastCalledWith(['PRET-009', 'ASSUR-7']);
    await user.type(field(), ' X-1 ');
    await user.tab();
    expect(seen).toHaveBeenLastCalledWith(['PRET-009', 'ASSUR-7', 'X-1']);
    expect(pills()).toEqual(['Règle PRET-009, à définir', 'Règle ASSUR-7, à définir', 'Règle X-1, à définir']);
    await user.click(field());
    await user.keyboard('{Backspace}');
    expect(seen).toHaveBeenLastCalledWith(['PRET-009', 'ASSUR-7']);
    fireEvent.click(screen.getByRole('button', { name: 'Retirer PRET-009' }));
    expect(seen).toHaveBeenLastCalledWith(['ASSUR-7']);
  });

  it('the proposals list the numbers and titles that match and are chosen by the keyboard', async () => {
    const user = userEvent.setup();
    const seen = vi.fn();
    render(<Held start={['ASSUR-1']} seen={seen} />);
    await user.type(field(), 'pret');
    const options = screen.getAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual(['PRET-001Prêt d’une œuvre', 'PRET-002Retour d’une œuvre']);
    expect(field()).toHaveAttribute('aria-expanded', 'true');
    // No proposal is taken unasked: Enter would keep what is typed.
    expect(field()).not.toHaveAttribute('aria-activedescendant');
    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(field()).toHaveAttribute('aria-activedescendant', options[1]?.id);
    expect(options[1]).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{ArrowUp}{Enter}');
    expect(seen).toHaveBeenLastCalledWith(['ASSUR-1', 'PRET-001']);
    expect(field()).toHaveValue('');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('a proposal is chosen by the mouse, the focus kept in the field', async () => {
    const user = userEvent.setup();
    const seen = vi.fn();
    render(<Held seen={seen} />);
    await user.type(field(), 'assur');
    await user.click(screen.getByRole('option', { name: /ASSUR-1/ }));
    expect(seen).toHaveBeenLastCalledWith(['ASSUR-1']);
    expect(field()).toHaveFocus();
  });

  it('Escape closes the proposals and Enter then keeps the number typed', async () => {
    const user = userEvent.setup();
    const seen = vi.fn();
    render(<Held seen={seen} />);
    await user.type(field(), 'PRET');
    await user.keyboard('{ArrowDown}{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
    await user.keyboard('{Enter}');
    expect(seen).toHaveBeenLastCalledWith(['PRET']);
  });

});

describe('what is typed in the field of the rules, a search until it is ended (cross review, major 3)', () => {
  it('what is typed is a search until it is ended: nothing cited, no fault said, left in the field, cited by nothing, as the field is left (cross review, major 3; second reading, D)', async () => {
    const user = userEvent.setup();
    const seen = vi.fn();
    render(<Held start={['ASSUR-1']} seen={seen} />);
    await user.type(field(), 'prêt');
    expect(seen).not.toHaveBeenCalled();
    expect(screen.queryByTestId('sheet-rules-faults')).toBeNull();
    expect(field()).toHaveAttribute('aria-invalid', 'false');
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['PRET-001Prêt d’une œuvre']);
    await user.tab();
    expect(seen).not.toHaveBeenCalled();
    expect(screen.queryByTestId('sheet-rules-faults')).toBeNull();
    // Left, the search stays in the field as typed: it is seen not cited (second reading, D).
    expect(field()).toHaveValue('prêt');
  });

  it('left, the field cites a number of the rule set or a valid form with a digit; a word without a digit is a search, kept in the field, Enter cites it (second reading, D)', async () => {
    const user = userEvent.setup();
    const seen = vi.fn();
    const own: readonly KnownRule[] = [...RULES, { id: 'TVA', title: 'Taxe', status: 'approved' }];
    function Own() {
      const [value, setValue] = useState<readonly string[]>([]);
      return <RulesField value={value} known={(id) => own.find((rule) => rule.id === id)} choices={own} onChange={(ids) => { setValue(ids); seen(ids); }} />;
    }
    render(<Own />);
    for (const typed of ['facture', 'tva']) {
      await user.clear(field());
      await user.type(field(), typed);
      await user.tab();
      expect([seen.mock.calls.length, (field() as HTMLInputElement).value]).toEqual([0, typed]);
    }
    await user.clear(field());
    await user.type(field(), 'TVA');
    await user.tab();
    expect(seen).toHaveBeenLastCalledWith(['TVA']);
    await user.type(field(), 'B-2');
    await user.tab();
    expect(seen).toHaveBeenLastCalledWith(['TVA', 'B-2']);
    expect(field()).toHaveValue('');
    await user.type(field(), 'facture{Enter}');
    expect(seen).toHaveBeenLastCalledWith(['TVA', 'B-2', 'facture']);
  });
  it('a number begun and left alone in the field is not cited before it is ended', async () => {
    const user = userEvent.setup();
    const seen = vi.fn();
    render(<Held start={['PRET-001']} seen={seen} />);
    await user.type(field(), 'PRE');
    expect(seen).not.toHaveBeenCalled();
    expect(pills()).toEqual(['Règle PRET-001, approuvée']);
    await user.keyboard('{Enter}');
    expect(seen).toHaveBeenLastCalledWith(['PRET-001', 'PRE']);
  });
});

describe('Enter and the comma cite what is typed, a fault said (second reading, C)', () => {
  it('a number of a faulty form or cited already, ended by Enter or a comma, is cited, its fault said, never emptied without a word', () => {
    const seen = vi.fn();
    render(<Held start={['PRET-001']} seen={seen} />);
    for (const [typed, fault] of [['RÈG-01', 'Caractère non permis : È'], ['RG 01', 'Caractère non permis'], ['X'.repeat(41), '40 caractères'], ['PRET-001', 'déjà cité']] as const) {
      fireEvent.change(field(), { target: { value: typed } });
      fireEvent.keyDown(field(), { key: 'Enter' });
      expect(seen).toHaveBeenLastCalledWith(['PRET-001', typed]);
      expect(screen.getByTestId('sheet-rules-faults')).toHaveTextContent(fault);
      fireEvent.keyDown(field(), { key: 'Backspace' });
    }
    fireEvent.change(field(), { target: { value: 'RÈG-01,' } });
    expect(seen).toHaveBeenLastCalledWith(['PRET-001', 'RÈG-01']);
  });
});

describe('the faults of the field of the rules', () => {
  it('a fault is said under the field, the number kept as typed, the pill marked', async () => {
    const user = userEvent.setup();
    const seen = vi.fn();
    render(<Held start={['PRET-001']} seen={seen} />);
    await user.type(field(), 'PRÉT-1,PRET-001,');
    expect(seen).toHaveBeenLastCalledWith(['PRET-001', 'PRÉT-1', 'PRET-001']);
    const faults = screen.getByTestId('sheet-rules-faults');
    expect([...faults.querySelectorAll('li')].map((fault) => fault.textContent)).toEqual(['Caractère non permis : É', 'PRET-001 est déjà cité.', 'Pas enregistré : PRÉT-1.']);
    expect(faults).toHaveAttribute('role', 'alert');
    expect(field()).toHaveAttribute('aria-invalid', 'true');
    expect(field().getAttribute('aria-describedby')).toContain(faults.id);
    const marked = [...screen.getByTestId('sheet-rules-field').querySelectorAll('.rule-pill.is-fault')].map((pill) => pill.textContent);
    expect(marked).toEqual(['PRÉT-1Règle à définir', 'PRET-001']);
  });

  it('more than 50 numbers are said, none taken away', () => {
    const many = Array.from({ length: 51 }, (_, index) => `R-${String(index)}`);
    render(<Held start={many} seen={vi.fn()} />);
    expect(screen.getByTestId('sheet-rules-faults')).toHaveTextContent('50 règles au plus.');
    expect(pills()).toHaveLength(51);
  });

  it('a refusal of the host is said under the field', () => {
    render(<Held seen={vi.fn()} error="Un numéro de règle est invalide." />);
    expect(screen.getByTestId('sheet-rules-faults')).toHaveTextContent('Un numéro de règle est invalide.');
    expect(field()).toHaveAttribute('aria-invalid', 'true');
  });

  it('each pill and its cross are reached by Tab before the field', async () => {
    const user = userEvent.setup();
    render(<Held start={['PRET-001', 'ASSUR-7']} seen={vi.fn()} />);
    const order = [
      screen.getByRole('button', { name: 'Règle PRET-001, approuvée' }), screen.getByRole('button', { name: 'Retirer PRET-001' }),
      screen.getByRole('button', { name: 'Règle ASSUR-7, à définir' }), screen.getByRole('button', { name: 'Retirer ASSUR-7' }), field(),
    ];
    for (const element of order) {
      await user.tab();
      expect(element).toHaveFocus();
    }
  });
});

/** A conversion begun in the field that has the focus: its start, then one input for each state composed; gives its last state. */
const composing = (states: readonly string[]): string => {
  act(() => {
    field().focus();
  });
  fireEvent.compositionStart(field());
  for (const value of states) fireEvent.change(field(), { target: { value } });
  return states.at(-1) ?? '';
};

const options = () => screen.queryAllByRole('option');

// A search composed: Japanese, a number typed in full width; Chinese, the letters of a pinyin input method, shown as they are composed.
const SEARCHES = [['Japanese', ['Ｐ', 'ＰＲＥＴ']], ['Chinese', ['p', 'pr', 'pre', 'pret']]] as const;

describe('the field of the rules while a conversion is open (decision 152, point 9; 1.10 r2)', () => {
  it('a proposal clicked while a conversion is open cites nothing; at its end, the field left cites the number once', () => {
    // Japanese and Chinese, each a number typed in full width: the proposal is the rule it names.
    const runs = [['Japanese', ['Ｐ', 'ＰＲＥＴ', 'ＰＲＥＴ－００１'], 'PRET-001', 'Règle PRET-001, approuvée'], ['Chinese', ['Ａ', 'ＡＳＳＵＲ', 'ＡＳＳＵＲ－１'], 'ASSUR-1', 'Règle ASSUR-1, retirée']] as const;
    for (const [family, states, id, label] of runs) {
      const seen = vi.fn();
      const { unmount } = render(<Held seen={seen} />);
      const last = composing(states);
      const proposal = screen.getByRole('option', { name: new RegExp(id) });
      fireEvent.mouseDown(proposal);
      fireEvent.click(proposal);
      expect([family, pills(), seen.mock.calls.length, (field() as HTMLInputElement).value]).toEqual([family, [], 0, last]);
      fireEvent.compositionEnd(field(), { data: last });
      act(() => {
        field().blur();
      });
      expect([family, pills(), seen.mock.calls]).toEqual([family, [label], [[[id]]]]);
      unmount();
    }
  });

  it('ArrowDown while a conversion is open is its own: no proposal taken, its default action kept; at its end it takes them again', () => {
    for (const [family, states] of SEARCHES) {
      const { unmount } = render(<Held seen={vi.fn()} />);
      const last = composing(states);
      const kept = fireEvent.keyDown(field(), { key: 'ArrowDown' });
      expect([family, options().length, kept, field().getAttribute('aria-activedescendant')]).toEqual([family, 2, true, null]);
      fireEvent.compositionEnd(field(), { data: last });
      fireEvent.keyDown(field(), { key: 'ArrowDown' });
      expect([family, field().getAttribute('aria-activedescendant')]).toEqual([family, options()[0]?.id]);
      unmount();
    }
  });

  it('ArrowUp while a conversion is open is its own: no proposal taken, its default action kept; at its end it takes them again', () => {
    for (const [family, states] of SEARCHES) {
      const { unmount } = render(<Held seen={vi.fn()} />);
      const last = composing(states);
      const kept = fireEvent.keyDown(field(), { key: 'ArrowUp' });
      expect([family, options().length, kept, field().getAttribute('aria-activedescendant')]).toEqual([family, 2, true, null]);
      fireEvent.compositionEnd(field(), { data: last });
      for (const key of ['ArrowDown', 'ArrowDown', 'ArrowUp']) fireEvent.keyDown(field(), { key });
      expect([family, field().getAttribute('aria-activedescendant')]).toEqual([family, options()[0]?.id]);
      unmount();
    }
  });

  it('Escape while a conversion is open is its own: the proposals stay, nothing above hears it; at its end it closes them again', () => {
    for (const [family, states] of SEARCHES) {
      const above = vi.fn();
      const { unmount } = render(<div onKeyDown={above}><Held seen={vi.fn()} /></div>);
      const last = composing(states);
      const kept = fireEvent.keyDown(field(), { key: 'Escape' });
      expect([family, options().length, kept, above.mock.calls.length]).toEqual([family, 2, true, 0]);
      fireEvent.compositionEnd(field(), { data: last });
      fireEvent.keyDown(field(), { key: 'Escape' });
      expect([family, options().length, above.mock.calls.length]).toEqual([family, 0, 0]);
      unmount();
    }
  });
});

describe('the field of the rules, a conversion of one character emptied right after the focus back (decision 152, point 9; 1.10 r2 bis, MIN-r2-1)', () => {
  it('compositionupdate, then deleteContentBackward (Blink): the conversion is still open and Enter cites nothing; at its end, Enter cites the number typed before, once', () => {
    const seen = vi.fn();
    render(<Held seen={seen} />);
    act(() => {
      field().focus();
    });
    fireEvent.change(field(), { target: { value: 'PRET-001' } });
    composing(['PRET-001わ']);
    // The window left and back, then the conversion emptied: compositionupdate first, as Blink sends it.
    fireEvent.blur(field());
    fireEvent.focus(field());
    fireEvent.compositionUpdate(field(), { data: '' });
    fireEvent.input(field(), { target: { value: 'PRET-001' }, inputType: 'deleteContentBackward' });
    fireEvent.keyDown(field(), { key: 'Enter' });
    expect([pills(), seen.mock.calls.length, (field() as HTMLInputElement).value]).toEqual([[], 0, 'PRET-001']);
    fireEvent.compositionEnd(field(), { data: '' });
    fireEvent.keyDown(field(), { key: 'Enter' });
    expect([pills(), seen.mock.calls]).toEqual([['Règle PRET-001, approuvée'], [[['PRET-001']]]]);
  });
});
