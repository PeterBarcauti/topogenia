// ImprovementSheetDialog.tsx
// The summary sheet of an improvement (§ 2.9 of the lot 6): the state before, read from the milestones and the photos of the project, the origin chosen first; the paper, A3 first; the currency and the hourly rate, kept by the browser and read again at the opening, the rate offered with a currency only and said not used when empty, zero or negative; the sign-off block, unticked; the qualitative effect, 400 characters at most, greyed for none; the progress and Cancel while the task runs, the refusal or the failure said here, the dialog kept open; Escape and the closing button cancel the task.

import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Schema } from '../../../api/client.ts';
import { messageOf } from '../../../shared/i18n/errorMessage.ts';
import type { Translate } from '../../../shared/i18n/i18n.ts';
import { Button } from '../../../shared/ui/Button.tsx';
import { Dialog } from '../../../shared/ui/Dialog.tsx';
import { Field } from '../../../shared/ui/Field.tsx';
import type { Paper } from '../export/wallPrint.ts';
import { beforeChoices, beforeLabel, exportImprovementSheet, NO_BEFORE, type BeforeChoice, type BeforeState, type ImprovementSheetAsk } from '../state/actions/improvementSheet.ts';
import { useEditor } from '../state/EditorContext.tsx';

/** The papers offered, A3 first (the sheet of the method); the longest qualitative effect, in characters. */
const PAPERS: readonly Paper[] = ['a3', 'a4'];
const EFFECT_MAX = 400;

/** The rate typed as the sheet uses it: a number above zero, else none, the sheet staying in hours (decision 136 point 4). */
function usableRate(text: string): number | null {
  const value = Number(text.trim());
  return text.trim() !== '' && Number.isFinite(value) && value > 0 ? value : null;
}

/** The currencies of the browser (ISO 4217), each named in the language of the interface, in the order of their names. */
function currencyChoices(language: string): { readonly code: string; readonly name: string }[] {
  const names = new Intl.DisplayNames([language], { type: 'currency' });
  const order = new Intl.Collator(language);
  return Intl.supportedValuesOf('currency').map((code) => ({ code, name: names.of(code) ?? code })).sort((first, second) => order.compare(first.name, second.name));
}

/** The states before as read: the choices, or none at all when the list could not be read, with what was said. */
interface Read {
  readonly choices: readonly BeforeChoice[];
  readonly error: string | null;
}

/** The list of the states before: the milestones, then the photos, each group under its title and each state with its date; none last. */
function BeforeList({ read, value, disabled, onChange }: { read: Read; value: string; disabled: boolean; onChange: (value: string) => void }) {
  const { t, i18n } = useTranslation();
  const translate: Translate = (key, options) => t(key, options);
  const group = (name: BeforeChoice['group'], label: string) => {
    const inside = read.choices.filter((choice) => choice.group === name);
    if (inside.length === 0) return null;
    return <optgroup label={label}>{inside.map((choice) => <option key={choice.value} value={choice.value}>{beforeLabel(choice, i18n.language, translate)}</option>)}</optgroup>;
  };
  return (
    <Field label={t('improvement_sheet.before')} testId="improvement-sheet-before" hint={t('improvement_sheet.none_help')} {...(read.error === null ? {} : { error: read.error })}>
      {(control) => (
        <select {...control} value={value} disabled={disabled} onChange={(event) => { onChange(event.target.value); }}>
          {group('milestones', t('improvement_sheet.milestones'))}
          {group('photos', t('snapshots.title'))}
          <option value={NO_BEFORE}>{t('improvement_sheet.none')}</option>
        </select>
      )}
    </Field>
  );
}

/** The currency, none first, and the hourly rate beside it: offered with a currency only, said not used when it is not above zero. */
function MoneyFields({ currency, rate, disabled, onCurrency, onRate }: { currency: string; rate: string; disabled: boolean; onCurrency: (code: string) => void; onRate: (text: string) => void }) {
  const { t, i18n } = useTranslation();
  const currencies = useMemo(() => currencyChoices(i18n.language), [i18n.language]);
  const unused = currency !== '' && usableRate(rate) === null;
  return (
    <div className="improvement-sheet-money">
      <Field label={t('improvement_sheet.currency')} testId="improvement-sheet-currency">
        {(control) => (
          <select {...control} value={currency} disabled={disabled} onChange={(event) => { onCurrency(event.target.value); }}>
            <option value="">{t('improvement_sheet.no_currency')}</option>
            {currencies.map(({ code, name }) => <option key={code} value={code}>{name}</option>)}
          </select>
        )}
      </Field>
      <Field label={t('improvement_sheet.rate')} testId="improvement-sheet-rate" hint={t('improvement_sheet.rate_help')} {...(unused ? { error: t('improvement_sheet.rate_unused') } : {})}>
        {(control) => (
          <input {...control} type="number" inputMode="decimal" min={0} step="any" lang={i18n.language} value={rate} disabled={disabled || currency === ''}
            onChange={(event) => { onRate(event.target.value); }} />
        )}
      </Field>
    </div>
  );
}

/** The state before chosen at the opening: the first offered, the origin when there is one, else none. */
const firstOf = (read: Read): string => read.choices[0]?.value ?? NO_BEFORE;

