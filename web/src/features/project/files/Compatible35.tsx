// Compatible35.tsx
// The box « Compatible 3.5 » of an exported package and of a .pmap copy (3.6, lot 13, cadrage 6.3): a file the version 3.5 opens, without what that version does not know.

import { useId } from 'react';
import { useTranslation } from 'react-i18next';

export function Compatible35({ checked, testId, onChange }: { readonly checked: boolean; readonly testId: string; readonly onChange: (checked: boolean) => void }) {
  const { t } = useTranslation();
  const help = useId();
  return (
    <>
      <label className="check">
        <input type="checkbox" checked={checked} data-testid={testId} aria-describedby={help} onChange={(event) => { onChange(event.target.checked); }} />
        <span>{t('left_out.compatible_35')}</span>
      </label>
      <p id={help} className="field-hint">{t('left_out.compatible_35_help')}</p>
    </>
  );
}
