// photoDetailContract.ts
// The two routes that fill the detail of a step from a photo (3.7, lot B), called by the types of the contract of the interface: the preview (`POST /api/steps/{id}/photo-detail/preview`), the writing (`POST /api/steps/{id}/photo-detail`), and the reading of a preview the host gave, checked part by part before the dialog trusts it.

import { api, type Schema } from '../../../api/client.ts';
import { ApiError, INVALID_REPLY } from '../../../api/errors.ts';

/** The preview: every field of the preview of an insertion, `lanes` still a count, then the step aimed, the lanes read one by one with the lane of the map each will be the copy of, and what the former detail holds. */
export type PhotoDetailPreview = Schema<'PhotoDetailPreview'>;

/** A lane read on the root map of the file: its name read, the lane of the map of the step it will be the copy of (both null for a lane made as read), the mark it will bear. */
export type PhotoLaneMatch = Schema<'PmapLaneMatch'>;

/** The body of the writing: the file as a text; the photos to keep in base64, in the order of the reading, without any name, left out when nothing is kept. */
export type PhotoDetailBody = Schema<'PhotoDetailBody'>;

/** The reply of the writing: the step, the new detailed map first of `ids`, the map of the step. */
export type PhotoDetailReply = Schema<'InsertionReply'>;

const record = (value: unknown): Record<string, unknown> | null => (typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : null);
const texts = (value: Record<string, unknown> | null, names: readonly string[]): boolean => value !== null && names.every((name) => typeof value[name] === 'string');
const counts = (value: Record<string, unknown> | null, names: readonly string[]): boolean => value !== null && names.every((name) => Number.isInteger(value[name]) && (value[name] as number) >= 0);
const textOrNull = (value: unknown): boolean => value === null || typeof value === 'string';

function isMatch(value: unknown): boolean {
  const match = record(value);
  return match !== null && typeof match.name === 'string' && textOrNull(match.lane_id) && textOrNull(match.matched_name) && typeof match.needs_review === 'boolean';
}

/**
 * The preview read from the reply of the host. A reply that does not name the step, the lanes one by one and what is
 * replaced is no preview: it is refused as an invalid reply, so that a detail is never said empty for want of a field.
 */
export function previewOf(reply: unknown): PhotoDetailPreview {
  const read = record(reply);
  const whole = read !== null && texts(record(read.step), ['id', 'code', 'label']) && counts(record(read.replaced), ['maps', 'steps', 'notes', 'images'])
    && Array.isArray(read.lane_matches) && read.lane_matches.every(isMatch) && counts(read, ['maps', 'lanes', 'steps', 'flows', 'sheets', 'structure_version'])
    && Array.isArray(read.uncertainties);
  if (!whole) throw new ApiError(0, INVALID_REPLY, '');
  return reply as PhotoDetailPreview;
}

/** Asks the host what the answer would write under the step, nothing being written. */
export const askPreview = async (stepId: string, content: string, signal: AbortSignal): Promise<PhotoDetailPreview> =>
  previewOf(await api.post('/api/steps/{id}/photo-detail/preview', { path: { id: stepId }, body: { content }, signal }));

/** Fills the detail of the step, under the version of the structure the preview read. */
export const writeDetail = (stepId: string, body: PhotoDetailBody, version: number): Promise<PhotoDetailReply> =>
  api.post('/api/steps/{id}/photo-detail', { path: { id: stepId }, body, version });
