// RemainderImages.tsx
// The images of a document waiting in the remainder of a dissolution (3.7, lot A): the map gives them with their document and no step; drawn under the line of the document, each a button that opens the reading window, so that the document assigned or deleted is seen first. Read only for everyone: assigned, the document takes its images to its step; nothing is linked from here.

import { useTranslation } from 'react-i18next';
import { useStore } from 'zustand';
import type { Schema } from '../../../api/client.ts';
import { SheetThumb } from '../../sheet/documents/DocumentImages.tsx';
import { documentReading } from '../documents/reading.ts';
import { imagesOf } from '../state/actions/attachments.ts';

export function RemainderImages({ map, documentId }: { readonly map: Schema<'MapView'>; readonly documentId: string }) {
  const { t } = useTranslation();
  // The image read is marked while the window shows it as one no step shows.
  const read = useStore(documentReading, (state) => (state.reading !== null && state.reading.mapId === map.id && state.reading.stepId === null ? state.reading.imageId : null));
  const images = imagesOf(map).filter((image) => image.step_id == null && image.document_id === documentId);
  if (images.length === 0) return null;
  return (
    <ul className="sheet-image-list remainder-images">
      {images.map((image) => (
        <li key={image.id}>
          <SheetThumb image={image} label={t('sheet.images.open', { image: image.name })} current={read === image.id} testId="remainder-image"
            onPick={() => { documentReading.getState().read({ mapId: map.id, imageId: image.id, stepId: null }); }} />
        </li>
      ))}
    </ul>
  );
}
