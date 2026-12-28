// OriginMark.tsx
// The discreet mark of a text shown in the language it was written in for lack of a translation: the code of that language, its name on hover (3.6, lot 13, cadrage 6.3).

import { useTranslation } from 'react-i18next';
import { nameIn } from '../i18n/languageNames.ts';

export function OriginMark({ language }: { language: string }) {
  const { t, i18n } = useTranslation();
  return (
    <span className="origin-mark" title={t('search.origin', { language: nameIn(language, i18n.language) })} data-testid="origin-mark">{language.toUpperCase()}</span>
  );
}
