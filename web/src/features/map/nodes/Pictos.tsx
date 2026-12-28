// Pictos.tsx
// The pictograms of a step: documents produced and received, open pain points, duration of the sheet, each only when not zero (annex B 2.10); the names and the descriptions in the language shown, or as they were written with the name of their language (3.6, lot 13).

import type { LucideIcon } from 'lucide-react';
import { FileText, Flame, Timer } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { Schema } from '../../../api/client.ts';
import { aside, clauses, listed } from '../../../shared/i18n/assembly.ts';
import { nameIn } from '../../../shared/i18n/languageNames.ts';
import { shownText, type ShownText } from '../../../shared/i18n/shownText.ts';
import { Icon } from '../../../shared/ui/Icon.tsx';
import { readableDuration } from '../model/stepFacts.ts';
import { useMapLanguage } from '../state/EditorContext.tsx';

type StepView = Schema<'StepView'>;

/** Whether a step has a pictogram to show: documents, open pain points or a duration (B-2.10-11). */
export const hasPictos = (step: StepView): boolean =>
  step.markers.documents.length > 0 || step.markers.pain_points.length > 0 || (step.sheet.duration_minutes ?? 0) > 0;

function Picto({ icon, text, help, kind, className }: { icon: LucideIcon; text: string; help: string; kind: string; className?: string }) {
  return (
    <span className={className} role="img" aria-label={help} title={help} data-testid={`picto-${kind}`}>
      <Icon icon={icon} size={10} strokeWidth={2.25} />
      {text}
    </span>
  );
}

/** Ten pixels in the bottom right corner, the pain points in muted red; the details on hover (B-2.10-05 to B-2.10-09). */
export function Pictos({ step }: { step: StepView }) {
  const { t, i18n } = useTranslation();
  const language = useMapLanguage();
  if (!hasPictos(step)) return null;
  const { documents, pain_points: painPoints, pain_point_languages: written, pain_point_translations: translated } = step.markers;
  // A tooltip holds no mark: the language of a text that lacks its translation is said beside it.
  const origin = (shown: ShownText): string[] => (shown.fallback && shown.language != null ? [nameIn(shown.language, i18n.language)] : []);
  const duration = step.sheet.duration_minutes ?? 0;
  const names = listed(documents.map((document) => {
    const shown = shownText(document.name, document.language, document.translations?.[language], language);
    return aside(shown.text, listed([...origin(shown), t(document.direction === 'output' ? 'map.produced' : 'map.received')], t), t);
  }), t);
  const list = clauses(painPoints.map(({ code, description, pain_point_id: id }) => {
    const shown = shownText(description, written?.[id], translated?.[id]?.[language], language);
    const [own] = origin(shown);
    return `${code} ${own === undefined ? shown.text : aside(shown.text, own, t)}`;
  }), t);
  return (
    <span className="step-pictos" data-testid="step-pictos">
      {documents.length > 0 && <Picto icon={FileText} kind="documents" text={String(documents.length)} help={t('map.pictos_documents', { names })} />}
      {painPoints.length > 0 && <Picto icon={Flame} kind="pain-points" className="picto-irritant" text={String(painPoints.length)} help={t('map.pictos_pain_points', { list })} />}
      {duration > 0 && <Picto icon={Timer} kind="duration" text={readableDuration(duration, t)} help={t('map.pictos_duration', { duration: readableDuration(duration, t) })} />}
    </span>
  );
}
