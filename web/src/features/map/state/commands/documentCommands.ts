// documentCommands.ts
// The commands of the documents of the steps (3.7, lot A): the strip of the documents shown or hidden by its button of the zone « Atelier » of the ribbon and by D, for every role; « Associer une image… », by the menu of a step and by Alt+I, for who may change the map (task A.8).

import { GalleryThumbnails, ImagePlus } from 'lucide-react';
import type { Command } from '../../../../shared/commands/commands.ts';
import { hasContent } from '../../model/stepFacts.ts';
import { askImage, associateImageToStep } from '../../documents/associateImage.ts';
import { stepOf, type MapContext } from './context.ts';

/** The step « Associer une image… » links to: the step of the menu, else the one step chosen, when it has a sheet. */
const stepTaking = (context: MapContext) => {
  const step = stepOf(context);
  return step !== undefined && hasContent(step.type) ? step : undefined;
};

export const DOCUMENT_COMMANDS: readonly Command<MapContext>[] = [
  // A choice of this browser, as the notes: nothing is deleted. With one step alone chosen, the letter begins its name (AR-151).
  { id: 'documents', label: 'ribbon.documents', icon: GalleryThumbnails, shortcuts: ['D', 'Shift+D'], enabled: () => true, title: 'ribbon.documents_help',
    checked: ({ preferences }) => preferences.showDocuments,
    run: ({ editor, preferences }) => {
      editor.preferences.getState().set('showDocuments', !preferences.showDocuments);
    } },
  // The choice of a file for the step of the menu or the one step chosen; without one, the step is named first by its code or its number (decision D4).
  // In the menu of a step without sheet (a start, an end, a gateway that joins) the line is greyed.
  { id: 'image.associate', label: 'documents.link.associate', icon: ImagePlus, shortcuts: ['Alt+I'], visible: ({ canEdit }) => canEdit,
    enabled: (context) => context.canEdit && (context.target?.kind !== 'step' || stepTaking(context) !== undefined),
    run: (context) => {
      const step = stepTaking(context);
      if (step === undefined) askImage({ kind: 'step', intent: { choose: true }, at: null });
      else associateImageToStep(context.editor, { stepId: step.id });
    } },
];