/** The states before of the project, read once at the opening, and the one chosen. */
function useBeforeStates(projectId: string) {
  const [read, setRead] = useState<Read | null>(null);
  const [before, setBefore] = useState(NO_BEFORE);
  useEffect(() => {
    const reading = new AbortController();
    const done = (found: Read) => {
      if (reading.signal.aborted) return;
      setRead(found);
      setBefore(firstOf(found));
    };
    beforeChoices(projectId, reading.signal).then((choices) => { done({ choices, error: null }); }, (error: unknown) => { done({ choices: [], error: messageOf(error) }); });
    return () => { reading.abort(); };
  }, [projectId]);
  const chosen: BeforeState = read?.choices.find((choice) => choice.value === before)?.before ?? { kind: 'none' };
  return { read, before, setBefore, chosen };
}

/** The task of the export: its progress, its refusal or its failure said in the dialog, which stays open, cancelled when the dialog closes; the dialog closes when the file is made. */
function useSheetTask(onClose: () => void) {
  const editor = useEditor();
  const [status, setStatus] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [task, setTask] = useState<AbortController | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => () => { task?.abort(); }, [task]); // the task gives its own way to cancel it, kept in the state
  const start = (ask: ImprovementSheetAsk) => {
    const controller = new AbortController();
    setTask(controller);
    setRefusal(null);
    setStatus('');
    const progress = (text: string) => {
      if (alive.current) setStatus(text);
    };
    void exportImprovementSheet(editor, ask, { signal: controller.signal, progress }).then((outcome) => {
      if (!alive.current) return;
      if (outcome.kind === 'refused' || outcome.kind === 'failed') {
        setStatus(null);
        setRefusal(outcome.message);
      } else onClose();
    }, onClose);
  };
  const cancel = () => {
    task?.abort();
    onClose();
  };
  return { status, refusal, setRefusal, start, cancel };
}

export function ImprovementSheetDialog({ map, onClose }: { map: Schema<'MapView'>; onClose: () => void }) {
  const { t } = useTranslation();
  const editor = useEditor();
  const { read, before, setBefore, chosen } = useBeforeStates(map.project_id);
  const { status, refusal, setRefusal, start, cancel } = useSheetTask(onClose);
  const [paper, setPaper] = useState<Paper>('a3');
  const [currency, setCurrency] = useState(() => editor.preferences.getState().improvementCurrency ?? '');
  const [rate, setRate] = useState(() => editor.preferences.getState().improvementRate ?? '');
  const [signoff, setSignoff] = useState(false);
  const [effect, setEffect] = useState('');
  const body = useRef<HTMLParagraphElement>(null);
  const running = status !== null;

  // The button that started the task goes: the focus goes to Cancel, so that Escape and Tab stay in the dialog.
  useEffect(() => {
    if (running) body.current?.closest('[role="dialog"]')?.querySelector<HTMLElement>('[data-testid="improvement-sheet-cancel"]')?.focus();
  }, [running]);

  const submit = () => {
    const usable = currency === '' ? null : usableRate(rate);
    // Kept by the browser only, as typed when the sheet uses it (never sent): read again at the next opening.
    editor.preferences.getState().setImprovement(usable === null ? null : rate.trim(), currency === '' ? null : currency);
    start({ before: chosen, paper, signoff, rate: usable, currency: currency === '' ? null : currency, qualitative: chosen.kind === 'none' ? '' : effect.trim() });
  };

  const footer = (
    <>
      <Button testId="improvement-sheet-cancel" variant="secondary" onClick={cancel}>{t('app.cancel')}</Button>
      {!running && <Button testId="improvement-sheet-confirm" variant="primary" disabled={read === null} onClick={submit}>{t('project_pdf.button')}</Button>}
    </>
  );
  return (
    <Dialog title={t('improvement_sheet.title')} testId="improvement-sheet" onClose={cancel} footer={footer}>
      <p ref={body} className="muted">{t('improvement_sheet.help')}</p>
      {read === null
        ? <p className="muted" role="status">{t('improvement_sheet.reading')}</p>
        : <BeforeList read={read} value={before} disabled={running} onChange={(value) => { setRefusal(null); setBefore(value); }} />}
      <fieldset className="wall-paper" data-testid="improvement-sheet-paper">
        <legend className="field-label">{t('export.wall_paper')}</legend>
        {PAPERS.map((code) => (
          <label key={code} className="check">
            <input type="radio" name="improvement-sheet-paper" value={code} checked={paper === code} disabled={running} data-testid={`improvement-sheet-paper-${code}`} onChange={() => { setPaper(code); }} />
            <span>{t(`export.wall_paper_${code}`)}</span>
          </label>
        ))}
      </fieldset>
      <MoneyFields currency={currency} rate={rate} disabled={running} onCurrency={setCurrency} onRate={setRate} />
      <label className="check">
        <input type="checkbox" checked={signoff} disabled={running} data-testid="improvement-sheet-signoff" onChange={(event) => { setSignoff(event.target.checked); }} />
        <span>{t('improvement_sheet.with_signoff')}</span>
      </label>
      <Field label={t('improvement_sheet.effect_text')} testId="improvement-sheet-effect">
        {(control) => <textarea {...control} rows={4} maxLength={EFFECT_MAX} value={effect} disabled={running || chosen.kind === 'none'} onChange={(event) => { setEffect(event.target.value); }} />}
      </Field>
      {refusal !== null && <p className="field-error" role="alert" data-testid="improvement-sheet-refusal">{refusal}</p>}
      {status !== null && (
        <div data-testid="improvement-sheet-progress">
          <progress aria-label={t('project_pdf.progress')} />
          <p className="muted" role="status">{status}</p>
        </div>
      )}
    </Dialog>
  );
}
