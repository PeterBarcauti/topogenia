// LinkCellAdd.tsx
// The button « + » of a cell of the strip of the documents (3.7, lot A, decision D4): the way without dragging to link an image to the step of a column; with several steps in the column, the step is named first. Drawn for who may change the map, when the column has a step that takes an image.

import { Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { Schema } from '../../../api/client.ts';
import { Icon } from '../../../shared/ui/Icon.tsx';
import { useEditor } from '../state/EditorContext.tsx';
import { askImage, associateImageToStep } from './associateImage.ts';
import { stepsTaking } from './linkModel.ts';

export function LinkCellAdd({ map, codes }: { readonly map: Schema<'MapView'>; readonly codes: readonly string[] }) {
  const { t } = useTranslation();
  const editor = useEditor();
  const [step, ...others] = stepsTaking(map, codes);
  if (step === undefined) return null;
  const name = others.length === 0 ? t('documents.link.add', { code: step.code }) : t('documents.link.add_column');
  return (
    <button type="button" className="document-add" aria-label={name} title={name} data-testid="document-add"
      onClick={(event) => {
        const box = event.currentTarget.getBoundingClientRect();
        if (others.length === 0) associateImageToStep(editor, { stepId: step.id });
        else askImage({ kind: 'step', intent: { choose: true }, at: { x: box.left, y: box.top - 110 } });
      }}>
      <Icon icon={Plus} size={15} />
    </button>
  );
}
