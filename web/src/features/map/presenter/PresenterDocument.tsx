// PresenterDocument.tsx
// The document of the step presented, shown on demand over the stage (3.7, lot A, decision D11): a group named by the step, the image named, its thumbnail while its bytes come by the route of the images, the arrows of several documents, the way to close it; read only; Échap held from the browser while it is open; the focus taken when it opens and given back to its button when it closes by its own keys.

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useStore } from 'zustand';
import { Icon } from '../../../shared/ui/Icon.tsx';
import type { LinkedImage } from '../documents/imageApi.ts';
import { hasThumbnail, thumbnails } from '../documents/thumbnails.ts';
import { useThumbnailUrl } from '../documents/useThumbnailUrl.ts';
import { stepLabel } from '../model/mapLayout.ts';
import { attachmentContent } from '../state/actions/attachments.ts';
import type { MapEditor } from '../state/editor.ts';
import { useEscapeHeld } from './escapeKey.ts';
import { openDocument, stepDocument, walkDocument, type DocumentWalk, type StepDocuments } from './stepDocument.ts';
import type { Presentation } from './usePresentation.ts';

/** The whole image as an address of the page, read by the route of the images when it is shown and given back when it leaves; `failed` when the host refuses its bytes. */
function useWholeUrl(imageId: string): { readonly url: string | null; readonly failed: boolean } {
  const [read, setRead] = useState<{ readonly of: string; readonly url: string | null } | null>(null);
  useEffect(() => {
    const abort = new AbortController();
    const held: { url: string | null } = { url: null };
    attachmentContent(imageId, abort.signal).then((blob) => {
      if (abort.signal.aborted) return;
      held.url = URL.createObjectURL(blob);
      setRead({ of: imageId, url: held.url });
    }, () => {
      if (!abort.signal.aborted) setRead({ of: imageId, url: null });
    });
    return () => {
      abort.abort();
      if (held.url !== null) URL.revokeObjectURL(held.url);
    };
  }, [imageId]);
  const mine = read?.of === imageId ? read : null;
  return { url: mine?.url ?? null, failed: mine !== null && mine.url === null };
}

/** The thumbnail of an image while its bytes come, drawn at the size of the image it stands for: the whole image then takes its place without a jump, a small one included. */
function Waiting({ image }: { image: LinkedImage }) {
  const url = useThumbnailUrl(image);
  return url === null ? null
    : <img className="presenter-document-image is-waiting" src={url} alt={image.name} width={image.width_px} height={image.height_px} data-testid="presenter-document-image" />;
}

/** The image shown: whole once read; meanwhile its thumbnail when it has one, and what is said of the reading. */
function Picture({ image }: { image: LinkedImage }) {
  const { t } = useTranslation();
  const whole = useWholeUrl(image.id);
  const small = useStore(thumbnails.store, (state) => hasThumbnail(image, state.known));
  return (
    <>
      <div className="presenter-document-paper">
        {whole.url !== null ? <img className="presenter-document-image" src={whole.url} alt={image.name} data-testid="presenter-document-image" /> : small && <Waiting image={image} />}
      </div>
      {whole.failed && <p className="presenter-document-note" role="alert">{t('presenter.document.failed')}</p>}
      {whole.url === null && !whole.failed && <p className="presenter-document-note">{t('presenter.document.loading')}</p>}
    </>
  );
}

function OpenDocument({ documents, index, onWalk }: { documents: StepDocuments; index: number; onWalk: (walk: DocumentWalk) => void }) {
  const { t, i18n } = useTranslation();
  const box = useRef<HTMLDivElement>(null);
  useEscapeHeld();
  // The focus enters the group, which a screen reader then names; closed from inside, it goes back to the button that opens it.
  useLayoutEffect(() => {
    const group = box.current;
    const stage = group?.closest('.presenter') ?? null;
    group?.focus();
    return () => {
      if (group !== null && group.contains(document.activeElement)) stage?.querySelector<HTMLElement>('[data-testid="presenter-document-button"]')?.focus();
    };
  }, []);
  const { step, images } = documents;
  const image = images[index];
  if (image === undefined) return null;
  const several = images.length > 1;
  const arrow = (walk: 'previous' | 'next', end: boolean) => (
    <button type="button" className={end ? 'presenter-button is-unavailable' : 'presenter-button'} aria-label={t(`presenter.document.${walk}`)} title={t(`presenter.document.${walk}`)}
      aria-disabled={end ? true : undefined} data-testid={`presenter-document-${walk}`} onClick={() => { onWalk(walk); }}>
      <Icon icon={walk === 'next' ? ChevronRight : ChevronLeft} size={18} />
    </button>
  );
  return (
    <div ref={box} className="presenter-document" role="group" tabIndex={-1} data-testid="presenter-document"
      aria-label={t('presenter.document.region', { code: step.code, label: stepLabel(step, i18n.language) })}>
      <div className="presenter-document-bar">
        <p className="presenter-document-caption" role="status">
          <span className="presenter-document-name">{image.name}</span>
          {several && <span className="presenter-document-position">{t('presenter.document.position', { current: index + 1, total: images.length })}</span>}
        </p>
        {several && arrow('previous', index === 0)}
        {several && arrow('next', index === images.length - 1)}
        <button type="button" className="presenter-button" aria-label={t('presenter.document.close')} title={t('presenter.document.close')} data-testid="presenter-document-close"
          onClick={() => { stepDocument.getState().close(); }}>
          <Icon icon={X} size={18} />
        </button>
      </div>
      <Picture key={image.id} image={image} />
    </div>
  );
}

/**
 * The document of the step shown while it is open; closed with the stage, when the story moves to another scene, and when
 * a control of the bar under it takes the stage: the story played, a comment written, the question or the settings of the
 * voice. None of them then opens hidden behind it, and no text is typed in a field nobody sees.
 */
export function PresenterDocument({ editor, presentation }: { editor: MapEditor; presentation: Presentation }) {
  const scene = useStore(editor.presenter, (state) => state.player.scene);
  const shown = useStore(stepDocument, (state) => state.shown);
  const open = openDocument(presentation, scene, shown);
  // Opening the document pauses the story first: none of these holds when it opens.
  const takenOver = useStore(editor.presenter, (state) => state.player.playing || state.writing !== null || state.asking || state.tuning);
  const stale = shown !== null && (open === null || takenOver);
  useEffect(() => {
    if (stale) stepDocument.getState().close();
  }, [stale]);
  useEffect(() => () => { stepDocument.getState().close(); }, []);
  return open === null || takenOver ? null : <OpenDocument documents={open.documents} index={open.index} onWalk={(walk) => { walkDocument(presentation, scene, walk); }} />;
}
