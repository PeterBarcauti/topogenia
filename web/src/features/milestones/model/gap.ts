// gap.ts
// The gap of the indicators between two states in words (contract 1.7, 4.4): each row named and written by the words of the panel « Analysis », its state read by the gain and never by better, its share relative to before; and the title of a side.

import type { Schema } from '../../../api/client.ts';
import type { Translate } from '../../../shared/i18n/i18n.ts';
import { changeRowsOf, snapshotDate, type ChangeRow } from '../../map/model/snapshots.ts';
import type { StreamWriting } from '../../map/model/valueStream.ts';
import type { StateSideView } from '../api/milestonesApi.ts';

/** What the gain of an indicator says: nothing moved, known on one side only, known on none, or a gain. */
export type GapState = 'unchanged' | 'not_comparable' | 'unknown' | 'changed';

/** An indicator of the gap: the row of the panel « Analysis », its state, and its share relative to before (null: none). */
export interface GapRow extends ChangeRow {
  readonly state: GapState;
  readonly share: string | null;
}

/** The state of an indicator by its gain alone (contract 1.7): `better` is never read for it. */
function stateOf(change: Schema<'IndicatorChange'>): GapState {
  if (change.gain === 0) return 'unchanged';
  if (change.gain !== null) return 'changed';
  return change.before === null && change.after === null ? 'unknown' : 'not_comparable';
}

/**
 * The share of a gain relative to the value before, signed as the gain is (the minus sign U+2212); never symmetric (from
 * 10 to 20 is +100 %, from 20 to 10 is -50 %).
 */
const shareText = (share: number, language: string): string =>
  new Intl.NumberFormat(language, { style: 'percent', maximumFractionDigits: 0, signDisplay: 'exceptZero' }).format(share).replace('-', '−');

/** The twelve indicators compared, in the order of the host, each in words. */
export function gapRowsOf(indicators: readonly Schema<'IndicatorChange'>[], writing: StreamWriting): GapRow[] {
  const rows = changeRowsOf(indicators, writing);
  return indicators.map((change, index) => {
    const state = stateOf(change);
    const row = rows[index] as ChangeRow;
    return { ...row, state, share: state === 'changed' && change.gain_share !== null ? shareText(change.gain_share, writing.language) : null };
  });
}

/** The name of a side: its milestone and the day it was set, else the current state (contract 4.8: never « the source »). */
export function sideTitle(side: StateSideView, language: string, t: Translate): string {
  if (side.milestone === null) return t('comparison.current');
  return t('comparison.side_milestone', { name: side.milestone.name, date: snapshotDate(side.milestone.created_at, language) });
}
