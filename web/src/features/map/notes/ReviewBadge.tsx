// ReviewBadge.tsx
// The mark « to check » of an object that an import could not read whole (cadrage 2.9): shown only, lifted by the menus, never set from the page.

import { TriangleAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Icon } from '../../../shared/ui/Icon.tsx';

/** The mark, named for assistive technologies; its place is the one of the element that holds it. */
export function ReviewBadge({ testId }: { readonly testId: string }) {
  const { t } = useTranslation();
  const name = t('notes.to_check');
  return <span className="review-badge" role="img" aria-label={name} title={name} data-testid={testId}><Icon icon={TriangleAlert} size={12} /></span>;
}
