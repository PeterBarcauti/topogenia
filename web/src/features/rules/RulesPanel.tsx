// RulesPanel.tsx
// The panel of the rule set docked on the right (lot 4, 2.2), for every member: the numbers cited without a rule first, the head of the rule set, the search on the number and the title, the list; the load and the removal at its foot for the facilitator only. It receives its data and its gestures: no call of its own.

import { useMemo, useState } from 'react';
import { FileUp, Trash2, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDate } from '../../shared/i18n/formatDate.ts';
import { Button } from '../../shared/ui/Button.tsx';
import { FoldButton } from '../../shared/ui/FoldButton.tsx';
import { Icon } from '../../shared/ui/Icon.tsx';
import { matchingRules } from './model/rules.ts';
import type { RuleSetHead, RulesView, RuleStep } from './model/rulesTypes.ts';
import { CitedWithoutRule, RulesList } from './RulesList.tsx';
import { factSeparator } from '../../shared/i18n/assembly.ts';

export interface RulesPanelProps {
  /** The rule set read for the language of the interface; null while it is read. */
  readonly view: RulesView | null;
  /** The refusal of the reading, said in the panel. */
  readonly error?: string | null;
  /** The person may load and remove the rule set (the facilitator: `map.rights.structure`). */
  readonly canLoad: boolean;
  readonly onLoad: () => void;
  readonly onRemove: () => void;
  /** A step that cites a rule, chosen: its sheet on this map, its map otherwise. */
  readonly onStep: (step: RuleStep) => void;
  readonly onClose?: () => void;
  /** Escape typed in the search field (audit I-09). */
  readonly onEscape?: () => void;
}

/** The head of the rule set: its file, the day of its load, the date it gives of itself as written, its count of rules. */
function RulesHead({ head }: { head: RuleSetHead }) {
  const { t, i18n } = useTranslation();
  return (
    <div className="rules-head" data-testid="rules-head">
      <p>{t('rules.file', { name: head.source_name ?? t('rules.file_unnamed') })}</p>
      <p className="field-hint">
        {t('rules.loaded_at', { date: formatDate(head.loaded_at, i18n.language) })}
        {head.generated_at !== null && <>{factSeparator(t)}{t('rules.generated_at', { value: head.generated_at })}</>}
        {factSeparator(t)}{t('rules.count', { count: head.count })}
      </p>
    </div>
  );
}

/** The foot of the facilitator: the load, and the removal when there is a rule set. */
function RulesFoot({ view, onLoad, onRemove }: { view: RulesView | null; onLoad: () => void; onRemove: () => void }) {
  const { t } = useTranslation();
  return (
    <footer className="side-panel-foot">
      {view?.rule_set != null && <Button testId="rules-remove" icon={Trash2} variant="secondary" onClick={onRemove}>{t('rules.remove')}</Button>}
      <Button testId="rules-load" icon={FileUp} variant="primary" onClick={onLoad}>{t('rules.load')}</Button>
    </footer>
  );
}

/** The body: what is cited without a rule, the head or « No rule set », the search and the rules found. */
function RulesBody({ view, onStep, onEscape }: { view: RulesView; onStep: (step: RuleStep) => void; onEscape?: () => void }) {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const found = useMemo(() => matchingRules(view.rules, search), [view.rules, search]);
  return (
    <>
      <CitedWithoutRule view={view} onStep={onStep} />
      {view.rule_set === null ? <p className="muted">{t('rules.none')}</p> : <RulesHead head={view.rule_set} />}
      {view.rules.length > 0 && (
        <>
          <input type="search" className="field-control" data-testid="rules-search" value={search} maxLength={100} aria-label={t('rules.search')}
            placeholder={t('rules.search')} autoComplete="off" spellCheck={false} onChange={(event) => { setSearch(event.target.value); }}
            onKeyDown={(event) => {
              if (event.key !== 'Escape' || onEscape === undefined) return;
              event.preventDefault();
              event.stopPropagation();
              onEscape();
            }} />
          <RulesList rules={found} onStep={onStep} />
        </>
      )}
    </>
  );
}

export function RulesPanel({ view, error = null, canLoad, onLoad, onRemove, onStep, onClose, onEscape }: RulesPanelProps) {
  const { t } = useTranslation();
  const title = t('rules.title');
  return (
    <aside className="side-panel rules-panel" aria-label={title} data-testid="rules-panel">
      <header className="side-panel-head">
        <h2>{title}</h2>
        <FoldButton />
        {onClose !== undefined && (
          <button type="button" className="icon-button" aria-label={t('app.close')} title={t('app.close')} data-testid="rules-close" onClick={onClose}>
            <Icon icon={X} size={16} />
          </button>
        )}
      </header>
      <div className="side-panel-body">
        {error !== null && <p className="message-error" role="alert" data-testid="rules-error">{error}</p>}
        {view !== null && <RulesBody view={view} onStep={onStep} onEscape={onEscape} />}
      </div>
      {canLoad && <RulesFoot view={view} onLoad={onLoad} onRemove={onRemove} />}
    </aside>
  );
}
