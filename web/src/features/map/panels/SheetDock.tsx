// SheetDock.tsx
// The sheet panel of the step open, given what the map knows: the step and its lane in the language shown, the project read, the images the strip shows under the step with their link (3.7, lot A), the sections folded at each opening unless « Tout déplier » was asked since the map opened (the inputs unfolded for this opening when a pain point is asked), the gauge, the person responsible, the map read again, the marks of the sheets whose typing was lost, the notes sorted by the AI, the language the maps are shown in with its corrections (3.6, lot 13); the focus given back to the step (annex B 4, AR-91, ADR 102, ADR 144, NF08).

import { useEffect, useLayoutEffect, useState } from 'react';
import { useStore } from 'zustand';
import { api, type Schema } from '../../../api/client.ts';
import { nameLanguage } from '../../../shared/i18n/textLanguage.ts';
import { shownText } from '../../../shared/i18n/shownText.ts';
import { chooseProcessLanguage } from '../../../shared/state/processLanguage.ts';
import { SheetPanel } from '../../sheet/SheetPanel.tsx';
import { SHEET_SECTIONS, type SheetProject, type SheetSection } from '../../sheet/SheetContext.tsx';
import { laneName, stepLabel } from '../model/mapLayout.ts';
import { focusBackOnStep } from '../canvas/stepFocus.ts';
import { assignStep, showSheetSummary } from '../state/actions/sheet.ts';
import { sortNotes } from '../state/actions/sheetNotes.ts';
import { useEditor, useMapLanguage } from '../state/EditorContext.tsx';
import { bpmnView } from '../bpmn/bpmnState.ts';
import { translatedInto } from '../state/actions/translations.ts';
import { documentReading } from '../documents/reading.ts';
import { associateImageToStep } from '../documents/associateImage.ts';
import { sheetImagesOf } from '../documents/sheetLinks.ts';
import { linkImage } from '../state/actions/attachments.ts';

/**
 * The project of the map, read once when a sheet first opens (`GET /api/projects/{id}`, open to every member): its
 * members name the people of the sheets, its label names the sharing group; null before, or when it could not be read.
 */
export function useSheetProject(projectId: string, wanted: boolean): SheetProject | null {
  const [read, setRead] = useState<{ readonly projectId: string; readonly project: SheetProject | null } | null>(null);
  const known = read?.projectId === projectId;
  useEffect(() => {
    if (!wanted || known) return;
    let alive = true;
    // A failed reading is not kept: the sheet opened again reads the project again (audit 5.5).
    api.get('/api/projects/{id}', { path: { id: projectId } }).then((detail) => {
      if (alive) setRead({ projectId, project: { members: detail.members, sharingGroupLabel: detail.sharing_group_label } });
    }, () => undefined);
    return () => {
      alive = false;
    };
  }, [projectId, wanted, known]);
  return known ? read.project : null;
}

/** The pain point asked from the outputs of a producer (F-118): the document whose field takes the caret here, the way to ask it, what forgets it. */
export interface PainReport {
  readonly focus: string | null;
  readonly onReport: (stepId: string, documentId: string) => void;
  readonly onFocused: () => void;
}

