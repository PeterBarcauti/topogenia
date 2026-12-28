// SheetNotesSections.tsx
// The sections of a sheet proposed from the notes of its step, in its review card (3.6, lot 6 bis, ADR 143): one line per section proposed, its box, its value to correct once ticked and, when the sheet has it filled, its current value; the duration and its two bounds on one line with the message of the form when they are out of order, the procedure as a block; then the documents and the pain points noted, to enter in the sheet, the points to check, and the lines and the sections left out, their reason in a tooltip.

import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import type { Schema } from '../../../api/client.ts';
import { FREQUENCIES, LEAD_TIME_UNITS, type FrequencyCode, type LeadTimeUnit, type SheetDraft } from '../../sheet/model/draft.ts';
import { durationText, leadTimeText } from '../../sheet/model/durationText.ts';
import { outOfOrder, proposedSections, type NotesReview, type NotesSection } from './sheetNotesDraft.ts';
import { facts } from '../../../shared/i18n/assembly.ts';

type SheetNotes = Schema<'AssistantSheetNotesView'>;
type SheetContent = Schema<'SheetContent'>;
type SetValues = (part: Partial<SheetDraft>) => void;

/** The name of each line, as the sheet writes it. */
const SECTION_LABELS: Readonly<Record<NotesSection, string>> = {
  actor: 'sheet.actor', purpose: 'sheet.purpose', tools: 'sheet.tools', frequency: 'sheet.frequency', duration: 'assistant.notes.duration',
  lead_time: 'sheet.lead_time', procedure: 'sheet.procedure',
};

/** The name of a field of the reply left out, as the sheet writes it, in the order of the sheet; the lists noted by their sentence. */
const FIELD_LABELS: Readonly<Record<string, string>> = {
  actor: 'sheet.actor', purpose: 'sheet.purpose', tools: 'sheet.tools', frequency: 'sheet.frequency', duration_minutes: 'sheet.duration',
  duration_min_minutes: 'sheet.duration_min', duration_max_minutes: 'sheet.duration_max', lead_time: 'sheet.lead_time', procedure: 'sheet.procedure',
  documents: 'assistant.notes.documents', pain_points: 'assistant.notes.pain_points', uncertainties: 'assistant.notes.uncertainties',
};

/** The reason of a line or a section left out, read on its code alone: too long, without text, or a value the sheet refuses (a line past fifty among them). */
const reasonOf = (code: string): string => (code === 'TEXTE_TROP_LONG' ? 'assistant.notes.reason.too_long'
  : code === 'CHAMP_OBLIGATOIRE' ? 'assistant.notes.reason.empty' : 'assistant.notes.reason.invalid');

/** The rank of a field left out in the order of the sheet: the reply gives them in no order that means anything. */
const fieldRank = (field: string): number => {
  const rank = Object.keys(FIELD_LABELS).indexOf(field);
  return rank < 0 ? Number.MAX_SAFE_INTEGER : rank;
};

/** The value of a section in the sheet the host read, as the sheet shows it; null when the section is empty. */
function currentText(content: SheetContent, section: NotesSection, t: TFunction, language: string): string | null {
  switch (section) {
    case 'actor': case 'purpose': case 'tools': {
      const text = content[section] ?? '';
      return text.trim() === '' ? null : text;
    }
    case 'frequency':
      return content.frequency == null ? null : t(`map.frequencies.${content.frequency}`);
    case 'duration':
      return durationText(content, t, language);
    case 'lead_time':
      return leadTimeText(content, t, language);
    case 'procedure': {
      const lines = content.procedure.map((line) => line.text).filter((text) => text.trim() !== '');
      return lines.length === 0 ? null : facts(lines, t);
    }
  }
}

interface FieldProps {
  readonly value: string;
  readonly label: string;
  readonly testId: string;
  readonly disabled: boolean;
  readonly onValue: (value: string) => void;
}

function TextValue({ value, label, testId, disabled, onValue }: FieldProps) {
  return <input type="text" className="field-control" maxLength={4000} value={value} disabled={disabled} aria-label={label} data-testid={testId} onChange={(event) => { onValue(event.target.value); }} />;
}

