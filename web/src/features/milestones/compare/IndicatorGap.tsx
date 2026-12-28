// IndicatorGap.tsx
// The gap of the indicators between the two states (contract 1.7, 4.4): twelve rows in the order received, named and written as in the panel « Analysis »; the state read by the gain (unchanged, not comparable, unknown), a gain with its share relative to before, coloured by the way the core says is better.

import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { Schema } from '../../../api/client.ts';
import { aside, listed } from '../../../shared/i18n/assembly.ts';
import type { Translate } from '../../../shared/i18n/i18n.ts';
import type { StreamWriting } from '../../map/model/valueStream.ts';
import { gapRowsOf, type GapRow } from '../model/gap.ts';

/** The words of the gap of a row: the gain and its share, or its state. */
function gapText(row: GapRow, t: (key: string, options?: Record<string, unknown>) => string): string {
  if (row.state === 'unchanged') return t('comparison.gap.unchanged');
  if (row.state === 'not_comparable') return t('comparison.gap.not_comparable');
  if (row.state === 'unknown') return t('comparison.gap.unknown');
  const gain = row.gain ?? '';
  return row.share === null ? gain : aside(gain, t('comparison.gap.share', { share: row.share }), t);
}

/**
 * The gap of a row, coloured by the way the core says is better, and that way said in words too (its title, and a text
 * a screen reader reads after the gap), as the table of the panel « Analysis » does: the colour is never alone. Its
 * words are those of the interface, or those given with the row by a presentation of the map in another language.
 */
export function GapCell({ row, words }: { row: GapRow; words?: Translate }) {
  const { t: interfaceWords } = useTranslation();
  const t = words ?? interfaceWords;
  const better = row.state === 'changed' ? row.better : null;
  const said = better === null ? undefined : t(better ? 'snapshots.better' : 'snapshots.worse');
  return (
    <td className={better === null ? undefined : better ? 'is-better' : 'is-worse'} title={said}>
      {gapText(row, t)}
      {said !== undefined && <span className="gap-said">{listed(['', said], t)}</span>}
    </td>
  );
}

export function IndicatorGap({ indicators, writing }: { indicators: readonly Schema<'IndicatorChange'>[]; writing: StreamWriting }) {
  const { t } = useTranslation();
  const rows = useMemo(() => gapRowsOf(indicators, writing), [indicators, writing]);
  return (
    <section className="comparison-gap" aria-labelledby="comparison-gap-title" data-testid="comparison-gap">
      <h3 className="comparison-panel-heading" id="comparison-gap-title">{t('comparison.indicators')}</h3>
      <table className="snapshot-table">
        <thead>
          <tr><th scope="col">{t('snapshots.indicator')}</th><th scope="col">{t('comparison.before')}</th><th scope="col">{t('comparison.after')}</th><th scope="col">{t('snapshots.gain')}</th></tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.code} className={row.part ? 'is-part' : undefined} data-testid={`comparison-gap-${row.code}`}>
              <th scope="row">{row.name}</th>
              <td>{row.before ?? '?'}</td>
              <td>{row.after ?? '?'}</td>
              <GapCell row={row} />
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
