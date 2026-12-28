// fileCommands.ts
// The commands of the File menu of the map: open a .pmap file, import a package as a new project, download a copy, insert a file as a detailed step (F-208), the images joined to the map (3.6), duplicate the project, export the map as a PDF, a PNG or a workbook, copy it as an image (ADR 109), print it large for a wall (Makigami M9), export the project, replace it by a package, its properties (annex B 2.4, 2.14, spec 4.1, ADR 058, ADR 066, AR-154).

import { ClipboardList, CopyPlus, Crosshair, Download, FileCode, FileImage, FileInput, FileSpreadsheet, FileStack, FileText, FileUp, Film, FolderOpen, ImagePlus, Images, LayoutGrid, MessageSquareQuote, Milestone, MessageSquareText, Package, Presentation, ScrollText, SlidersHorizontal, VectorSquare, Workflow } from 'lucide-react';
import type { Command } from '../../../../shared/commands/commands.ts';
import { PACKAGE_EXTENSION } from '../../../../shared/i18n/i18n.ts';
import { openProjectProperties } from '../../../project/properties/projectProperties.ts';
import { imagesOf } from '../actions/attachments.ts';
import { copyMapImage } from '../actions/copyImage.ts';
import { askReport, exportMap } from '../actions/exports.ts';
import { askComments } from '../actions/commentDrafts.ts';
import { askSummaries } from '../actions/summaries.ts';
import { askReplacement } from '../actions/files.ts';
import type { Floating } from '../floating.ts';
import { asksFirst } from '../../model/reviewMarks.ts';
import { canOfferVideoExport } from '../../video/videoCodecs.ts';
import type { MapContext } from './context.ts';

const admin = (context: MapContext) => context.editor.admin;
const facilitator = (context: MapContext) => context.canEdit;
const extension = () => ({ extension: PACKAGE_EXTENSION });

/** The canvas of the map is shown, the view in BPMN 2.0 shows none: what an image of the map is captured from (ADR 109). */
export const mapShown = (context: MapContext): boolean => context.editor.canvas.target() !== null;

const opens = (floating: Floating) => (context: MapContext) => {
  context.editor.floating.getState().open(floating);
};

/** The export of the map as an image, a workbook or a Markdown, at once as in the 3.5; its box first when there are notes to hide or marks left to say (3.6, lot 13). */
const exportsAs = (format: 'png' | 'pdf' | 'xlsx' | 'md') => (context: MapContext) => {
  if (asksFirst(context.map)) opens({ kind: 'export-image', format })(context);
  else void exportMap(context.editor, format);
};

/**
 * [admin] Ouvrir un fichier…, [admin] Importer un paquet {extension}… (a new project, as on the home page, AR-154),
 * Télécharger une copie, [admin] Dupliquer le projet… (B-2.4-53 to B-2.4-55), [admin] Créer l'état cible… (Makigami M6, P3e); the exports of the map as a PDF A3, a PNG
 * and a workbook, for every reader (B-2.4-56 to B-2.4-58); the package of exchange for the facilitator, exported or
 * replacing the project (AR-113, ADR 052, ADR 058); the properties of the project for every member, the dialog the header
 * shows reading them only for who may not change them (spec 4.1).
 */
