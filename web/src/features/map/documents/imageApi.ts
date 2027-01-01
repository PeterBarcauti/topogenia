// imageApi.ts
// The routes of the images of the steps (3.7, lot A): an image joined with its step and its document, its link changed, the same image shown under one step more, its thumbnail read and written; the fields these routes add to the view of an image. Typed here, beside the generated contract, which names them once it is generated again.

import type { Schema } from '../../../api/client.ts';
import { send } from '../../../api/request.ts';

type StructureReply = Schema<'StructureReply'>;

/** What an image shows: a diagram, a photo, or, joined from the strip, a document of a step. */
export type ImageKind = Schema<'AttachmentView'>['kind'] | 'document';

/**
 * An image of the map as the host gives it since the 3.7: the step it is shown under (null for an image of the map, and
 * while the step cited lies in the trash), the document of the sheet it is the picture of, and whether its content has a
 * thumbnail. A host that says none of them gives an image of the map without thumbnail.
 */
export type LinkedImage = Omit<Schema<'AttachmentView'>, 'kind'> & {
  readonly kind: ImageKind;
  readonly step_id?: string | null;
  readonly document_id?: string | null;
  readonly has_thumbnail?: boolean;
};

/** The step and the document an image is linked to; both null unlink it. */
export interface ImageLink {
  readonly stepId: string | null;
  readonly documentId?: string | null;
}

/** What an image is joined with: its kind, its name, and its link when it is joined under a step. */
export interface JoinedAs extends Partial<ImageLink> {
  readonly kind: ImageKind;
  readonly name: string;
}

/**
 * The link as the host takes it: a document goes with its step only. The view may give an image a document and no step
 * (the document of the remainder of a dissolution, its step in the trash): that pair is never sent back, the host refuses
 * it; without a step both are null, which unlinks.
 */
const sent = ({ stepId, documentId = null }: ImageLink) => ({ step_id: stepId, document_id: stepId === null ? null : documentId });

/** An image of the map alone: it names neither a step nor a document. An image without step that names a document is the one of a remainder, not a free one. */
export const isFreeImage = (image: LinkedImage): boolean => image.step_id == null && image.document_id == null;

/**
 * The client of these routes, in the form of the client of the contract: a refusal is thrown as an `ApiError`. The three
 * writes of a link answer the whole map; the write of a thumbnail answers no map (`map` null), only the images that show
 * the content (`ids`).
 */
export const imageApi = {
  /** Joins an image to a map, under a step and for a document when they are given (`POST /api/maps/{id}/attachments`). */
  join: (mapId: string, content: Blob, { kind, name, stepId = null, documentId = null }: JoinedAs): Promise<StructureReply> =>
    send('post', '/api/maps/{id}/attachments', { path: { id: mapId }, query: { kind, ...sent({ stepId, documentId }) }, body: content, headers: { fileName: name } }) as Promise<StructureReply>,
  /** Puts an image in the place of another, of the same kind, its link kept by the host; the version of the image is required (`PUT /api/attachments/{id}/content`). */
  replace: (imageId: string, version: number, content: Blob, { kind, name }: Pick<JoinedAs, 'kind' | 'name'>): Promise<StructureReply> =>
    send('put', '/api/attachments/{id}/content', { path: { id: imageId }, query: { kind }, body: content, headers: { fileName: name }, version }) as Promise<StructureReply>,
  /** Links an image to a step, moves it to another one, or unlinks it; the version of the image is required (`PUT /api/attachments/{id}/link`). */
  link: (imageId: string, version: number, link: ImageLink): Promise<StructureReply> =>
    send('put', '/api/attachments/{id}/link', { path: { id: imageId }, body: sent(link), version }) as Promise<StructureReply>,
  /** Shows the same image under one step more: a new image on the same content, whose identifier the reply gives (`POST /api/attachments/{id}/also`). */
  also: (imageId: string, link: ImageLink & { readonly stepId: string }): Promise<StructureReply> =>
    send('post', '/api/attachments/{id}/also', { path: { id: imageId }, body: sent(link) }) as Promise<StructureReply>,
  /** The thumbnail of an image, a JPEG or a WebP; refused 404 when its content has none (`GET /api/attachments/{id}/thumbnail`). */
  thumbnail: (imageId: string, signal?: AbortSignal): Promise<Blob> =>
    send('get', '/api/attachments/{id}/thumbnail', { path: { id: imageId }, ...(signal === undefined ? {} : { signal }) }) as Promise<Blob>,
  /** Writes the thumbnail of the content of an image, in the place of the one before (`PUT /api/attachments/{id}/thumbnail`). */
  writeThumbnail: (imageId: string, thumbnail: Blob): Promise<StructureReply> =>
    send('put', '/api/attachments/{id}/thumbnail', { path: { id: imageId }, body: thumbnail }) as Promise<StructureReply>,
};
