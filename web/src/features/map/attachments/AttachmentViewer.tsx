// AttachmentViewer.tsx
// An image joined to the map, looked at (3.6, lot 13, cadrage 2.10): read when it opens, at the size of the window or at its own; one that cannot be read says so with its name, and its facilitator replaces or removes it from there.

import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { messageOf } from '../../../shared/i18n/errorMessage.ts';
import { Button } from '../../../shared/ui/Button.tsx';
import { Dialog } from '../../../shared/ui/Dialog.tsx';
import { attachmentContent, type MapImage } from '../state/actions/attachments.ts';

interface AttachmentViewerProps {
  readonly image: MapImage;
  /** What the host refused of a replacement asked from here; the image shown stays the one it was. */
  readonly refusal: string | null;
  readonly onClose: () => void;
  readonly busy?: boolean;
  /** The gestures of the facilitator; none for another member. */
  readonly onReplace?: () => void;
  readonly onRemove?: () => void;
}

/** The bytes of the image as an address of the page, given back once the view closes; or why they are not read. */
function useContent(imageId: string): { readonly url: string | null; readonly failure: string | null } {
  const [content, setContent] = useState<{ readonly url: string | null; readonly failure: string | null }>({ url: null, failure: null });
  useEffect(() => {
    const abort = new AbortController();
    const held: { url: string | null } = { url: null };
    attachmentContent(imageId, abort.signal).then((blob) => {
      if (abort.signal.aborted) return;
      held.url = URL.createObjectURL(blob);
      setContent({ url: held.url, failure: null });
    }, (failure: unknown) => {
      if (!abort.signal.aborted) setContent({ url: null, failure: messageOf(failure) });
    });
    return () => {
      abort.abort();
      if (held.url !== null) URL.revokeObjectURL(held.url);
    };
  }, [imageId]);
  return content;
}

export function AttachmentViewer({ image, refusal, onClose, busy = false, onReplace, onRemove }: AttachmentViewerProps) {
  const { t } = useTranslation();
  const { url, failure } = useContent(image.id);
  const [whole, setWhole] = useState(true);
  const footer = (
    <>
      {url !== null && <Button testId="attachment-viewer-size" variant="secondary" aria-pressed={!whole} onClick={() => { setWhole(!whole); }}>{t('attachments.real_size')}</Button>}
      {onReplace !== undefined && <Button testId="attachment-viewer-replace" variant="secondary" disabled={busy} onClick={onReplace}>{t('attachments.replace')}</Button>}
      {onRemove !== undefined && <Button testId="attachment-viewer-remove" variant="danger" disabled={busy} onClick={onRemove}>{t('attachments.remove')}</Button>}
    </>
  );
  return (
    <Dialog title={t(`attachments.kinds.${image.kind}`)} testId="attachment-viewer" wide onClose={onClose} footer={footer}>
      <p className="attachment-name"><bdi>{image.name}</bdi></p>
      {[failure, refusal].filter((message) => message !== null).map((message) => <p key={message} className="message-error" role="alert" data-testid="attachment-viewer-refusal">{message}</p>)}
      {url === null && failure === null && <p className="muted" role="status">{t('app.loading')}</p>}
      {url !== null && (
        // The keys scroll an image larger than its frame: the frame takes the focus for them.
        <div className="attachment-frame" tabIndex={0} role="group" aria-label={image.name}>
          <img className={whole ? 'attachment-image is-whole' : 'attachment-image'} src={url} alt={image.name} width={image.width_px} height={image.height_px} data-testid="attachment-viewer-image" />
        </div>
      )}
    </Dialog>
  );
}
