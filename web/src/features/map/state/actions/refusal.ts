// refusal.ts
// A write of the map whose refusal goes back to the form that asked, in the words of the host, instead of a notification: the form stays open over what was typed (3.6, lot 13, task 13.26).

import { isApiError } from '../../../../api/errors.ts';
import { messageOf } from '../../../../shared/i18n/errorMessage.ts';
import type { MapEditor, Write } from '../editor.ts';

/** What a write gave: the object the reply names, or the words of its refusal. */
export type WriteOutcome = { readonly id: string | null; readonly refusal?: undefined } | { readonly refusal: string; /** The code of the host, when the refusal is its own. */ readonly code?: string };

/** The refusals that say the map shown is no longer the one of the host: gone, changed, or its right taken away. */
const OUT_OF_DATE = [403, 404, 409];

/**
 * Sends a write in its turn (`editor.write`) and gives its refusal back; the map is read again when the refusal says it is
 * out of date, so that the next send carries the version of the moment. Nothing to send is no refusal.
 */
export async function writeOrRefusal(editor: MapEditor, send: Write): Promise<WriteOutcome> {
  const kept: { refusal: string | null; code?: string } = { refusal: null };
  const reply = await editor.write(async (map) => {
    try {
      return await (send(map) ?? null);
    } catch (failure) {
      kept.refusal = messageOf(failure);
      if (isApiError(failure)) kept.code = failure.code;
      if (isApiError(failure) && OUT_OF_DATE.includes(failure.status)) await editor.store.getState().load(map.id);
      return null;
    }
  });
  return kept.refusal === null ? { id: reply?.id ?? null } : { refusal: kept.refusal, ...(kept.code === undefined ? {} : { code: kept.code }) };
}
