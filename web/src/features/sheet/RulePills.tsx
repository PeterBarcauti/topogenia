// RulePills.tsx
// The rules a sheet cites as pills, in the order of the sheet: approved full, proposed marked, retired struck and marked, a number absent from the rule set dotted and named « Rule to define »; each pill a button whose name says the number and the state, a click or Enter opening its definition.

import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import type { RuleLookup } from './model/ruleIds.ts';

/** The state a pill shows: the one of its rule, or unknown for a number the rule set does not hold. */
export type RulePillState = 'approved' | 'proposed' | 'retired' | 'unknown';

/** The marks of each state, in the variables of the charter: full, plain, plain, dotted; a fault draws its border in the colour of an error. */
const LOOKS: Readonly<Record<RulePillState, CSSProperties>> = {
  approved: { borderStyle: 'solid', borderColor: 'var(--accent-ring)', background: 'var(--accent-soft)', color: 'var(--accent-strong)' },
  proposed: { borderStyle: 'solid', borderColor: 'var(--border)', background: 'var(--surface)', color: 'var(--text)' },
  retired: { borderStyle: 'solid', borderColor: 'var(--border)', background: 'var(--surface)', color: 'var(--text-muted)' },
  unknown: { borderStyle: 'dashed', borderColor: 'var(--text-muted)', background: 'var(--surface)', color: 'var(--text)' },
};
const FAULT: CSSProperties = { borderColor: 'var(--danger)' };

export const pillStateOf = (id: string, known: RuleLookup): RulePillState => known(id)?.status ?? 'unknown';

export interface RulePillProps {
  readonly id: string;
  readonly known: RuleLookup;
  /** The number holds a fault said under the field. */
  readonly faulty?: boolean;
  /** Whether its definition is open; said only when the pill opens one. */
  readonly open?: boolean;
  readonly onOpen?: (id: string, pill: HTMLButtonElement) => void;
  readonly describedBy?: string;
}

/** One pill: the number, and the word of its state when it is not approved. */
export function RulePill({ id, known, faulty = false, open = false, onOpen, describedBy }: RulePillProps) {
  const { t } = useTranslation();
  const state = pillStateOf(id, known);
  const style: CSSProperties = { borderWidth: 1, ...LOOKS[state], ...(faulty ? FAULT : {}) };
  return (
    <button type="button" className={`tool-pill rule-pill is-${state}${faulty ? ' is-fault' : ''}`} style={style}
      aria-label={t('sheet.rule_pill', { id, state: t(`sheet.rule_state.${state}`) })} aria-expanded={onOpen === undefined ? undefined : open}
      aria-invalid={faulty ? true : undefined} aria-describedby={describedBy} data-testid={`sheet-rule-${id}`}
      onClick={(event) => { onOpen?.(id, event.currentTarget); }}>
      {state === 'retired' ? <s>{id}</s> : id}
      {state === 'proposed' && <small className="rule-pill-state">{t('sheet.rule_state.proposed')}</small>}
      {state === 'retired' && <small className="rule-pill-state">{t('sheet.rule_state.retired')}</small>}
      {state === 'unknown' && <small className="rule-pill-state">{t('sheet.rule_unknown')}</small>}
    </button>
  );
}

export interface RulePillsProps {
  readonly ids: readonly string[];
  readonly known: RuleLookup;
  /** The number whose definition is open, one at a time. */
  readonly openId?: string | null;
  readonly onOpen?: (id: string, pill: HTMLButtonElement) => void;
}

/** The pills of the rules cited, read only; nothing drawn without a number. */
export function RulePills({ ids, known, openId = null, onOpen }: RulePillsProps) {
  if (ids.length === 0) return null;
  return (
    <span className="tool-pills rule-pills" data-testid="sheet-rule-pills">
      {ids.map((id, index) => <RulePill key={`${String(index)}-${id}`} id={id} known={known} open={id === openId} onOpen={onOpen} />)}
    </span>
  );
}
