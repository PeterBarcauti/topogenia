// LinkHost.tsx
// What the gestures that link an image to a step show on the page (3.7, lot A, decision D4), for who may change the map and for nobody else: the menu of a thumbnail; the short field where a step is named. Each answers the gesture asked in `associateImage.ts`.

import { useEffect } from 'react';
import { Eye, ImagePlus, Link2, Link2Off, MoveRight, Trash2, Unlink } from 'lucide-react';
import { useStore } from 'zustand';
import type { Schema } from '../../../api/client.ts';
import type { CommandItem } from '../../../shared/commands/commands.ts';
import { Menu } from '../../../shared/ui/Menu.tsx';
import { imagesOf } from '../state/actions/attachments.ts';
import { useEditor } from '../state/EditorContext.tsx';
import { askImage, associateFiles, associateImageToStep, imageAsk, linkToStep, runThumbChoice, type ImageAsk, type StepIntent } from './associateImage.ts';
import { isFreeImage } from './imageApi.ts';
import { thumbChoices, type ThumbChoice } from './linkModel.ts';
import { LinkStepField } from './LinkStepField.tsx';
import { documentReading } from './reading.ts';
import { showsUnder } from './stripModel.ts';

const ICONS = { open: Eye, move: MoveRight, to_step: MoveRight, also: ImagePlus, document: Link2, no_document: Link2Off, detach: Unlink, remove: Trash2 } as const;

const idOf = (choice: ThumbChoice): string => (choice.id === 'document' ? `document:${choice.documentId}` : choice.id);

/** The groups of the menu, a line between two: the image opened; its step; its document; what takes it away. */
const GROUPS = { open: 1, move: 2, to_step: 2, also: 2, document: 3, no_document: 3, detach: 4, remove: 4 } as const;

/** A line of the menu as the menus draw it, the removal in red. */
const itemOf = (choice: ThumbChoice, index: number, all: readonly ThumbChoice[]): CommandItem => ({
  id: idOf(choice), label: `documents.link.${choice.id}`, icon: ICONS[choice.id], shortcut: undefined, disabled: false,
  ...(choice.id === 'document' ? { labelValues: { name: choice.name } } : {}), ...(choice.id === 'remove' ? { danger: true } : {}),
  separatorBefore: index > 0 && GROUPS[all[index - 1]?.id ?? choice.id] !== GROUPS[choice.id],
});

type MenuAsk = Extract<ImageAsk, { kind: 'menu' }>;

/** The menu of a thumbnail: what its image may become, by its link (`thumbChoices`). */
function ThumbMenu({ map, ask }: { readonly map: Schema<'MapView'>; readonly ask: MenuAsk }) {
  const editor = useEditor();
  const image = imagesOf(map).find((candidate) => candidate.id === ask.imageId);
  const step = map.steps.find((candidate) => candidate.id === ask.stepId) ?? null;
  if (image === undefined) return null;
  const choices = thumbChoices({ key: image.id, image, step, tint: 0, held: step === null && !isFreeImage(image) }, map.rights.structure);
  if (choices.length === 0) return null;
  const run = (id: string) => {
    const choice = choices.find((candidate) => idOf(candidate) === id);
    if (choice === undefined) return;
    if (choice.id === 'open') documentReading.getState().read({ mapId: map.id, imageId: image.id, stepId: step?.id ?? null });
    else if (choice.id === 'move' || choice.id === 'to_step') askImage({ kind: 'step', intent: { move: image.id }, at: ask.at });
    else if (choice.id === 'also') askImage({ kind: 'step', intent: { also: image.id }, at: ask.at });
    else void runThumbChoice(editor, image.id, choice);
  };
  return <Menu label="documents.link.menu" labelValues={{ name: image.name }} testId="menu-image" items={choices.map(itemOf)} at={ask.at} onRun={run} onClose={() => { askImage(null); }} />;
}

/**
 * The host of the gestures, drawn with the strip whether it is shown or hidden. Who may not change the map gets nothing of
 * it, and a gesture asked for another is dropped.
 */
export function LinkHost({ map }: { readonly map: Schema<'MapView'> }) {
  const editor = useEditor();
  const ask = useStore(imageAsk, (state) => state.ask);
  const canWrite = map.rights.structure;
  // A gesture is of one map: left with it.
  useEffect(() => () => {
    askImage(null);
  }, [map.id]);
  // One floating element at a time: a gesture asked closes the one of the editor, and leaves when the editor opens one. The panel of a remainder is docked beside the canvas, not floating: it stays.
  const floating = useStore(editor.floating, (state) => (state.floating === null || state.floating.kind === 'remainder' ? null : state.floating));
  useEffect(() => {
    if (floating !== null) askImage(null);
  }, [floating]);
  useEffect(() => {
    const open = editor.floating.getState();
    if (ask !== null && open.floating !== null && open.floating.kind !== 'remainder') open.close();
  }, [ask, editor]);
  if (!canWrite) return null;
  /** The steps that already show the image a step is asked for: the one it is linked to, and for one step more those that receive its document. */
  const takenFor = (intent: StepIntent): string[] => {
    const image = imagesOf(map).find((candidate) => candidate.id === ('move' in intent ? intent.move : 'also' in intent ? intent.also : null));
    if (image === undefined) return [];
    return 'move' in intent ? [image.step_id ?? ''] : map.steps.filter((step) => showsUnder(image, step)).map((step) => step.id);
  };
  const onStep = (intent: StepIntent, stepId: string) => {
    if ('files' in intent) void associateFiles(editor, stepId, intent.files);
    else if ('choose' in intent) associateImageToStep(editor, { stepId });
    else void linkToStep(editor, intent, stepId);
  };
  return (
    <>
      {ask?.kind === 'menu' && <ThumbMenu map={map} ask={ask} />}
      {ask?.kind === 'step' && <LinkStepField key={JSON.stringify(ask.at)} map={map} intent={ask.intent} at={ask.at} taken={takenFor(ask.intent)} onStep={(stepId) => { onStep(ask.intent, stepId); }} onClose={() => { askImage(null); }} />}
    </>
  );
}