/** A number of minutes or of a lead time, from 0 to 100 000, any step, as the form of the sheet takes it. */
function NumberValue({ value, label, testId, disabled, invalid = false, onValue }: FieldProps & { readonly invalid?: boolean }) {
  return (
    <input type="number" min={0} max={100000} step="any" className="field-control" value={value} disabled={disabled} aria-label={label} aria-invalid={invalid} data-testid={testId}
      onChange={(event) => { onValue(event.target.value); }} />
  );
}

/** The procedure proposed as a block, each line's text to correct, its tool and its nature beside it. */
function ProcedureValue({ values, set, disabled }: { values: SheetDraft; set: SetValues; disabled: boolean }) {
  const { t } = useTranslation();
  return (
    <ol className="notes-procedure">
      {values.procedure.map((line, index) => (
        <li key={index}>
          <TextValue value={line.text} label={t('sheet.operation.text', { n: index + 1 })} testId="assistant-notes-procedure-line" disabled={disabled}
            onValue={(text) => { set({ procedure: values.procedure.map((other, at) => (at === index ? { ...other, text } : other)) }); }} />
          {(line.tool !== '' || line.nature !== null) && (
            <span className="field-hint">{facts([line.tool, line.nature === null ? '' : t(`sheet.natures.${line.nature}`)].filter((part) => part !== ''), t)}</span>
          )}
        </li>
      ))}
    </ol>
  );
}

/** The value of a section to correct, as the form of the sheet writes it; the duration and its two bounds together. */
function SectionValue({ section, values, set, disabled, fault }: { section: NotesSection; values: SheetDraft; set: SetValues; disabled: boolean; fault: boolean }) {
  const { t } = useTranslation();
  const label = t(SECTION_LABELS[section]);
  const props = { label, testId: 'assistant-notes-value', disabled };
  switch (section) {
    case 'actor':
      return <TextValue {...props} value={values.actor} onValue={(actor) => { set({ actor }); }} />;
    case 'tools':
      return <TextValue {...props} value={values.tools} onValue={(tools) => { set({ tools }); }} />;
    case 'purpose':
      return <textarea className="field-control" rows={2} maxLength={4000} value={values.purpose} disabled={disabled} aria-label={label} data-testid="assistant-notes-value"
        onChange={(event) => { set({ purpose: event.target.value }); }} />;
    case 'frequency':
      return (
        <select className="field-control" value={values.frequency ?? ''} disabled={disabled} aria-label={label} data-testid="assistant-notes-value"
          onChange={(event) => { set({ frequency: event.target.value === '' ? null : event.target.value as FrequencyCode }); }}>
          <option value="">{t('sheet.frequency_none')}</option>
          {FREQUENCIES.map((code) => <option key={code} value={code}>{t(`map.frequencies.${code}`)}</option>)}
        </select>
      );
    case 'duration':
      return (
        <div className="notes-triplet">
          <NumberValue value={values.duration} label={t('sheet.duration')} testId="assistant-notes-duration" disabled={disabled} invalid={fault} onValue={(duration) => { set({ duration }); }} />
          <NumberValue value={values.durationMin} label={t('sheet.duration_min')} testId="assistant-notes-duration-min" disabled={disabled} invalid={fault}
            onValue={(durationMin) => { set({ durationMin }); }} />
          <NumberValue value={values.durationMax} label={t('sheet.duration_max')} testId="assistant-notes-duration-max" disabled={disabled} invalid={fault}
            onValue={(durationMax) => { set({ durationMax }); }} />
        </div>
      );
    case 'lead_time':
      return (
        <span className="input-with-suffix">
          <NumberValue {...props} value={values.leadTime} onValue={(leadTime) => { set({ leadTime }); }} />
          <select className="field-control" value={values.leadTimeUnit} disabled={disabled} aria-label={t('sheet.lead_time_unit')} data-testid="assistant-notes-lead-unit"
            onChange={(event) => { set({ leadTimeUnit: event.target.value as LeadTimeUnit }); }}>
            {LEAD_TIME_UNITS.map((unit) => <option key={unit} value={unit}>{t(`sheet.lead_time_units.${unit}`)}</option>)}
          </select>
        </span>
      );
    case 'procedure':
      return <ProcedureValue values={values} set={set} disabled={disabled} />;
  }
}

