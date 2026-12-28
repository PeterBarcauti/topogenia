// SortNotesButton.tsx
// The button beside the free text of a sheet that asks the AI to sort its notes into the sections (ADR 144 point 1): the icon of the assistant, its label, its tooltip; inactive on notes empty or made of spaces, by aria-disabled so that its tooltip says why, and from its click until the request leaves.

import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../shared/ui/Button.tsx';
import { useSheet } from './SheetContext.tsx';

/** None where the sheet stands alone: there is no panel of the assistant to ask. */
export function SortNotesButton() {
  const { t } = useTranslation();
  const { props, draft, save } = useSheet();
  const [asking, setAsking] = useState(false);
  const ask = props.onSortNotes;
  if (ask === undefined) return null;
  const blank = draft.freeText.trim() === '';
  const inactive = blank || asking;
  const click = async () => {
    if (inactive) return;
    setAsking(true);
    try {
      await ask(save);
    } finally {
      // The sheet still open (the saving failed): the button again; closed, nothing is left to draw.
      setAsking(false);
    }
  };
  return (
    <Button testId="sheet-notes-sort" variant="secondary" icon={Sparkles} className="sheet-notes-sort" aria-disabled={inactive}
      title={t(blank ? 'sheet.notes_sort_empty' : 'sheet.notes_sort_help')} onClick={() => void click()}>
      {t('sheet.notes_sort')}
    </Button>
  );
}
