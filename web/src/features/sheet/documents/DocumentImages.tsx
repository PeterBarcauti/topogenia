// DocumentImages.tsx
// The images in the sheet of a step (3.7, lot A, task A.9): under the line of a document, those the map links to it, each a button that opens the reading window; on a document the step holds, for who may change the structure, an image of the step linked to it from a choice, an image unlinked, a new one asked; apart, the images of the step that no document has.

import { useId, useRef, useState } from 'react';
import { ImagePlus, Link2, Link2Off } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { Schema } from '../../../api/client.ts';
import { useKeyLayer } from '../../../shared/keyboard/KeyboardContext.tsx';
import { Icon } from '../../../shared/ui/Icon.tsx';
import type { LinkedImage } from '../../map/documents/imageApi.ts';
import { thumbWidth } from '../../map/documents/stripModel.ts';
import { useThumbnailUrl } from '../../map/documents/useThumbnailUrl.ts';
import { useSheet, type SheetImagesLink } from '../SheetContext.tsx';
import { readAgain } from './documentWrites.ts';

/** The height of a thumbnail of the sheet, in pixels: the narrowest one stays 24 px wide (WCAG 2.5.8). */
const THUMB_HEIGHT = 56;

/** The images of the step alone: linked to it and to no document, the only ones a document of the step may take. */
const stepImages = (images: SheetImagesLink, stepId: string): LinkedImage[] => images.shown.filter((image) => image.step_id === stepId && image.document_id == null);

interface ThumbProps {
  readonly image: LinkedImage;
  /** The name of the button: what a click on it does, with the name of the image. */
  readonly label: string;
  readonly current?: boolean;
  readonly waiting?: boolean;
  readonly testId: string;
  readonly onPick: () => void;
}

/** An image as a button: its thumbnail, or the whole image reduced, a blank of its size while it is read. In the sheet, and under a document of the remainder of a dissolution. */
export function SheetThumb({ image, label, current = false, waiting = false, testId, onPick }: ThumbProps) {
  const url = useThumbnailUrl(image);
  const size = { width: thumbWidth(image, THUMB_HEIGHT), height: THUMB_HEIGHT };
  return (
    <button type="button" className="sheet-thumb" aria-label={label} title={image.name} aria-current={current ? 'true' : undefined} aria-disabled={waiting || undefined}
      data-testid={testId} data-image={image.id} onClick={onPick}>
      {url === null ? <span className="sheet-thumb-blank" style={size} /> : <img src={url} alt="" {...size} draggable={false} />}
    </button>
  );
}

/** The images of the step that no document has, apart in the sheet: each opens the reading window. Nothing without one. */
export function StepImages() {
  const { t } = useTranslation();
  const { props } = useSheet();
  const id = useId();
  const images = props.images;
  const own = images === undefined ? [] : stepImages(images, props.step.id);
  if (images === undefined || own.length === 0) return null;
  return (
    <div className="sheet-step-images" role="group" aria-labelledby={id} data-testid="sheet-step-images">
      <strong id={id}>{t('sheet.images.title')}</strong>
      <ul className="sheet-image-list">
        {own.map((image) => (
          <li key={image.id}>
            <SheetThumb image={image} label={t('sheet.images.open', { image: image.name })} current={images.read === image.id} testId="sheet-image" onPick={() => { images.onRead(image.id); }} />
          </li>
        ))}
      </ul>
    </div>
  );
}

export interface DocumentImagesProps {
  readonly document: Schema<'Document'>;
  /** The name of the document as the line shows it. */
  readonly name: string;
  /** The step of the sheet holds the document, its output or its input from outside: the only one whose images it links (cadrage C1); a document received is read. */
  readonly held: boolean;
}

interface ChoiceProps {
  readonly id: string;
  readonly open: boolean;
  /** The images of the step without a document. */
  readonly free: readonly LinkedImage[];
  readonly name: string;
  readonly waiting: boolean;
  readonly onChoose: (imageId: string) => void;
}

