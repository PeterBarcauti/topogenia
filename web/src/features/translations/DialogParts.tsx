// DialogParts.tsx
// The parts of the dialog of the translations: the choices of the part of the project and of the scope, the glossary of the project, the status line (annex B 5; lot 13, cadrage 6.2).

import { useTranslation } from 'react-i18next';
import { Button } from '../../shared/ui/Button.tsx';
import { Field } from '../../shared/ui/Field.tsx';
import type { ScopeCode } from './model/workbookReader.ts';
import { CONTENTS, type ContentCode } from './model/workbookRows.ts';
import type { Glossary, Status } from './useGlossary.ts';
import { factSeparator } from '../../shared/i18n/assembly.ts';

const SCOPES: readonly ScopeCode[] = ['missing', 'auto', 'all'];

interface ChoiceProps<Code extends string> {
  /** What is chosen, in the names of the group and of its buttons. */
  readonly kind: 'scope' | 'content';
  readonly legend: string;
  readonly options: readonly { readonly code: Code; readonly name: string; readonly help: string }[];
  readonly chosen: Code;
  readonly disabled: boolean;
  readonly onChange: (code: Code) => void;
}

/** One choice a line, its name in bold then its help. */
function Choice<Code extends string>({ kind, legend, options, chosen, disabled, onChange }: ChoiceProps<Code>) {
  const { t } = useTranslation();
  return (
    <fieldset className="scope-choice" disabled={disabled} data-testid={`translations-${kind}`}>
      <legend className="muted">{legend}</legend>
      {options.map(({ code, name, help }) => (
        <label key={code} className="check">
          <input type="radio" name={`translation-${kind}`} value={code} checked={chosen === code} data-testid={`translations-${kind}-${code}`} onChange={() => { onChange(code); }} />
          <span>
            <strong>{name}</strong>{factSeparator(t)}<span className="muted">{help}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

/** The texts to give: without translation, without manual translation, everything (B-5-03 to B-5-05). */
export function ScopeChoice({ scope, disabled, onChange }: { scope: ScopeCode; disabled: boolean; onChange: (scope: ScopeCode) => void }) {
  const { t } = useTranslation();
  const options = SCOPES.map((code) => ({ code, name: t(`translations.scope_${code}`), help: t(`translations.scope_${code}_help`) }));
  return <Choice kind="scope" legend={t('translations.scope')} options={options} chosen={scope} disabled={disabled} onChange={onChange} />;
}

/** The part of the project to give: the map alone, the sheets, the notes, everything (lot 13, cadrage 6.2). */
export function ContentChoice({ content, disabled, onChange }: { content: ContentCode; disabled: boolean; onChange: (content: ContentCode) => void }) {
  const { t } = useTranslation();
  const options = CONTENTS.map((code) => ({ code, name: t(`translations.content_${code}`), help: t(`translations.content_${code}_help`) }));
  return <Choice kind="content" legend={t('translations.content')} options={options} chosen={content} disabled={disabled} onChange={onChange} />;
}

/** The glossary of the project, written into the instruction sheet of the workbook (B-5-11, B-8.1-45). */
export function GlossaryField({ glossary, busy }: { glossary: Glossary; busy: boolean }) {
  const { t } = useTranslation();
  return (
    <div className="glossary">
      <Field label={t('translations.glossary')} testId="translations-glossary" hint={t('translations.glossary_help', { sheet: t('translations.sheet_instruction') })}>
        {(control) => (
          <textarea {...control} className="field-control glossary-text" rows={4} maxLength={4000} value={glossary.text} disabled={!glossary.ready || busy}
            onChange={(event) => { glossary.setText(event.target.value); }} />
        )}
      </Field>
      <Button testId="translations-glossary-save" variant="secondary" disabled={!glossary.ready || busy || !glossary.changed}
        onClick={() => void glossary.save()}>{t('translations.glossary_save')}</Button>
    </div>
  );
}

const STATUS_CLASSES: Readonly<Record<Status['kind'], string>> = { info: 'muted', success: 'message-success', error: 'message-error' };

export function StatusLine({ status }: { status: Status }) {
  return <p role={status.kind === 'error' ? 'alert' : 'status'} className={STATUS_CLASSES[status.kind]} data-testid="translations-status">{status.text}</p>;
}
