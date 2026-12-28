// ComparisonSide.tsx
// One side of the comparison of two states (ADR 130): its title, then its map read only in its own React Flow (nothing moved, chosen nor deleted), the changes of that side marked by a class on the elements that exist; a map absent from that side said, the wait said after 300 ms, a refusal said in place of the map.

import { useEffect, useMemo } from 'react';
import { ConnectionMode, ReactFlow, ReactFlowProvider, useReactFlow, ViewportPortal } from '@xyflow/react';
import { useTranslation } from 'react-i18next';
import { useStore } from 'zustand';
import type { Schema } from '../../../api/client.ts';
import { ArrowMarker } from '../../map/canvas/ArrowMarker.tsx';
import { flowElements, VIEW_ONLY, type FlowEdge, type MapNode } from '../../map/canvas/flowElements.ts';
import { useTextMeasure } from '../../map/canvas/useTextMeasure.ts';
import { EDGE_TYPES } from '../../map/edges/RoutedEdge.tsx';
import { geometryCssVariables, MAX_ZOOM } from '../../map/model/geometry/constants.ts';
import { layoutMap } from '../../map/model/mapLayout.ts';
import { LaneBackground } from '../../map/nodes/LaneBackground.tsx';
import { StepNodeView } from '../../map/nodes/StepNode.tsx';
import { useEditor, useMapLanguage } from '../../map/state/EditorContext.tsx';
import type { MapRef, StateDifference, StateMapView } from '../api/milestonesApi.ts';
import { codeNumber, markedElements, marksOf } from '../model/differences.ts';
import type { Loading } from '../model/useComparison.ts';
import type { ShowTarget } from './ChangeList.tsx';

const NODE_TYPES = { step: StepNodeView, lane: LaneBackground };

/** The lowest zoom of a side: the whole of a large map. */
const SIDE_MIN_ZOOM = 0.05;

export interface ComparisonSideProps {
  readonly side: 'before' | 'after';
  /** « Before: … » or « After: … ». */
  readonly title: string;
  readonly reading: Loading<StateMapView>;
  /** The map shown does not exist on this side: it was not asked. */
  readonly absent: boolean;
  /** The differences once compared, null meanwhile: nothing is marked before them. */
  readonly difference: StateDifference | null;
  readonly map: MapRef;
  readonly waiting: boolean;
  /** A detailed step double-clicked: both sides go down into it, by the number of its code. */
  readonly onDive: (parentStep: number) => void;
  /** The element a line of the panel shows on this side, with the rank of the gesture (the same line clicked again frames it again). */
  readonly shown: { readonly target: ShowTarget; readonly gesture: number } | null;
}

/** The nodes and the element of the page of what a line shows: a step, a lane, or a flow framed by its two steps. */
function placeOf(view: Schema<'MapView'>, target: ShowTarget): { nodes: string[]; element: string } | null {
  const step = (number: number) => view.steps.find((candidate) => codeNumber(candidate.code) === number)?.id;
  if (target.kind === 'lane') {
    const lane = view.lanes.find((candidate) => codeNumber(candidate.code) === target.number);
    return lane === undefined ? null : { nodes: [`lane:${lane.id}`], element: `rf__node-lane:${lane.id}` };
  }
  const source = step(target.number);
  if (source === undefined) return null;
  if (target.kind === 'step') return { nodes: [source], element: `rf__node-${source}` };
  const end = step(target.target);
  const flow = view.flows.find((candidate) => candidate.source_step_id === source && candidate.target_step_id === end);
  return flow === undefined || end === undefined ? null : { nodes: [source, end], element: `rf__edge-${flow.id}` };
}

/** Frames the element shown and gives it the focus, once its map is drawn. */
function useShown(view: Schema<'MapView'>, side: 'before' | 'after', shown: ComparisonSideProps['shown']): void {
  const flow = useReactFlow();
  useEffect(() => {
    if (shown === null) return;
    const place = placeOf(view, shown.target);
    if (place === null) return;
    // The frame is read from the nodes as placed, not asked of fitView by their names: a side draws its nodes at a size given, which the
    // library never measures, and its fitView leaves out a node it has not measured (the view then went to the origin of the map).
    void flow.fitBounds(flow.getNodesBounds(place.nodes), { padding: 0.1, duration: 0 }).then(() => (flow.getZoom() > 1 ? flow.zoomTo(1, { duration: 0 }) : true));
    const element = document.querySelector<HTMLElement | SVGElement>(`[data-testid="comparison-${side}-canvas"] [data-testid="${place.element}"]`);
    element?.setAttribute('tabindex', '-1');
    element?.focus();
  }, [flow, view, side, shown]);
}

