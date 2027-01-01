// mapCommands.ts
// The commands of the map in one list, and what reads them: the keyboard, the groups of the ribbon, the lines of each context menu (spec 3.5, B-8.2-06, B-8.2-07).

import { itemsOf, keyHandlerOf, type Command, type MenuLine } from '../../../../shared/commands/commands.ts';
import type { KeyHandler } from '../../../../shared/keyboard/keyboard.ts';
import { LANE_TINTS } from '../../../../shared/theme/laneTints.ts';
import type { MenuGroup } from '../../../../shared/ui/Menu.tsx';
import type { ToolbarGroup } from '../../../../shared/ui/Toolbar.tsx';
import { ROUTE_CHOICES } from '../../model/flowRoutes.ts';
import type { Point } from '../../model/geometry/grid.ts';
import type { MapEditor } from '../editor.ts';
import { contextOf, type MapContext } from './context.ts';
import { EDIT_COMMANDS } from './editCommands.ts';
import { FILE_COMMANDS } from './fileCommands.ts';
import { LANE_TYPES, MENU_COMMANDS, STEP_TYPES, VALUE_CHOICES } from './menuCommands.ts';
import { NOTE_COMMANDS } from './noteCommands.ts';
import { STREAM_COMMANDS } from './streamCommands.ts';
import { GATEWAYS, SHAPES, TOOL_COMMANDS } from './toolCommands.ts';
import { TRANSLATE_COMMANDS } from './translateCommands.ts';
import { ASSISTANT_COMMAND } from './assistantCommand.ts';
import { PRESENT_COMMANDS } from './presentCommands.ts';
import { BPMN_COMMANDS } from './bpmnCommands.ts';
import { DOCUMENT_COMMANDS } from './documentCommands.ts';
import { PHOTO_COMMANDS } from './photoCommands.ts';
import { PLAN_COMMAND } from './planCommand.ts';
import { VIEW_COMMANDS } from './viewCommands.ts';
import { SHARED_FILE_COMMANDS } from '../../../project/sharing/sharingCommands.ts';

/** Every command of the map: one definition an action, for the ribbon, the menus and the keyboard. */
export const MAP_COMMANDS: readonly Command<MapContext>[] = [
  ...TOOL_COMMANDS, ...EDIT_COMMANDS, ...MENU_COMMANDS, ...STREAM_COMMANDS, ...TRANSLATE_COMMANDS, ...NOTE_COMMANDS, ...FILE_COMMANDS, ASSISTANT_COMMAND, ...PRESENT_COMMANDS, ...BPMN_COMMANDS, ...VIEW_COMMANDS, PLAN_COMMAND,
  ...SHARED_FILE_COMMANDS, ...DOCUMENT_COMMANDS, ...PHOTO_COMMANDS,
];

/**
 * The commands the keyboard runs, in the order they are looked for (B-2.5-06 to B-2.5-27, Ctrl+G and Ctrl+Shift+G of AR-154): Ctrl+V pastes by its own rule,
 * the Paste of the ribbon only being offered when there is something to paste; Ctrl+Z and Ctrl+Y wait for the writes
 * before them, the buttons follow the history.
 */
const KEY_IDS = [
  'level.up', 'tool.select', 'tool.hand', 'ribbon', 'command', 'assistant', 'undo.keys', 'redo.keys', 'cut', 'copy', 'paste.keys', 'duplicate', 'group', 'ungroup', 'selectAll', 'delete', 'rename', 'escape',
  'move.Left', 'move.Right', 'move.Up', 'move.Down', 'present', 'present.from', 'bpmn', 'fit', 'help.keys', 'find', 'note.add', 'notes', 'documents', 'image.associate',
];

export const KEY_COMMANDS: readonly Command<MapContext>[] = KEY_IDS.map((id) => MAP_COMMANDS.find((command) => command.id === id) as Command<MapContext>);

/** The handler of the layer of the canvas: the commands of the keyboard with the context of the moment, nothing while the map is not read. */
export function mapKeyHandler(editor: MapEditor, pointer: () => Point | null = () => null): KeyHandler {
  return (event, chord) => {
    const context = contextOf(editor, null, pointer());
    return context !== null && keyHandlerOf(KEY_COMMANDS, () => context)(event, chord);
  };
}

