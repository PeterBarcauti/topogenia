// TourCard.tsx
// Accessible floating dialog card for one guided tour step: title, body, header progress indicator and focus restoration on close.

import { useEffect, useId, useRef, type CSSProperties, type RefObject } from 'react';
import { ArrowLeft, ArrowRight, Check, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../shared/ui/Button.tsx';
import { Icon } from '../../shared/ui/Icon.tsx';
import { useShortcutLabel } from '../../shared/ui/useShortcutLabel.ts';
import type { TourPlacement } from './tourPlacement.ts';
import type { TourStep } from './tourSteps.ts';

export interface TourCardProps {
  readonly step: TourStep;
  readonly index: number;
  readonly total: number;
  readonly placement: TourPlacement;
  readonly width: number;
  readonly cardRef: RefObject<HTMLDivElement | null>;
  readonly onPrevious: () => void;
  readonly onNext: () => void;
  readonly onDismiss: () => void;
  readonly onComplete: () => void;
}

function arrowStyleOf(placement: TourPlacement): CSSProperties | undefined {
  if (!placement.anchored || placement.arrowOffset === null) return undefined;
  return placement.side === 'top' || placement.side === 'bottom'
    ? { left: placement.arrowOffset }
    : { top: placement.arrowOffset };
}

export function TourCard({ step, index, total, placement, width, cardRef, onPrevious, onNext, onDismiss, onComplete }: TourCardProps) {
  const { t } = useTranslation();
  const shortcut = useShortcutLabel();
  const titleId = useId();
  const bodyId = useId();
  const opener = useRef<HTMLElement | null>(null);
  const isFirst = index === 0;
  const isLast = index >= total - 1;

  // Remembers the previously focused control on mount and gives focus back when the tour closes.
  useEffect(() => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    cardRef.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    return () => {
      if (opener.current?.isConnected === true) opener.current.focus();
    };
  }, [cardRef]);

  // Keeps keyboard focus inside the card when Next turns into Done on the final step.
  useEffect(() => {
    const box = cardRef.current;
    if (box !== null && !box.contains(document.activeElement)) {
      box.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    }
  }, [cardRef, step.id, isLast]);

  const cardStyle: CSSProperties = { left: placement.left, top: placement.top, width };
  const arrowStyle = arrowStyleOf(placement);

  return (
    <div ref={cardRef} className={placement.anchored ? 'tour-card' : 'tour-card tour-card--centered'} style={cardStyle}
      role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={bodyId}
      data-testid="tour-dialog" data-step={step.id} data-anchored={placement.anchored ? 'true' : 'false'} data-side={placement.side}>
      {placement.anchored && arrowStyle !== undefined && (
        <span className={`tour-arrow tour-arrow--${placement.side}`} style={arrowStyle} aria-hidden="true" data-testid="tour-arrow" />
      )}
      <header className="tour-head">
        <div>
          <div className="tour-meta">
            <p className="tour-step-badge" data-testid="tour-progress">{t('tour.progress', { current: index + 1, total })}</p>
            <div className="tour-dots" aria-hidden="true">
              {Array.from({ length: total }, (_, dotIndex) => (
                <span key={dotIndex} className={dotIndex === index ? 'tour-dot tour-dot--active' : 'tour-dot'} />
              ))}
            </div>
          </div>
          <h2 id={titleId} className="tour-title">{t(step.titleKey)}</h2>
        </div>
        <button type="button" className="icon-button" aria-label={t('tour.close')} title={t('tour.close')} data-testid="tour-close" onClick={onDismiss}>
          <Icon icon={X} size={16} />
        </button>
      </header>
      <p id={bodyId} className="tour-body">{t(step.bodyKey, { start: shortcut('F5') })}</p>
      <footer className="tour-foot">
        {!isLast && <Button testId="tour-skip" onClick={onDismiss}>{t('tour.skip')}</Button>}
        <div className="tour-actions">
          <Button testId="tour-previous" variant="secondary" icon={ArrowLeft} disabled={isFirst} onClick={onPrevious}>{t('tour.previous')}</Button>
          {isLast
            ? <Button testId="tour-done" variant="primary" icon={Check} data-autofocus="" onClick={onComplete}>{t('tour.done')}</Button>
            : <Button testId="tour-next" variant="primary" icon={ArrowRight} data-autofocus="" onClick={onNext}>{t('tour.next')}</Button>}
        </div>
      </footer>
    </div>
  );
}
