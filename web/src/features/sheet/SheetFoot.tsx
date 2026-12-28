// SheetFoot.tsx
// The sticky foot of a sheet one may fill: what the team sees of it, and « Je valide ma fiche » (annex B 4).

import { useId, useState } from 'react';
import { CheckCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useStore } from 'zustand';
import { sentences } from '../../shared/i18n/assembly.ts';
import { formatDate } from '../../shared/i18n/formatDate.ts';
import { Button } from '../../shared/ui/Button.tsx';
import { sendTypedUses } from './documents/UseEditor.tsx';
import { useSheet } from './SheetContext.tsx';
import { heldBack, validateSheet } from './state/sheetActions.ts';

/** « déjà validée le… par… » on a validated sheet saved; « l'équipe voit encore la version validée du… » on a draft over it (B-4-54, B-4-55). */
function useFootText(): string | null {
  const { t, i18n } = useTranslation();
  const { view, save, nameOf } = useSheet();
  const status = useStore(save.state, (state) => state.status);
  const validated = view.validated;
  if (view.status === 'draft' && validated !== null) return t('sheet.draft_over_validated', { date: formatDate(validated.validated_at, i18n.language) });
  if (view.status === 'validated' && validated !== null && status === 'saved') {
    return t('sheet.already_validated', { date: formatDate(validated.validated_at, i18n.language), name: nameOf(validated.validated_by) });
  }
  return view.permissions.validate && view.status !== 'validated' ? t('sheet.validate_help') : null;
}

/**
 * The validation, for who may validate: open on a draft or a sheet to review, or while something typed is not saved
 * (B-4-51, B-4-52); it saves what waits first (B-4-53), the uses of the documents typed and not sent before it, waited
 * for: a use refused is said, the sheet validated all the same, its content holding no use (audit of the 3.5, FIAB-01).
 */
export function SheetFoot() {
  const { t } = useTranslation();
  const sheet = useSheet();
  const { view, save, props } = sheet;
  const status = useStore(save.state, (state) => state.status);
  const [busy, setBusy] = useState(false);
  const text = useFootText();
  const open = view.status === 'draft' || view.status === 'needs_review' || status !== 'saved';
  // A fault held back keeps the validation away, its reason said as under its field (second reading, A).
  const held = heldBack(sheet.draft);
  const reasonId = useId();
  const reason = held === null ? null : sentences([held.bounds ? t('sheet.duration_unsaved') : null,
    held.rules.length > 0 ? t('sheet.rules_unsaved', { count: held.rules.length, list: held.rules.join(', ') }) : null].filter((part): part is string => part !== null), t);
  const validate = async () => {
    setBusy(true);
    await sendTypedUses(sheet);
    if (await validateSheet(sheet)) props.notify(t('sheet.validated'), 'success');
    setBusy(false);
  };
  return (
    <footer className="side-panel-foot sheet-foot">
      <small data-testid="sheet-foot-text">{text}</small>
      {view.permissions.validate && (
        <Button testId="sheet-validate" variant="primary" icon={CheckCheck} disabled={!open || busy || held !== null} aria-describedby={reason === null ? undefined : reasonId}
          title={reason ?? undefined} onClick={() => void validate()}>{t('sheet.validate')}</Button>
      )}
      {/* Why the validation is closed, read on the screen and not only heard (neutral audit ERGO-01). */}
      {reason !== null && view.permissions.validate && (
        <small id={reasonId} className="field-error" data-testid="sheet-validate-reason">{reason}</small>
      )}
    </footer>
  );
}
