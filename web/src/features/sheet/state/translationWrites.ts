// translationWrites.ts
// The translation of a text of the sheet written by the one route of the host for every text (3.6, lot 13, task 13.25): in the queue of the documents, with the version of what bears the text as the sheet last received gives it, the sheet read again after it.

import { api } from '../../../api/client.ts';
import { isApiError } from '../../../api/errors.ts';
import { messageOf } from '../../../shared/i18n/errorMessage.ts';
import { targetIn, type TargetReading, type TextTarget } from '../model/translated.ts';
import type { SheetValue } from '../SheetContext.tsx';

/**
 * Writes the translations given by language: a text writes or confirms one, an empty text deletes it, the host reading it
 * as none. What is typed in the form leaves first, for it moves the version of the sheet. Changed by someone else
 * meanwhile, the sheet is read again, so that the next send carries its version. Refused, the message goes to `refused`
 * (a notification without one) and the answer is false. Written and not read again, the reading alone is said to have failed.
 */
export function writeTranslation(sheet: SheetValue, projectId: string, target: TextTarget, held: TargetReading, translations: Record<string, string>,
  refused?: (message: string) => void): Promise<boolean> {
  const read = () => api.get('/api/steps/{id}/sheet', { path: { id: sheet.props.step.id } });
  return sheet.runDocument(async () => {
    await sheet.save.flush();
    const version = (targetIn(sheet.received(), target) ?? held).version;
    try {
      await api.put('/api/projects/{id}/translations/{type}/{objectId}', {
        path: { id: projectId, type: target.type, objectId: target.id }, body: { field: target.field, translations }, version,
      });
    } catch (failure) {
      if (isApiError(failure) && failure.status === 409) await read().then(sheet.apply, () => undefined);
      throw failure;
    }
    try {
      return await read();
    } catch (failure) {
      sheet.props.notify(messageOf(failure), 'error');
      return sheet.received();
    }
  }, refused);
}
