// fileMenu.ts
// The four groups of the File menu opened in cascade (exports of the map, project, package of exchange, assistant) and the short labels of the menu, each entry on one line of its 240 px (F-30), written once for the menu, the tests and the journeys (ADR 117).

import type { MenuSubmenu } from '../../../../shared/ui/menuBlocks.ts';

/**
 * The groups of the File menu: the commands each one holds (the identifiers of {@link FILE_COMMANDS}), in their order, and
 * the key of the short label the menu shows in the submenu (« PDF (A3 paysage) » for « Exporter en PDF (A3 paysage) »);
 * a command whose label is already short has none. The command bar and every other place keep the whole label.
 */
export const FILE_SUBMENUS: readonly MenuSubmenu[] = [
  {
    id: 'export', name: 'menu.file_cascade.export', ids: ['file.pdf', 'file.png', 'file.svg', 'file.xlsx', 'file.md', 'file.bpmn', 'file.video', 'file.pptx', 'file.wall'],
    texts: { 'file.pdf': 'menu.file_short.pdf', 'file.png': 'menu.file_short.png', 'file.svg': 'menu.file_short.svg', 'file.xlsx': 'menu.file_short.xlsx', 'file.md': 'menu.file_short.md', 'file.bpmn': 'menu.file_short.bpmn' },
  },
  {
    id: 'project', name: 'menu.file_cascade.project', ids: ['file.project-pdf', 'file.improvement-sheet', 'file.download', 'file.insert', 'file.images', 'file.duplicate', 'file.target', 'file.milestones', 'file.rules'],
    texts: { 'file.project-pdf': 'menu.file_short.project_pdf', 'file.download': 'pmap_copy.short_project', 'file.insert': 'menu.file_short.insert', 'file.rules': 'menu.file_short.rules' },
  },
  {
    id: 'package', name: 'menu.file_cascade.package', ids: ['file.export', 'file.import', 'file.replace'],
    texts: { 'file.export': 'menu.file_short.export', 'file.import': 'menu.file_short.import', 'file.replace': 'menu.file_short.replace' },
  },
  {
    id: 'assistant', name: 'menu.file_cascade.assistant', ids: ['file.report', 'file.summaries', 'file.comments'],
    texts: { 'file.report': 'menu.file_short.report', 'file.comments': 'menu.file_short.ai_comments' },
  },
  {
    id: 'sharing', name: 'menu.file_cascade.sharing', ids: ['file.sharing_save', 'file.sharing_save_as', 'file.sharing_open', 'file.sharing_reload', 'file.sharing_relink', 'file.sharing_unlink'],
    texts: { 'file.sharing_save': 'sharing.command.save_short', 'file.sharing_reload': 'sharing.command.reload_short' },
    // The picker of the system opens at once (ADR 129): what the file keeps of the people is said here, before it (CONF-02).
    note: 'sharing.people_note',
  },
];

/** The short labels of the entries at a click, as those of the groups (F-30): « Enregistrer en .pmap… » for « Enregistrer la carte ouverte (.pmap)… ». */
export const FILE_TEXTS: Readonly<Record<string, string>> = { 'file.map_pmap': 'pmap_copy.short_map' };

/** The group of the File menu that holds a command; none for the commands at a click and the properties. */
export const fileGroupOf = (commandId: string): string | undefined => FILE_SUBMENUS.find((submenu) => submenu.ids.includes(commandId))?.id;
