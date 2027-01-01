// DetailPhotoDialog.tsx
// « Détailler depuis une photo » (3.7, lot B): the detail of one step filled from the photo of a board, by the two ways of the capture of a project. The direct way asks the state of the map and names the step, so that the host judges the role and the classification of the project before anything leaves; without an AI provider it says why and the copy and paste stays whole, open; with one, the copy and paste waits folded under its title. The texts are short: what leaves in detail is folded in the pane, where the photos go and what leaves stays whole above « Envoyer ». The answer is read in the page, then the host says what it would write under the step and what it would replace; nothing is written before that preview. The photos of the reading are kept with the detail unless the box is unticked. Once written, the page opens the new detail.

import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { Schema } from '../../../api/client.ts';
import { localizedName } from '../../../shared/i18n/localizedName.ts';
import { Button } from '../../../shared/ui/Button.tsx';
import { Dialog } from '../../../shared/ui/Dialog.tsx';
import { Field } from '../../../shared/ui/Field.tsx';
import { CaptureDirectPane } from '../../project/files/CaptureDirectPane.tsx';
import type { ImageEnv } from '../../project/files/captureImage.ts';
import { AnswerFaults, PromptCopy, Refused } from '../../project/files/CaptureParts.tsx';
import { stepNode } from '../canvas/stepFocus.ts';
import { useEditor, useMapLanguage } from '../state/EditorContext.tsx';
import { replacedCount, usePhotoDetailForm } from './detailPhotoForm.ts';
import { PhotoPreview } from './DetailPhotoParts.tsx';
import { stepName } from './InsertPmapParts.tsx';

type MapView = Schema<'MapView'>;

export interface DetailPhotoDialogProps {
  readonly map: MapView;
  /** The step aimed, kept from the opening: a step of the map shown, or the parent step of that map. */
  readonly stepId: string;
  /** Stands for the browser where a test has none to decode a photo. */
  readonly images?: ImageEnv;
  readonly onClose: () => void;
}

/** The name the title gives the detail: the one of its step on the map shown; from inside the detail, the one of the map shown, which is the detail of its parent step. */
function useDetailName(map: MapView, stepId: string): string {
  const language = useMapLanguage();
  const step = map.steps.find((candidate) => candidate.id === stepId);
  return step === undefined ? localizedName({ name: map.name, source_language: map.source_language, name_translations: map.translations }, language) : stepName(step, language);
}

/**
 * The way by copy and paste, under its title: folded while the direct way is open, open when it is closed or cannot be
 * read, and whenever the person opens it; closed while the state of the direct way is not known yet, so that nothing
 * folds under the eyes.
 */
function PasteWay({ direct, children }: { direct: boolean | null; children: ReactNode }) {
  const { t } = useTranslation();
  const [chosen, setChosen] = useState<boolean | null>(null);
  const open = chosen ?? direct === false;
  return (
    <details className="photo-way" open={open} data-testid="photo-detail-paste-way">
      <summary className="dialog-subtitle" onClick={(event) => {
        // Held here and not left to the browser: what is shown is what is kept.
        event.preventDefault();
        setChosen(!open);
      }}>{t('capture.direct.other_way')}</summary>
      {children}
    </details>
  );
}

/**
 * The dialog. While the photos are read or the detail is written it is held: its fields do not change and it is not
 * left, by the button, the cross or Escape, so that what is written is what was shown and its end is always told;
 * « Annuler l'envoi » alone stops a reading. Closed, it gives the focus back to what opened it, the button of the
 * ribbon, or to the step when what opened it is gone since (a line of the command bar).
 */
export function DetailPhotoDialog({ map, stepId, images, onClose }: DetailPhotoDialogProps) {
  const { t } = useTranslation();
  const editor = useEditor();
  const form = usePhotoDetailForm(editor, stepId, onClose);
  const name = useDetailName(map, stepId);
  const [direct, setDirect] = useState<boolean | null>(null);
  // Declared above the dialog, so run before it gives the focus back: the step takes it, then the button that opened the dialog when it is still there.
  useEffect(() => () => {
    stepNode(stepId)?.focus();
  }, [stepId]);
  const { preview, error, sending } = form;
  const close = () => {
    if (!sending) onClose();
  };
  const full = preview !== null && replacedCount(preview) > 0;
  const footer = (
    <>
      <Button testId="photo-detail-cancel" variant="secondary" disabled={sending} onClick={close}>{t('app.cancel')}</Button>
      <Button testId="photo-detail-confirm" variant={full ? 'danger' : 'primary'} disabled={!form.ready} onClick={() => { void form.submit(); }}>
        {t(full ? 'photo_detail.replace' : 'photo_detail.fill')}
      </Button>
    </>
  );
  return (
    <Dialog title={t('photo_detail.title', { label: name })} testId="photo-detail" onClose={close} footer={footer} wide>
      <CaptureDirectPane sending={form.sent} onReply={form.paste} images={images} place={{ mapId: map.id, stepId }} brief onKnown={setDirect} />
      <PasteWay direct={direct}>
        <p className="muted" data-testid="photo-detail-paste-help">{t('capture.brief.paste_help')}</p>
        <PromptCopy />
        <Field label={t('capture.paste')} testId="photo-detail-answer">
          {(control) => <textarea {...control} className="field-control file-content" rows={6} spellCheck={false} value={form.answer} placeholder={t('capture.area')} disabled={sending}
            onChange={(event) => { form.paste(event.target.value); }} />}
        </Field>
      </PasteWay>
      <AnswerFaults reading={form.reading} direct={form.direct} />
      {preview !== null && <PhotoPreview preview={preview} process={form.reading?.summary?.process ?? true} direct={form.direct} />}
      {form.photos.length > 0 && (
        <label className="check">
          <input type="checkbox" data-testid="photo-detail-keep" checked={form.keep} disabled={sending} onChange={(event) => { form.setKeep(event.target.checked); }} />
          {t('photo_detail.keep_photo', { count: form.photos.length })}
        </label>
      )}
      {error !== null && (
        <Refused message={error.message} faults={error.faults} testId="photo-detail-error">
          {error.photos && <p data-testid="photo-detail-photo-refused">{t('photo_detail.photo_refused')}</p>}
        </Refused>
      )}
    </Dialog>
  );
}
