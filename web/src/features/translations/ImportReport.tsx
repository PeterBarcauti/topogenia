// ImportReport.tsx
// What came of a workbook brought back: the translations saved, those that did not change, the rows left aside by reason with their lines and their originals, or the lines the host refused with why (annex B 5, B-5-22, B-5-23; lot 13, cadrage 6.2). The original, written in any language, is isolated from the direction of the line it stands in.

import { useTranslation } from 'react-i18next';
import { labelled, listed } from '../../shared/i18n/assembly.ts';
import { lineRanges } from './model/report.ts';
import type { ImportReported, RowFault } from './useWorkbook.ts';

/** The most rows told one by one, the numbers of the others together after them. */
const ROWS_TOLD = 200;
/** The most characters of an original in a row: enough to know the text, which may hold thousands. */
const ORIGINAL_TOLD = 120;

const startOf = (text: string): string => {
  const characters = Array.from(text);
  return characters.length <= ORIGINAL_TOLD ? text : `${characters.slice(0, ORIGINAL_TOLD).join('')}…`;
};

/** The rows past the ones told, by their numbers alone. */
function MoreRows({ lines }: { lines: readonly number[] }) {
  const { t } = useTranslation();
  if (lines.length === 0) return null;
  return <li className="muted">{t('translations.more_rows', { count: lines.length, lines: t('translations.lines', { lines: listed(lineRanges(lines), t) }) })}</li>;
}

/** The rows left aside for a reason: their count and their lines on one line, which opens on the original of each. */
function RowsAside({ reason, lines, originals }: ImportReported['groups'][number] & Pick<ImportReported, 'originals'>) {
  const { t } = useTranslation();
  return (
    <details className="translation-rows muted" data-testid={`translations-ignored-${reason}`}>
      <summary>{t('translations.report_line', { reason: t(`translations.ignored.${reason}`, { count: lines.length }), lines: t('translations.lines', { lines: listed(lineRanges(lines), t) }) })}</summary>
      <ul>
        {lines.slice(0, ROWS_TOLD).map((line) => {
          const original = originals.get(line);
          const name = t('translations.row_line', { line });
          return <li key={line}>{original === undefined ? name : <>{labelled(name, '', t)}<bdi>{startOf(original)}</bdi></>}</li>;
        })}
        <MoreRows lines={lines.slice(ROWS_TOLD)} />
      </ul>
    </details>
  );
}

/**
 * « N translations saved », or « Nothing changed » when a workbook played again writes none (10.02); the translations
 * retained that were already so, written plus unchanged being the translations retained, one per language of a row, not
 * a number of rows (ND.03); those of the workbook brought back as they were, and those « to review » so confirmed; then
 * the rows left aside by reason with their lines (B-5-22, B-5-23).
 */
export function ImportReport({ written, unchanged, untouched, confirmed, groups, originals }: ImportReported) {
  const { t } = useTranslation();
  return (
    <div role="status" className="translation-report" data-testid="translations-report">
      <p><strong>{written === 0 && unchanged + untouched > 0 ? t('translations.nothing_changed') : t('translations.written', { count: written })}</strong></p>
      {confirmed > 0 && <p data-testid="translations-confirmed">{t('translations.confirmed', { count: confirmed })}</p>}
      {unchanged > 0 && <p data-testid="translations-unchanged">{t('translations.unchanged', { count: unchanged })}</p>}
      {untouched > 0 && <p data-testid="translations-untouched">{t('translations.untouched', { count: untouched })}</p>}
      {groups.map((group) => <RowsAside key={group.reason} {...group} originals={originals} />)}
    </div>
  );
}

/** The lines the host refused, nothing being saved: its message, which names the line and the language, the original, and what a name of tool may not hold. */
export function RowFaults({ faults }: { faults: readonly RowFault[] }) {
  const { t } = useTranslation();
  return (
    <ul className="file-faults" data-testid="translations-errors">
      {faults.slice(0, ROWS_TOLD).map((fault, index) => (
        <li key={`${String(fault.line)}:${String(index)}`}>
          {fault.message}{fault.original !== undefined && <>{' '}<bdi className="muted">{startOf(fault.original)}</bdi></>}{fault.tool && <>{' '}{t('translations.tool_name_help')}</>}
        </li>
      ))}
      <MoreRows lines={faults.slice(ROWS_TOLD).map((fault) => fault.line)} />
    </ul>
  );
}
