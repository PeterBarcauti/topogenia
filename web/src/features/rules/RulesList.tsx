// RulesList.tsx
// The parts of the panel of the rule set: the numbers cited without a rule and the retired still cited, each with the steps that cite them; the list of the rules, one unfolded at a time on its definition and its steps, folded again by Escape.

import { useState, type KeyboardEvent } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Icon } from '../../shared/ui/Icon.tsx';
import type { Rule, RulesView, RuleStep } from './model/rulesTypes.ts';
import { RuleDefinition, RuleStatusPill } from './RuleDefinition.tsx';

/** The steps that cite a number, each a button that leads to its sheet (its map when it is another one). */
function RuleSteps({ steps, testId, onStep }: { steps: readonly RuleStep[]; testId: string; onStep: (step: RuleStep) => void }) {
  if (steps.length === 0) return null;
  return (
    <ul className="rule-steps" data-testid={testId}>
      {steps.map((step) => (
        <li key={step.step_id}>
          <button type="button" className="link-button" data-testid={`rules-step-${step.step_id}`} onClick={() => { onStep(step); }}>
            <code>{step.code}</code> {step.label}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** What a facilitator looks at first: the numbers cited that no rule defines, the rules retired that sheets still cite. */
export function CitedWithoutRule({ view, onStep }: { view: RulesView; onStep: (step: RuleStep) => void }) {
  const { t } = useTranslation();
  const retired = view.rules.filter((rule) => view.retired_still_cited.includes(rule.id));
  return (
    <>
      {view.unknown.length > 0 && (
        <section className="rules-cited message-warning" data-testid="rules-unknown">
          <h3>{t('rules.unknown_title')}</h3>
          <ul>{view.unknown.map((cited) => <li key={cited.id}><strong>{cited.id}</strong><RuleSteps steps={cited.steps} testId={`rules-unknown-${cited.id}`} onStep={onStep} /></li>)}</ul>
        </section>
      )}
      {view.retired_still_cited.length > 0 && (
        <section className="rules-cited message-warning" data-testid="rules-retired-cited">
          <h3>{t('rules.retired_cited_title')}</h3>
          <ul>{retired.map((rule) => <li key={rule.id}><strong>{rule.id}</strong> {rule.title.text}<RuleSteps steps={rule.steps} testId={`rules-retired-${rule.id}`} onStep={onStep} /></li>)}</ul>
        </section>
      )}
    </>
  );
}

/** A rule: its row (number, title, state, version, count of its steps) that unfolds its definition and its steps. */
function RuleRow({ rule, open, onToggle, onStep }: { rule: Rule; open: boolean; onToggle: () => void; onStep: (step: RuleStep) => void }) {
  const { t } = useTranslation();
  const fold = (event: KeyboardEvent<HTMLLIElement>) => {
    if (event.key !== 'Escape' || !open) return;
    event.preventDefault();
    event.stopPropagation();
    onToggle();
    event.currentTarget.querySelector<HTMLButtonElement>('button')?.focus();
  };
  return (
    <li className={open ? 'rule-row is-open' : 'rule-row'} onKeyDown={fold}>
      <button type="button" className="rule-row-button" aria-expanded={open} data-testid={`rules-row-${rule.id}`} onClick={onToggle}>
        <Icon icon={open ? ChevronDown : ChevronRight} size={14} />
        <strong className="rule-id">{rule.id}</strong>{' '}
        <span className="rule-title" lang={rule.title.language === 'und' ? undefined : rule.title.language}>{rule.title.text}</span>{' '}
        <RuleStatusPill status={rule.status} />
        {rule.source_version !== null && <span className="field-hint"> {t('rules.version', { version: rule.source_version })}</span>}
        <span className="field-hint"> {t('rules.used_by', { count: rule.steps.length })}</span>
      </button>
      {open && (
        <div className="rule-unfolded">
          <RuleDefinition rule={rule} head={false} />
          <RuleSteps steps={rule.steps} testId={`rules-steps-${rule.id}`} onStep={onStep} />
        </div>
      )}
    </li>
  );
}

/** The rules in the order of the host, one unfolded at a time. */
export function RulesList({ rules, onStep }: { rules: readonly Rule[]; onStep: (step: RuleStep) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <ul className="rules-list" data-testid="rules-list">
      {rules.map((rule) => (
        <RuleRow key={rule.id} rule={rule} open={open === rule.id} onStep={onStep}
          onToggle={() => { setOpen((current) => (current === rule.id ? null : rule.id)); }} />
      ))}
    </ul>
  );
}
