// PresenterBeforeAfter.tsx
// Banner, notices, absent-map view and closing indicator-gap card of « Before and after » in a presentation (lot 8, P2, IV.J): delegates `useComparison`, `useStateMap`, `useWaiting`, `gapRowsOf`, `GapCell`, `sideTitle` and shared `comparison.*` locale keys to lot 6 (ADR 130); the way of a gap said in words, the marks said partial on a list cut (neutral audit ERGO-03).

import { ArrowUp, BarChart3, X } from 'lucide-react';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useStore } from 'zustand';
import { sentences } from '../../../shared/i18n/assembly.ts';
import type { Translate } from '../../../shared/i18n/i18n.ts';
import { Icon } from '../../../shared/ui/Icon.tsx';
import type { StateDifference } from '../../milestones/api/milestonesApi.ts';
import { GapCell } from '../../milestones/compare/IndicatorGap.tsx';
import { gapRowsOf, type GapRow } from '../../milestones/model/gap.ts';
import type { MapEditor } from '../state/editor.ts';
import { beforeAfterSideTitle } from './model/beforeAfterMarks.ts';
import {
  useBeforeAfterSessionBridge,
  type BeforeAfterController,
  type BeforeAfterSessionTarget,
} from './useBeforeAfter.ts';
import type { Presentation } from './usePresentation.ts';

function BeforeAfterSessionRunner({
  editor,
  rootProjectId,
  originId,
  target,
  beforeAfter,
}: {
  editor: MapEditor;
  rootProjectId: string;
  originId: string;
  target: BeforeAfterSessionTarget;
  beforeAfter: BeforeAfterController;
}) {
  useBeforeAfterSessionBridge(editor, rootProjectId, originId, target, beforeAfter.store);
  return null;
}

/**
 * The gap of the indicators over the map: each gain qualified says better or worse in words too, as in the comparison, the
 * colour never alone (neutral audit ERGO-03). The title and the headers are those of the screen, in the language of the
 * interface; every word of a row is in the language the map is shown in, so that no row mixes two (decision 158, point 8).
 */
