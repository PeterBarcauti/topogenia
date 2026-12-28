// ExportNoteOptions.tsx
// The box « Hide the notes » of every export that holds them and the count of what is left to check, said to the facilitator before the export leaves and never in its way (3.6, lot 13).

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Schema } from '../../../api/client.ts';
import { leftToReview } from '../model/reviewMarks.ts';
import { useEditor } from '../state/EditorContext.tsx';

/** The box of an export: what it says, its change, and what the export is asked: nothing when it stays as the person prefers. */
export interface NotesBox {
  readonly hidden: boolean;
  readonly setHidden: (hidden: boolean) => void;
  readonly asked: { readonly hideNotes?: boolean };
}

/** The box starts as the preference says and changes this export alone: the preference is left as it is. */
export function useNotesBox(): NotesBox {
  const editor = useEditor();
  const [preferred] = useState(() => editor.preferences.getState().hideNotes);
  const [hidden, setHidden] = useState(preferred);
  return { hidden, setHidden, asked: hidden === preferred ? {} : { hideNotes: hidden } };
}

export interface ExportNoteOptionsProps {
  readonly map: Schema<'MapView'>;
  readonly box: NotesBox;
  /** The export holds other maps than the one shown: the box is there whatever that one holds, and the count is said to be its own. */
  readonly manyMaps?: boolean;
  readonly disabled?: boolean;
}

export function ExportNoteOptions({ map, box, manyMaps = false, disabled = false }: ExportNoteOptionsProps) {
  const { t } = useTranslation();
  const count = leftToReview(map, !box.hidden);
  return (
    <>
      {(manyMaps || (map.notes ?? []).length > 0) && (
        <label className="check">
          <input type="checkbox" checked={box.hidden} disabled={disabled} data-testid="export-hide-notes" onChange={(event) => { box.setHidden(event.target.checked); }} />
          <span>{t('note_export.hide')}</span>
        </label>
      )}
      {count > 0 && <p className="dialog-note" data-testid="export-to-review">{t(manyMaps ? 'note_export.to_review_shown' : 'note_export.to_review', { count })}</p>}
    </>
  );
}
