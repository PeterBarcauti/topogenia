// attachments.ts
// The images joined to a map, sent and read (3.6, lot 13, cadrage 2.10): joined with their kind and their name, under a step when one is given (3.7, lot A), linked to another step or to none, shown under one step more, replaced, removed, their bytes read by the client so that a refusal names the image; the thumbnail of an image written follows it, and never holds its write back.

import { api, type Schema } from '../../../../api/client.ts';
import { imageApi, type ImageKind, type ImageLink, type LinkedImage } from '../../documents/imageApi.ts';
import { thumbnails } from '../../documents/thumbnails.ts';
import type { MapEditor } from '../editor.ts';
import { writeOrRefusal, type WriteOutcome } from './refusal.ts';

export type MapImage = LinkedImage;

export const imagesOf = (map: Schema<'MapView'>): readonly MapImage[] => map.attachments ?? [];

/** An image ready to leave: its bytes and the name that follows its format (`prepareImage`). */
export interface ReadyImage {
  readonly blob: Blob;
  readonly name: string;
}

type StructureReply = Schema<'StructureReply'>;

/**
 * The thumbnail of an image just written is made from the bytes sent, and sent after it: a failure leaves the image as it
 * is, caught up at its next display. It is asked for as soon as the host answers, before the page shows the map of that
 * answer: the strip, which catches up every image shown without thumbnail, then finds this one already taken care of, and
 * asks the host neither for a thumbnail that is not there yet nor for the bytes the page still holds.
 */
async function thumbnailAfter(written: Promise<StructureReply>, blob: Blob): Promise<StructureReply> {
  const reply = await written;
  if (reply.id != null) void thumbnails.send(reply.id, blob);
  return reply;
}

/**
 * Joins an image to the map shown, under a step and for a document of its sheet when a link is given (the strip of the
 * documents, the sheet): gives its identifier, or the refusal.
 */
export const attachImage = (editor: MapEditor, { blob, name }: ReadyImage, kind: ImageKind, link: Partial<ImageLink> = {}): Promise<WriteOutcome> =>
  writeOrRefusal(editor, (map) => thumbnailAfter(imageApi.join(map.id, blob, { kind, name, ...link }), blob));

/** Puts an image in the place of another, of the same kind, its link kept by the host: gives the identifier of the new one, or the refusal, the old one then still there. */
export const replaceImage = (editor: MapEditor, imageId: string, { blob, name }: ReadyImage): Promise<WriteOutcome> => writeOrRefusal(editor, (map) => {
  const image = imagesOf(map).find((candidate) => candidate.id === imageId);
  return image === undefined ? null : thumbnailAfter(imageApi.replace(imageId, image.version, blob, { kind: image.kind, name }), blob);
});

/**
 * Links an image to a step and to a document of its sheet, moves it, or unlinks it (both null), with the version of the
 * moment; the link may be told from the image as the map then gives it. Gives the image, or the refusal.
 */
export async function linkImage(editor: MapEditor, imageId: string, link: ImageLink | ((image: MapImage) => ImageLink)): Promise<WriteOutcome> {
  const before = editor.store.getState().map;
  const outcome = await writeOrRefusal(editor, (map) => {
    const image = imagesOf(map).find((candidate) => candidate.id === imageId);
    return image === undefined ? null : imageApi.link(imageId, image.version, typeof link === 'function' ? link(image) : link);
  });
  // A refusal that gives no map back (a step or a document the host no longer has) leaves the page on what was refused: read again.
  if (outcome.refusal !== undefined && editor.store.getState().map === before) await editor.reload();
  return outcome;
}

/** Shows an image under one step more, its bytes not sent again: gives the new image, or the refusal. */
export const alsoImage = (editor: MapEditor, imageId: string, stepId: string): Promise<WriteOutcome> => writeOrRefusal(editor, () => imageApi.also(imageId, { stepId }));

/** Removes an image from the map: gives nothing, or the refusal. */
export const removeImage = (editor: MapEditor, imageId: string): Promise<WriteOutcome> => writeOrRefusal(editor, (map) => {
  const image = imagesOf(map).find((candidate) => candidate.id === imageId);
  return image === undefined ? null : api.delete('/api/attachments/{id}', { path: { id: imageId }, version: image.version });
});

/** The bytes of an image, as they were joined; a refusal is thrown. */
export const attachmentContent = (imageId: string, signal: AbortSignal): Promise<Blob> => api.get('/api/attachments/{id}/content', { path: { id: imageId }, signal });
