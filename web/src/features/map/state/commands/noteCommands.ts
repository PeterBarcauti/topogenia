// noteCommands.ts
// The commands of the workshop notes and of the marks « to check » (3.6, lot 13, task 13.26): one definition each for the menus, the dialog of a note, the ribbon and Alt+N, offered to who may run them; « Notes » of the zone « Atelier » of the ribbon, by N (3.7, E.1).

import { ArrowDown, ArrowUp, BadgeCheck, FileInput, Languages, Link2, Pencil, StickyNote, Trash2 } from 'lucide-react';
import type { Command } from '../../../../shared/commands/commands.ts';
import { neighboursOf, notesOf, type MapNote, type NoteAnchor } from '../../model/notes.ts';
import { hasContent } from '../../model/stepFacts.ts';
import { fileNote, rankNote } from '../actions/notes.ts';
import { liftMark, type MarkedObject } from '../actions/reviewMarks.ts';
import { openTranslate } from '../actions/translations.ts';
import type { MenuTarget } from '../floating.ts';
import type { MapContext } from './context.ts';

/** The map is shown in its language of origin: in another one a note is only read, or translated (ADR 083). */
const written = (context: MapContext): boolean => context.state.shown?.locked !== true;

/** Who may write a note of their own: a facilitator, a contributor; never a reader (cadrage 2.7). */
export const mayAddNote = (context: MapContext): boolean => context.map.rights.role !== 'reader' && written(context);

/** The object a new note hangs on: the one of the menu, else the only step or flow chosen, else the map. */
function anchorAimed({ target, state, map }: MapContext): NoteAnchor {
  if (target?.kind === 'step') return { kind: 'step', id: target.stepId };
  if (target?.kind === 'flow') return { kind: 'flow', id: target.flowId };
  const { steps, flows } = state.selection;
  const [step, flow] = [steps[0], flows[0]];
  if (target === null && step !== undefined && steps.length === 1 && flows.length === 0) return { kind: 'step', id: step };
  if (target === null && flow !== undefined && flows.length === 1 && steps.length === 0) return { kind: 'flow', id: flow };
  return { kind: 'map', id: map.id };
}

/** Where the menu of an object was opened in the window: what the menu opens stands there. */
const placeOf = (target: MenuTarget | null) => (target !== null && 'at' in target && target.at !== undefined ? { at: target.at } : {});

const noteOf = ({ target, map }: MapContext): MapNote | undefined =>
  target?.kind === 'note' ? notesOf(map).find((note) => note.id === target.noteId) : undefined;

type Right = keyof MapNote['permissions'];

/** A command of the note of the menu, offered with the right the host gave with the note, on a map written in its language. */
const onNote = (command: Omit<Command<MapContext>, 'enabled' | 'visible' | 'run'>, right: Right, run: (context: MapContext, note: MapNote) => void,
  when: (context: MapContext, note: MapNote) => boolean = () => true, greyed: (context: MapContext, note: MapNote) => boolean = () => false): Command<MapContext> => ({
  ...command,
  visible: (context) => {
    const note = noteOf(context);
    return note !== undefined && note.permissions[right] && written(context) && when(context, note);
  },
  enabled: (context) => {
    const note = noteOf(context);
    return note !== undefined && note.permissions[right] && written(context) && !greyed(context, note);
  },
  run: (context) => {
    const note = noteOf(context);
    if (note !== undefined) run(context, note);
  },
});

const rank = (id: string, label: string, by: -1 | 1): Command<MapContext> => onNote({ id, label, icon: by < 0 ? ArrowUp : ArrowDown }, 'move',
  (context, note) => void rankNote(context.editor, note.id, by), (context, note) => neighboursOf(context.map, note).length > 1,
  (context, note) => {
    const among = neighboursOf(context.map, note);
    return among[by < 0 ? 0 : among.length - 1]?.id === note.id;
  });

const open = (context: MapContext, floating: Parameters<ReturnType<MapContext['editor']['floating']['getState']>['open']>[0]) => {
  context.editor.floating.getState().open(floating);
};

