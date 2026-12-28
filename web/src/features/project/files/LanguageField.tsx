// LanguageField.tsx
// The list of the language of the content of a file opened (plan III.C, C2), under the label of the language of a process: the languages configured, each in itself; the preselection said (recognised from the headers, or to check); a language declared by the file shown without letting it change; the detail in its tooltip.

import { useTranslation } from 'react-i18next';
import { ownName } from '../../../shared/i18n/languageNames.ts';
import { Field } from '../../../shared/ui/Field.tsx';
import type { LanguageView } from './useOpenSource.ts';

/** The list of the language of the content; nothing for a text that holds no document and no file kept. */
export function LanguageField({ view, offered, testId, disabled = false, onChoose }: { view: LanguageView | null; offered: readonly string[]; testId: string; disabled?: boolean; onChoose: (language: string) => void }) {
  const { t } = useTranslation();
  if (view === null) return null;
  // A language declared by the file, or one the configuration no longer has, is shown all the same.
  const languages = offered.includes(view.value) ? offered : [view.value, ...offered];
  return (
    <Field label={t('project.language')} testId={testId} {...(view.mention === null ? {} : { hint: t(view.mention) })}>
      {(control) => (
        <select {...control} value={view.value} disabled={disabled || view.locked} title={t('files.language.help')} onChange={(event) => { onChoose(event.target.value); }}>
          {languages.map((code) => <option key={code} value={code} lang={code}>{ownName(code)}</option>)}
        </select>
      )}
    </Field>
  );
}
