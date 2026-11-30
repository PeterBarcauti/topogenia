// RuleDefinition.tsx
// The definition of a rule, the one component of the panel, the sheet and the presentation: number, title, state, version of the source, approval, update, text, example and address; the texts in plain text as the host gives them, each in its language, the fields left out by the source omitted; line breaks, tabs and the spaces at the start and the end kept as written by the class `rule-as-written` of rules.css (contract A, section 1).

import { useTranslation } from 'react-i18next';
import { formatDay } from '../../shared/i18n/formatDate.ts';
import type { Translate } from '../../shared/i18n/i18n.ts';
import type { Rule, RuleStatus, RuleText } from './model/rulesTypes.ts';
import { RuleAddress } from './RuleAddress.tsx';

/** The language a text carries for the browser and a screen reader; none for a text without a known language. */
const langOf = (text: RuleText): string | undefined => (text.language === 'und' ? undefined : text.language);

/** The state of a rule as a pill: « Proposed », « Approved », « Retired ». */
export function RuleStatusPill({ status }: { status: RuleStatus }) {
  const { t } = useTranslation();
  return <span className={`rule-status is-${status}`} data-testid="rule-status">{t(`rules.status.${status}`)}</span>;
}

/** Who approved the rule and when, with what the source gives of it; nothing when it gives neither. */
function approvalOf(rule: Rule, t: Translate, language: string): string | null {
  const date = rule.approved_on === null ? null : formatDay(rule.approved_on, language);
  if (rule.approved_by !== null && date !== null) return t('rules.approved', { by: rule.approved_by, date });
  if (rule.approved_by !== null) return t('rules.approved_by', { by: rule.approved_by });
  return date === null ? null : t('rules.approved_on', { date });
}

/** The facts of the source under the head: version, approval, update; each one only when the source gives it. */
function RuleFacts({ rule }: { rule: Rule }) {
  const { t, i18n } = useTranslation();
  const approval = approvalOf(rule, t, i18n.language);
  const facts = [
    rule.source_version === null ? null : t('rules.version', { version: rule.source_version }),
    approval,
    rule.updated_on === null ? null : t('rules.updated', { date: formatDay(rule.updated_on, i18n.language) }),
  ].filter((fact) => fact !== null);
  if (facts.length === 0) return null;
  return <p className="field-hint rule-facts">{facts.join(' · ')}</p>;
}

/** The definition; `head` false leaves the number and the title to the row of the panel that shows them already. */
export function RuleDefinition({ rule, head = true }: { rule: Rule; head?: boolean }) {
  const { t } = useTranslation();
  return (
    <div className="rule-definition" data-testid="rule-definition">
      {head && (
        <p className="rule-head">
          <strong className="rule-id" data-testid="rule-id">{rule.id}</strong>{' '}
          <span className="rule-title rule-as-written" lang={langOf(rule.title)} data-testid="rule-title">{rule.title.text}</span>
        </p>
      )}
      <p className="rule-state"><RuleStatusPill status={rule.status} /></p>
      <RuleFacts rule={rule} />
      <p className="rule-text rule-as-written" lang={langOf(rule.text)} data-testid="rule-text">{rule.text.text}</p>
      {rule.example !== null && (
        <div className="rule-example">
          <p className="field-hint">{t('rules.example')}</p>
          <p className="rule-as-written" lang={langOf(rule.example)} data-testid="rule-example">{rule.example.text}</p>
        </div>
      )}
      {rule.url !== null && <RuleAddress url={rule.url} />}
    </div>
  );
}
