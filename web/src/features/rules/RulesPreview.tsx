// RulesPreview.tsx
// The preview of a load (lot 4, 2.3): the rules of the file against those of today, the numbers added, modified and removed each unfolded into its list, the numbers cited that disappear or are retired in evidence, the notes of the preview, and that a load is not undone.

import { useTranslation } from 'react-i18next';
import { noteText, previewNotes } from './model/rules.ts';
import type { RulesPreview as Preview } from './model/rulesTypes.ts';

/** A count that unfolds into its numbers; a count of zero unfolds nothing. */
function CountList({ label, numbers, testId }: { label: string; numbers: readonly string[]; testId: string }) {
  if (numbers.length === 0) return <p data-testid={testId}>{label}</p>;
  return (
    <details data-testid={testId}>
      <summary>{label}</summary>
      <p className="rules-numbers">{numbers.join(', ')}</p>
    </details>
  );
}

/** The numbers cited by sheets that a load takes away or retires; nothing when there is none. */
function CitedList({ label, numbers, testId }: { label: string; numbers: readonly string[]; testId: string }) {
  if (numbers.length === 0) return null;
  return (
    <div className="message-warning" role="note" data-testid={testId}>
      <p><strong>{label}</strong></p>
      <p className="rules-numbers">{numbers.join(', ')}</p>
    </div>
  );
}

export function RulesPreview({ preview }: { preview: Preview }) {
  const { t } = useTranslation();
  const notes = previewNotes(preview);
  return (
    <div className="rules-preview" data-testid="rules-preview">
      <p role="status">{t('rules.preview_counts', { count: preview.count, current: preview.current_count })}</p>
      <CountList label={t('rules.added', { count: preview.added.length })} numbers={preview.added} testId="rules-preview-added" />
      <CountList label={t('rules.modified', { count: preview.modified.length })} numbers={preview.modified} testId="rules-preview-modified" />
      <CountList label={t('rules.removed', { count: preview.removed.length })} numbers={preview.removed} testId="rules-preview-removed" />
      <CitedList label={t('rules.removed_cited')} numbers={preview.removed_still_cited} testId="rules-preview-removed-cited" />
      <CitedList label={t('rules.retired_cited')} numbers={preview.retired_still_cited} testId="rules-preview-retired-cited" />
      {notes.map((note) => <p key={note.kind} className="field-hint" data-testid={`rules-note-${note.kind}`}>{noteText(note, t)}</p>)}
      <p className="field-hint">{t('rules.no_undo')}</p>
    </div>
  );
}
