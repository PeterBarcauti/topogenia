// RuleAddress.tsx
// The address of a rule (lot 1, 4.01 and 4.02): whole as the source wrote it, never decoded nor normalised, isolated left to right; a link opened by the browser in a new tab only when it starts with the prefix of HTTPS (the link of an address a project writes, shared with the documents), never opened by the screen.

import { useTranslation } from 'react-i18next';
import { AddressLink } from '../sheet/documents/DocumentParts.tsx';
import { isSecureAddress } from './model/rules.ts';

export function RuleAddress({ url }: { url: string }) {
  const { t } = useTranslation();
  return (
    <p className="rule-address">
      <span className="field-hint">{t('rules.address')}</span>{' '}
      <bdi dir="ltr" data-testid="rule-address">
        {isSecureAddress(url) ? <AddressLink address={url} testId="rule-address-link">{url}</AddressLink> : url}
      </bdi>
    </p>
  );
}
