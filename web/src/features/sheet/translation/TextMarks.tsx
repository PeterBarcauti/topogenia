// TextMarks.tsx
// What follows a text of the sheet read in another language (3.6, lot 13, task 13.25): the mark of its language when it lacks a translation, « À revoir » with its confirmation in one click, the button that corrects it; in a pill, the two gestures by their pictogram alone.

import { useContext } from 'react';
import { Check, Languages } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Icon } from '../../../shared/ui/Icon.tsx';
import { LackMark } from '../../../shared/ui/TextShown.tsx';
import type { SheetText } from '../model/translated.ts';
import { useSheet } from '../SheetContext.tsx';
import { TranslationGestures } from './useSheetTexts.ts';

export interface TextMarksProps {
  readonly text: SheetText;
  /** The text as its buttons name it: « Finalité », « Opération 2 », the name of a document or of a tool. */
  readonly label: string;
  readonly compact?: boolean;
}

/** Whether something follows a text: its mark, or a gesture on its translation. */
export const hasMarks = ({ shown, target }: SheetText): boolean => shown.fallback || shown.stale || target !== null;

export function TextMarks({ text, label, compact = false }: TextMarksProps) {
  const { t } = useTranslation();
  const gestures = useContext(TranslationGestures);
  const { documentBusy } = useSheet();
  const { shown, target } = text;
  if (!hasMarks(text)) return null;
  const name = target === null ? '' : `${target.type}-${target.field}-${target.id}`;
  const [correct, confirm] = [t('sheet.translated.correct', { text: label }), t('sheet.translated.confirm', { text: label })];
  return (
    <span className="text-marks">
      <LackMark shown={shown} />
      {shown.stale && <span className="stale-mark" title={t('translations.manual.stale')} data-testid="stale-mark">{t('sheet.translated.stale')}</span>}
      {shown.stale && target !== null && gestures !== null && (
        <button type="button" className={compact ? undefined : 'link-button'} aria-label={confirm} title={compact ? confirm : undefined} aria-disabled={documentBusy || undefined}
          data-testid={`translation-confirm-${name}`} onClick={() => { if (!documentBusy) gestures.confirm(target, shown.text); }}>
          {compact ? <Icon icon={Check} size={11} /> : t('translations.manual.confirm')}
        </button>
      )}
      {target !== null && gestures !== null && (
        <button type="button" className={compact ? undefined : 'icon-button'} aria-label={correct} title={correct} data-testid={`translation-correct-${name}`}
          onClick={() => { gestures.open(target, label); }}>
          <Icon icon={Languages} size={compact ? 11 : 14} />
        </button>
      )}
    </span>
  );
}
