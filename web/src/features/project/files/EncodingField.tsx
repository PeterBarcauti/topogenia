// EncodingField.tsx
// The list « Codage » of a file of text received (plan III.C, C1; ADR 149, point 4), as the import of Excel offers the origin of a file: shown while the file kept is not read as UTF-8, a refusal included; the automatic choice first and preselected, then UTF-8, UTF-16 in its two orders and the distinct encodings the languages write, under their technical names, never translated.

import { useTranslation } from 'react-i18next';
import extract from 'virtual:language-data';
import { languageEncoding, UTF16, UTF8 } from '../../../shared/text/decodeText.ts';
import { Field } from '../../../shared/ui/Field.tsx';
import { encodingOffered, type KeptSource } from './useOpenSource.ts';

/** The value of the automatic choice in the list. */
const AUTOMATIC = '';

/** The encodings offered, each once: UTF-8, UTF-16 in its two orders, then those the languages write (`locale.encoding`), in their order. */
const ENCODINGS = [...new Set([UTF8, ...UTF16.map(({ encoding }) => encoding), ...Object.keys(extract).flatMap((language) => languageEncoding(language) ?? [])])];

/** The list « Codage » of the file kept by a dialog; nothing for a file read as UTF-8 or a file whose text is not decoded. */
export function EncodingField({ kept, testId, disabled = false, onChoose }: { kept: KeptSource | null; testId: string; disabled?: boolean; onChoose: (encoding: string | undefined) => void }) {
  const { t } = useTranslation();
  if (!encodingOffered(kept)) return null;
  return (
    <Field label={t('files.encoding.label')} testId={testId} hint={t('files.encoding.help')}>
      {(control) => (
        <select {...control} value={kept.encoding ?? AUTOMATIC} disabled={disabled} onChange={(event) => { onChoose(event.target.value === AUTOMATIC ? undefined : event.target.value); }}>
          <option value={AUTOMATIC}>{t('files.encoding.auto', { encoding: kept.auto })}</option>
          {ENCODINGS.map((encoding) => <option key={encoding} value={encoding}>{encoding}</option>)}
        </select>
      )}
    </Field>
  );
}
