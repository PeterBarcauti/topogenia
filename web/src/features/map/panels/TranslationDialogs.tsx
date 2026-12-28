// TranslationDialogs.tsx
// The dialogs of the translations over the map: the assistant and the workbook of the project, the map read again after an import, and the manual translations of a step, a flow, a lane or a workshop note (annex B 5, ADR 083).

import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useStore } from 'zustand';
import type { Schema } from '../../../api/client.ts';
import { ownName } from '../../../shared/i18n/languageNames.ts';
import { chooseProcessLanguage } from '../../../shared/state/processLanguage.ts';
import { ManualTranslationsDialog } from '../../translations/ManualTranslationsDialog.tsx';
import { TranslationsDialog } from '../../translations/TranslationsDialog.tsx';
import { startTranslation } from '../../translations/translationStart.ts';
import { translatedInto, translateObject, translatedOf } from '../state/actions/translations.ts';
import type { MapEditor } from '../state/editor.ts';
import { useEditor, useMapState } from '../state/EditorContext.tsx';
import type { TranslatedObject } from '../state/floating.ts';

/**
 * Whether the assistant is offered to translate the project: to its facilitator, unless the administrator does not send
 * the project to the AI. The state of the AI is read each time the dialog opens, for the settings may have changed; before
 * its first answer nothing is offered that the answer would take away. When it cannot be read the assistant stays offered:
 * the panel then says why nothing starts.
 */
function useAssistantOffered(editor: MapEditor, facilitator: boolean): boolean {
  const allowed = useStore(editor.assistant, (state) => state.status?.allowed ?? state.statusError !== null);
  useEffect(() => {
    if (facilitator) void editor.assistant.getState().loadStatus();
  }, [editor, facilitator]);
  return facilitator && allowed;
}

/**
 * The assistant and the workbook of the project; an import reaches every map, the one shown is read again by the queue
 * of the editor (B-5-24).
 */
export function ProjectTranslations({ map, assistant, onClose }: { map: Schema<'MapView'>; assistant?: string | undefined; onClose: () => void }) {
  const { t } = useTranslation();
  const editor = useEditor();
  const shown = useMapState((state) => state.shown?.language);
  // The right of the project, that a map locked in a language shown does not take away (ADR 083).
  const facilitator = map.rights.role === 'facilitator';
  const offered = useAssistantOffered(editor, facilitator);
  return (
    <TranslationsDialog project={{ id: map.project_id, code: map.project_code }} languages={editor.languages} coverage={map.languages}
      preselected={assistant ?? (shown === map.languages.origin ? undefined : shown)} onClose={onClose} onImported={() => void editor.reload()}
      onOriginChanged={!facilitator ? undefined : (language) => {
        // The project is shown in its new language of origin, the only one its maps are changed in (ADR 100).
        chooseProcessLanguage(map.project_id, language);
        onClose();
        editor.notify(t('translations.origin_done', { language: ownName(language) }), 'success');
        void editor.reload();
      }}
      onAssistant={!offered ? undefined : (language, scope) => {
        onClose();
        // From the root map, the same on every map of the project: the panel opens and follows it.
        void startTranslation(editor.assistant, map.project_id, { mapId: map.breadcrumb[0]?.map_id ?? map.id, language, scope });
      }} />
  );
}

/** The manual translations of the object of a menu; nothing when it is gone or has no name. */
export function ObjectTranslations({ map, object, onClose }: { map: Schema<'MapView'>; object: TranslatedObject; onClose: () => void }) {
  const editor = useEditor();
  const shown = useMapState((state) => state.shown?.language);
  const [refusal, setRefusal] = useState<string | null>(null);
  const named = translatedOf(map, object);
  if (named === null) return null;
  return (
    <ManualTranslationsDialog named={named} languages={editor.languages} preferred={translatedInto(map, editor.languages, shown)} refusal={refusal} onClose={onClose}
      onSave={async (changes) => {
        setRefusal(null);
        const { saved, refusal: refused } = await translateObject(editor, object, changes);
        setRefusal(refused);
        return saved;
      }} />
  );
}
