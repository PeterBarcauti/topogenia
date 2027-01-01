// streamMaps.ts
// Fictitious maps under the value stream layer for the tests of its cartouches: the figures of a step, a map whose every step is quantified, the decision reached by a flow back across its cartouche.

import type { Schema } from '../api/client.ts';
import { flowOf, laneOf, mapOf, stepOf, streamOf } from './maps.ts';

type MapView = Schema<'MapView'>;
type StepStream = Schema<'StepStream'>;

/** The figures of a step: 40 cases a month, 4 minutes of work, an hour of lead time, people at 0.01 full-time equivalent. */
export const stepStream = (id: string, overrides: Partial<StepStream> = {}): StepStream => ({
  step_id: id, throughput: 40, entry: null, entry_volume: null, inflows: [], opened_by: null, executions: 40, basis: 'per_case', work_minutes: 4, work_origin: 'sheet',
  lead_hours: 1, lead_origin: 'sheet', expected_lead_hours: 1, work_per_case_minutes: 4, charge_hours: 2, fte: 0.01, human: true, from_draft: false, ...overrides,
});

/** A map with the figures of each of its steps, those given for a step in the place of the usual ones. */
export const quantified = (map: MapView, figures: Readonly<Record<string, Partial<StepStream>>> = {}): MapView =>
  ({ ...map, value_stream: streamOf({ steps: Object.fromEntries(map.steps.map((step) => [step.id, stepStream(step.id, figures[step.id])])) }) });

/**
 * The case seen at the end of the 3.6: a decision whose flow back comes from a step further right on a line under it and
 * reaches its bottom point by the free band under its line, where its cartouche hangs under its label.
 */
export const flowBackMap = (): MapView => mapOf({
  lanes: [laneOf('l1', 0), laneOf('l2', 1)],
  steps: [stepOf('a', 'l1', 0), stepOf('g', 'l1', 1, { type: 'decision', label: 'Conforme ?' }), stepOf('b', 'l1', 2), stepOf('c', 'l2', 3)],
  flows: [flowOf('f1', 'a', 'g'), flowOf('f2', 'g', 'b', { label: 'oui' }), flowOf('f3', 'b', 'c'), flowOf('back', 'c', 'g')],
});
