// ManualTranslationsDialog.tsx
// The manual translations of one name from the interface (B-5-28, spec 10: the 1.x had them only through Excel): the text entered, one field per language of the project and « Add a language » for the others (ADR 083), only the languages changed sent; a translation to review confirmed with its text unchanged, a refusal said over what is typed (3.6, lot 13).

import { Fragment, useId, useState, type SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ownName } from '../../shared/i18n/languageNames.ts';
import { useUnsavedForm } from '../../shared/state/useUnsavedForm.ts';
import { Button } from '../../shared/ui/Button.tsx';
import { Dialog } from '../../shared/ui/Dialog.tsx';
import { Field } from '../../shared/ui/Field.tsx';

/** A name to translate: its text, its language of origin, its translations and the length of the field (A-2.14-22). */
export interface TranslatedName {
  readonly name: string;
  readonly sourceLanguage: string;
  readonly translations: Readonly<Record<string, string>>;
  readonly max: number;
  /** What the title names, for a text too long to name itself (« Finalité »); the text itself without it. */
  readonly label?: string | undefined;
  /** The text takes several lines. */
  readonly multiline?: boolean | undefined;
  /** The languages whose translation is to review, its original changed since: each is confirmed as it is. */
  readonly stale?: readonly string[] | undefined;
}

/**
 * The languages whose field changed, trimmed: a text writes a manual translation, an empty text deletes the translation
 * (A-2.14-04); a field left as it was is not sent, so that an automatic translation stays automatic.
 */
export function changedTranslations(before: Readonly<Record<string, string>>, fields: Readonly<Record<string, string>>): Record<string, string> {
  return Object.fromEntries(Object.entries(fields)
    .map(([language, text]) => [language, text.trim()] as const)
    .filter(([language, text]) => text !== (before[language] ?? '').trim()));
}

export interface ManualTranslationsDialogProps {
  readonly named: TranslatedName;
  readonly languages: readonly string[];
  /**
   * The languages given a field at once (ADR 083: the language shown and those the project is translated into), besides
   * those the name is already translated into; the others come by « Add a language ». None: every language.
   */
  readonly preferred?: readonly string[] | undefined;
  /** Why the last send was refused, said in the dialog that stays open; none where the refusal is notified. */
  readonly refusal?: string | null | undefined;
  /** Sends the changes; true when they are saved, the dialog then closes. */
  readonly onSave: (changes: Record<string, string>) => Promise<boolean>;
  readonly onClose: () => void;
}

export function ManualTranslationsDialog({ named, languages, preferred, refusal = null, onSave, onClose }: ManualTranslationsDialogProps) {
  const { t } = useTranslation();
  const formId = useId();
  const targets = languages.filter((language) => language !== named.sourceLanguage);
  const [added, setAdded] = useState<readonly string[]>([]);
  const given = preferred === undefined
    ? targets
    : targets.filter((language) => preferred.includes(language) || named.translations[language] !== undefined || added.includes(language));
  const addable = targets.filter((language) => !given.includes(language));
  // What is typed alone: a language left as it was follows its text when the original is read again under the dialog.
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const changes = changedTranslations(named.translations, typed);
  const changed = Object.keys(changes).length > 0;
  // A translation typed and not saved is a form not validated, for « Quit » (R12).
  useUnsavedForm(changed);
  // The button that submits is disabled without a change and while saving: the browser then submits nothing, Enter included.
  const send = async (translations: Record<string, string>) => {
    setSaving(true);
    if (await onSave(translations)) onClose();
    else setSaving(false);
  };
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    void send(changes);
  };
  const footer = (
    <>
      <Button testId="manual-translations-cancel" variant="secondary" onClick={onClose}>{t('app.cancel')}</Button>
      <Button testId="manual-translations-save" variant="primary" type="submit" form={formId} disabled={!changed || saving}>{t('translations.manual.save')}</Button>
    </>
  );
  return (
    <Dialog title={t('translations.manual.title', { name: named.label ?? named.name })} testId="manual-translations" onClose={onClose} footer={footer}>
      <form id={formId} className="manual-translations" onSubmit={submit}>
        {refusal !== null && <p className="field-error" role="alert" data-testid="manual-translations-refusal">{refusal}</p>}
        <p className="muted">{t('translations.manual.help')}</p>
        <div className="field">
          <span className="field-label">{t('translations.manual.original', { language: ownName(named.sourceLanguage) })}</span>
          <p className="manual-original" lang={named.sourceLanguage} dir="auto" data-testid="manual-translations-original">{named.name}</p>
        </div>
        {/* The field of a language just added takes the focus, the list it was chosen in gone with its last language (neutral audit ERGO-01). */}
        {given.map((language) => {
          const text = typed[language] ?? named.translations[language] ?? '';
          const stale = named.stale?.includes(language) === true;
          const field = {
            lang: language, value: text, maxLength: named.max, disabled: saving, autoFocus: language === added.at(-1),
            onChange: (event: { target: { value: string } }) => { setTyped((before) => ({ ...before, [language]: event.target.value })); },
          };
          return (
            <Fragment key={language}>
              <Field label={t('translations.manual.field', { language: ownName(language) })} testId={`manual-translations-${language}`} hint={stale ? t('translations.manual.stale') : undefined}>
                {(control) => (named.multiline === true ? <textarea {...control} {...field} rows={3} dir="auto" /> : <input {...control} {...field} />)}
              </Field>
              {/* Confirmed, the text shown leaves whether it changed or not, with what was typed in the other languages. */}
              {stale && (
                <button type="button" className="link-button" disabled={saving || text.trim() === ''} data-testid={`manual-translations-confirm-${language}`}
                  onClick={() => void send({ ...changes, [language]: text.trim() })}>
                  {t('translations.manual.confirm')}
                </button>
              )}
            </Fragment>
          );
        })}
        {addable.length > 0 && (
          <label className="manual-add">
            <span className="field-label">{t('translations.manual.add')}</span>
            <select className="field-control" value="" disabled={saving} data-testid="manual-translations-add"
              onChange={(event) => { if (event.target.value !== '') setAdded([...added, event.target.value]); }}>
              <option value="">{t('translations.manual.add_choose')}</option>
              {addable.map((language) => <option key={language} value={language}>{ownName(language)}</option>)}
            </select>
          </label>
        )}
      </form>
    </Dialog>
  );
}
