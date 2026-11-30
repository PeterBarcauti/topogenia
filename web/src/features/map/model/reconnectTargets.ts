// reconnectTargets.ts
// The steps an end of a flow may be moved to, read on the map (ADR 119, contract B section 7): one rule for the gesture of the mouse and for the dialog of the keyboard; the host stays the judge.

import type { Schema } from '../../../api/client.ts';
import type { Point, Rect } from './geometry/grid.ts';

/** An end of a flow: its departure or its arrival. */
export type FlowEnd = 'source' | 'target';

/**
 * What a step is for an end of a flow: the step already at that end (nothing to send), the other end (a loop, refused by
 * the host as LIEN_REFLEXIF), the end of a flow that already joins the two steps that would remain in that direction (a
 * duplicate, LIEN_DOUBLON), or a step allowed.
 */
export type ReconnectTarget = 'same' | 'loop' | 'duplicate' | 'allowed';

/** What the step given is for the end of the flow given; null for a flow the map does not have. No type of step is refused. */
export function reconnectTargetOf(map: Schema<'MapView'>, flowId: string, end: FlowEnd, stepId: string): ReconnectTarget | null {
  const flow = map.flows.find((item) => item.id === flowId);
  if (flow === undefined) return null;
  const [moved, kept] = end === 'source' ? [flow.source_step_id, flow.target_step_id] : [flow.target_step_id, flow.source_step_id];
  if (stepId === moved) return 'same';
  if (stepId === kept) return 'loop';
  const [source, target] = end === 'source' ? [stepId, kept] : [kept, stepId];
  const joined = map.flows.some((item) => item.id !== flowId && item.source_step_id === source && item.target_step_id === target);
  return joined ? 'duplicate' : 'allowed';
}

/** The steps the end of the flow given may be moved to, in the order of the map; none for a flow the map does not have. */
export const reconnectChoices = (map: Schema<'MapView'>, flowId: string, end: FlowEnd): Schema<'StepView'>[] =>
  map.steps.filter((step) => reconnectTargetOf(map, flowId, end, step.id) === 'allowed');

/** A step drawn in its box, as the layout of the map places it. */
export interface PlacedStep {
  readonly step: { readonly id: string };
  readonly box: Rect;
}

/** The step aimed at by the pointer while an end of a flow is dragged, with what it is for that end, and its box. */
export interface ReconnectAim {
  readonly stepId: string;
  readonly target: ReconnectTarget;
  readonly box: Rect;
}

/**
 * The step whose box holds the pointer, other than the one at the end held (near it, the end changes its side, ADR
 * 091); none in the void, or for a flow the map does not have.
 */
export function reconnectAimAt(map: Schema<'MapView'>, steps: readonly PlacedStep[], flowId: string, end: FlowEnd, pointer: Point): ReconnectAim | null {
  const flow = map.flows.find((item) => item.id === flowId);
  if (flow === undefined) return null;
  const own = end === 'source' ? flow.source_step_id : flow.target_step_id;
  const inside = (box: Rect) => pointer.x >= box.x && pointer.x <= box.x + box.width && pointer.y >= box.y && pointer.y <= box.y + box.height;
  const figure = steps.find((item) => item.step.id !== own && inside(item.box));
  const target = figure === undefined ? null : reconnectTargetOf(map, flowId, end, figure.step.id);
  return figure === undefined || target === null ? null : { stepId: figure.step.id, target, box: figure.box };
}
