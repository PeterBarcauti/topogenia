// ruleFaults.test.tsx
// The faults of a file of rules refused (contract A, section 6): every fault with its rule, its field and its sentence as written, the first ones out of how many, the list copied as text, one line a fault.

import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { i18next } from '../../shared/i18n/i18n.ts';
import type { RuleFault } from './model/rulesTypes.ts';
import { faultLines, RuleFaults } from './RuleFaults.tsx';

const FAULTS: RuleFault[] = [
  { path: 'rules[0].title.fr', code: 'TEXTE_TROP_LONG', message: 'rules[0].title.fr : plus de 200 caractères.', reason: 'too_long', id: 'PRET-001', max: 200 },
  { path: 'rules[1].id', code: 'VALEUR_INVALIDE', message: 'rules[1].id : ce numéro est déjà donné à une règle plus haut dans le fichier.', reason: 'duplicate', id: 'PRET-001' },
  { path: '', code: 'REGLES_CLE_DOUBLE', message: 'Une clé est écrite deux fois dans un même objet (ligne 7, colonne 9).', line: 7, column: 9 },
];

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  Reflect.deleteProperty(navigator, 'clipboard');
});

describe('the faults of a file refused', () => {
  it('a refused file lists every fault with its rule its field and its message', () => {
    render(<RuleFaults faults={{ count: 3, errors: FAULTS }} />);
    const table = within(screen.getByTestId('rule-faults')).getByRole('table');
    expect(within(table).getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual(['Règle', 'Champ', 'Défaut']);
    const rows = within(table).getAllByRole('row').slice(1).map((row) => within(row).getAllByRole('cell').map((cell) => cell.textContent));
    expect(rows).toEqual(FAULTS.map((fault) => [fault.id ?? '', fault.path, fault.message]));
    expect(screen.queryByTestId('rule-faults-partial')).toBeNull();
  });

  it('500 faults out of 812 say that only the first are listed', () => {
    const many = Array.from({ length: 500 }, (_, index): RuleFault => ({ path: `rules[${String(index)}].status`, code: 'VALEUR_INVALIDE', message: `rules[${String(index)}].status : état inconnu.`, reason: 'status' }));
    render(<RuleFaults faults={{ count: 812, errors: many }} />);
    expect(screen.getByTestId('rule-faults-partial')).toHaveTextContent('500 premiers défauts sur 812.');
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(501);
  });

  it('the list of faults is copied as text, one line a fault', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    render(<RuleFaults faults={{ count: 3, errors: FAULTS }} />);
    await userEvent.click(screen.getByRole('button', { name: 'Copier la liste' }));
    const tab = String.fromCharCode(9);
    expect(writeText).toHaveBeenCalledWith([
      ['PRET-001', 'rules[0].title.fr', FAULTS[0]?.message].join(tab),
      ['PRET-001', 'rules[1].id', FAULTS[1]?.message].join(tab),
      ['', '', FAULTS[2]?.message].join(tab),
    ].join('\n'));
    expect(await screen.findByRole('status')).toHaveTextContent('Liste copiée.');
    expect(faultLines([]).length).toBe(0);
  });
});
