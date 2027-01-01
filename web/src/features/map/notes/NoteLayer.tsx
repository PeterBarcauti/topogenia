// NoteLayer.tsx
// The workshop notes on the canvas (3.6, lot 13, task 13.26): each card next to its step or its flow, tied by a thin line, moved by hand; the marks « to check » of the steps and the flows. Nothing of it is in an image of the map, which draws its own.

import { useMemo } from 'react';
import { ViewportPortal, useStore as useFlowStore } from '@xyflow/react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useStore } from 'zustand';
import type { Schema } from '../../../api/client.ts';
import { LEFT_OUT_CLASS } from '../canvas/flowElements.ts';
import { capturing } from '../canvas/useExport.ts';
import type { Point, Rect } from '../model/geometry/grid.ts';
import type { MapLayout } from '../model/mapLayout.ts';
import { flowMark, linkOf, placedNotes, stepMark, type PlacedNote } from '../model/notes.ts';
import { useEditor, useMapState } from '../state/EditorContext.tsx';
import { NoteCard } from './NoteCard.tsx';
import { ReviewBadge } from './ReviewBadge.tsx';
import { useNoteMove, type NoteDraft } from './useNoteMove.ts';

interface LayerProps {
  readonly map: Schema<'MapView'>;
  readonly layout: MapLayout;
}

const at = (point: Point) => ({ transform: `translate(${String(point.x)}px, ${String(point.y)}px)` });
const sized = (box: Rect) => ({ ...at(box), width: box.width, height: box.height });

/** Where a note held would hang if it were dropped: the step outlined, or the header of the map named at the top of the canvas. */
function DropTarget({ draft, layout }: { readonly draft: NoteDraft | null; readonly layout: MapLayout }) {
  const { t } = useTranslation();
  const canvas = useFlowStore((state) => state.domNode);
  if (draft === null) return null;
  const { aim } = draft;
  const box = aim?.kind === 'step' ? layout.steps.find((figure) => figure.step.id === aim.id)?.box : undefined;
  return (
    <>
      {box !== undefined && <span className="note-target" style={sized(box)} data-testid="note-target" />}
      {canvas !== null && createPortal(<p className={aim?.kind === 'map' ? 'note-map-target is-aimed' : 'note-map-target'} data-testid="note-map-target">{t('notes.drop_on_map')}</p>, canvas)}
    </>
  );
}

function CanvasNote({ map, layout, placed }: LayerProps & { readonly placed: PlacedNote }) {
  const { draft, gestures, arrows } = useNoteMove(map, layout, placed);
  const box = draft === null ? placed.box : { ...placed.box, ...draft.corner };
  const link = linkOf(box, placed.object);
  return (
    <>
      {link !== null && (
        <svg className="note-link" width="1" height="1" aria-hidden="true">
          <line x1={link.from.x} y1={link.from.y} x2={link.to.x} y2={link.to.y} />
        </svg>
      )}
      <DropTarget draft={gestures === undefined ? null : draft} layout={layout} />
      <NoteCard map={map} note={placed.note} className={draft === null ? 'note-card' : 'note-card is-held'} style={sized(box)} gestures={gestures} arrows={arrows} />
    </>
  );
}

/** Where the marks « to check » stand: at the upper right corner of the steps (on the upper right side of a gateway), the warning of the layout on their left, at the middle of the flows, over their label when they have one; those of the lanes are in their headers. */
function markedPoints({ map, layout }: LayerProps): readonly { readonly id: string; readonly point: Point }[] {
  const steps = new Set(map.steps.filter((step) => step.needs_review).map((step) => step.id));
  const flows = new Set(map.flows.filter((flow) => flow.needs_review).map((flow) => flow.id));
  if (steps.size + flows.size === 0) return [];
  return [
    ...layout.steps.filter((figure) => steps.has(figure.step.id)).map(({ step, box }) => ({ id: step.id, point: stepMark(step.type, box) })),
    ...layout.flows.filter(({ route }) => flows.has(route.id)).map(({ route }) => ({ id: route.id, point: flowMark(route) })),
  ];
}

/**
 * The layer over the steps. An image of the map draws the notes itself: this one is taken away while it is captured, and
 * its element bears the class the capture leaves out, so that a note is never drawn twice.
 */
export function NoteLayer({ map, layout }: LayerProps) {
  const editor = useEditor();
  const exporting = useMapState(capturing);
  const hidden = useStore(editor.preferences, (state) => state.hideNotes);
  const placed = useMemo(() => (hidden || exporting ? [] : placedNotes(map, layout)), [map, layout, hidden, exporting]);
  if (exporting) return null;
  const marks = markedPoints({ map, layout });
  if (marks.length + placed.length === 0) return null;
  return (
    <ViewportPortal>
      <div className={`note-layer ${LEFT_OUT_CLASS}`} data-testid="note-layer">
        {marks.map(({ id, point }) => <span key={id} className="review-mark" style={at(point)}><ReviewBadge testId={`review-${id}`} /></span>)}
        {placed.map((item) => <CanvasNote key={item.note.id} map={map} layout={layout} placed={item} />)}
      </div>
    </ViewportPortal>
  );
}
