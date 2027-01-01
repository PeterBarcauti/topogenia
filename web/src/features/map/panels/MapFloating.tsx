// MapFloating.tsx
// The floating element open over the map: the menu of its object or the File menu, the field of the label of a flow, the questions before a deletion, the command bar, the dialogs of the File menu, the stored remainder, the RACI panel and matrix, the translations, the workshop notes and the joined images (B-7-19).

import { useCallback, useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useStore } from 'zustand';
import type { Schema } from '../../../api/client.ts';
import { menuItemsOf, type MenuLine } from '../../../shared/commands/commands.ts';
import { Menu, type MenuGroup, type MenuSubmenu } from '../../../shared/ui/Menu.tsx';
import { DuplicateDialog } from '../../project/files/DuplicateDialog.tsx';
import { TargetStateDialog } from '../../project/files/TargetStateDialog.tsx';
import { MilestonesDialog } from '../../milestones/list/MilestonesDialog.tsx';
import { OpenPmapDialog } from '../../project/files/OpenPmapDialog.tsx';
import { ExportPackageDialog } from '../../project/package/ExportPackageDialog.tsx';
import { ImportPackageDialog } from '../../project/package/ImportPackageDialog.tsx';
import { projectOf, shownProjectOf } from '../state/actions/files.ts';
import { FLOW_LABEL_MAX } from '../state/actions/flows.ts';
import { flowTyped, relabelFlowIn } from '../state/actions/rename.ts';
import { contextOf, type MapContext } from '../state/commands/context.ts';
import { FILE_MENU, FLOW_MENU, FLOW_MENU_GROUPS, LANE_MENU, LANE_MENU_GROUPS, MAP_COMMANDS, NOTE_MENU, PANE_MENU, SELECTION_MENU, STEP_MENU, STEP_MENU_GROUPS } from '../state/commands/mapCommands.ts';
import { FILE_SUBMENUS, FILE_TEXTS } from '../state/commands/fileMenu.ts';
import { STEP_SUBMENUS } from '../state/commands/menuCommands.ts';
import { runMapCommand, useEditor, useMapLanguage, useMapState } from '../state/EditorContext.tsx';
import type { MenuTarget } from '../state/floating.ts';
import { NoteFloating } from '../notes/NoteFloating.tsx';
import { ArrangementDialog } from './ArrangementDialog.tsx';
import { CommandBar } from './CommandBar.tsx';
import { DetailDeleteDialog, LaneDialog, MacroDialog, SelectionDeleteDialog } from './DeletionDialogs.tsx';
import { DetailPhotoDialog } from './DetailPhotoDialog.tsx';
import { ExportImageDialog } from './ExportImageDialog.tsx';
import { ExportSvgDialog } from './ExportSvgDialog.tsx';
import { InsertPmapDialog } from './InsertPmapDialog.tsx';
import { ExportBpmnDialog } from '../bpmn/export/ExportBpmnDialog.tsx';
import { PptxExportDialog } from '../pptx/PptxExportDialog.tsx';
import { VideoExportDialog } from '../video/VideoExportDialog.tsx';
import { RaciMatrixDialog } from './RaciMatrixDialog.tsx';
import { RaciPanel } from './RaciPanel.tsx';
import { RulesLoadFloating, RulesRemoveFloating } from './RulesDock.tsx';
import { ReconnectDialog } from './ReconnectDialog.tsx';
import { StreamEntryField } from './StreamEntryField.tsx';
import { SummaryDialog } from './SummaryDialog.tsx';
import { ObjectTranslations, ProjectTranslations } from './TranslationDialogs.tsx';
import { ProjectPdfDialog } from './ProjectPdfDialog.tsx';
import { ImprovementSheetDialog } from './ImprovementSheetDialog.tsx';
import { WallPrintDialog } from './WallPrintDialog.tsx';

/** The lines, the groups of choices, the submenus and the name of the menu of each kind of object, and of the File menu (annex B 2.4). */
const MENUS: Readonly<Record<MenuTarget['kind'], { lines: readonly MenuLine<MapContext>[]; label: string; groups?: readonly MenuGroup[]; submenus?: readonly MenuSubmenu[]; texts?: Readonly<Record<string, string>> }>> = {
  step: { lines: STEP_MENU, label: 'menu.step', groups: STEP_MENU_GROUPS, submenus: STEP_SUBMENUS },
  selection: { lines: SELECTION_MENU, label: 'menu.selection' },
  pane: { lines: PANE_MENU, label: 'menu.pane' },
  flow: { lines: FLOW_MENU, label: 'menu.flow', groups: FLOW_MENU_GROUPS },
  lane: { lines: LANE_MENU, label: 'menu.lane', groups: LANE_MENU_GROUPS },
  note: { lines: NOTE_MENU, label: 'menu.note' },
  file: { lines: FILE_MENU, label: 'menu.file', submenus: FILE_SUBMENUS, texts: FILE_TEXTS },
};

function ContextMenu({ target, at, onClose }: { target: MenuTarget; at: { x: number; y: number }; onClose: () => void }) {
  const editor = useEditor();
  const context = contextOf(editor, target);
  const menu = MENUS[target.kind];
  if (context === null) return null;
  const items = menuItemsOf(MAP_COMMANDS, menu.lines, context);
  if (items.length === 0) return null;
  return <Menu label={menu.label} testId={`menu-${target.kind}`} items={items} groups={menu.groups} submenus={menu.submenus} texts={menu.texts} at={at} underButton={target.kind === 'file'} onClose={onClose} onRun={(id) => { runMapCommand(editor, id, target); }} />;
}

