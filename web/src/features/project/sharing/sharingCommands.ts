// sharingCommands.ts
// The six commands of the group « Shared file » of the File menu (ADR 129 point 13): shown in desktop mode, in a browser that has both pickers, to who may change the structure; save, reload and unlink for a project linked, relink for one that is not; each run on the project of the map.

import { FileOutput, FolderOpen, Link, RefreshCcw, Save, Unlink } from 'lucide-react';
import type { Command } from '../../../shared/commands/commands.ts';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { shownProjectOf } from '../../map/state/actions/files.ts';
import type { MapContext } from '../../map/state/commands/context.ts';
import { fileAccess } from './fileAccess.ts';
import { sharingBusy, type SharedProject } from './sharingGestures.ts';
import { sharing } from './useSharing.ts';

/** The shared file is offered on this map: the desktop mode, both pickers, the right to change the structure. */
const offered = (context: MapContext): boolean => context.editor.desktop && fileAccess.available() && context.canEdit;

/** The project of the map is the one the page follows, and it is linked to its file (a link of another project of that code is none, E8). */
const linked = (context: MapContext): boolean => sharing.linkedShown(context.map.project_id);

const whenLinked = (context: MapContext) => offered(context) && linked(context);

/** The project of the map: its name is the one of its root map in the language shown (the file suggested). */
const projectOf = (context: MapContext): SharedProject => shownProjectOf(context.map, context.state.shown?.language ?? i18next.language);

export const SHARED_FILE_COMMANDS: readonly Command<MapContext>[] = [
  // Ctrl+S is heard by the shell (B-2.5-05): shown here, not run by the keyboard of the map.
  { id: 'file.sharing_save', label: 'sharing.command.save', icon: Save, shortcuts: ['Ctrl+S'], enabled: () => !sharingBusy(), visible: whenLinked,
    // The same door as Ctrl+S (R4): nothing starts while a gesture of the shared file runs, even when `enabled` is skipped.
    run: (context) => { if (!sharingBusy()) void sharing.save(projectOf(context)); } },
  { id: 'file.sharing_save_as', label: 'sharing.command.save_as', icon: FileOutput, enabled: () => !sharingBusy(), visible: offered, run: (context) => void sharing.saveAs(projectOf(context)) },
  { id: 'file.sharing_open', label: 'sharing.command.open', icon: FolderOpen, enabled: () => !sharingBusy(), visible: offered, run: (context) => void sharing.open(projectOf(context)) },
  { id: 'file.sharing_reload', label: 'sharing.command.reload', icon: RefreshCcw, enabled: () => !sharingBusy(), visible: whenLinked, run: (context) => void sharing.reload(projectOf(context)) },
  { id: 'file.sharing_relink', label: 'sharing.command.relink', icon: Link, enabled: () => !sharingBusy(), visible: (context) => offered(context) && !linked(context),
    run: (context) => void sharing.relink(projectOf(context)) },
  { id: 'file.sharing_unlink', label: 'sharing.command.unlink', icon: Unlink, enabled: () => !sharingBusy(), visible: whenLinked,
    run: (context) => void sharing.unlink(projectOf(context)) },
];
