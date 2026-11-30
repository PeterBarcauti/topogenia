// ComparisonHeader.tsx
// The head of the comparison of two states (ADR 130): its title, the two states chosen « Before » and « After » (the current state and each milestone, never twice the same, the older always on the left), « Up one level », « Read only » and « Close the comparison ».

import { ArrowUp, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../shared/ui/Button.tsx';
import { CURRENT_STATE, type MilestoneView, type StateRef } from '../api/milestonesApi.ts';
import type { ComparisonMode } from '../comparisonView.ts';

/** The time a milestone was set; one not listed yet is not placed. */
const timeOf = (state: StateRef, milestones: readonly MilestoneView[] | null): number | null => {
  const found = milestones?.find((milestone) => milestone.id === state);
  return found === undefined ? null : Date.parse(found.created_at);
};

/**
 * The two states with the older on the left (by `created_at`, the current state the most recent): swapping the sides
 * would swap the added and the removed (contract 2.6).
 */
export function inOrder(before: StateRef, after: StateRef, milestones: readonly MilestoneView[] | null): readonly [StateRef, StateRef] {
  if (before === CURRENT_STATE || after === CURRENT_STATE) return before === CURRENT_STATE ? [after, before] : [before, after];
  const left = timeOf(before, milestones);
  const right = timeOf(after, milestones);
  return left !== null && right !== null && left > right ? [after, before] : [before, after];
}

export interface ComparisonHeaderProps {
  readonly mode: ComparisonMode;
  readonly before: StateRef;
  readonly after: StateRef;
  readonly milestones: readonly MilestoneView[] | null;
  /** The names of the two states by the reply of the comparison, for a state the list does not name (null meanwhile). */
  readonly names: { readonly before: string | null; readonly after: string | null };
  /** A detailed map is shown: « Up one level » goes back to the map above. */
  readonly canGoUp: boolean;
  readonly onChoose: (before: StateRef, after: StateRef) => void;
  readonly onUp: () => void;
  readonly onClose: () => void;
}

/** The list of the states of one side; the state of the other side cannot be chosen. */
function StatePicker({ side, value, other, milestones, name, onPick }: {
  side: 'before' | 'after'; value: StateRef; other: StateRef; milestones: readonly MilestoneView[] | null; name: string | null; onPick: (state: StateRef) => void;
}) {
  const { t } = useTranslation();
  const known = milestones ?? [];
  // A state chosen before the list is read (or when it cannot be read) stays shown as an option of its own, never by its identifier.
  const unlisted = value !== CURRENT_STATE && !known.some((milestone) => milestone.id === value);
  return (
    <label className="comparison-picker">
      <span className="comparison-picker-label">{t(`comparison.${side}`)}</span>
      <select value={value} data-testid={`comparison-${side}-state`} onChange={(event) => { onPick(event.target.value); }}>
        <option value={CURRENT_STATE} disabled={other === CURRENT_STATE}>{t('comparison.current')}</option>
        {known.map((milestone) => <option key={milestone.id} value={milestone.id} disabled={other === milestone.id}>{milestone.name}</option>)}
        {unlisted && <option value={value}>{name ?? t('comparison.milestone')}</option>}
      </select>
    </label>
  );
}

export function ComparisonHeader({ mode, before, after, milestones, names, canGoUp, onChoose, onUp, onClose }: ComparisonHeaderProps) {
  const { t } = useTranslation();
  const pick = (side: 'before' | 'after') => (state: StateRef) => {
    const [left, right] = side === 'before' ? [state, after] : [before, state];
    if (left !== right) onChoose(...inOrder(left, right, milestones));
  };
  return (
    <header className="comparison-header" data-testid="comparison-header">
      <h1 className="comparison-title" id="comparison-title">{t(mode === 'before_after' ? 'comparison.before_after_title' : 'comparison.title')}</h1>
      <span className="comparison-read-only" data-testid="comparison-read-only">{t('comparison.read_only')}</span>
      <StatePicker side="before" value={before} other={after} milestones={milestones} name={names.before} onPick={pick('before')} />
      <StatePicker side="after" value={after} other={before} milestones={milestones} name={names.after} onPick={pick('after')} />
      <span className="comparison-header-end">
        {canGoUp && <Button testId="comparison-up" icon={ArrowUp} variant="secondary" onClick={onUp}>{t('comparison.up')}</Button>}
        <Button testId="comparison-close" icon={X} variant="secondary" onClick={onClose}>{t('comparison.close')}</Button>
      </span>
    </header>
  );
}
