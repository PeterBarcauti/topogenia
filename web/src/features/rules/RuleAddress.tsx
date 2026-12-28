// RuleAddress.tsx
// The address of a rule (lot 1, 4.01 and 4.02): whole as the source wrote it, never decoded nor normalised, isolated left to right; a link opened by the browser in a new tab only when it starts with the prefix of HTTPS (the link of an address a project writes, shared with the documents), never opened by the screen.

import { useTranslation } from 'react-i18next';
import type { Translate } from '../../shared/i18n/i18n.ts';
import { AddressLink } from '../sheet/documents/DocumentParts.tsx';
import { isSecureAddress } from './model/rules.ts';

export function RuleAddress({ url, words }: { url: string; words?: Translate }) {
  const { t: interfaceWords } = useTranslation();
  const t = words ?? interfaceWords;
  return (
    <p className="rule-address">
      <span className="field-hint">{t('rules.address')}</span>{' '}
      <bdi dir="ltr" data-testid="rule-address">
        {isSecureAddress(url) ? <AddressLink address={url} testId="rule-address-link">{url}</AddressLink> : url}
      </bdi>
    </p>
  );
}
