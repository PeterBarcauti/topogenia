// PptxExportDialog.tsx
// The dialog of the export of the presentation as PowerPoint slides (decision 158, lot 10): the help, the number of slides and before and after in or why not once the milestones are read, the notes of the map hidden on option (3.6, lot 13), the progress slide by slide, the instant cancel, the message of a failure with nothing downloaded, the export done notified.

import { useEffect, useEffectEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import type { Schema } from '../../../api/client.ts';
import { isApiError } from '../../../api/errors.ts';
import { messageOf } from '../../../shared/i18n/errorMessage.ts';
import { Button } from '../../../shared/ui/Button.tsx';
import { Dialog } from '../../../shared/ui/Dialog.tsx';
import { EXPORT_TOAST_KEY } from '../../../shared/ui/toasts.ts';
import { ExportNoteOptions, useNotesBox } from '../panels/ExportNoteOptions.tsx';
import { useEditor } from '../state/EditorContext.tsx';
import { exportPresentationPptx, readPptxOffer, type PptxOffer, type PptxRuntimeDeps } from './pptxExporter.ts';

export interface PptxExportDialogProps {
  readonly map: Schema<'MapView'>;
  readonly onClose: () => void;
  readonly deps?: PptxRuntimeDeps;
}

/** The slide being made (its rank from 1) and the number of slides. */
interface Progress {
  readonly slide: number;
  readonly slides: number;
}

/** The text of a failure: the message of the host when it gives one, else that of a failed export. */
const failureText = (failure: unknown, t: TFunction): string => (isApiError(failure) ? messageOf(failure) : t('export.failed'));

/** The sentence about before and after: its slide when the host offers it, else why not (a target state older than 3.5 says its own reason). */
function beforeAfterKey(offer: PptxOffer): string {
  if (offer.beforeAfter.offered) return 'pptx.before_after_in';
  return offer.beforeAfter.reason === 'target_without_origin' ? 'target.without_origin' : 'pptx.before_after_out';
}

/** What the milestones say before the export: read once, the abandon on closing; the offer, or the text of the failure. */
function useOffer(map: Schema<'MapView'>, deps: PptxRuntimeDeps | undefined, t: TFunction) {
  const [offer, setOffer] = useState<PptxOffer | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  // The offer is read once for the map shown: the map and the texts are new at every render, read at the time of the call.
  const readOffer = useEffectEvent((signal: AbortSignal) => {
    readPptxOffer(map, signal, deps).then(setOffer, (reason: unknown) => {
      if (!signal.aborted) setFailure(failureText(reason, t));
    });
  });
  useEffect(() => {
    const controller = new AbortController();
    readOffer(controller.signal);
    return () => { controller.abort(); };
  }, [map.project_id, map.id, deps]);
  return { offer, failure };
}

export function PptxExportDialog({ map, onClose, deps }: PptxExportDialogProps) {
  const { t } = useTranslation();
  const editor = useEditor();
  const { offer, failure: offerFailure } = useOffer(map, deps, t);
  const [activeAbort, setActiveAbort] = useState<AbortController | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [exportFailure, setExportFailure] = useState<string | null>(null);
  const notes = useNotesBox();
  const running = activeAbort !== null;
  const error = exportFailure ?? offerFailure;

  useEffect(() => () => { activeAbort?.abort(); }, [activeAbort]);
  useEffect(() => {
    if (running) document.querySelector<HTMLButtonElement>('[data-testid="export-pptx-cancel"]')?.focus();
  }, [running]);

  const handleClose = () => { activeAbort?.abort(); onClose(); };

  const handleStart = () => {
    if (running || offer === null) return;
    const controller = new AbortController();
    setExportFailure(null);
    setActiveAbort(controller);
    setProgress({ slide: 0, slides: offer.slides });
    void exportPresentationPptx({ editor, map, signal: controller.signal, deps, ...notes.asked, onProgress: (slide, slides) => { setProgress({ slide, slides }); } }).then((outcome) => {
      if (controller.signal.aborted || outcome.kind === 'cancelled') return;
      setActiveAbort(null);
      setProgress(null);
      if (outcome.kind === 'failed') {
        setExportFailure(outcome.message);
        return;
      }
      editor.notify(t('export.done'), 'success', undefined, EXPORT_TOAST_KEY);
      onClose();
    });
  };

  const footer = (
    <>
      <Button testId="export-pptx-cancel" variant="secondary" onClick={handleClose}>{t('app.cancel')}</Button>
      {!running && <Button testId="export-pptx-confirm" variant="primary" disabled={offer === null} onClick={handleStart}>{t('pptx.export_button')}</Button>}
    </>
  );

  return (
    <Dialog title={t('pptx.title')} testId="export-pptx" onClose={handleClose} footer={footer}>
      <p className="muted">{t('pptx.help')}</p>
      {offer !== null && <p className="dialog-note" data-testid="export-pptx-slides">{t('pptx.slides', { total: offer.slides })}</p>}
      {offer !== null && <p className="field-hint" data-testid="export-pptx-before-after">{t(beforeAfterKey(offer))}</p>}
      <ExportNoteOptions map={map} box={notes} disabled={running} />
      {/* Before its first slide the export is said running and its bar has no value: never « slide 0 of N ». */}
      {running && progress !== null && (
        <progress data-testid="export-pptx-progress" aria-label={t('pptx.title')} max={Math.max(1, progress.slides)} {...(progress.slide > 0 ? { value: progress.slide } : {})} />
      )}
      {/* The region of status is there with the dialog, so that the first words it is given are read (audit of 10.7). */}
      <div role="status" aria-live="polite" data-testid="export-pptx-status">
        {running && progress !== null && (
          <p className="field-hint">{progress.slide > 0 ? t('pptx.progress', { current: progress.slide, total: progress.slides }) : t('export.running')}</p>
        )}
      </div>
      {error !== null && <p className="message-error" role="alert" data-testid="export-pptx-error">{error}</p>}
    </Dialog>
  );
}
