// photoCommands.ts
// « Détailler depuis une photo » (3.7, lot B): the step a photo details and why the command is greyed, as pure functions of the map and of the steps chosen; the command of the ribbon, for who may change the map, which opens the dialog on that step. The button of the ribbon is its one entry: the menu of a step carries no line for it, and no key runs it.

import { ScanText } from 'lucide-react';
import type { Schema } from '../../../../api/client.ts';
import type { Command } from '../../../../shared/commands/commands.ts';
import { hasContent } from '../../model/stepFacts.ts';
import { stepsOf, type MapContext } from './context.ts';

type MapView = Schema<'MapView'>;

/** The level of a map under which no detail is made any more: the bound of the host (`PmapInsertionRules.DepthMax`). */
export const PHOTO_DEPTH_MAX = 12;

/** Why the command is greyed, judged in this order: no single step that takes a detail, the maximal level, a frame open on the detail aimed. */
export type PhotoReason = 'no_step' | 'max_depth' | 'frame_open';

/** The step a photo details; `parent` when it is the parent step of the map shown, which is its detail. */
export interface PhotoTarget {
  readonly stepId: string;
  readonly parent: boolean;
}

/**
 * The step aimed: the one step chosen when it takes a detail, even on a map that is itself a detail, and never its
 * parent step in its place; with no step chosen on a detail, the parent step of that detail; none otherwise.
 */
export function photoTarget(map: MapView, chosen: readonly string[]): PhotoTarget | null {
  if (chosen.length > 1) return null;
  if (chosen.length === 1) {
    const step = map.steps.find((candidate) => candidate.id === chosen[0]);
    return step !== undefined && hasContent(step.type) ? { stepId: step.id, parent: false } : null;
  }
  return map.parent_step_id == null ? null : { stepId: map.parent_step_id, parent: true };
}

/**
 * Why nothing can be detailed from a photo now, null when it can. The maximal level holds a step chosen on the map shown
 * only: the parent step of a detail at that level is one level above, and its detail may be replaced. The frame open is
 * the one of the detail shown, which the writing would delete: what the page cannot see, the host refuses.
 */
export function photoReason(map: MapView, chosen: readonly string[]): PhotoReason | null {
  const target = photoTarget(map, chosen);
  if (target === null) return 'no_step';
  if (!target.parent && map.depth >= PHOTO_DEPTH_MAX) return 'max_depth';
  if (target.parent && map.dissolution !== null) return 'frame_open';
  return null;
}

const ready = (context: MapContext): boolean => context.canEdit && photoReason(context.map, stepsOf(context)) === null;

/** Opens the dialog on the step aimed, kept by its identifier: what is chosen afterwards changes nothing to it. */
const open = (context: MapContext): void => {
  const target = photoTarget(context.map, stepsOf(context));
  if (target !== null) context.editor.floating.getState().open({ kind: 'photo-detail', stepId: target.stepId });
};

export const PHOTO_COMMANDS: readonly Command<MapContext>[] = [
  // The button of the right margin of the ribbon, before « Présenter »: greyed with its reason, never hidden for who may change the map.
  { id: 'photo.detail', label: 'photo_detail.button', icon: ScanText, visible: ({ canEdit }) => canEdit, enabled: ready, run: open },
];
