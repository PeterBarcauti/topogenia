// RemainderSheet.tsx
// The sheet of the dissolved step in its remainder, read only, as the viewer may see it: its fields, its duration with its bounds and its lead time as the sheet read shows them, its procedure, its free text, the rules it cites as pills, without definition (annex B 2.9, B-8.1-18; lot 4).

import { useTranslation } from 'react-i18next';
import type { Schema } from '../../../api/client.ts';
import { durationText, leadTimeText } from '../../sheet/model/durationText.ts';
import { useRules } from '../../rules/useRules.ts';
import { RulePills } from '../../sheet/RulePills.tsx';

/**
 * The fields of the sheet in their order, each with its text in the language shown, null when empty; the duration and the
 * lead time written by the same code as the sheet read (Makigami M5; audit 3.1 V3, U8).
 */
function useFields(content: Schema<'SheetContent'>): [string, string][] {
  const { t, i18n } = useTranslation();
  const fields: [string, string | null][] = [
    ['actor', content.actor], ['purpose', content.purpose], ['tools', content.tools],
    ['frequency', content.frequency === null ? null : t(`map.frequencies.${content.frequency}`)],
    ['duration', durationText(content, t, i18n.language)],
    ['lead_time', leadTimeText(content, t, i18n.language)],
  ];
  return fields.filter((field): field is [string, string] => field[1] !== null && field[1].trim() !== '');
}

/** Nothing when the viewer may see no content of it (spec 5.6 point 1: a reader without validated version sees an empty sheet). */
export function RemainderSheet({ sheet, projectId = null }: { sheet: Schema<'RemainderSheetView'> | null; projectId?: string | null }) {
  const { t } = useTranslation();
  // The pills in the state of the rule set read (lot 4), without definition: the frozen sheet is read only.
  const { view } = useRules((sheet?.content.rule_ids ?? []).length > 0 ? projectId : null);
  const known = (id: string) => { const rule = view?.rules.find((candidate) => candidate.id === id); return rule === undefined ? undefined : { id, title: rule.title.text, status: rule.status }; };
  const content = sheet?.content ?? null;
  const fields = useFields(content ?? { actor: null, purpose: null, tools: null, frequency: null, duration_minutes: null, procedure: [], free_text: null });
  if (content === null) return null;
  const freeText = content.free_text?.trim() ?? '';
  const rules = content.rule_ids ?? [];
  if (fields.length === 0 && content.procedure.length === 0 && freeText === '' && rules.length === 0) return null;
  return (
    <section className="remainder-section remainder-sheet" data-testid="remainder-sheet">
      <h3>{t('frame.sheet')}</h3>
      {fields.length > 0 && (
        <dl>
          {fields.map(([name, text]) => (
            <div key={name}>
              <dt>{t(`frame.fields.${name}`)}</dt>
              <dd className={name === 'duration' ? 'duration-value' : undefined}>{text}</dd>
            </div>
          ))}
        </dl>
      )}
      {content.procedure.length > 0 && (
        <>
          <h4>{t('frame.procedure')}</h4>
          <ol>{content.procedure.map((task, index) => <li key={index}>{task.tool === null ? task.text : `${task.text} · ${task.tool}`}</li>)}</ol>
        </>
      )}
      {freeText !== '' && <p className="remainder-free-text">{freeText}</p>}
      {rules.length > 0 && (
        <div className="remainder-rules" data-testid="remainder-rules">
          <h4>{t('sheet.rules')}</h4>
          <RulePills ids={rules} known={known} />
        </div>
      )}
    </section>
  );
}
