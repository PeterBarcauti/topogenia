// removeRules.test.tsx
// « Remove the rule set? » (lot 4, 2.4): the rules that disappear and the numbers cited that become rules to define, the removal sent on confirmation only, a conflict of version said and the rules read again.

import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '../../api/errors.ts';
import { i18next } from '../../shared/i18n/i18n.ts';
import { KeyboardProvider } from '../../shared/keyboard/KeyboardContext.tsx';
import type { Rule, RulesReply, RulesView } from './model/rulesTypes.ts';
import { RemoveRulesConfirm, type RemoveRulesConfirmProps } from './RemoveRulesConfirm.tsx';

const STEP = { step_id: 's1', map_id: 'm1', code: 'MUS-E001', label: 'Préparer le prêt' };
const ruleOf = (id: string, steps: number): Rule => ({
  id, status: 'approved', title: { language: 'fr', text: id }, text: { language: 'fr', text: id }, example: null, source_version: null,
  approved_by: null, approved_on: null, updated_on: null, url: null, steps: Array.from({ length: steps }, () => STEP),
});

const VIEW: RulesView = {
  project_version: 12, language: 'fr',
  rule_set: { loaded_at: '2026-11-28T09:15:00Z', source_name: null, generated_at: null, default_language: 'fr', count: 12 },
  rules: Array.from({ length: 12 }, (_, index) => ruleOf(`R-${String(index)}`, index < 4 ? 2 : 0)),
  unknown: [], retired_still_cited: [],
};

const REPLY: RulesReply = { change: { added: 0, modified: 0, removed: 12 }, rules: { ...VIEW, project_version: 13, rule_set: null, rules: [] } };

function open(change: Partial<RemoveRulesConfirmProps> = {}) {
  const props: RemoveRulesConfirmProps = {
    view: VIEW, remove: vi.fn(() => Promise.resolve(REPLY)), reread: vi.fn(() => Promise.resolve()), onRemoved: vi.fn(), onClose: vi.fn(), ...change,
  };
  render(<KeyboardProvider><RemoveRulesConfirm {...props} /></KeyboardProvider>);
  return props;
}

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

describe('the removal of the rule set', () => {
  it('the removal says how many numbers will become rules to define', () => {
    const props = open();
    expect(screen.getByRole('dialog', { name: 'Retirer le référentiel ?' }))
      .toHaveTextContent('Toutes ses règles (12) disparaissent ; les numéros cités (4) passeront à « Règle à définir ». Les fiches gardent leurs numéros.');
    expect(props.remove).not.toHaveBeenCalled();
  });

  it('the removal is sent on confirmation and its reply given back', async () => {
    const props = open();
    await userEvent.click(screen.getByRole('button', { name: 'Retirer le référentiel' }));
    expect(props.remove).toHaveBeenCalledTimes(1);
    expect(props.onRemoved).toHaveBeenCalledWith(REPLY);
  });

  it('Cancel removes nothing', async () => {
    const props = open();
    await userEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect([vi.mocked(props.onClose).mock.calls.length, vi.mocked(props.remove).mock.calls.length]).toEqual([1, 0]);
  });

  it('a conflict on the removal says the project changed, never since a preview', async () => {
    const props = open({ remove: vi.fn(() => Promise.reject(new ApiError(409, 'CONFLIT_VERSION', 'Modifié par camille.'))) });
    await userEvent.click(screen.getByRole('button', { name: 'Retirer le référentiel' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Le projet a changé entre-temps. Vérifiez les nombres, puis confirmez de nouveau.');
    expect(screen.getByRole('alert')).not.toHaveTextContent('aperçu');
    await waitFor(() => { expect(props.reread).toHaveBeenCalledTimes(1); });
    expect(props.onRemoved).not.toHaveBeenCalled();
  });

  it('one rule and one number cited: no count to agree', () => {
    const one: RulesView = { ...VIEW, rule_set: { loaded_at: '2026-11-28T09:15:00Z', source_name: null, generated_at: null, default_language: 'fr', count: 1 }, rules: [ruleOf('R-0', 1)] };
    open({ view: one });
    expect(screen.getByRole('dialog', { name: 'Retirer le référentiel ?' }))
      .toHaveTextContent('Toutes ses règles (1) disparaissent ; les numéros cités (1) passeront à « Règle à définir ». Les fiches gardent leurs numéros.');
  });

  it('a second confirmation after a conflict removes the rule set', async () => {
    const remove = vi.fn().mockRejectedValueOnce(new ApiError(409, 'CONFLIT_VERSION', 'Modifié par camille.')).mockResolvedValueOnce(REPLY);
    const props = open({ remove });
    await userEvent.click(screen.getByRole('button', { name: 'Retirer le référentiel' }));
    await screen.findByRole('alert');
    await userEvent.click(screen.getByRole('button', { name: 'Retirer le référentiel' }));
    await waitFor(() => { expect(props.onRemoved).toHaveBeenCalledWith(REPLY); });
    expect(remove).toHaveBeenCalledTimes(2);
  });
  it('another refusal shows the message of the host', async () => {
    open({ remove: vi.fn(() => Promise.reject(new ApiError(403, 'ACCES_REFUSE', 'Réservé à l’animateur.'))) });
    await userEvent.click(screen.getByRole('button', { name: 'Retirer le référentiel' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Réservé à l’animateur.');
  });
});
