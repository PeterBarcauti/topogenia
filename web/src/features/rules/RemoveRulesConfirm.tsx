// RemoveRulesConfirm.tsx
// « Remove the rule set? » (lot 4, 2.4): how many rules disappear and how many numbers cited become rules to define, the sheets keeping their numbers; a conflict of version reads the rules again before a second confirmation. It receives its call: no call of its own.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isApiError } from '../../api/errors.ts';
import { messageOf } from '../../shared/i18n/errorMessage.ts';
import { Confirm } from '../../shared/ui/Confirm.tsx';
import { citedRuleCount } from './model/rules.ts';
import type { RulesReply, RulesView } from './model/rulesTypes.ts';

export interface RemoveRulesConfirmProps {
  readonly view: RulesView;
  readonly remove: () => Promise<RulesReply>;
  /** Reads the rules again after a conflict, the counts said then those of the rule set read. */
  readonly reread: () => Promise<unknown>;
  readonly onRemoved: (reply: RulesReply) => void;
  readonly onClose: () => void;
}

export function RemoveRulesConfirm({ view, remove, reread, onRemoved, onClose }: RemoveRulesConfirmProps) {
  const { t } = useTranslation();
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const confirm = async () => {
    setSending(true);
    setError(null);
    try {
      onRemoved(await remove());
    } catch (failure) {
      const conflict = isApiError(failure, 'CONFLIT_VERSION');
      setError(conflict ? t('rules.remove_conflict') : messageOf(failure));
      if (conflict) await reread().catch(() => undefined);
    } finally {
      setSending(false);
    }
  };
  return (
    <Confirm title={t('rules.remove_title')} testId="rules-remove-confirm" confirmLabel={t('rules.remove')} danger ready={!sending}
      onConfirm={() => void confirm()} onCancel={onClose}>
      <p>{t('rules.remove_text', { count: view.rule_set?.count ?? view.rules.length, cited: citedRuleCount(view.rules) })}</p>
      {error !== null && <p className="message-error" role="alert" data-testid="rules-remove-error">{error}</p>}
    </Confirm>
  );
}
