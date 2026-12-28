// ComparisonPanel.tsx
// The panel of the differences beside the two maps (contract 4.2 to 4.7, ADR 130): folding to a strip as the side panel does; at its head what must be known (the languages, the gap of a contributor, the list cut), then the list by kind, the legend of the marks, the gap of the indicators and the limits of the comparison.

import { PanelRightClose, PanelRightOpen } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { sentences } from '../../../shared/i18n/assembly.ts';
import { Button } from '../../../shared/ui/Button.tsx';
import type { StreamWriting } from '../../map/model/valueStream.ts';
import type { StateComparisonView } from '../api/milestonesApi.ts';
import { changeLinesOf, DIFF_CLASS, type ChangeLine } from '../model/differences.ts';
import type { Loading } from '../model/useComparison.ts';
import { ChangeList, NATURES } from './ChangeList.tsx';
import { IndicatorGap } from './IndicatorGap.tsx';

export interface ComparisonPanelProps {
  readonly comparison: Loading<StateComparisonView>;
  readonly waiting: boolean;
  readonly writing: StreamWriting;
  readonly onShow: (line: ChangeLine) => void;
}

/** What is said before the list: the languages of origin, the gap of a contributor, the list cut with its counts. */
function Notes({ view }: { view: StateComparisonView }) {
  const { t } = useTranslation();
  const { difference } = view;
  return (
    <>
      {difference.before_language !== difference.after_language && (
        <p className="comparison-note" data-testid="comparison-languages">{t('comparison.languages', { count: difference.texts_not_compared })}</p>
      )}
      {view.role === 'contributor' && <p className="comparison-note" data-testid="comparison-contributor">{t('comparison.contributor')}</p>}
      {difference.truncated && (
        <p className="comparison-note" data-testid="comparison-truncated">{sentences([t('comparison.truncated'), t('comparison.marks_partial')], t)}</p>
      )}
    </>
  );
}

/** The legend of the marks: each nature by its line, the colour aside. */
function Legend() {
  const { t } = useTranslation();
  return (
    <ul className="comparison-legend" data-testid="comparison-legend">
      {NATURES.map((nature) => <li key={nature} className={`comparison-legend-item ${DIFF_CLASS[nature]}`}>{t(`comparison.nature.${nature}`)}</li>)}
    </ul>
  );
}

/** The content of the panel once compared. */
function Content({ view, writing, onShow }: { view: StateComparisonView; writing: StreamWriting; onShow: (line: ChangeLine) => void }) {
  const { t } = useTranslation();
  const groups = useMemo(() => changeLinesOf(view.difference), [view.difference]);
  return (
    <>
      <Notes view={view} />
      {/* The contract marks is_empty optional (a computed member of the core): no count at all says it as well. */}
      {(view.difference.is_empty ?? view.difference.counts.length === 0) ? <p className="comparison-none" data-testid="comparison-none">{t('comparison.none')}</p> : (
        <>
          <ChangeList groups={groups} languages={{ before: view.difference.before_language, after: view.difference.after_language }} onShow={onShow} />
          <Legend />
        </>
      )}
      {view.indicators !== null && <IndicatorGap indicators={view.indicators} writing={writing} />}
      <details className="comparison-limits" data-testid="comparison-limits">
        <summary>{t('comparison.limits')}</summary>
        <p>{t('comparison.limits_text')}</p>
      </details>
    </>
  );
}

export function ComparisonPanel({ comparison, waiting, writing, onShow }: ComparisonPanelProps) {
  const { t } = useTranslation();
  const [folded, setFolded] = useState(false);
  // The focus follows the gesture: on the button that undoes it, once the person has folded or opened the panel.
  const [toggled, setToggled] = useState(false);
  const fold = (value: boolean) => {
    setFolded(value);
    setToggled(true);
  };
  if (folded) {
    return (
      <aside className="comparison-panel is-folded" aria-label={t('comparison.panel')} data-testid="comparison-panel">
        <Button testId="comparison-panel-unfold" icon={PanelRightOpen} variant="secondary" aria-expanded={false} aria-label={t('comparison.unfold')} title={t('comparison.unfold')}
          autoFocus={toggled} onClick={() => { fold(false); }} />
      </aside>
    );
  }
  return (
    <aside className="comparison-panel" aria-label={t('comparison.panel')} aria-busy={comparison.state === 'loading'} data-testid="comparison-panel">
      <div className="comparison-panel-head">
        <h2 className="comparison-panel-title">{t('comparison.panel')}</h2>
        <Button testId="comparison-panel-fold" icon={PanelRightClose} variant="secondary" aria-expanded aria-label={t('comparison.fold')} title={t('comparison.fold')}
          autoFocus={toggled} onClick={() => { fold(true); }} />
      </div>
      <div className="comparison-panel-body">
        {comparison.state === 'ready' && <Content view={comparison.value} writing={writing} onShow={onShow} />}
        {comparison.state === 'loading' && waiting && <p className="comparison-note" data-testid="comparison-panel-waiting">{t('comparison.waiting')}</p>}
      </div>
    </aside>
  );
}
