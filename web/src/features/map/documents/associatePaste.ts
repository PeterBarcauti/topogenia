// associatePaste.ts
// Ctrl+V on the map, answered from the event `paste` of the browser, which asks no permission (3.7, lot A, cadrage C10 and R10): with one step alone chosen, an image the clipboard of the system holds without a text is linked to that step; anything else pastes the steps copied, as before; a paste typed in a panel docked beside the canvas or in the reading window is not the map's.

import type { PasteHandler } from '../../../shared/keyboard/keyboard.ts';
import type { Point } from '../model/geometry/grid.ts';
import { clipboard } from '../state/clipboard.ts';
import { contextOf } from '../state/commands/context.ts';
import { pasteAwaited, pasteWhereAimed } from '../state/commands/editCommands.ts';
import type { MapEditor } from '../state/editor.ts';
import { associateFiles } from './associateImage.ts';
import { imageAlone } from './linkModel.ts';

/**
 * The answer of the map to a paste. The key Ctrl+V pastes by itself unless one step alone is chosen by who may change the
 * map (`pasteAwaited`): only then is the paste heard here. The image is taken when the clipboard of the system holds one
 * without a text; a block copied whose text could not be written there wins over it, the image being then the older of
 * the two. Otherwise the steps copied are pasted where Ctrl+V always pasted them. Typed in a panel docked beside the canvas
 * (the sheet of a step, the assistant) or in the reading window, which only reads, the paste is left alone: nothing is
 * written on a step chosen behind what the person looks at.
 */
export function mapPasteHandler(editor: MapEditor, pointer: () => Point | null = () => null): PasteHandler {
  return (event) => {
    if (event.target instanceof Element && event.target.closest('.side-dock, .reading-window') !== null) return false;
    const context = contextOf(editor, null, pointer());
    const [stepId] = context?.state.selection.steps ?? [];
    if (context === null || stepId === undefined || !pasteAwaited(context)) return false;
    const blockWins = context.clipboard !== null && clipboard.getState().unwritten === true;
    const image = blockWins ? null : imageAlone(event.clipboardData);
    if (image === null) pasteWhereAimed(context);
    else void associateFiles(editor, stepId, [image], null, true);
    return true;
  };
}
