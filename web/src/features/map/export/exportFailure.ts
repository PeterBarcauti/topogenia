// exportFailure.ts
// What a failed export says (lot 13, 13.28): the message of the host when it refused a reading, else that of a failed export (a font that cannot be read, a drawing that fails), in the language of the interface.

import { isApiError } from '../../../api/errors.ts';
import { messageOf } from '../../../shared/i18n/errorMessage.ts';
import { i18next } from '../../../shared/i18n/i18n.ts';

/** The message of a failure, as the dialog of the export shows it. */
export const exportFailure = (failure: unknown): string => (isApiError(failure) ? messageOf(failure) : i18next.t('export.failed'));
