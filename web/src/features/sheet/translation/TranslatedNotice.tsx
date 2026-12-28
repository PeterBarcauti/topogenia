// TranslatedNotice.tsx
// The line at the head of a sheet shown out of its language to who may fill it (3.6, lot 13, cadrage 6.3): its text is changed in the language it is written in, one click away.

import { useTranslation } from 'react-i18next';
import { nameIn } from '../../../shared/i18n/languageNames.ts';
import { useSheet } from '../SheetContext.tsx';

export function TranslatedNotice() {
  const { t, i18n } = useTranslation();
  const { view, props } = useSheet();
  const [link, source] = [props.translation, view.language];
  if (link === undefined || source == null) return null;
  const origin = nameIn(source, i18n.language);
  return (
    <p className="field-hint" data-testid="sheet-translated">
      {t('sheet.translated.banner', { language: nameIn(link.language, i18n.language), origin })}{' '}
      <button type="button" className="link-button" data-testid="sheet-show-origin" onClick={() => { link.onShow(source); }}>{t('process_language.show_origin', { origin })}</button>
    </p>
  );
}
