// beforeAfterMarks.ts
// Presentation-specific spoken lines and title formatting for « Before and after » (lot 8, P2, IV.J), delegating all diff marking, absent-submap detection, and indicator gap calculation to `features/milestones/model/{differences,gap}.ts` (lot 6, ADR 130).

import type { Translate } from '../../../../shared/i18n/i18n.ts';
import type { ChangeNature, MilestoneView, StateComparisonView, StateSideView } from '../../../milestones/api/milestonesApi.ts';
import { gapRowsOf, sideTitle } from '../../../milestones/model/gap.ts';
import type { StreamWriting } from '../../model/valueStream.ts';

export type ComparisonSide = 'before' | 'after';

/** Formats the banner and opening title of « Before » (via `sideTitle` from `gap.ts`, never « la source ») or « After ». */
export function beforeAfterSideTitle(
  side: ComparisonSide,
  origin: MilestoneView | null,
  interfaceLanguage: string,
  t: Translate,
): string {
  if (side === 'after' || origin === null) return t('presenter.before_after.after_title');
  const sideView: StateSideView = { state: 'milestone', milestone: origin, project_code: '', source_language: interfaceLanguage };
  return t('presenter.before_after.before_prefix', { name: sideTitle(sideView, interfaceLanguage, t) });
}

/** Spoken sentence added to a marked step in the presentation language when the presenter wrote no custom comment. */
export function beforeAfterStepNote(mark: ChangeNature | undefined, side: ComparisonSide, t: Translate): string | null {
  if (mark === undefined) return null;
  if (mark === 'added') return t('presenter.before_after.say_step_added');
  if (mark === 'removed') return t('presenter.before_after.say_step_removed');
  return t(side === 'before' ? 'presenter.before_after.say_step_changed_before' : 'presenter.before_after.say_step_changed_after');
}

/** Spoken closing summary of the indicator gap on « After », reading `gapRowsOf` from `features/milestones/model/gap.ts` (6.01, P.01). */
export function beforeAfterClosingLines(comparison: StateComparisonView, writing: StreamWriting): string[] {
  if (comparison.difference.is_empty ?? comparison.difference.counts.length === 0) {
    return [writing.t('presenter.before_after.say_no_difference')];
  }
  if (comparison.indicators === null) return [];
  const rows = gapRowsOf(comparison.indicators, writing);
  const keyCodes = new Set(['lead_hours', 'work_minutes', 'handoffs', 'lost_hours_per_month', 'open_pain_points']);
  const lines: string[] = [];
  for (const row of rows) {
    if (!keyCodes.has(row.code)) continue;
    if (row.state === 'changed' && row.gain !== null) {
      const relativeShare = row.share === null ? null : writing.t('comparison.gap.share', { share: row.share });
      lines.push(relativeShare === null
        ? writing.t('presenter.before_after.say_gain', { name: row.name, gain: row.gain })
        : writing.t('presenter.before_after.say_gain_share', { name: row.name, gain: row.gain, share: relativeShare }));
    } else if (row.state === 'unchanged') {
      lines.push(writing.t('presenter.before_after.say_unchanged', { name: row.name }));
    }
  }
  return lines;
}
