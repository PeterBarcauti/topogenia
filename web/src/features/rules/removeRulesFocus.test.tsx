// removeRulesFocus.test.tsx
// The focus once the rule set is removed (second cross review of the rules, R2-3): the button « Remove the rule set » goes with it, so the dialog gives the focus to the load of the foot of the panel, not to the page; a dialog whose opener is still there gives the focus back to it as before.

import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { i18next } from '../../shared/i18n/i18n.ts';
import { KeyboardProvider } from '../../shared/keyboard/KeyboardContext.tsx';
import type { RulesReply, RulesView } from './model/rulesTypes.ts';
import { RemoveRulesConfirm } from './RemoveRulesConfirm.tsx';
import { RulesPanel } from './RulesPanel.tsx';

const VIEW: RulesView = {
  project_version: 12, language: 'fr',
  rule_set: { loaded_at: '2026-11-28T09:15:00Z', source_name: null, generated_at: null, default_language: 'fr', count: 0 },
  rules: [], unknown: [], retired_still_cited: [],
};
const REPLY: RulesReply = { change: { added: 0, modified: 0, removed: 0 }, rules: { ...VIEW, project_version: 13, rule_set: null } };

/** The panel of the facilitator and its question of removal, the view replaced by the reply as the dock does. */
function Harness({ remove }: { remove: () => Promise<RulesReply> }) {
  const [view, setView] = useState<RulesView>(VIEW);
  const [asking, setAsking] = useState(false);
  return (
    <KeyboardProvider>
      <RulesPanel view={view} canLoad onLoad={vi.fn()} onRemove={() => { setAsking(true); }} onStep={vi.fn()} />
      {asking && <RemoveRulesConfirm view={view} remove={remove} reread={() => Promise.resolve()}
        onRemoved={(reply) => { setView(reply.rules); setAsking(false); }} onClose={() => { setAsking(false); }} />}
    </KeyboardProvider>
  );
}

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

describe('the focus after the removal of the rule set', () => {
  it('goes to the load of the foot once the button of the removal is gone', async () => {
    render(<Harness remove={() => Promise.resolve(REPLY)} />);
    await userEvent.click(screen.getByTestId('rules-remove'));
    await userEvent.click(await screen.findByTestId('rules-remove-confirm-confirm'));
    await waitFor(() => { expect(screen.queryByTestId('rules-remove-confirm')).toBeNull(); });
    expect(screen.queryByTestId('rules-remove')).toBeNull();
    expect(screen.getByTestId('rules-load')).toHaveFocus();
  });

  it('goes back to the button of the removal when the question is given up', async () => {
    render(<Harness remove={() => Promise.resolve(REPLY)} />);
    await userEvent.click(screen.getByTestId('rules-remove'));
    await userEvent.click(await screen.findByTestId('rules-remove-confirm-cancel'));
    expect(screen.getByTestId('rules-remove')).toHaveFocus();
  });
});
