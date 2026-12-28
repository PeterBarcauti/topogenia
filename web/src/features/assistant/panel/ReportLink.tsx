// ReportLink.tsx
// The report of a reply made by a model the application called: a mail to the publisher, its subject only; shown wherever such a reply is shown, the panel of the assistant and the capture of a whiteboard sent to the model (Microsoft Store policy 11.16, ADR 088).

import { Flag } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Icon } from '../../../shared/ui/Icon.tsx';

/**
 * The address of the publisher, at the domain of the product: the reports of the replies of a model go there (Microsoft
 * Store policy 11.16, ADR 088). Built from the name of the product, which lives in the translation files only (D13).
 */
export function reportAddress(product: string): string {
  return `peter.barcauti@${product.toLowerCase()}.com`;
}

/** A reply of a model reported by a mail to the publisher: the subject only, nothing of the reply joined (the person quotes what they choose). */
export function ReportLink() {
  const { t } = useTranslation();
  const address = reportAddress(t('app.name'));
  const label = t('assistant.panel.report', { address });
  return (
    <a className="reply-report" data-testid="assistant-reply-report" href={`mailto:${address}?subject=${encodeURIComponent(t('assistant.panel.report_subject'))}`}
      title={label} aria-label={label}><Icon icon={Flag} size={14} /></a>
  );
}