/** The map of a side, read only, its changes marked. */
function SideFlow({ view, difference, side, map, onDive, shown }: {
  view: Schema<'MapView'>; difference: StateDifference | null; side: 'before' | 'after'; map: MapRef; onDive: (step: number) => void; shown: ComparisonSideProps['shown'];
}) {
  const editor = useEditor();
  const showCodes = useStore(editor.preferences, (state) => state.showCodes);
  const language = useMapLanguage();
  const measure = useTextMeasure();
  const layout = useMemo(() => layoutMap(view, language, measure), [view, language, measure]);
  useShown(view, side, shown);
  const { nodes, edges } = useMemo(() => {
    // The frame of a dissolution is a tool of the edition, left out as on the stage of a presentation.
    const drawn = flowElements(layout, { ...VIEW_ONLY, showCodes });
    const kept = drawn.nodes.filter((node) => node.type !== 'frame');
    return difference === null ? { nodes: kept, edges: drawn.edges } : markedElements(kept, drawn.edges, view, marksOf(difference, side, map));
  }, [layout, showCodes, difference, view, side, map]);
  return (
    <div className="map-canvas comparison-flow" style={geometryCssVariables()} data-testid={`comparison-${side}-canvas`}>
      <ReactFlow<MapNode, FlowEdge> nodes={nodes} edges={edges} nodeTypes={NODE_TYPES} edgeTypes={EDGE_TYPES} minZoom={SIDE_MIN_ZOOM} maxZoom={MAX_ZOOM} fitView
        nodesDraggable={false} nodesConnectable={false} elementsSelectable={false} nodesFocusable={false} edgesFocusable={false} zoomOnDoubleClick={false}
        connectionMode={ConnectionMode.Loose}
        deleteKeyCode={null} selectionKeyCode={null} multiSelectionKeyCode={null} panActivationKeyCode={null} zoomActivationKeyCode={null}
        onNodeDoubleClick={(_, node) => {
          if (node.type !== 'step') return;
          const step = view.steps.find((candidate) => candidate.id === node.id);
          const number = codeNumber(step?.code);
          if (step?.sub_map_id !== null && step?.sub_map_id !== undefined && number !== null) onDive(number);
        }}
        proOptions={{ hideAttribution: true }}>
        <ViewportPortal><ArrowMarker /></ViewportPortal>
      </ReactFlow>
    </div>
  );
}

/** What a side shows in place of its map: absent, waiting, refused. */
function SideNote({ side, text, alert = false }: { side: 'before' | 'after'; text: string; alert?: boolean }) {
  return <p className={alert ? 'comparison-side-note message-error' : 'comparison-side-note'} role={alert ? 'alert' : undefined} data-testid={`comparison-${side}-note`}>{text}</p>;
}

export function ComparisonSide({ side, title, reading, absent, difference, map, waiting, onDive, shown }: ComparisonSideProps) {
  const { t } = useTranslation();
  // A detailed map the host does not find on this side is a map absent from it, not a failure of the view (contract 5).
  const missing = absent || (reading.state === 'failed' && reading.code === 'INTROUVABLE' && map.parent_step !== null);
  let body;
  if (missing) body = <SideNote side={side} text={t('comparison.map_absent')} />;
  else if (reading.state === 'failed') body = <SideNote side={side} text={reading.message} alert />;
  else if (reading.state === 'ready') {
    body = <ReactFlowProvider><SideFlow view={reading.value.view} difference={difference} side={side} map={map} onDive={onDive} shown={shown} /></ReactFlowProvider>;
  } else body = null;
  return (
    <section className={`comparison-side comparison-side--${side}`} aria-label={title} aria-busy={reading.state === 'loading' || waiting} data-testid={`comparison-${side}`}>
      <h2 className="comparison-side-title" data-testid={`comparison-${side}-title`}>{title}</h2>
      <div className="comparison-side-body">
        {/* The map of a side comes apart from the comparison: while the comparison is computed, each side says it waits. */}
        {waiting && <p className="comparison-waiting" role="status" data-testid={`comparison-${side}-waiting`}>{t('comparison.waiting')}</p>}
        {body}
      </div>
    </section>
  );
}