/**
 * The keys that change nothing, kept in the view in BPMN 2.0, read only (ADR 106; audit of the copy 64, P1-03): up a level,
 * the ribbon folded, the assistant, the presentation, Show all, the shortcuts and the search (ADR 110), the notes and the strip of the documents shown or hidden (3.7); Alt+B is the view's own.
 */
const BPMN_KEY_COMMANDS: readonly Command<MapContext>[] = KEY_COMMANDS.filter((command) => ['level.up', 'ribbon', 'assistant', 'present', 'present.from', 'fit', 'help.keys', 'find', 'notes', 'documents'].includes(command.id));

/** The handler of the layer of the view in BPMN 2.0: only the keys that change nothing. */
export function bpmnKeyHandler(editor: MapEditor): KeyHandler {
  return (event, chord) => {
    const context = contextOf(editor);
    return context !== null && keyHandlerOf(BPMN_KEY_COMMANDS, () => context)(event, chord);
  };
}

/** A zone of the ribbon: its name, the choice its radio buttons make, its commands, and whether a reader sees it (B-2.1-08). */
export interface RibbonZone {
  readonly id: string;
  readonly label: string;
  readonly choice?: string;
  readonly ids: readonly string[];
  /** The commands before which a thin separator stands. */
  readonly breaks?: readonly string[];
  readonly forEditors: boolean;
}

/**
 * The zones Level, Shapes, Gateways, Links, Edit, Atelier, Display and Tools (B-2.1-08 to B-2.1-32), « Rechercher » heading Display (ADR 110),
 * « Plan d'actions » after « Analyse » (ADR 112): « Remonter d'un niveau » first
 * and the tools last, next to the display, by the choice of the owner of the product (AR-155); Grouper and Dissocier next to
 * Détailler (AR-154). « Atelier » holds what a workshop shows or hides at a key: the notes (N) and the strip of the documents (D),
 * for a reader too (3.7, E.1).
 */
export const RIBBON: readonly RibbonZone[] = [
  { id: 'level', label: 'ribbon.level', ids: ['level.up'], forEditors: false },
  { id: 'shapes', label: 'ribbon.shapes', choice: 'ribbon.shape_choice', ids: SHAPES.map((type) => `shape.${type}`), forEditors: true },
  { id: 'gateways', label: 'ribbon.gateways', choice: 'ribbon.gateway_choice', ids: [...GATEWAYS.map((type) => `shape.${type}`), 'branch'], forEditors: true },
  { id: 'links', label: 'ribbon.links', ids: ['link', 'command'], forEditors: true },
  { id: 'edit', label: 'ribbon.edit', ids: ['undo', 'redo', 'cut', 'copy', 'paste', 'detail', 'group', 'ungroup', 'align'], breaks: ['cut', 'detail'], forEditors: true },
  { id: 'workshop', label: 'ribbon.workshop', ids: ['notes', 'documents'], forEditors: false },
  { id: 'display', label: 'ribbon.display', ids: ['find', 'codes', 'pictos', 'raci', 'stream', 'analysis', 'plan', 'matrix', 'bpmn', 'ime-typing'], forEditors: false },
  { id: 'tools', label: 'ribbon.tools', choice: 'ribbon.tool_choice', ids: ['tool.select', 'tool.hand'], forEditors: false },
];

const editor = (context: MapContext) => context.canEdit;
const reader = (context: MapContext) => !context.canEdit;
const line = (id: string, group: number, when?: (context: MapContext) => boolean): MenuLine<MapContext> => (when === undefined ? { id, group } : { id, group, when });

/** The menu of a step, in the order of annex B 2.4-10 to 2.4-29; its sheet and its RACI roles come after its detailed map (NF08), then « Présenter depuis cette étape » (ADR 097). */
export const STEP_MENU: readonly MenuLine<MapContext>[] = [
  line('step.open', 1), line('step.sheet', 1), line('step.raci', 1), line('present.from', 1), line('rename', 1, editor), line('step.translate', 1), line('step.volume', 1, editor),
  line('note.add', 1), line('image.associate', 1, editor), line('step.check', 1),
  line('step.insert-before', 1, editor), line('step.insert-after', 1, editor), line('branch', 1, editor),
  line('step.detail', 1, editor), line('step.dissolve', 1, editor), line('step.delete-detail', 1, editor), line('step.replace-detail', 1, editor),
  line('cut', 2, editor), line('copy', 2, editor), line('duplicate', 2, editor), line('paste.before', 2, editor), line('paste.after', 2, editor),
  ...STEP_TYPES.map((type) => line(`step.type.${type}`, 3, editor)),
  ...VALUE_CHOICES.map((choice) => line(`step.value.${choice}`, 4, editor)),
  line('step.copy-code', 5), line('copy', 5, reader), line('step.delete', 5, editor),
];

