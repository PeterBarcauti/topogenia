// arrival.ts
// The object a map chooses and puts in view once it is shown: a mention of the control that leads to a detailed map names its step or its lane (F-64), a result of the search a flow (ADR 132) or a workshop note (3.6).

import type { Schema } from '../../../api/client.ts';

/** What a mention names on the map it leads to: a step, or a lane by its steps, or a flow (ADR 132); a workshop note, beside the step or the flow that bears it (3.6). */
export interface ArrivalSubject {
  readonly mapId: string;
  readonly stepId: string | null;
  readonly laneId: string | null;
  readonly flowId?: string | null;
  readonly noteId?: string | null;
}

let pending: ArrivalSubject | null = null;

/** Kept until the map named is shown; another mention replaces it, a mention that names nothing forgets it. */
export function focusOnArrival(subject: ArrivalSubject): void {
  pending = [subject.stepId, subject.laneId, subject.flowId, subject.noteId].every((id) => id == null) ? null : subject;
}

/** The subject waiting for this map, given once and forgotten; null for any other map. */
export function takeArrival(mapId: string): ArrivalSubject | null {
  if (pending?.mapId !== mapId) return null;
  const subject = pending;
  pending = null;
  return subject;
}

/** The steps a subject names on its map: its step, or the steps of its lane; none when neither is there. */
export function stepsNamed(map: Schema<'MapView'>, subject: Pick<ArrivalSubject, 'stepId' | 'laneId'>): string[] {
  if (subject.stepId !== null) return map.steps.some((step) => step.id === subject.stepId) ? [subject.stepId] : [];
  return subject.laneId === null ? [] : map.steps.filter((step) => step.lane_id === subject.laneId).map((step) => step.id);
}

/** What a subject chooses on its map and the steps put in view: a flow chosen, the step it leaves in view; else the steps named. */
export interface ArrivalChoice {
  readonly steps: string[];
  readonly flows: string[];
  readonly inView: string[];
}

/** The choice a subject makes on its map: a flow of the map, else the steps it names; nothing when neither is there. */
export function choiceOf(map: Schema<'MapView'>, subject: Pick<ArrivalSubject, 'stepId' | 'laneId' | 'flowId'>): ArrivalChoice {
  const flow = subject.flowId == null ? undefined : map.flows.find((candidate) => candidate.id === subject.flowId);
  if (flow !== undefined) return { steps: [], flows: [flow.id], inView: [flow.source_step_id] };
  const steps = subject.flowId == null ? stepsNamed(map, subject) : [];
  return { steps, flows: [], inView: steps };
}
