// AttachmentsDialog.tsx
// The images joined to the map shown (3.6, lot 13, cadrage 2.10): listed and opened by every member, joined, replaced and removed by the facilitator; a refusal is said in the dialog and leaves the images as they were.

import { useRef, useState, type RefObject } from 'react';
import { ImagePlus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { Schema } from '../../../api/client.ts';
import { facts } from '../../../shared/i18n/assembly.ts';
import { formatDate } from '../../../shared/i18n/formatDate.ts';
import { Button } from '../../../shared/ui/Button.tsx';
import { Confirm } from '../../../shared/ui/Confirm.tsx';
import { Dialog } from '../../../shared/ui/Dialog.tsx';
import { sizeOf } from '../../assistant/panel/attachments.ts';
import { ATTACHMENT_BYTES_MAX, ATTACHMENT_SIDE_MAX, PHOTO_ACCEPT, PHOTO_PIXELS_MAX, prepareImage } from '../../project/files/captureImage.ts';
import { attachImage, imagesOf, removeImage, replaceImage, type MapImage } from '../state/actions/attachments.ts';
import type { WriteOutcome } from '../state/actions/refusal.ts';
import { useEditor } from '../state/EditorContext.tsx';
import { AttachmentViewer } from './AttachmentViewer.tsx';

/** What the file chosen becomes: a new image of a kind, or the one that takes the place of another. */
type Aim = { readonly kind: MapImage['kind'] } | { readonly replaced: string };

/** The writes of the dialog, one at a time: what the last one refused stays said until the next. */
function useImageWrites() {
  const { t } = useTranslation();
  const editor = useEditor();
  const [refusal, setRefusal] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const write = async (send: () => Promise<WriteOutcome>): Promise<string | null> => {
    setBusy(true);
    setRefusal(null);
    const outcome = await send();
    setBusy(false);
    if (outcome.refusal === undefined) return outcome.id;
    setRefusal(outcome.refusal);
    return null;
  };
  /** The file made ready here first (its format, its size, its metadata taken away), then sent: gives the image written. */
  const send = (file: File, aim: Aim) => write(async () => {
    const ready = await prepareImage(file, 'attachment');
    if ('refusal' in ready)
      return { refusal: t(`capture.direct.file.${ready.refusal}`, { name: file.name, megabytes: ATTACHMENT_BYTES_MAX / (1024 * 1024), side: ATTACHMENT_SIDE_MAX, megapixels: PHOTO_PIXELS_MAX / 1_000_000 }) };
    const image = { blob: ready.blob, name: ready.name ?? file.name };
    return 'replaced' in aim ? replaceImage(editor, aim.replaced, image) : attachImage(editor, image, aim.kind);
  });
  return { refusal, busy, send, remove: (id: string) => write(() => removeImage(editor, id)) };
}

interface ImageLineProps {
  readonly image: MapImage;
  readonly canWrite: boolean;
  readonly busy: boolean;
  readonly onView: () => void;
  readonly onReplace: () => void;
  readonly onRemove: () => void;
}

function ImageLine({ image, canWrite, busy, onView, onReplace, onRemove }: ImageLineProps) {
  const { t, i18n } = useTranslation();
  const { unit, size } = sizeOf(image.content_bytes, i18n.language);
  const number = new Intl.NumberFormat(i18n.language);
  const about = [t(`attachments.kinds.${image.kind}`), t('attachments.pixels', { width: number.format(image.width_px), height: number.format(image.height_px) }), t(`milestones.${unit}`, { size }), formatDate(image.created_at, i18n.language)];
  return (
    <li className="attachment" data-testid="attachment">
      <div className="attachment-text">
        <button type="button" className="link-button" data-testid="attachment-open" onClick={onView}><bdi>{image.name}</bdi></button>
        <span className="muted">{facts(about, t)}</span>
      </div>
      {canWrite && (
        <>
          <Button testId="attachment-replace" variant="secondary" disabled={busy} aria-label={t('attachments.replace_named', { name: image.name })} onClick={onReplace}>{t('attachments.replace')}</Button>
          <Button testId="attachment-remove" variant="danger" disabled={busy} aria-label={t('attachments.remove_named', { name: image.name })} onClick={onRemove}>{t('attachments.remove')}</Button>
        </>
      )}
    </li>
  );
}

/** The two ways to join an image, by what it shows: a photo of a wall, a diagram. */
function JoinButtons({ busy, onChoose }: { readonly busy: boolean; readonly onChoose: (kind: MapImage['kind']) => void }) {
  const { t } = useTranslation();
  return (
    <div className="attachment-join">
      {(['photo', 'diagram'] as const).map((kind) => (
        <Button key={kind} testId={`attachments-join-${kind}`} icon={ImagePlus} variant="secondary" disabled={busy} onClick={() => { onChoose(kind); }}>{t(`attachments.join.${kind}`)}</Button>
      ))}
    </div>
  );
}

/** The one field of the files, opened by the buttons; emptied after each choice, so that the same file can be chosen again. */
function FileInput({ chooser, onFile }: { readonly chooser: RefObject<HTMLInputElement | null>; readonly onFile: (file: File) => void }) {
  const { t } = useTranslation();
  return (
    <input ref={chooser} type="file" accept={PHOTO_ACCEPT} hidden aria-label={t('attachments.file')} data-testid="attachments-file"
      onChange={(event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (file !== undefined) onFile(file);
      }} />
  );
}

export function AttachmentsDialog({ map, onClose }: { readonly map: Schema<'MapView'>; readonly onClose: () => void }) {
  const { t } = useTranslation();
  const { refusal, busy, send, remove } = useImageWrites();
  const chooser = useRef<HTMLInputElement>(null);
  const [aim, setAim] = useState<Aim>({ kind: 'photo' });
  const [viewed, setViewed] = useState<string | null>(null);
  const [asked, setAsked] = useState<string | null>(null);
  const images = imagesOf(map);
  const shown = images.find((image) => image.id === viewed);
  const removed = images.find((image) => image.id === asked);
  const canWrite = map.rights.structure;
  const choose = (next: Aim) => {
    setAim(next);
    chooser.current?.click();
  };
  const take = async (file: File) => {
    const id = await send(file, aim);
    // The image looked at is replaced under the eyes of who asked it; the view closed meanwhile, or on another image, is left as it is.
    if (id !== null && 'replaced' in aim) setViewed((current) => (current === aim.replaced ? id : current));
  };
  const removeAsked = (image: MapImage) => {
    setAsked(null);
    setViewed(null);
    void remove(image.id);
  };
  return (
    <Dialog title={t('attachments.title')} testId="attachments" onClose={onClose}>
      {images.length === 0 && <p className="muted" data-testid="attachments-none">{t('attachments.none')}</p>}
      {images.length > 0 && (
        <ul className="attachments">
          {images.map((image) => (
            <ImageLine key={image.id} image={image} canWrite={canWrite} busy={busy} onView={() => { setViewed(image.id); }}
              onReplace={() => { choose({ replaced: image.id }); }} onRemove={() => { setAsked(image.id); }} />
          ))}
        </ul>
      )}
      {refusal !== null && viewed === null && <p className="message-error" role="alert" data-testid="attachments-refusal">{refusal}</p>}
      {canWrite && <JoinButtons busy={busy} onChoose={(kind) => { choose({ kind }); }} />}
      <FileInput chooser={chooser} onFile={(file) => void take(file)} />
      {shown !== undefined && (
        <AttachmentViewer key={shown.id} image={shown} refusal={refusal} onClose={() => { setViewed(null); }}
          {...(canWrite ? { busy, onReplace: () => { choose({ replaced: shown.id }); }, onRemove: () => { setAsked(shown.id); } } : {})} />
      )}
      {removed !== undefined && (
        <Confirm title={t('attachments.remove_title')} testId="attachment-remove-dialog" danger confirmLabel={t('attachments.remove')} onCancel={() => { setAsked(null); }} onConfirm={() => { removeAsked(removed); }}>
          <p><bdi>{removed.name}</bdi></p>
          <p className="dialog-note">{t('deletion.undoable')}</p>
        </Confirm>
      )}
    </Dialog>
  );
}
