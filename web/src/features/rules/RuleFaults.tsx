// RuleFaults.tsx
// The faults of a file of rules refused (FICHIER_INVALIDE, contract A, section 6): every fault the host gives, its rule, its field and its sentence, as written; how many there are when only the first are given; the list copied as tabulated text, one line a fault.

import { useState } from 'react';
import { Copy } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../shared/ui/Button.tsx';
import { copyText } from '../../shared/ui/clipboard.ts';
import type { RuleFault } from './model/rulesTypes.ts';

/** The faults of a refusal: their total, and the first ones the host gives (500 at most). */
export interface RuleFaultList {
  readonly count: number;
  readonly errors: readonly RuleFault[];
}

/** The list as text for a spreadsheet or a message: rule, field and fault separated by a tab, one line a fault, nothing rewritten. */
export const faultLines = (errors: readonly RuleFault[]): string =>
  errors.map((fault) => [fault.id ?? '', fault.path, fault.message].join('\t')).join('\n');

export function RuleFaults({ faults }: { faults: RuleFaultList }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    setCopied(await copyText(faultLines(faults.errors)));
  };
  return (
    <div className="rule-faults" data-testid="rule-faults">
      {faults.count > faults.errors.length && (
        <p className="field-hint" data-testid="rule-faults-partial">{t('rules.faults_partial', { shown: faults.errors.length, count: faults.count })}</p>
      )}
      <table className="snapshot-table">
        <thead>
          <tr><th scope="col">{t('rules.fault_rule')}</th><th scope="col">{t('rules.fault_field')}</th><th scope="col">{t('rules.fault_text')}</th></tr>
        </thead>
        <tbody>
          {faults.errors.map((fault, index) => (
            <tr key={index}>
              <td><bdi>{fault.id ?? ''}</bdi></td>
              <td><code>{fault.path}</code></td>
              <td>{fault.message}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="file-choice">
        <Button testId="rule-faults-copy" icon={Copy} variant="secondary" onClick={() => void copy()}>{t('rules.copy_faults')}</Button>
        {copied && <span role="status" className="field-hint">{t('rules.faults_copied')}</span>}
      </p>
    </div>
  );
}
