// RuleDefinition.tsx
// The definition of a rule, the one component of the panel, the sheet and the presentation: number, title, state, version of the source, approval, update, text, example and address; the texts in plain text as the host gives them, each in its language, the fields left out by the source omitted; line breaks, tabs and the spaces at the start and the end kept as written by the class `rule-as-written` of rules.css (contract A, section 1).

import { useTranslation } from 'react-i18next';
import { formatDay } from '../../shared/i18n/formatDate.ts';
import type { Translate } from '../../shared/i18n/i18n.ts';
import type { Rule, RuleStatus, RuleText } from './model/rulesTypes.ts';
import { RuleAddress } from './RuleAddress.tsx';
import { facts as assembleFacts } from '../../shared/i18n/assembly.ts';

/** The language a text carries for the browser and a screen reader; none for a text without a known language. */
const langOf = (text: RuleText): string | undefined => (text.language === 'und' ? undefined : text.language);

/** What the words and the dates around a rule are written with; the texts of the rule keep their own language. */
export interface RuleWriting {
  readonly t: Translate;
  readonly language: string;
}

/** The state of a rule as a pill: « Proposed », « Approved », « Retired »; in the language of the interface unless words are given. */
export function RuleStatusPill({ status, words }: { status: RuleStatus; words?: Translate }) {
  const { t: interfaceWords } = useTranslation();
  const t = words ?? interfaceWords;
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
function RuleFacts({ rule, writing }: { rule: Rule; writing: RuleWriting }) {
  const { t, language } = writing;
  const approval = approvalOf(rule, t, language);
  const facts = [
    rule.source_version === null ? null : t('rules.version', { version: rule.source_version }),
    approval,
    rule.updated_on === null ? null : t('rules.updated', { date: formatDay(rule.updated_on, language) }),
  ].filter((fact) => fact !== null);
  if (facts.length === 0) return null;
  return <p className="field-hint rule-facts">{assembleFacts(facts, t)}</p>;
}

/**
 * The definition; `head` false leaves the number and the title to the row of the panel that shows them already. It is
 * written in the language of the interface, or as `shown` says: a presentation gives the language its map is shown in.
 */
export function RuleDefinition({ rule, head = true, shown }: { rule: Rule; head?: boolean; shown?: RuleWriting }) {
  const { t: interfaceWords, i18n } = useTranslation();
  const writing = shown ?? { t: interfaceWords, language: i18n.language };
  const { t } = writing;
  return (
    <div className="rule-definition" data-testid="rule-definition">
      {head && (
        <p className="rule-head">
          <strong className="rule-id" data-testid="rule-id">{rule.id}</strong>{' '}
          <span className="rule-title rule-as-written" lang={langOf(rule.title)} data-testid="rule-title">{rule.title.text}</span>
        </p>
      )}
      <p className="rule-state"><RuleStatusPill status={rule.status} words={t} /></p>
      <RuleFacts rule={rule} writing={writing} />
      <p className="rule-text rule-as-written" lang={langOf(rule.text)} data-testid="rule-text">{rule.text.text}</p>
      {rule.example !== null && (
        <div className="rule-example">
          <p className="field-hint">{t('rules.example')}</p>
          <p className="rule-as-written" lang={langOf(rule.example)} data-testid="rule-example">{rule.example.text}</p>
        </div>
      )}
      {rule.url !== null && <RuleAddress url={rule.url} words={t} />}
    </div>
  );
}
