// ExportNotes.tsx
// The workshop notes drawn in the view of the canvas while an image of it is captured (3.6, lot 13), by the drawing of the image SVG so that a PNG, a PDF and an image SVG show the same notes: under the flows and the steps, those a person put over a step above it with the flows they meet; nothing out of an export.

import { ViewportPortal } from '@xyflow/react';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { copiedWhole } from '../export/capture.ts';
import { flowsOver, type SvgAnalysis } from '../export/svg.ts';
import { notesOf } from '../export/svgNotes.ts';
import { analysisMarksOf } from '../model/analysis.ts';
import type { MapLayout } from '../model/mapLayout.ts';
import { keepNotes, layoutNotes, type NotesLayout, type NoteView } from '../model/noteLayout.ts';
import type { TextMeasure } from '../model/textSize.ts';
import { analysisLook, noteLook, svgLook } from '../state/actions/exports.ts';
import { useEditor, useMapState } from '../state/EditorContext.tsx';
import type { Schema } from '../../../api/client.ts';
import { NoteDrawing } from './NoteDrawing.tsx';
import { capturing } from './useExport.ts';

/**
 * The notes of the image being captured: every one of the map, or those of the steps of a selection and of the flows
 * between them, where they stand on the whole map; null out of a capture, and when the export hides them.
 */
export function useExportNotes(map: Schema<'MapView'>, layout: MapLayout, language: string, measure: TextMeasure): NotesLayout | null {
  const wanted = useMapState((state) => capturing(state) && state.exporting?.notes === true);
  const steps = useMapState((state) => (capturing(state) ? state.exporting?.steps : undefined));
  return useMemo(() => {
    const notes = wanted ? layoutNotes(map.notes, layout, language, measure) : null;
    if (notes === null || steps === undefined) return notes;
    const chosen = new Set(steps);
    const flows = layout.flows.filter(({ route }) => chosen.has(route.sourceId) && chosen.has(route.targetId));
    const between = new Set(flows.map((figure) => figure.route.id));
    return keepNotes(notes, flows, (note: NoteView) => (note.step_id !== null && chosen.has(note.step_id)) || (note.flow_id !== null && between.has(note.flow_id)));
  }, [wanted, steps, map.notes, layout, language, measure]);
}

/** Nothing out of an export, nor for a map whose notes are hidden. */
export function ExportNotes({ map, layout, notes, language }: { map: Schema<'MapView'>; layout: MapLayout; notes: NotesLayout | null; language: string }) {
  const { i18n } = useTranslation();
  const editor = useEditor();
  if (notes === null) return null;
  const drawn = { layout: notes, look: noteLook() };
  const languages = { shown: language, ui: i18n.language };
  const over = notesOf(drawn, true, languages);
  const analysis: SvgAnalysis | null = editor.preferences.getState().showAnalysis ? { marks: analysisMarksOf(map.value_stream, map.steps), look: analysisLook() } : null;
  const met = layout.flows.filter((figure) => notes.crossing.has(figure.route.id));
  return (
    <ViewportPortal>
      <NoteDrawing silent drawn={copiedWhole} className="export-notes export-notes--under" language={language} pieces={notesOf(drawn, false, languages).join('')} />
      {over.length > 0 && <NoteDrawing silent drawn={copiedWhole} className="export-notes export-notes--over" language={language} pieces={[...over, ...flowsOver({ look: svgLook(), analysis }, met)].join('')} />}
    </ViewportPortal>
  );
}
