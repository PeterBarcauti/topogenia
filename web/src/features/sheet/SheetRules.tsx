// SheetRules.tsx
// The rules a sheet applies, read against the rule set of the project in the language its maps are shown in (3.6, lot 13): the field to type them or their pills, the definition of the pill opened shown under them, one at a time, closed by Escape with the focus back on the pill; on a rule to define, the facilitator is offered the load of a rules file.

import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useKeyLayer } from '../../shared/keyboard/KeyboardContext.tsx';
import type { Rule, RulesView } from '../rules/model/rulesTypes.ts';
import { RuleDefinition } from '../rules/RuleDefinition.tsx';
import { useRules } from '../rules/useRules.ts';
import { RulesField } from './form/RulesField.tsx';
import type { KnownRule } from './model/ruleIds.ts';
import { RulePills } from './RulePills.tsx';
import { useSheet } from './SheetContext.tsx';

/** The rules of the rule set as the sheet shows them: number, title in the language the host chose, state. */
const choicesOf = (view: RulesView | null): KnownRule[] =>
  (view?.rules ?? []).map((rule) => ({ id: rule.id, title: rule.title.text, status: rule.status, ...(rule.title.language === 'und' ? {} : { language: rule.title.language }) }));

/** The rule set of the project of the sheet, none where the sheet stands without its map. */
function useSheetRuleSet() {
  const { props } = useSheet();
  const link = props.rules;
  const { view } = useRules(link?.projectId ?? null, props.translation?.language);
  const rules = new Map<string, Rule>((view?.rules ?? []).map((rule) => [rule.id, rule]));
  const choices = choicesOf(view);
  const known = (id: string) => choices.find((rule) => rule.id === id);
  return { link, rules, choices, known };
}

/** What is open under the pills: the definition of a rule, or the offer to load a file for a rule to define. */
function Opened({ id, rule, onLoad }: { id: string; rule: Rule | undefined; onLoad: (() => void) | null }) {
  const { t } = useTranslation();
  if (rule !== undefined) return <RuleDefinition rule={rule} />;
  return (
    <div className="rule-definition" data-testid="sheet-rule-unknown">
      <p><strong className="rule-id">{id}</strong> {t('sheet.rule_unknown')}</p>
      {onLoad !== null && (
        <button type="button" className="link-button" data-testid="sheet-rule-load" onClick={onLoad}>{t('rules.load')}</button>
      )}
    </div>
  );
}

export interface SheetRulesProps {
  /** The numbers the sheet cites. */
  readonly ids: readonly string[];
  /** The field to type them, for who may fill the sheet; their pills otherwise. */
  readonly editable: boolean;
  readonly onChange?: (ids: readonly string[]) => void;
  readonly error?: string | null;
}

export function SheetRules({ ids, editable, onChange, error = null }: SheetRulesProps) {
  const { link, rules, choices, known } = useSheetRuleSet();
  const [openId, setOpenId] = useState<string | null>(null);
  const pill = useRef<HTMLButtonElement | null>(null);
  const open = (id: string, button: HTMLButtonElement) => {
    pill.current = button;
    setOpenId((current) => (current === id ? null : id));
  };
  const close = () => {
    setOpenId(null);
    pill.current?.focus();
  };
  const shown = openId !== null && ids.includes(openId) ? openId : null;
  // Escape closes the definition shown before the panel: the layer of the panels asks the last one added first.
  useKeyLayer('panel', (event, chord) => {
    if (chord !== 'Escape') return false;
    if (event.type === 'keydown') close();
    return true;
  }, shown !== null);
  // A pill taken away takes its definition with it: cited again, the rule opens nothing by itself (cross review 2, R2-4).
  const change = (next: readonly string[]) => {
    if (openId !== null && !next.includes(openId)) setOpenId(null);
    onChange?.(next);
  };
  const onLoad = link !== undefined && link.canLoad ? link.onLoad : null;
  return (
    <div className="sheet-rules-applied" data-testid="sheet-rules-applied">
      {editable && onChange !== undefined
        ? <RulesField value={ids} onChange={change} known={known} choices={choices} error={error} openId={shown} onOpen={open} />
        : <RulePills ids={ids} known={known} openId={shown} onOpen={open} />}
      {shown !== null && <Opened id={shown} rule={rules.get(shown)} onLoad={onLoad} />}
    </div>
  );
}
