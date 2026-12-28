// RulesField.tsx
// The rules a step applies, typed as pills like the tools: a number added by Enter or a comma, or by leaving the field or the sheet going away when it has a valid form (what is typed before is a search, cited by nothing and said faulty by nothing, dropped without a word when left), the last one taken by Backspace, a cross on each; under it, the rules of the rule set whose number starts with what is typed or whose title holds it, chosen by the arrows and Enter or by the mouse, a retired rule last and said so; every fault said under the field, the number kept as typed; a number never cut during a conversion, ended at the separators an input method types too, and cited with its full width forms in ASCII (decision 152, point 9 and amendment 1); nothing of a conversion still open cited, by Enter, by leaving the field or by the sheet going away, and Backspace its own (1.10 r1); nor by a proposal clicked, the arrows and Escape its own too (1.10 r2).

import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useComposition } from '../../../shared/keyboard/useComposition.ts';
import { Icon } from '../../../shared/ui/Icon.tsx';
import { citedRuleId, proposedRules, ruleIdFaults, typedRuleIds, unsavedRuleIds, type KnownRule, type RuleIdFault, type RuleLookup } from '../model/ruleIds.ts';
import { RulePill } from '../RulePills.tsx';

export interface RulesFieldProps {
  /** The numbers the sheet cites, in the order chosen. */
  readonly value: readonly string[];
  readonly onChange: (ids: readonly string[]) => void;
  readonly known: RuleLookup;
  /** The rules of the rule set the field proposes. */
  readonly choices: readonly KnownRule[];
  /** The refusal of the host on the rules (VALEUR_INVALIDE, field « rules »). */
  readonly error?: string | null;
  /** The number whose definition is open under the field, and how a pill opens it. */
  readonly openId?: string | null;
  readonly onOpen?: (id: string, pill: HTMLButtonElement) => void;
}

/** The key and the values of the sentence of a fault, as the field says it. */
function faultSentence(fault: RuleIdFault): readonly [string, Readonly<Record<string, string | number>>] {
  switch (fault.kind) {
    case 'character': return ['sheet.rule_character', { character: fault.character }];
    case 'length': return ['sheet.rule_length', { id: fault.id, max: fault.max }];
    case 'twice': return ['sheet.rule_twice', { id: fault.id }];
    case 'max': return ['sheet.rules_max', { max: fault.max }];
  }
}

/** The rules proposed under the field; a press keeps the focus in the field, so that leaving it adds nothing. */
function Proposals({ id, rules, active, onChoose }: { id: string; rules: readonly KnownRule[]; active: number; onChoose: (rule: KnownRule) => void }) {
  const { t } = useTranslation();
  return (
    <ul id={id} className="rule-proposals suggestions" role="listbox" aria-label={t('sheet.rule_proposals')} data-testid="sheet-rule-proposals">
      {rules.map((rule, index) => (
        <li key={rule.id} id={`${id}-${String(index)}`} role="option" aria-selected={index === active} className={`suggest${index === active ? ' is-active' : ''}`}
          data-testid={`sheet-rule-proposal-${rule.id}`} onMouseDown={(event) => { event.preventDefault(); }} onClick={() => { onChoose(rule); }}>
          <strong>{rule.id}</strong>
          <span lang={rule.language}>{rule.title}</span>
          {rule.status === 'retired' && <small className="rule-pill-state">{t('sheet.rule_state.retired')}</small>}
        </li>
      ))}
    </ul>
  );
}

/** What the field keeps: what is typed, the proposal under the arrows (none until asked), the proposals closed by Escape. */
function useTyping(value: readonly string[], onChange: (ids: readonly string[]) => void, known: RuleLookup) {
  const [typing, setTyping] = useState('');
  const [active, setActive] = useState(-1);
  const [closed, setClosed] = useState(false);
  // What a conversion composes, shown and searched, kept apart from what is typed until its end (1.10 r1).
  const [composed, setComposed] = useState<string | null>(null);
  const tail = typing.trim();
  // What is typed is cited only once ended (Enter, a comma, leaving the field) or chosen: a search by the title cites nothing.
  const write = (ids: readonly string[] | null, rest: string) => {
    if (ids !== null) onChange(ids);
    setTyping(rest);
    setActive(-1);
    setClosed(false);
  };
  const type = (text: string) => {
    const typed = typedRuleIds(text);
    write(typed.ended.length === 0 ? null : [...value, ...typed.ended], typed.typing);
  };
  // Enter cites what is typed whatever it is, its fault said, as a comma does (second reading, C).
  const end = () => {
    if (tail !== '') onChange([...value, citedRuleId(tail)]);
    setTyping('');
    setActive(-1);
  };
  // Left in any way, the field cites what is typed when it is the number of a rule of the rule set, or a valid form that
  // holds a digit; anything else is a search: left in the field, as typed, while the sheet stays, so that it is seen not
  // cited (Enter cites it), dropped when the sheet goes away (cross review 2, R2-11; second reading, D).
  const settle = () => {
    setActive(-1);
    const id = citedRuleId(tail);
    if (id === '') return;
    if (known(id) === undefined && (ruleIdFaults([id]).length > 0 || !/\d/.test(id))) return;
    onChange([...value, id]);
    setTyping('');
  };
  // During a conversion what is composed is shown and searched, never cut nor cited; it is cut at its end (decision 152, point 9).
  // Left during it, the field cites nothing of it, and is left at its end, its number cited once (1.10 r1).
  const composition = useComposition<HTMLInputElement>({
    composing: (text) => {
      setComposed(text);
      setActive(-1);
      setClosed(false);
    },
    typed: (text) => {
      setComposed(null);
      type(text);
    },
    left: settle,
  });
  // The sheet taken away with the caret in the field leaves no blur (audit 3.2): the field is settled as it goes, before
  // the closing sends what waits (the cleanups of layout effects run before those of the other effects); during a
  // conversion, it cites what was typed before it, nothing of it (1.10 r1).
  const leaving = useRef(settle);
  useLayoutEffect(() => {
    leaving.current = settle;
  });
  useLayoutEffect(() => () => {
    leaving.current();
  }, []);
  return { typing, shown: composed ?? typing, settled: value, active, setActive, closed, setClosed, write, composition, end };
}

