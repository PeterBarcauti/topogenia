// ReadingBar.tsx
// The tools of the bar of the reading window of the documents (3.7, lot A, decision D2): the document before and the one after with their rank, the zoom and « whole page », the other side, the whole screen and the closing; each a button named, 24 px at least to aim at (WCAG 2.5.8).

import { ArrowLeftRight, ChevronLeft, ChevronRight, Maximize2, Minimize2, Minus, Plus, Scan, X, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Icon } from '../../../shared/ui/Icon.tsx';
import { ZOOM_STEP } from './readingView.ts';

interface ToolProps {
  readonly name: string;
  readonly testId: string;
  readonly icon: LucideIcon;
  readonly onPress: () => void;
  readonly disabled?: boolean;
  readonly pressed?: boolean;
  /** The handle of the window the arrows act on from this button. */
  readonly handle?: string;
}

function Tool({ name, testId, icon, onPress, disabled = false, pressed, handle }: ToolProps) {
  return (
    <button type="button" className="reading-tool" aria-label={name} title={name} aria-pressed={pressed} disabled={disabled} data-handle={handle} data-testid={testId} onClick={onPress}>
      <Icon icon={icon} size={16} />
    </button>
  );
}

export interface ReadingBarProps {
  /** The rank of the document read among those of its step, from 0, and how many they are; none for a step without document. */
  readonly rank: number;
  readonly count: number;
  readonly onTurn: (by: 1 | -1) => void;
  /** The scale of the image drawn; null when no image is. */
  readonly scale: number | null;
  readonly onZoom: (factor: number) => void;
  readonly onFit: () => void;
  readonly full: boolean;
  readonly onSide: () => void;
  readonly onFull: () => void;
  readonly onClose: () => void;
}

export function ReadingBar({ rank, count, onTurn, scale, onZoom, onFit, full, onSide, onFull, onClose }: ReadingBarProps) {
  const { t, i18n } = useTranslation();
  const percent = scale === null ? '' : new Intl.NumberFormat(i18n.language, { style: 'percent', maximumFractionDigits: 0 }).format(scale);
  return (
    <>
      <Tool name={t('documents.reading.previous')} testId="reading-previous" icon={ChevronLeft} disabled={count < 2} onPress={() => { onTurn(-1); }} />
      <output className="reading-count" data-testid="reading-position">{count === 0 ? '' : `${String(rank + 1)} / ${String(count)}`}</output>
      <Tool name={t('documents.reading.next')} testId="reading-next" icon={ChevronRight} disabled={count < 2} onPress={() => { onTurn(1); }} />
      <span className="reading-rule" />
      <Tool name={t('map.zoom_out')} testId="reading-zoom-out" icon={Minus} disabled={scale === null} onPress={() => { onZoom(1 / ZOOM_STEP); }} />
      <output className="reading-count" data-testid="reading-zoom">{percent}</output>
      <Tool name={t('map.zoom_in')} testId="reading-zoom-in" icon={Plus} disabled={scale === null} onPress={() => { onZoom(ZOOM_STEP); }} />
      <Tool name={t('documents.reading.fit')} testId="reading-fit" icon={Scan} disabled={scale === null} onPress={onFit} />
      <span className="reading-rule" />
      <Tool name={t('documents.reading.side')} testId="reading-side" icon={ArrowLeftRight} handle="move" onPress={onSide} />
      <Tool name={t('documents.reading.full')} testId="reading-full" icon={full ? Minimize2 : Maximize2} pressed={full} onPress={onFull} />
      <Tool name={t('documents.reading.close')} testId="reading-close" icon={X} onPress={onClose} />
    </>
  );
}
