// attachments.ts
// The images joined to a map, sent and read (3.6, lot 13, cadrage 2.10): joined with their kind and their name, replaced, removed, their bytes read by the client so that a refusal names the image.

import { api, type Schema } from '../../../../api/client.ts';
import type { MapEditor } from '../editor.ts';
import { writeOrRefusal, type WriteOutcome } from './refusal.ts';

export type MapImage = Schema<'AttachmentView'>;

export const imagesOf = (map: Schema<'MapView'>): readonly MapImage[] => map.attachments ?? [];

/** An image ready to leave: its bytes and the name that follows its format (`prepareImage`). */
export interface ReadyImage {
  readonly blob: Blob;
  readonly name: string;
}

/** Joins an image to the map shown: gives its identifier, or the refusal. */
export const attachImage = (editor: MapEditor, { blob, name }: ReadyImage, kind: MapImage['kind']): Promise<WriteOutcome> =>
  writeOrRefusal(editor, (map) => api.post('/api/maps/{id}/attachments', { path: { id: map.id }, query: { kind }, body: blob, headers: { fileName: name } }));

/** Puts an image in the place of another, of the same kind: gives the identifier of the new one, or the refusal, the old one then still there. */
export const replaceImage = (editor: MapEditor, imageId: string, { blob, name }: ReadyImage): Promise<WriteOutcome> => writeOrRefusal(editor, (map) => {
  const image = imagesOf(map).find((candidate) => candidate.id === imageId);
  return image === undefined ? null
    : api.put('/api/attachments/{id}/content', { path: { id: imageId }, query: { kind: image.kind }, body: blob, headers: { fileName: name }, version: image.version });
});

/** Removes an image from the map: gives nothing, or the refusal. */
export const removeImage = (editor: MapEditor, imageId: string): Promise<WriteOutcome> => writeOrRefusal(editor, (map) => {
  const image = imagesOf(map).find((candidate) => candidate.id === imageId);
  return image === undefined ? null : api.delete('/api/attachments/{id}', { path: { id: imageId }, version: image.version });
});

/** The bytes of an image, as they were joined; a refusal is thrown. */
export const attachmentContent = (imageId: string, signal: AbortSignal): Promise<Blob> => api.get('/api/attachments/{id}/content', { path: { id: imageId }, signal });
