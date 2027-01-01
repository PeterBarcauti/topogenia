// CaptureQuality.tsx
// The warning on the quality of the photos chosen for the capture of a whiteboard, before they are sent: for each photo told small, dark or blurred, one short sentence that says what to do; a status the screen readers announce, a sign and words beside the colour; it holds nothing back, the sending stays open (3.7, lot C).

import { TriangleAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Icon } from '../../../shared/ui/Icon.tsx';
import type { Photo } from './captureDirect.ts';

/** The faults of the photos, in their order; the region is always there, so that a warning that appears is announced. */
export function CaptureQuality({ photos }: { photos: readonly Photo[] }) {
  const { t } = useTranslation();
  const lines = photos.flatMap((photo, index) => photo.faults.map((fault) => ({ key: `${String(photo.id)}-${fault}`, text: t(`capture.quality.${fault}`, { number: index + 1 }) })));
  return (
    <div role="status" className="capture-quality" data-testid="capture-quality">
      {lines.length > 0 && (
        <>
          <p className="message-warning capture-quality-title"><Icon icon={TriangleAlert} size={14} />{t('capture.quality.title')}</p>
          <ul className="message-warning file-faults">
            {lines.map((line) => <li key={line.key}>{line.text}</li>)}
          </ul>
        </>
      )}
    </div>
  );
}
