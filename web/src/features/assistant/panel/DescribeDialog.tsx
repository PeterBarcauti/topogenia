// DescribeDialog.tsx
// « Décrire un processus » from the home page (administrator): the panel of the assistant on a project yet to create, its proposal opened as a new project after its code and name are confirmed; its line of the place of the data follows a switch to copy and paste (spec 3.0 section 3.2, ADR 142).

import { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useStore } from 'zustand';
import { Dialog } from '../../../shared/ui/Dialog.tsx';
import { Icon } from '../../../shared/ui/Icon.tsx';
import { OpenPmapDialog } from '../../project/files/OpenPmapDialog.tsx';
import { CALLS_A_MODEL, destinationOf, readSettings } from '../assistantSettings.ts';
import { AssistantThread } from './AssistantThread.tsx';
import { createAssistantStore } from './assistantStore.ts';
import { Composer } from './Composer.tsx';

export function DescribeDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const [store] = useState(() => createAssistantStore({ mapId: () => null, selection: () => [] }));
  const [where, setWhere] = useState<string | null>(null);
  const [creating, setCreating] = useState<string | null>(null);
  // The settings say whether a model is called or the prompt copied, and where the data go (spec 3.0 section 6).
  useEffect(() => {
    const controller = new AbortController();
    readSettings(controller.signal).then((settings) => {
      const model = CALLS_A_MODEL.includes(settings.connector);
      store.getState().setMode(model ? 'model' : 'copy_paste');
      store.getState().setBounds(settings.files);
      setWhere(!model ? t('assistant.panel.destination_copy_paste')
        : t('assistant.panel.destination', {
          where: destinationOf(t, settings.connector, settings.region),
          model: settings.model ?? '', classification: t('classification.internal'),
        }));
    }).catch(() => {
      // Without the settings the exchange is tried: the host says why it cannot.
    });
    return () => {
      controller.abort();
    };
  }, [store, t]);
  useEffect(() => () => {
    store.getState().stop();
  }, [store]);
  // A request refused because no model is called any more went by copy and paste: the line says it at once (ADR 142 point 3).
  const copying = useStore(store, (state) => state.mode) === 'copy_paste';
  const line = where !== null && copying ? t('assistant.panel.destination_copy_paste') : where;
  const close = () => {
    store.getState().stop();
    onClose();
  };
  if (creating !== null) return <OpenPmapDialog content={creating} onClose={close} />;
  return (
    <Dialog title={t('assistant.panel.describe_title')} testId="describe-dialog" onClose={close} wide>
      <div className="describe-panel" data-testid="describe-panel">
        {line !== null && <p className="assistant-destination describe-where" data-testid="assistant-destination"><Icon icon={ShieldCheck} size={14} />{line}</p>}
        <AssistantThread context={{ store, status: null, home: true, createProject: (pmap) => { store.getState().stop(); setCreating(pmap); } }} />
        <div className="assistant-foot">
          <Composer store={store} placeholder={t('assistant.panel.placeholder')} capture creates />
          <p className="assistant-note">{t('assistant.panel.note')}</p>
        </div>
      </div>
    </Dialog>
  );
}
