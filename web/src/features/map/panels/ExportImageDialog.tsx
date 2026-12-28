// ExportImageDialog.tsx
// Exports the map shown as a PNG, a PDF A3, a workbook or a Markdown with its notes or without them (3.6, lot 13): opened only when there is a note to hide or a mark left to say; without either the export leaves at once, as in the 3.5.

import { useTranslation } from 'react-i18next';
import type { Schema } from '../../../api/client.ts';
import { Button } from '../../../shared/ui/Button.tsx';
import { Dialog } from '../../../shared/ui/Dialog.tsx';
import { exportMap } from '../state/actions/exports.ts';
import { useEditor } from '../state/EditorContext.tsx';
import { ExportNoteOptions, useNotesBox } from './ExportNoteOptions.tsx';

export interface ExportImageDialogProps {
  readonly map: Schema<'MapView'>;
  readonly format: 'png' | 'pdf' | 'xlsx' | 'md';
  readonly onClose: () => void;
}

export function ExportImageDialog({ map, format, onClose }: ExportImageDialogProps) {
  const { t } = useTranslation();
  const editor = useEditor();
  const notes = useNotesBox();
  const submit = () => {
    onClose();
    void exportMap(editor, format, notes.asked);
  };
  const footer = (
    <>
      <Button testId="export-image-cancel" variant="secondary" onClick={onClose}>{t('app.cancel')}</Button>
      <Button testId="export-image-confirm" variant="primary" onClick={submit}>{t('export.svg_button')}</Button>
    </>
  );
  return (
    <Dialog title={t(`export.${format}`)} testId="export-image" onClose={onClose} footer={footer}>
      <ExportNoteOptions map={map} box={notes} />
    </Dialog>
  );
}