/** The floating field of the label of a flow: Enter validates, Escape or a click elsewhere gives up; 60 characters at most (B-2.3-33, B-2.3-34). */
function FlowLabelInput({ flowId, at, onClose }: { flowId: string; at: { x: number; y: number }; onClose: () => void }) {
  const { t } = useTranslation();
  const editor = useEditor();
  // In the language shown: the label of origin in its own language, else its translation into the language shown (ADR 083).
  const initial = useMapState((state) => (state.map === null ? '' : flowTyped(editor, state.map, flowId)));
  const [text, setText] = useState(initial);
  const field = useRef<HTMLInputElement>(null);
  // Opened by the person's own gesture (double click or menu): the field takes the focus at once.
  useEffect(() => {
    field.current?.focus();
    field.current?.select();
  }, []);
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    onClose();
    void relabelFlowIn(editor, flowId, text);
  };
  return (
    <form className="floating-field" style={{ left: Math.max(0, Math.min(at.x, window.innerWidth - 280)), top: at.y }} data-testid="flow-label" onSubmit={submit}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) onClose();
      }}>
      <label>
        <span>{t('map.flow_label')}</span>
        <input ref={field} value={text} maxLength={FLOW_LABEL_MAX} data-testid="flow-label-input"
          onChange={(event) => { setText(event.target.value); }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') onClose();
          }} />
      </label>
    </form>
  );
}

/** The export of the project: its file is named in the language shown, whatever languages it carries. */
function PackageFloating({ map, onClose }: { map: Schema<'MapView'>; onClose: () => void }) {
  return <ExportPackageDialog project={shownProjectOf(map, useMapLanguage())} onClose={onClose} />;
}

export function MapFloating() {
  const editor = useEditor();
  const floating = useStore(editor.floating, (state) => state.floating);
  const map = useMapState((state) => state.map);
  const close = useCallback(() => { editor.floating.getState().close(); }, [editor]);
  if (floating === null || map === null || floating.kind === 'remainder') return null;
  switch (floating.kind) {
    case 'menu':
      return <ContextMenu target={floating.target} at={floating.at} onClose={close} />;
    case 'flow-label':
      return <FlowLabelInput flowId={floating.flowId} at={floating.at} onClose={close} />;
    case 'lane-delete':
      return <LaneDialog map={map} laneId={floating.laneId} onClose={close} />;
    case 'macro-delete':
      return <MacroDialog map={map} stepId={floating.stepId} onClose={close} />;
    case 'reconnect':
      return <ReconnectDialog map={map} flowId={floating.flowId} end={floating.end} onClose={close} />;
    case 'selection-delete':
      return <SelectionDeleteDialog map={map} steps={floating.steps} flows={floating.flows} onClose={close} />;
    case 'detail-delete':
      return <DetailDeleteDialog map={map} stepId={floating.stepId} onClose={close} />;
    case 'command':
      return <CommandBar onClose={close} />;
    case 'arrangements':
      return <ArrangementDialog code={floating.code} arrangements={floating.arrangements} auto={floating.auto} onClose={close} />;
    case 'raci':
      return <RaciPanel map={map} stepId={floating.stepId} at={floating.at} onClose={close} />;
    case 'matrix':
      return <RaciMatrixDialog map={map} onClose={close} />;
    case 'open-pmap':
      return <OpenPmapDialog raciLetters={map.raci_letters} onClose={close} />;
    case 'import-package':
      return <ImportPackageDialog onClose={close} />;
    case 'duplicate':
      return <DuplicateDialog projectId={map.project_id} sourceName={projectOf(map).name} onClose={close} />;
    case 'target':
      return <TargetStateDialog projectId={map.project_id} sourceName={projectOf(map).name} onClose={close} />;
    case 'milestones':
      return <MilestonesDialog map={map} admin={editor.admin} onClose={close} />;
    case 'export-package':
      return <PackageFloating map={map} onClose={close} />;
    case 'insert-pmap':
      return <InsertPmapDialog map={map} stepId={floating.stepId} cell={floating.cell} flowId={floating.flowId} onClose={close} />;
    case 'photo-detail':
      return <DetailPhotoDialog map={map} stepId={floating.stepId} onClose={close} />;
    case 'export-svg':
      return <ExportSvgDialog map={map} onClose={close} />;
    case 'export-image':
      return <ExportImageDialog map={map} format={floating.format} onClose={close} />;
    case 'export-bpmn':
      return <ExportBpmnDialog map={map} onClose={close} />;
    case 'export-video':
      return <VideoExportDialog map={map} onClose={close} />;
    case 'export-pptx':
      return <PptxExportDialog map={map} onClose={close} />;
    case 'wall-print':
      return <WallPrintDialog map={map} onClose={close} />;
    case 'project-pdf':
      return <ProjectPdfDialog map={map} onClose={close} />;
    case 'improvement-sheet':
      return <ImprovementSheetDialog map={map} onClose={close} />;
    case 'summary':
      return <SummaryDialog map={map} onClose={close} />;
    case 'replace':
      return <ImportPackageDialog replaced={floating.replaced} onClose={close} />;
    case 'translations':
      return <ProjectTranslations map={map} assistant={floating.assistant} onClose={close} />;
    case 'rules-load':
      return <RulesLoadFloating projectId={map.project_id} reveal={floating.reveal === true} onClose={close} />;
    case 'rules-remove':
      return <RulesRemoveFloating projectId={map.project_id} onClose={close} />;
    case 'translate':
      return <ObjectTranslations map={map} object={floating.object} onClose={close} />;
    case 'stream-entry':
      return <StreamEntryField map={map} entry={floating.entry} at={floating.at} onClose={close} />;
    // The notes, the joined images and the .pmap copy (3.6): a kind forgotten above is refused by the type of this element.
    default:
      return <NoteFloating map={map} floating={floating} onClose={close} />;
  }
}