/** The object of the menu that bears the mark « to check », null when it bears none. */
function markedTarget({ target, map }: MapContext): MarkedObject | null {
  if (target?.kind === 'step') return map.steps.find((step) => step.id === target.stepId)?.needs_review === true ? { kind: 'step', id: target.stepId } : null;
  if (target?.kind === 'flow') return map.flows.find((flow) => flow.id === target.flowId)?.needs_review === true ? { kind: 'flow', id: target.flowId } : null;
  if (target?.kind === 'lane') return map.lanes.find((lane) => lane.id === target.laneId)?.needs_review === true ? { kind: 'lane', id: target.laneId } : null;
  return null;
}

/** « Mark as checked » on a lane, a step, a flow marked: the facilitator's; the page never sets the mark (cadrage 2.9). */
const check = (id: string): Command<MapContext> => ({
  id, label: 'notes.check', icon: BadgeCheck, enabled: (context) => context.canEdit, visible: (context) => context.canEdit && markedTarget(context) !== null,
  run: (context) => {
    const object = markedTarget(context);
    if (object !== null) void liftMark(context.editor, object);
  },
});

export const NOTE_COMMANDS: readonly Command<MapContext>[] = [
  { id: 'note.add', label: 'notes.add', icon: StickyNote, shortcuts: ['Alt+N'], enabled: mayAddNote, visible: mayAddNote,
    run: (context) => {
      open(context, { kind: 'note-new', anchor: anchorAimed(context), ...placeOf(context.target) });
    } },
  onNote({ id: 'note.edit', label: 'notes.edit', icon: Pencil, shortcuts: ['F2'] }, 'edit', (context, note) => {
    open(context, { kind: 'note', noteId: note.id, editing: true, ...placeOf(context.target) });
  }),
  // The translations of a note are the facilitator's, in every language shown, as those of a step (cadrage Q11).
  { id: 'note.translate', label: 'menu.translate', icon: Languages,
    enabled: () => true, visible: (context) => noteOf(context) !== undefined && (context.canEdit || context.state.translating) && context.editor.languages.length > 1,
    run: (context) => {
      const note = noteOf(context);
      if (note !== undefined) openTranslate(context.editor, { kind: 'note', id: note.id });
    } },
  onNote({ id: 'note.check', label: 'notes.check', icon: BadgeCheck }, 'edit', (context, note) => void liftMark(context.editor, { kind: 'note', id: note.id }), (_context, note) => note.needs_review),
  onNote({ id: 'note.file', label: 'notes.file', icon: FileInput, title: 'notes.file_help' }, 'move', (context, note) => {
    context.editor.floating.getState().close();
    void fileNote(context.editor, note.id);
  }, ({ canEdit, map }, note) => canEdit && map.steps.some((step) => step.id === note.step_id && hasContent(step.type))),
  onNote({ id: 'note.reanchor', label: 'notes.reanchor', icon: Link2 }, 'reanchor', (context, note) => {
    open(context, { kind: 'note-reanchor', noteId: note.id });
  }),
  rank('note.earlier', 'notes.earlier', -1),
  rank('note.later', 'notes.later', 1),
  onNote({ id: 'note.delete', label: 'notes.delete', icon: Trash2, shortcuts: ['Delete'], danger: true }, 'delete', (context, note) => {
    open(context, { kind: 'note-delete', noteId: note.id });
  }),
  check('step.check'), check('flow.check'), check('lane.check'),
  // « Notes (n) » in the zone « Atelier », by N: a choice of this browser, nothing is deleted. Always there, so that it is found
  // (3.7, E.1); greyed on a map without note, with the reason in its tooltip.
  { id: 'notes', label: 'ribbon.notes', icon: StickyNote, shortcuts: ['N', 'Shift+N'], enabled: ({ map }) => notesOf(map).length > 0, title: 'ribbon.notes_help', disabledHint: 'ribbon.notes_none',
    checked: ({ preferences }) => !preferences.hideNotes, labelValues: ({ map }) => ({ count: notesOf(map).length }),
    run: ({ editor, preferences }) => {
      editor.preferences.getState().set('hideNotes', !preferences.hideNotes);
    } },
];
