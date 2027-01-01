// PhotoButton.tsx
// « Détailler depuis une photo » at the right margin of the ribbon, just before « Présenter » (3.7, lot B): shown to who may change the map only, not over the view in BPMN 2.0; greyed with its reason when no single step can be detailed, and then still reached by the keyboard, which reads the reason; active with or without an AI provider, the host being asked nothing before its dialog opens.

import { ScanText } from 'lucide-react';
import { useStore } from 'zustand';
import { useTranslation } from 'react-i18next';
import { Icon } from '../../../shared/ui/Icon.tsx';
import { bpmnView } from '../bpmn/bpmnState.ts';
import { stepsOf } from '../state/commands/context.ts';
import { photoReason } from '../state/commands/photoCommands.ts';
import { runMapCommand, useCommandContext, useEditor } from '../state/EditorContext.tsx';

/**
 * The button. Greyed is said by `aria-disabled`, never by the attribute `disabled`: the arrows of the bar skip a button
 * disabled, and its reason would never be read. The click, Enter and Space of a greyed button run the command, which
 * does nothing while it is not enabled.
 */
export function PhotoButton() {
  const { t } = useTranslation();
  const editor = useEditor();
  const context = useCommandContext();
  const bpmn = useStore(bpmnView, (state) => state.open);
  if (context === null || !context.canEdit || bpmn) return null;
  const reason = photoReason(context.map, stepsOf(context));
  const name = t('photo_detail.button');
  const why = reason === null ? undefined : t(`photo_detail.reason.${reason}`);
  return (
    <button type="button" className="ribbon-photo" aria-label={name} title={why === undefined ? name : `${name}\n${why}`} aria-disabled={reason === null ? undefined : true}
      aria-description={why} data-testid="ribbon-photo"
      onClick={() => {
        runMapCommand(editor, 'photo.detail');
      }}>
      <Icon icon={ScanText} size={16} />
    </button>
  );
}