/** The images « Lier une image » offers, each a button that links it; kept in the page while closed, empty: the button names the choice it opens (aria-controls). */
function ImageChoice({ id, open, free, name, waiting, onChoose }: ChoiceProps) {
  const { t } = useTranslation();
  return (
    <div id={id} className="sheet-image-choice" role="group" aria-label={t('sheet.images.choice')} hidden={!open} data-testid="sheet-image-choices">
      {open && (
        <ul className="sheet-image-list">
          {free.map((image) => (
            <li key={image.id}>
              <SheetThumb image={image} label={t('sheet.images.link_this', { image: image.name, name })} waiting={waiting} testId="sheet-image-choice" onPick={() => { onChoose(image.id); }} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * The images of a document under its line, each opened by a click. Who may change the structure, on a document the step
 * holds: « Délier » beside each image, which stays under the step; « Lier une image », which offers the images of the step
 * without a document, while there is one; « Ajouter une image ». One write at a time; refused, the host is quoted and
 * the sheet read again. Escape closes the choice before the panel, the focus back on its button.
 */
function LinkedImages({ images, document, name, held }: DocumentImagesProps & { readonly images: SheetImagesLink }) {
  const { t } = useTranslation();
  const sheet = useSheet();
  const id = useId();
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const add = useRef<HTMLButtonElement>(null);
  const write = held && images.write;
  const free = write ? stepImages(images, sheet.props.step.id) : [];
  const open = choosing && free.length > 0;
  useKeyLayer('panel', (event, chord) => {
    if (chord !== 'Escape') return false;
    if (event.type === 'keydown') {
      setChoosing(false);
      toggle.current?.focus();
    }
    return true;
  }, open);
  const own = images.shown.filter((image) => image.document_id === document.id);
  if (own.length === 0 && !write) return null;
  const waiting = busy || sheet.documentBusy;
  const link = async (imageId: string, documentId: string | null) => {
    if (waiting) return;
    setBusy(true);
    const refusal = await images.onLink(imageId, documentId);
    setBusy(false);
    setChoosing(false);
    if (refusal === null) {
      // The button pressed is gone with the image it moved: the focus stays in the line.
      add.current?.focus();
      return;
    }
    sheet.props.notify(refusal, 'error');
    await readAgain(sheet);
  };
  return (
    <div className="document-images" role="group" aria-label={t('sheet.images.of', { name })} data-testid="document-images">
      {own.length > 0 && (
        <ul className="sheet-image-list">
          {own.map((image) => (
            <li key={image.id}>
              <SheetThumb image={image} label={t('sheet.images.open', { image: image.name })} current={images.read === image.id} testId="sheet-image" onPick={() => { images.onRead(image.id); }} />
              {write && (
                <button type="button" className="icon-button sheet-image-unlink" aria-label={t('sheet.images.unlink', { image: image.name, name })} title={t('sheet.images.unlink', { image: image.name, name })}
                  aria-disabled={waiting || undefined} data-testid={`sheet-image-unlink-${image.id}`} onClick={() => void link(image.id, null)}>
                  <Icon icon={Link2Off} size={14} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {write && (
        <div className="documents-actions">
          {free.length > 0 && (
            <button ref={toggle} type="button" className="add-line" aria-label={t('sheet.images.link_to', { name })} aria-expanded={open} aria-controls={`${id}-choice`}
              aria-disabled={waiting || undefined} data-testid={`sheet-image-link-${document.id}`} onClick={() => { if (!waiting) setChoosing(!open); }}>
              <Icon icon={Link2} size={14} />{t('sheet.images.link')}
            </button>
          )}
          <button ref={add} type="button" className="add-line" aria-label={t('sheet.images.add_to', { name })} aria-disabled={waiting || undefined} data-testid={`sheet-image-add-${document.id}`}
            // Said unavailable while a write is on its way, never disabled: the document may be leaving, and a disabled button would lose the focus.
            onClick={() => { if (!waiting) images.onAdd(document.id); }}>
            <Icon icon={ImagePlus} size={14} />{t('sheet.images.add')}
          </button>
        </div>
      )}
      {free.length > 0 && <ImageChoice id={`${id}-choice`} open={open} free={free} name={name} waiting={waiting} onChoose={(imageId) => void link(imageId, document.id)} />}
    </div>
  );
}

/** The images of a document of the sheet, where the map gives the sheet its images; nothing where the sheet stands alone. */
export function DocumentImages(props: DocumentImagesProps) {
  const images = useSheet().props.images;
  return images === undefined ? null : <LinkedImages {...props} images={images} />;
}
