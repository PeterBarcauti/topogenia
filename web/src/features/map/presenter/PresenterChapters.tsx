// PresenterChapters.tsx
// The stops of a presentation as chapters in the bar (ADR 097, F-126, F-170): up to 18 steps told, one 24 px button per step; beyond 18, a single interactive scrub bar of 24 px height (WCAG 2.5.8) that names the step aimed under the pointer, jumps to it on pointer click, and keeps the current step when activated from the keyboard without pointer coordinates.

import { useState, type CSSProperties, type MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { labelled } from '../../../shared/i18n/assembly.ts';
import type { MapEditor } from '../state/editor.ts';
import { moveWritten } from './comments.ts';
import type { Presentation } from './usePresentation.ts';

/** Chapters up to this count are individual buttons of 24 px at least (WCAG 2.5.8); beyond, one scrub bar holds the marks. */
export const CLICKABLE_CHAPTERS = 18;

/** The steps told up to a stop, each counted once: a decision shown again for its next exit counts for none (lot J10). */
export const toldUpTo = (presentation: Presentation, stop: number): number =>
  presentation.tour.stops.slice(0, stop + 1).filter((candidate) => candidate.again !== true).length;

/** The stop that marks the step of a stop: itself, or, for a decision shown again, its first stop, the one that has a mark and a rank (independent review, M4). */
export const markOf = (presentation: Presentation, stop: number): number => {
  const shown = presentation.tour.stops[stop];
  return shown?.again === true ? presentation.tour.stops.findIndex((candidate) => candidate.stepId === shown.stepId) : stop;
};

interface ChapterEntry {
  readonly stopIndex: number;
  readonly stepId: string;
  readonly label: string;
  readonly tint: number;
}

function entriesOf(presentation: Presentation): ChapterEntry[] {
  const tintOf = new Map(presentation.layout.steps.map((figure) => [figure.step.id, figure.tint]));
  const labelOf = new Map(presentation.layout.steps.map((figure) => [figure.step.id, figure.label !== '' ? figure.label : figure.step.code]));
  const entries: ChapterEntry[] = [];
  presentation.tour.stops.forEach((candidate, stopIndex) => {
    if (candidate.again === true) return;
    entries.push({
      stopIndex,
      stepId: candidate.stepId,
      label: labelOf.get(candidate.stepId) ?? '',
      tint: tintOf.get(candidate.stepId) ?? 1,
    });
  });
  return entries;
}

/** Chooses the chapter under a pointer event; a keyboard activation (`detail === 0` and `(0, 0)` coordinates) has no pointer position and returns `fallback`. */
function aimedChapterIndex(event: MouseEvent<HTMLButtonElement>, count: number, fallback: number | null): number | null {
  if (count <= 0) return null;
  const hasPointer = event.detail > 0 || event.clientX !== 0 || event.clientY !== 0;
  if (!hasPointer) return fallback;
  const rect = event.currentTarget.getBoundingClientRect();
  if (rect.width <= 0) return fallback === null ? null : Math.min(count - 1, Math.max(0, fallback));
  const ratio = (event.clientX - rect.left) / rect.width;
  return Math.min(count - 1, Math.max(0, Math.floor(ratio * count)));
}

/** The stops as chapters: one mark a step told in the ink of its lane (none for a decision shown again, lot J10), the ones run filled, the one shown raised; a click goes to it. */
export function PresenterChapters({ editor, presentation, stop }: { editor: MapEditor; presentation: Presentation; stop: number }) {
  const { t } = useTranslation();
  const [aimed, setAimed] = useState<number | null>(null);
  const entries = entriesOf(presentation);
  const mark = markOf(presentation, stop);
  if (entries.length > CLICKABLE_CHAPTERS) {
    const shownIndex = entries.findIndex((entry) => entry.stopIndex === mark);
    const activeIndex = aimed ?? (shownIndex >= 0 ? shownIndex : null);
    const activeEntry = activeIndex === null ? undefined : entries[activeIndex];
    const barLabel = activeEntry === undefined
      ? t('presenter.bar.chapters')
      : labelled(t('presenter.bar.chapters'), activeEntry.label, t);
    return (
      <button type="button" className="presenter-chapters is-track" title={activeEntry?.label ?? t('presenter.bar.chapters')}
        aria-label={barLabel} data-testid="presenter-chapters-track"
        onMouseMove={(event) => {
          setAimed(aimedChapterIndex(event, entries.length, shownIndex >= 0 ? shownIndex : 0));
        }}
        onMouseLeave={() => {
          setAimed(null);
        }}
        onClick={(event) => {
          const pickedIndex = aimedChapterIndex(event, entries.length, activeIndex);
          const picked = pickedIndex === null ? undefined : entries[pickedIndex];
          if (picked === undefined) return;
          moveWritten(editor, presentation, () => {
            editor.presenter.getState().move({ stop: picked.stopIndex }, presentation.scenes);
          });
        }}>
        {entries.map((entry, index) => {
          const style = { '--ink': `var(--lane-${String(entry.tint)}-ink)` } as CSSProperties;
          const state = [entry.stopIndex === mark && 'is-shown', entry.stopIndex < stop && 'is-run', aimed === index && 'is-aimed'].filter(Boolean).join(' ');
          return <span key={`${String(entry.stopIndex)}-${entry.stepId}`} className={`presenter-chapter ${state}`} style={style} aria-hidden="true" />;
        })}
        {aimed !== null && activeEntry !== undefined && (
          <span className="presenter-chapters-tooltip" data-testid="presenter-chapters-tooltip" aria-hidden="true">{activeEntry.label}</span>
        )}
      </button>
    );
  }
  return (
    <div className="presenter-chapters" role="group" aria-label={t('presenter.bar.chapters')}>
      {entries.map((entry) => {
        const style = { '--ink': `var(--lane-${String(entry.tint)}-ink)` } as CSSProperties;
        const state = entry.stopIndex === mark ? 'is-shown' : entry.stopIndex < stop ? 'is-run' : '';
        return (
          <button key={`${String(entry.stopIndex)}-${entry.stepId}`} type="button" className={`presenter-chapter ${state}`} style={style}
            title={entry.label} aria-label={entry.label} aria-current={entry.stopIndex === mark ? 'step' : undefined}
            data-testid={`presenter-chapter-${String(entry.stopIndex)}`}
            onClick={() => {
              moveWritten(editor, presentation, () => {
                editor.presenter.getState().move({ stop: entry.stopIndex }, presentation.scenes);
              });
            }} />
        );
      })}
    </div>
  );
}