function PresenterGapCard({ rows, words, language, onClose }: { rows: readonly GapRow[]; words: Translate; language: string; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <section className="presenter-ba-gap" aria-label={t('comparison.indicators')} data-testid="presenter-before-after-indicators">
      <div className="presenter-ba-gap-head">
        <h2>{t('comparison.indicators')}</h2>
        <button type="button" className="presenter-ba-pill" aria-label={t('presenter.before_after.close_indicators')}
          data-testid="presenter-before-after-gap-close" onClick={onClose}>
          <Icon icon={X} size={15} />
        </button>
      </div>
      <table className="presenter-ba-table">
        <thead>
          <tr>
            <th scope="col">{t('snapshots.indicator')}</th>
            <th scope="col">{t('comparison.before')}</th>
            <th scope="col">{t('comparison.after')}</th>
            <th scope="col">{t('snapshots.gain')}</th>
          </tr>
        </thead>
        <tbody lang={language}>
          {rows.map((row) => (
            <tr key={row.code} className={row.part ? 'is-part' : undefined} data-testid={`presenter-gap-${row.code}`}>
              <th scope="row">{row.name}</th>
              <td>{row.before ?? words('comparison.gap.unknown')}</td>
              <td>{row.after ?? words('comparison.gap.unknown')}</td>
              <GapCell row={row} words={words} />
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function BeforeAfterBanner({
  beforeAfter,
  title,
  hasIndicators,
  difference,
  contributorNotice,
}: {
  beforeAfter: BeforeAfterController;
  title: string;
  hasIndicators: boolean;
  difference: StateDifference | null;
  contributorNotice: boolean;
}) {
  const { t } = useTranslation();
  const languageDiffers = difference !== null && difference.before_language !== difference.after_language;
  const isEmpty = difference !== null && (difference.is_empty ?? difference.counts.length === 0);
  return (
    <div className="presenter-ba" aria-busy={beforeAfter.loading} data-testid="presenter-before-after-banner">
      <div className="presenter-ba-main">
        <div className="presenter-ba-sides" role="group" aria-label={t('presenter.before_after.label')}>
          <button type="button" className={`presenter-ba-pill${beforeAfter.side === 'before' ? ' is-active' : ''}`}
            aria-pressed={beforeAfter.side === 'before'} data-testid="presenter-side-before"
            onClick={() => { beforeAfter.selectSide('before'); }}>
            {t('comparison.before')}
          </button>
          <button type="button" className={`presenter-ba-pill${beforeAfter.side === 'after' ? ' is-active' : ''}`}
            aria-pressed={beforeAfter.side === 'after'} data-testid="presenter-side-after"
            onClick={() => { beforeAfter.selectSide('after'); }}>
            {t('comparison.after')}
          </button>
        </div>
        <span className="presenter-ba-title" data-testid="presenter-before-after-title">{title}</span>
        {hasIndicators && (
          <button type="button" className={`presenter-ba-pill${beforeAfter.gapOpen ? ' is-active' : ''}`}
            aria-pressed={beforeAfter.gapOpen} title={t('comparison.indicators')} aria-label={t('comparison.indicators')}
            data-testid="presenter-before-after-gap" onClick={beforeAfter.toggleGap}>
            <Icon icon={BarChart3} size={15} />
            <span>{t('presenter.before_after.gap_short')}</span>
          </button>
        )}
        <button type="button" className="presenter-ba-pill" title={t('presenter.before_after.close')} aria-label={t('presenter.before_after.close')}
          data-testid="presenter-before-after-close" onClick={beforeAfter.close}>
          <Icon icon={X} size={15} />
        </button>
      </div>
      {(languageDiffers || contributorNotice || difference?.truncated === true || isEmpty) && (
        <div className="presenter-ba-notices">
          {isEmpty && <span data-testid="presenter-before-after-empty">{t('comparison.none')}</span>}
          {languageDiffers && (
            <span data-testid="presenter-before-after-languages">{t('comparison.languages', { count: difference.texts_not_compared })}</span>
          )}
          {contributorNotice && <span data-testid="presenter-before-after-contributor">{t('comparison.contributor')}</span>}
          {/* The list cut, the marks on the maps are partial: said as the panel of the comparison says it (neutral audit ERGO-03). */}
          {difference?.truncated === true && <span data-testid="presenter-before-after-truncated">{sentences([t('comparison.truncated'), t('comparison.marks_partial')], t)}</span>}
        </div>
      )}
    </div>
  );
}

export function PresenterBeforeAfter({
  editor,
  presentation,
  beforeAfter,
  rootProjectId,
  rootRole,
}: {
  editor: MapEditor;
  presentation: Presentation;
  beforeAfter: BeforeAfterController;
  rootProjectId: string;
  rootRole: string;
}) {
  const { t, i18n } = useTranslation();
  const scene = useStore(editor.presenter, (state) => state.player.scene);
  const currentScene = presentation.scenes[scene];
  const writing = useMemo(
    () => ({ language: presentation.language, workdayHours: presentation.map.value_stream.work_time.workday_hours, t: presentation.t }),
    [presentation.language, presentation.map.value_stream.work_time.workday_hours, presentation.t],
  );
  const rows = useMemo(
    () => (beforeAfter.comparison?.indicators == null ? [] : gapRowsOf(beforeAfter.comparison.indicators, writing)),
    [beforeAfter.comparison, writing],
  );
  if (!beforeAfter.active || beforeAfter.target === null || beforeAfter.originId === null) return null;

  const title = beforeAfterSideTitle(beforeAfter.side, beforeAfter.origin, i18n.language, t);
  const contributorNotice = rootRole === 'contributor' || beforeAfter.comparison?.role === 'contributor';
  const showGap = rows.length > 0 && (beforeAfter.gapOpen || (beforeAfter.side === 'after' && currentScene?.kind === 'closing' && !beforeAfter.absentMap));

  return (
    <>
      <BeforeAfterSessionRunner key={beforeAfter.target.sessionId} editor={editor} rootProjectId={rootProjectId}
        originId={beforeAfter.originId} target={beforeAfter.target} beforeAfter={beforeAfter} />
      <BeforeAfterBanner beforeAfter={beforeAfter} title={title} hasIndicators={rows.length > 0}
        difference={beforeAfter.comparison?.difference ?? null} contributorNotice={contributorNotice} />
      {beforeAfter.waiting && (
        <p className="presenter-ba-waiting" role="status" data-testid="presenter-before-after-waiting">
          {t('comparison.waiting')}
        </p>
      )}
      {beforeAfter.absentMap && (
        <div className="presenter-ba-absent" role="status" data-testid="presenter-before-after-absent">
          <p>{t('comparison.map_absent')}</p>
          {beforeAfter.parentSteps.length > 0 && (
            <button type="button" className="presenter-ba-pill is-active" data-testid="presenter-before-after-up" onClick={beforeAfter.surfaceStep}>
              <Icon icon={ArrowUp} size={15} />
              <span>{t('presenter.bar.surface')}</span>
            </button>
          )}
        </div>
      )}
      {showGap && <PresenterGapCard rows={rows} words={presentation.t} language={presentation.language} onClose={beforeAfter.toggleGap} />}
    </>
  );
}