/** The menu of several steps chosen (B-2.4-31 to B-2.4-37), « Grouper en sous-processus » in the place of « Détailler la sélection » (AR-154), the selection copied as an image after its copy (ADR 109). */
export const SELECTION_MENU: readonly MenuLine<MapContext>[] = [
  line('cut', 1, editor), line('copy', 1), line('selection.copy-image', 1), line('duplicate', 1, editor), line('selection.group', 2, editor), line('selection.route.auto', 3, editor), line('selection.delete', 4, editor),
];

/** The menu of the background (B-2.4-38 to B-2.4-40), a note of the map and its images (3.6), then the map copied as an image (ADR 109). */
export const PANE_MENU: readonly MenuLine<MapContext>[] = [line('paste.here', 1, editor), line('pane.insert-pmap', 1, editor), line('selectAll', 1), line('note.add', 1), line('file.images', 1), line('pane.copy-image', 2)];

/** The structure of a flow: for who may change the map, greyed for who only translates it; not for who only writes notes (3.6). */
const drawing = (context: MapContext) => context.canEdit || context.state.translating;

/**
 * The menu of a flow, for who may change the map (B-2.4-42 to B-2.4-44), « Inverser le sens » before the deletion
 * (AR-155), then an end moved to another step (ADR 119); its departure and its arrival, then « Tracé automatique » (ADR
 * 091); « Ajouter une note » for a contributor too (3.6).
 */
export const FLOW_MENU: readonly MenuLine<MapContext>[] = [
  line('flow.label', 1, drawing), line('flow.translate', 1), line('flow.share', 1), line('note.add', 1), line('flow.check', 1), line('flow.reverse', 1, drawing), line('flow.reconnect.source', 1, editor), line('flow.reconnect.target', 1, editor),
  line('flow.insert-pmap', 1, drawing),
  ...ROUTE_CHOICES.map((side) => line(`flow.from.${side}`, 2, drawing)), ...ROUTE_CHOICES.map((side) => line(`flow.to.${side}`, 3, drawing)), line('flow.route.auto', 4, drawing),
  line('flow.delete', 5, drawing),
];

/** The departure and the arrival of a flow, each under its title, an arrow then a radio for each side (ADR 091). */
export const FLOW_MENU_GROUPS: readonly MenuGroup[] = (['from', 'to'] as const).map((end) => ({
  ids: ROUTE_CHOICES.map((side) => `flow.${end}.${side}`), name: end === 'from' ? 'menu.route_departure_group' : 'menu.route_arrival_group', titled: true,
  look: 'icon-radio', texts: Object.fromEntries(ROUTE_CHOICES.map((side) => [`flow.${end}.${side}`, `map.route_sides.${side}`])),
}));

/** The menu of a lane, only for who may change the map (B-2.4-45 to B-2.4-49); a row more at its top or its bottom, its empty first or last row taken out (ADR 096). */
export const LANE_MENU: readonly MenuLine<MapContext>[] = [
  line('lane.rename', 1), line('lane.translate', 1), line('lane.headcount', 1), line('lane.check', 1),
  line('lane.row.top', 2), line('lane.row.bottom', 2), line('lane.row.remove_top', 2), line('lane.row.remove_bottom', 2),
  ...LANE_TYPES.map((type) => line(`lane.type.${type}`, 3)), ...LANE_TINTS.map((tint) => line(`lane.colour.${tint.key}`, 4)), line('lane.delete', 5),
];

/** The menu of a workshop note (3.6, lot 13): what its reader may do of it, the deletion last; the same commands stand in its dialog. */
export const NOTE_MENU: readonly MenuLine<MapContext>[] = [
  line('note.edit', 1), line('note.translate', 1), line('note.check', 1), line('note.file', 2), line('note.reanchor', 2), line('note.earlier', 3), line('note.later', 3), line('note.delete', 4),
];