export const FILE_COMMANDS: readonly Command<MapContext>[] = [
  { id: 'file.open', label: 'files.open', icon: FolderOpen, enabled: () => true, visible: admin, run: opens({ kind: 'open-pmap' }) },
  { id: 'file.import', label: 'package.import', labelValues: extension, icon: FileUp, enabled: () => true, visible: admin, run: opens({ kind: 'import-package' }) },
  { id: 'file.download', label: 'pmap_copy.menu_project', icon: Download, enabled: () => true, run: opens({ kind: 'pmap-copy', scope: 'project' }) },
  // The map shown with its detailed maps, its sheets and its comments (F-208), for every member as the copy of the project.
  { id: 'file.map_pmap', label: 'pmap_copy.menu_map', icon: Download, enabled: () => true, run: opens({ kind: 'pmap-copy', scope: 'map' }) },
  // A .pmap file copied as a new detailed step of the map shown (F-208): the facilitator's, on a map with a lane.
  { id: 'file.insert', label: 'files.insert', icon: FileInput, enabled: (context) => context.map.lanes.length > 0, visible: facilitator, run: opens({ kind: 'insert-pmap' }) },
  // The images joined to the map shown (3.6, lot 13): read by every member as soon as there is one, joined by the facilitator.
  { id: 'file.images', label: 'attachments.menu', labelValues: ({ map }) => ({ count: imagesOf(map).length }), icon: ImagePlus, enabled: () => true,
    visible: ({ map }) => imagesOf(map).length > 0 || map.rights.role === 'facilitator', run: opens({ kind: 'attachments' }) },
  { id: 'file.duplicate', label: 'files.duplicate', icon: CopyPlus, enabled: () => true, visible: admin, run: opens({ kind: 'duplicate' }) },
  { id: 'file.target', label: 'files.target', icon: Crosshair, enabled: () => true, visible: admin, run: opens({ kind: 'target' }) },
  // The milestones of the project: listed and compared by every member, set by the facilitator (contract D, decision 127 point 8).
  { id: 'file.milestones', label: 'files.milestones', icon: Milestone, enabled: () => true, run: opens({ kind: 'milestones' }) },
  // A rule file loaded in the place of the rule set of the project, after its preview: the facilitator's (lot 4, 2.3).
  { id: 'file.rules', label: 'rules.load', icon: FileUp, enabled: () => true, visible: facilitator, run: opens({ kind: 'rules-load', reveal: true }) },
  { id: 'file.pdf', label: 'export.pdf', icon: FileText, enabled: () => true, run: exportsAs('pdf') },
  // Every map of the project, with its sheets, in one PDF; no canvas is read, so the view in BPMN 2.0 may ask it (ADR 113).
  { id: 'file.project-pdf', label: 'export.project_pdf', icon: FileStack, enabled: () => true, run: opens({ kind: 'project-pdf' }) },
  // The summary sheet of an improvement on one page, for every member; it reads no canvas, so the view in BPMN 2.0 may ask it (§ 2.9 of the lot 6).
  { id: 'file.improvement-sheet', label: 'export.improvement_sheet', icon: ClipboardList, enabled: () => true, run: opens({ kind: 'improvement-sheet' }) },
  // The map on pages A4 or A3 to assemble on a wall, for every reader as the other exports (Makigami M9).
  { id: 'file.wall', label: 'export.wall', icon: LayoutGrid, enabled: () => true, run: opens({ kind: 'wall-print' }) },
  { id: 'file.png', label: 'export.png', icon: FileImage, enabled: () => true, run: exportsAs('png') },
  // The image of the PNG export put in the clipboard, for every reader; only while the canvas of the map is shown (ADR 109).
  { id: 'file.copy-image', label: 'export.copy_image', icon: Images, enabled: mapShown, run: (context) => void copyMapImage(context.editor) },
  { id: 'file.svg', label: 'export.svg', icon: VectorSquare, enabled: () => true, run: opens({ kind: 'export-svg' }) },
  { id: 'file.xlsx', label: 'export.xlsx', icon: FileSpreadsheet, enabled: () => true, run: exportsAs('xlsx') },
  { id: 'file.md', label: 'export.md', icon: FileCode, enabled: () => true, run: exportsAs('md') },
  // The map as a .bpmn of the OMG for the modellers, its sheets in its documentation (ADR 106), for every reader as the other exports.
  { id: 'file.bpmn', label: 'bpmn.export_menu', icon: Workflow, enabled: (context) => context.map.steps.length > 0, run: opens({ kind: 'export-bpmn' }) },
  // The presentation as a silent subtitled video (ADR 131): offered only where the browser has WebCodecs, greyed with a short reason otherwise.
  { id: 'file.video', label: canOfferVideoExport() ? 'video.menu_label' : 'video.menu_unsupported', icon: Film, enabled: (context) => context.map.steps.length > 0 && canOfferVideoExport(), run: opens({ kind: 'export-video' }) },
  // The presentation as slides of a PowerPoint file (decision 158): for every reader as the video, greyed on a map without a step with its reason.
  { id: 'file.pptx', label: 'pptx.menu_label', icon: Presentation, enabled: (context) => context.map.steps.length > 0, disabledHint: 'pptx.menu_empty', run: opens({ kind: 'export-pptx' }) },
  { id: 'file.report', label: 'export.report', icon: ScrollText, enabled: () => true, run: (context) => void askReport(context.editor) },
  // The summaries of the maps, written in the structure: the facilitator's (plan 3.1, lot R).
  { id: 'file.summaries', label: 'summary.menu', icon: MessageSquareText, enabled: () => true, visible: facilitator, run: (context) => void askSummaries(context.editor) },
  // The comments of presentation of the map shown written by the AI, reviewed in the panel (F-130): the facilitator's, on a map with steps.
  { id: 'file.comments', label: 'assistant.comments.menu', icon: MessageSquareQuote, enabled: (context) => context.map.steps.length > 0, visible: facilitator, run: (context) => void askComments(context.editor) },
  { id: 'file.export', label: 'package.export', labelValues: extension, icon: Package, enabled: () => true, visible: facilitator, run: opens({ kind: 'export-package' }) },
  { id: 'file.replace', label: 'package.replace', labelValues: extension, icon: FileUp, enabled: () => true, visible: facilitator,
    run: (context) => void askReplacement(context.editor, context.map) },
  { id: 'file.properties', label: 'project.properties', icon: SlidersHorizontal, enabled: () => true,
    run: () => {
      openProjectProperties();
    } },
];
