// leftOut.ts
// What a file or a copy leaves behind, told in the words of the person (3.6, lot 13, task 13.26): each kind counted, a count of zero never announced.

import type { TFunction } from 'i18next';
import { listed } from '../../../shared/i18n/assembly.ts';

/** The counts of the host by kind, of a preview or of a header. */
export type LeftOutCounts = Readonly<Record<string, number>>;

/** The kinds counted by the host, in the order they are told; its total is not one. */
const KINDS = ['notes', 'attachments', 'review_marks', 'translations', 'stale_marks', 'tools', 'milestones'] as const;

/** One line for each kind left out: « 3 notes », « 1 image jointe »; none when everything goes. */
export const leftOutLines = (counts: LeftOutCounts | undefined, t: TFunction): string[] =>
  KINDS.flatMap((kind) => {
    const count = counts?.[kind] ?? 0;
    return count > 0 ? [t(`left_out.${kind}`, { count })] : [];
  });

/** The whole in one sentence, for a notification; null when nothing is left out. */
export function leftOutText(counts: LeftOutCounts | undefined, t: TFunction): string | null {
  const lines = leftOutLines(counts, t);
  return lines.length === 0 ? null : t('left_out.sentence', { list: listed(lines, t) });
}