/**
 * The choices of the menus drawn as the validated mock-up draws them (C11 of the gate P6, ARIA 1.2: one choice checked a
 * group): the value of a step under its title (its seven types are in the submenu STEP_SUBMENUS, F-28); the type
 * of a lane under its title, its icon then its radio; its colour under its title, eight swatches with the name and the
 * rank of the one chosen.
 */
export const STEP_MENU_GROUPS: readonly MenuGroup[] = [
  { ids: VALUE_CHOICES.map((choice) => `step.value.${choice}`), name: 'menu.value_group', titled: true, look: 'icon-radio' },
];

export const LANE_MENU_GROUPS: readonly MenuGroup[] = [
  {
    ids: LANE_TYPES.map((type) => `lane.type.${type}`), name: 'menu.lane_type_group', titled: true, look: 'icon-radio',
    texts: Object.fromEntries(LANE_TYPES.map((type) => [`lane.type.${type}`, `map.lane_types.${type}`])),
  },
  {
    ids: LANE_TINTS.map((tint) => `lane.colour.${tint.key}`), name: 'menu.lane_colour_group', titled: true, look: 'swatches', caption: 'menu.tint_of',
    texts: Object.fromEntries(LANE_TINTS.map((tint) => [`lane.colour.${tint.key}`, `map.tints.${tint.key}`])),
    inks: Object.fromEntries(LANE_TINTS.map((tint, index) => [`lane.colour.${tint.key}`, `var(--lane-${String(index + 1)}-ink)`])),
  },
];

/**
 * The File menu, opened under its button in the header (B-2.4-52 to B-2.4-58, ADR 058, spec 4.1), in cascade (ADR 117): the
 * commands that open, save and copy the map, at a click (group 1); the groups of {@link FILE_SUBMENUS} (groups 2 and 3:
 * the exports of the map, then the commands of the project, of the package of exchange and of the assistant, no separator
 * between the rows of a cascade, the print for a wall set apart in its submenu); the properties of the project (group 4).
 * The lines stay flat and each role keeps the commands it sees; a group none of whose commands is shown has no row.
 */
export const FILE_MENU: readonly MenuLine<MapContext>[] = [
  line('file.open', 1), line('file.map_pmap', 1), line('file.copy-image', 1),
  line('file.pdf', 2), line('file.png', 2), line('file.svg', 2), line('file.xlsx', 2), line('file.md', 2), line('file.bpmn', 2), line('file.video', 2), line('file.pptx', 2), line('file.wall', 3),
  line('file.project-pdf', 3), line('file.improvement-sheet', 3), line('file.download', 3), line('file.insert', 3), line('file.images', 3), line('file.duplicate', 3), line('file.target', 3), line('file.milestones', 3),
  line('file.rules', 3),
  line('file.export', 3), line('file.import', 3), line('file.replace', 3),
  line('file.report', 3), line('file.summaries', 3), line('file.comments', 3),
  line('file.sharing_save', 3), line('file.sharing_save_as', 3), line('file.sharing_open', 3), line('file.sharing_reload', 3), line('file.sharing_relink', 3), line('file.sharing_unlink', 3),
  line('file.properties', 4),
];

/**
 * The groups of the ribbon for the context of the moment: a reader sees only Tools and Display (B-2.1-09, B-2.1-14,
 * B-2.1-31). Over the view in BPMN 2.0, read only, only Level, Atelier and Display: nothing that changes the map nor acts on its
 * canvas, taken away while the view is shown (ADR 106; audit of the copy 64, P1-03).
 */
export function ribbonGroups(context: MapContext, bpmn = false): ToolbarGroup[] {
  return RIBBON.filter((zone) => (bpmn ? zone.id === 'level' || zone.id === 'workshop' || zone.id === 'display' : !zone.forEditors || context.canEdit)).map((zone) => ({
    id: zone.id, label: zone.label, ...(zone.choice === undefined ? {} : { choice: zone.choice }),
    items: itemsOf(MAP_COMMANDS, zone.ids, context).map((item) => (zone.breaks?.includes(item.id) === true ? { ...item, separatorBefore: true } : item)),
  }));
}