/** A list the model noted, under its sentence; nothing when it is empty. */
function Noted({ title, items, testId }: { title: string; items: readonly string[]; testId: string }) {
  if (items.length === 0) return null;
  return (
    <div className="notes-noted" data-testid={testId}>
      <p className="field-hint">{title}</p>
      <ul className="notes-list">{items.map((item) => <li key={item}>{item}</li>)}</ul>
    </div>
  );
}

/** The lines of the procedure left out by their rank, then the sections by their name in the order of the sheet, each reason in a tooltip. */
function Dropped({ notes }: { notes: SheetNotes }) {
  const { t } = useTranslation();
  if (notes.dropped_lines.length === 0 && notes.dropped_fields.length === 0) return null;
  const lines = [...notes.dropped_lines].sort((one, other) => one.rank - other.rank);
  const fields = [...notes.dropped_fields].sort((one, other) => fieldRank(one.field) - fieldRank(other.field));
  const name = (field: string) => (field in FIELD_LABELS ? t(FIELD_LABELS[field] ?? field) : field);
  return (
    <ul className="notes-dropped" data-testid="assistant-notes-dropped">
      {lines.map((line) => (
        <li key={`line-${String(line.rank)}`} title={t(reasonOf(line.code))} data-testid="assistant-notes-dropped-line">{t('assistant.notes.dropped_line', { rank: line.rank })}</li>
      ))}
      {fields.map((field) => (
        <li key={field.field} title={t(reasonOf(field.code))} data-testid="assistant-notes-dropped-field">{t('assistant.notes.dropped_field', { field: name(field.field) })}</li>
      ))}
    </ul>
  );
}

export function SheetNotesSections({ notes, review, onChange, disabled }: { notes: SheetNotes; review: NotesReview; onChange: (review: NotesReview) => void; disabled: boolean }) {
  const { t, i18n } = useTranslation();
  const set: SetValues = (part) => { onChange({ ...review, values: { ...review.values, ...part } }); };
  const take = (section: NotesSection, taken: boolean) => {
    onChange({ ...review, taken: taken ? [...review.taken, section] : review.taken.filter((other) => other !== section) });
  };
  const fault = outOfOrder(notes, review);
  const sections = proposedSections(notes);
  return (
    <>
      {sections.length > 0 && (
        <ol className="notes-sections">
          {sections.map((section) => {
            const taken = review.taken.includes(section);
            const current = currentText(notes.current, section, t, i18n.language);
            return (
              <li key={section} className="notes-section" data-testid="assistant-notes-section" data-section={section}>
                <label className="check">
                  <input type="checkbox" checked={taken} disabled={disabled} data-testid="assistant-notes-take" onChange={(event) => { take(section, event.target.checked); }} />
                  <span className="summary-map">{t(SECTION_LABELS[section])}</span>
                </label>
                <SectionValue section={section} values={review.values} set={set} disabled={disabled || !taken} fault={section === 'duration' && fault} />
                {section === 'duration' && fault && <p className="field-error" role="alert">{t('sheet.duration_bounds_order')}</p>}
                {current !== null && <p className="field-hint" data-testid="assistant-notes-current">{t('assistant.notes.current', { value: current })}</p>}
              </li>
            );
          })}
        </ol>
      )}
      <Noted title={t('assistant.notes.documents')} items={notes.documents} testId="assistant-notes-documents" />
      <Noted title={t('assistant.notes.pain_points')} items={notes.pain_points} testId="assistant-notes-pain-points" />
      <Noted title={t('assistant.notes.uncertainties')} items={notes.uncertainties} testId="assistant-notes-uncertainties" />
      <Dropped notes={notes} />
    </>
  );
}
