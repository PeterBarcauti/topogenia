// ReconnectDialog.tsx
// The dialog of the keyboard that moves an end of a flow to another step (ADR 119): only the steps allowed, by code and label; Rebrancher sends, Annuler and Escape close without sending, the focus given back as by every dialog.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Schema } from '../../../api/client.ts';
import { localizedName } from '../../../shared/i18n/localizedName.ts';
import { Button } from '../../../shared/ui/Button.tsx';
import { Dialog } from '../../../shared/ui/Dialog.tsx';
import { Field } from '../../../shared/ui/Field.tsx';
import { reconnectChoices, type FlowEnd } from '../model/reconnectTargets.ts';
import { reconnectFlow } from '../state/actions/flows.ts';
import { useEditor, useMapLanguage } from '../state/EditorContext.tsx';
import { facts } from '../../../shared/i18n/assembly.ts';

interface ReconnectDialogProps {
  readonly map: Schema<'MapView'>;
  readonly flowId: string;
  readonly end: FlowEnd;
  readonly onClose: () => void;
}

/** The steps the end of the flow may be moved to, one chosen then sent; nothing for a flow gone. */
export function ReconnectDialog({ map, flowId, end, onClose }: ReconnectDialogProps) {
  const { t } = useTranslation();
  const language = useMapLanguage();
  const editor = useEditor();
  const [to, setTo] = useState('');
  if (!map.flows.some((flow) => flow.id === flowId)) return null;
  const label = (step: Schema<'StepView'>) => localizedName({ name: step.label, source_language: step.source_language, name_translations: step.translations }, language);
  const send = () => {
    onClose();
    void reconnectFlow(editor, flowId, end, to);
  };
  const footer = (
    <>
      <Button testId="reconnect-dialog-cancel" variant="secondary" onClick={onClose}>{t('app.cancel')}</Button>
      <Button testId="reconnect-dialog-confirm" variant="primary" disabled={to === ''} onClick={send}>{t('reconnect.confirm')}</Button>
    </>
  );
  return (
    <Dialog title={t(end === 'source' ? 'reconnect.title_source' : 'reconnect.title_target')} testId="reconnect-dialog" onClose={onClose} footer={footer}>
      <Field label={t('reconnect.field')} testId="reconnect-dialog-to">
        {(control) => (
          <select {...control} value={to} onChange={(event) => { setTo(event.target.value); }}>
            <option value="">{t('deletion.macro_choose')}</option>
            {reconnectChoices(map, flowId, end).map((step) => <option key={step.id} value={step.id}>{facts([step.code, label(step)], t)}</option>)}
          </select>
        )}
      </Field>
    </Dialog>
  );
}