export function SheetDock({ map, stepId, project, report }: { map: Schema<'MapView'>; stepId: string; project: SheetProject | null; report: PainReport }) {
  const language = useMapLanguage();
  const editor = useEditor();
  // A sheet opens folded, so that it is read at a glance (essai J10): every section unless « Tout déplier » was asked
  // since the map opened; a section folded or unfolded by hand is so for this opening only, the panel being new for
  // each step. A pain point asked here unfolds the inputs for this opening (ADR 102 point 2); a fold by hand ends it.
  const unfolded = useStore(editor.store, (state) => state.sheetsUnfolded);
  // In the view in BPMN 2.0 the sheet is read only: it is changed on the map (ADR 106).
  const bpmnOpen = useStore(bpmnView, (state) => state.open);
  // The image the reading window shows under this step, marked among those of the sheet (3.7, lot A).
  const read = useStore(documentReading, (state) => (state.reading !== null && state.reading.mapId === map.id && state.reading.stepId === stepId ? state.reading.imageId : null));
  const [own, setOwn] = useState<Partial<Record<SheetSection, boolean>>>({});
  const [asked, setAsked] = useState<string | null>(null);
  if (report.focus !== asked) {
    setAsked(report.focus);
    if (report.focus !== null) setOwn((current) => ({ ...current, inputs: false }));
  }
  const folded = Object.fromEntries(SHEET_SECTIONS.map((section) => [section, own[section] ?? !unfolded])) as Record<SheetSection, boolean>;
  const step = map.steps.find((candidate) => candidate.id === stepId);
  // Closed while the focus is in it (Escape, its button), the panel gives the focus back to its step, still drawn then:
  // on the map, or in the view in BPMN 2.0, where the form of the step is named by its code.
  const code = step?.code;
  useLayoutEffect(() => () => {
    focusBackOnStep(stepId, '[data-testid="sheet-panel"]', code);
  }, [stepId, code]);
  if (step === undefined) return null;
  const lane = map.lanes.find((candidate) => candidate.id === step.lane_id);
  return (
    <SheetPanel
      step={{
        id: step.id, code: step.code, label: stepLabel(step, language), laneName: lane === undefined ? '' : laneName(lane, language), laneSourceName: lane?.name, assigneeUserId: step.assignee_user_id,
        labelLanguage: nameLanguage(language, step.source_language, step.translations), laneLanguage: lane === undefined ? null : nameLanguage(language, lane.source_language, lane.translations),
      }}
      project={project}
      codeOf={(id) => map.steps.find((candidate) => candidate.id === id)?.code ?? null}
      labelOf={(id) => {
        const other = map.steps.find((candidate) => candidate.id === id);
        return other === undefined ? null : shownText(other.label, other.source_language, other.translations[language], language);
      }}
      translation={{
        projectId: map.project_id, language, origin: map.languages.origin, languages: editor.languages, preferred: translatedInto(map, editor.languages, language),
        onShow: (wanted) => { chooseProcessLanguage(map.project_id, wanted); },
      }}
      folded={folded}
      onFold={(section, value) => { setOwn((current) => ({ ...current, [section]: value })); }}
      onFoldAll={(value) => {
        editor.store.setState({ sheetsUnfolded: !value });
        setOwn({});
      }}
      onClose={() => { editor.store.setState({ openSheet: null }); }}
      onSummary={(summary) => { showSheetSummary(editor, step.id, summary); }}
      onMapChanged={() => void editor.reload()}
      onAssign={(userId) => assignStep(editor, step.id, userId)}
      notify={editor.notify}
      desktop={editor.desktop}
      onReport={report.onReport} painFocus={report.focus} onPainFocused={report.onFocused} readOnly={bpmnOpen} marks={editor.sheetMarks}
      onSortNotes={(save) => sortNotes(editor, step.id, save)}
      // The images of the step as the strip shows them; linked by who may change the structure, never beside the view in BPMN 2.0 (3.7, lot A).
      images={{
        shown: sheetImagesOf(map, step), write: map.rights.structure && !bpmnOpen, read,
        onRead: (imageId) => { documentReading.getState().read({ mapId: map.id, imageId, stepId: step.id }); },
        // The step is sent either way: linked to a document or taken back from it, the image stays under it. Refused, the words of the host.
        onLink: (imageId, documentId) => linkImage(editor, imageId, { stepId: step.id, documentId }).then((outcome) => outcome.refusal ?? null),
        // In the click itself: the browser opens the choice of a file for a gesture of the person alone.
        onAdd: (documentId) => { associateImageToStep(editor, { stepId: step.id, documentId }); },
      }}
      // Read only beside the view in BPMN 2.0: no load of a rules file either, the only write the sheet would offer (R2-6).
      rules={{ projectId: map.project_id, canLoad: map.rights.structure && !bpmnOpen, onLoad: () => { editor.floating.getState().open({ kind: 'rules-load' }); } }} />
  );
}
