// rulesAnnex.ts
// The annex of the PDF of the project (lot 4): the rules the sheets written cite, once each, in the ordinal order of their numbers, each as the host gives it in the language of the PDF (number, title, state, version, approval, update, text, example, address); a number the rule set does not hold is a rule to define; no rule cited, no annex.

import type { TFunction } from 'i18next';
import type { PmapSheet } from '../../../../shared/pmap.ts';
import { formatDay } from '../../../../shared/i18n/formatDate.ts';
import type { Rule, RuleText, RulesView } from '../../../rules/model/rulesTypes.ts';
import type { Block } from './sheetBlocks.ts';
import { facts as assembleFacts } from '../../../../shared/i18n/assembly.ts';

/** The numbers the sheets cite, once each, in the ordinal order of their numbers (`PRET-002` before `pret-002`, as the host sorts them). */
export function citedRuleIds(sheets: readonly PmapSheet[]): string[] {
  const cited = new Set(sheets.flatMap((sheet) => sheet.rules ?? []));
  return [...cited].sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));
}

/** Who approved the rule and when, as the definition of the screen says it; nothing when the source says neither. */
function approval(rule: Rule, t: TFunction, language: string): string | null {
  const date = rule.approved_on === null ? null : formatDay(rule.approved_on, language);
  if (rule.approved_by !== null && date !== null) return t('rules.approved', { by: rule.approved_by, date });
  if (rule.approved_by !== null) return t('rules.approved_by', { by: rule.approved_by });
  return date === null ? null : t('rules.approved_on', { date });
}

/** The language a text of a rule declares: the one its source wrote; none for `und` (unknown) or an empty one, so that the text is taken for a text of the interface. */
function own(text: RuleText): { language?: string } {
  const language = text.language.trim();
  return language === '' || language.toLowerCase() === 'und' ? {} : { language };
}

/** A rule of the rule set: its head, its state and the facts of its source, its text, its example, its address as written. */
function ruleBlocks(rule: Rule, t: TFunction, language: string): Block[] {
  const facts = [
    t(`rules.status.${rule.status}`),
    rule.source_version === null ? null : t('rules.version', { version: rule.source_version }),
    approval(rule, t, language),
    rule.updated_on === null ? null : t('rules.updated', { date: formatDay(rule.updated_on, language) }),
  ].filter((fact) => fact !== null);
  return [
    { kind: 'heading', text: `${rule.id} ${rule.title.text}`, ...own(rule.title) },
    { kind: 'note', text: assembleFacts(facts, t) },
    { kind: 'text', text: rule.text.text, ...own(rule.text) },
    ...(rule.example === null ? [] : [{ kind: 'fact' as const, label: t('rules.example'), text: rule.example.text, ...own(rule.example) }]),
    ...(rule.url === null ? [] : [{ kind: 'fact' as const, label: t('rules.address'), text: rule.url }]),
  ];
}

/** The blocks of the annex, the rules cited in the order of their numbers; none without a rule cited. */
export function rulesAnnexBlocks(cited: readonly string[], view: RulesView | null, t: TFunction, language: string): Block[] {
  const rules = new Map((view?.rules ?? []).map((rule) => [rule.id, rule]));
  return cited.flatMap((id) => {
    const rule = rules.get(id);
    return rule === undefined ? [{ kind: 'heading' as const, text: id }, { kind: 'note' as const, text: t('sheet.rule_unknown') }] : ruleBlocks(rule, t, language);
  });
}
