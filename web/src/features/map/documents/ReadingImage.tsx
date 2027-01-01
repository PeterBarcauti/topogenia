// ReadingImage.tsx
// What the reading window of the documents shows under its bar (3.7, lot A, decisions D2 and D3): the image read, its thumbnail while the whole image is on its way, zoomed by the wheel, moved by the drag and by the arrows, widened by the double click; said unreadable when it is; or the step without document, said so, with the offer to associate one for who may change the structure.

import { useEffect, useRef } from 'react';
import { ImagePlus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../shared/ui/Button.tsx';
import { useEditor } from '../state/EditorContext.tsx';
import { associateImageToStep } from './associateImage.ts';
import type { LinkedImage } from './imageApi.ts';
import type { ReadingZoom } from './useReadingZoom.ts';
import { useReadingImage } from './useReadingImage.ts';

/** The zoom of a notch of the wheel, by lines or by pixels as the browser counts it. */
const WHEEL_BY_LINE = 0.05;
const WHEEL_BY_PIXEL = 0.0015;

/** The step without document: the window says so, and offers to who may change the structure the choice of a file, opened in the click itself. */
export function ReadingEmpty({ stepId }: { readonly stepId: string | null }) {
  const { t } = useTranslation();
  const editor = useEditor();
  return (
    <div className="reading-view reading-empty" data-testid="reading-empty">
      <span>{t('documents.reading.empty')}</span>
      {stepId !== null && (
        <Button testId="reading-add" variant="secondary" icon={ImagePlus} onClick={() => { associateImageToStep(editor, { stepId }); }}>
          {t('documents.reading.add')}
        </Button>
      )}
    </div>
  );
}

/** The image read in its room: a group the arrows move the image in, the pointer drags it in, the wheel zooms it in. */
export function ReadingImage({ image, zoom }: { readonly image: LinkedImage; readonly zoom: ReadingZoom }) {
  const { t } = useTranslation();
  const picture = useReadingImage(image);
  const room = useRef<HTMLDivElement>(null);
  const { zoomBy } = zoom;
  // The wheel is heard by the element itself, not by React: the page must not take it to zoom or to scroll.
  useEffect(() => {
    const element = room.current;
    if (element === null) return undefined;
    const wheel = (event: WheelEvent): void => {
      event.preventDefault();
      const rect = element.getBoundingClientRect();
      zoomBy(Math.exp(-event.deltaY * (event.deltaMode === 1 ? WHEEL_BY_LINE : WHEEL_BY_PIXEL)), { x: event.clientX - rect.left, y: event.clientY - rect.top });
    };
    element.addEventListener('wheel', wheel, { passive: false });
    return () => { element.removeEventListener('wheel', wheel); };
  }, [zoomBy]);
  const { x, y, scale } = zoom.shown;
  const drawn = { width: image.width_px, height: image.height_px, transform: `translate(${x}px, ${y}px) scale(${scale})` };
  return (
    <div ref={room} className="reading-view" role="group" aria-label={t('documents.reading.view')} tabIndex={0} data-handle="image" data-testid="reading-view"
      onDoubleClick={zoom.doubleClick}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.currentTarget.focus({ preventScroll: true });
        zoom.startPan(event);
      }}>
      {picture.url === null
        ? <span className="reading-image is-waiting" style={drawn} />
        : <img className={picture.whole ? 'reading-image' : 'reading-image is-waiting'} data-testid="reading-image" src={picture.url} alt={image.name} width={image.width_px} height={image.height_px} draggable={false} style={{ transform: drawn.transform }} />}
      {picture.failed && <p className="reading-failed" role="status" data-testid="reading-failed">{t('documents.reading.failed')}</p>}
    </div>
  );
}