export function RulesField({ value, onChange, known, choices, error = null, openId = null, onOpen }: RulesFieldProps) {
  const { t } = useTranslation();
  const id = useId();
  const field = useTyping(value, onChange, known);
  const faults = ruleIdFaults(value);
  // What a fault leaves out of the sheet saved, said with it (cross review 2, R2-9).
  const unsaved = faults.length > 0 ? unsavedRuleIds(value) : [];
  const faultyAt = new Set(faults.map((fault) => ('at' in fault ? fault.at : -1)));
  const proposals = field.closed ? [] : proposedRules(choices, field.shown, field.settled);
  // A proposal chosen while a conversion is open would cite it beside what is composed, cited again at its end (1.10 r2).
  const choose = (rule: KnownRule) => {
    if (field.composition.open()) return;
    field.write([...field.settled, rule.id], '');
  };
  const said = faults.length > 0 || error !== null;
  // While a conversion is open, Enter, Backspace, the arrows (its candidates) and Escape (its cancel) are its own,
  // whatever key the browser gives: the field does nothing with them, their default action kept, Escape held from the
  // panel as when the proposals are shown (1.10 r1, r2).
  const keyed = (event: KeyboardEvent<HTMLInputElement>) => {
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (step !== 0 && proposals.length > 0) {
      if (field.composition.open()) return;
      event.preventDefault();
      // From none to the last and back to none: Enter on none keeps what is typed.
      field.setActive(Math.min(Math.max(field.active + step, -1), proposals.length - 1));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (field.composition.open()) return;
      const chosen = proposals[field.active];
      if (chosen !== undefined) choose(chosen);
      else field.end();
    } else if (event.key === 'Escape' && proposals.length > 0) {
      event.stopPropagation();
      if (field.composition.open()) return;
      field.setClosed(true);
      field.setActive(-1);
    } else if (event.key === 'Backspace' && !field.composition.open() && field.typing === '' && field.settled.length > 0) field.write(field.settled.slice(0, -1), '');
  };
  return (
    <div className="sheet-rules">
      <div className="tool-field" data-testid="sheet-rules-field">
        {field.settled.map((rule, index) => (
          <span key={`${String(index)}-${rule}`} className="rule-chip">
            <RulePill id={rule} known={known} faulty={faultyAt.has(index)} open={rule === openId} onOpen={onOpen} describedBy={said ? `${id}-faults` : undefined} />
            <button type="button" className="rule-chip-remove" aria-label={t('sheet.rule_remove', { id: rule })} data-testid={`sheet-rule-remove-${String(index)}`}
              onClick={() => { field.write(field.settled.filter((_, at) => at !== index), field.typing); }}>
              <Icon icon={X} size={11} />
            </button>
          </span>
        ))}
        <input type="text" className="tool-field-input" role="combobox" value={field.shown} aria-label={t('sheet.rules')} placeholder={t('sheet.rules_add')}
          aria-autocomplete="list" aria-expanded={proposals.length > 0} aria-controls={proposals.length > 0 ? `${id}-proposals` : undefined}
          aria-activedescendant={proposals[field.active] === undefined ? undefined : `${id}-proposals-${String(field.active)}`}
          aria-invalid={said} aria-describedby={said ? `${id}-faults` : undefined} data-testid="sheet-rules"
          onChange={field.composition.onChange} onCompositionStart={field.composition.onCompositionStart}
          onCompositionUpdate={field.composition.onCompositionUpdate} onCompositionEnd={field.composition.onCompositionEnd}
          onKeyDown={keyed} onBlur={field.composition.onBlur} onFocus={field.composition.onFocus} />
      </div>
      {proposals.length > 0 && <Proposals id={`${id}-proposals`} rules={proposals} active={field.active} onChoose={choose} />}
      {said && (
        <ul id={`${id}-faults`} className="field-error rule-faults" role="alert" data-testid="sheet-rules-faults">
          {faults.map((fault, index) => <li key={`${String(index)}-${fault.kind}`}>{t(...faultSentence(fault))}</li>)}
          {unsaved.length > 0 && <li>{t('sheet.rules_unsaved', { count: unsaved.length, list: unsaved.join(', ') })}</li>}
          {error !== null && <li>{error}</li>}
        </ul>
      )}
    </div>
  );
}
