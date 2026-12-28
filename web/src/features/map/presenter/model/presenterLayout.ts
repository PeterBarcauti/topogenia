// presenterLayout.ts
// Lays a map out for the stage of a presentation (F-125): no value-stream cartouches under the steps or on the lanes, while keeping the case share on the exit arrows of gateways (« oui · 85 % ») and sizing their label boxes to fit.

import type { Schema } from '../../../../api/client.ts';
import type { Translate } from '../../../../shared/i18n/i18n.ts';
import { chosenRouteOf } from '../../model/flowRoutes.ts';
import { bandOf, UNDER_STEP } from '../../model/geometry/constants.ts';
import type { RoutingFlow } from '../../model/geometry/routing/model.ts';
import { layoutFlows } from '../../model/geometry/routing/routing.ts';
import { gridOfMap, type LaneRows } from '../../model/gridShape.ts';
import { flowText, labelWithShare, layoutMap, routingStepOf, type FlowFigure, type MapLayout } from '../../model/mapLayout.ts';
import { edgeLabelSize, type TextMeasure } from '../../model/textSize.ts';
import { flowShareOf, type FlowShareText } from '../../model/valueStream.ts';

type MapView = Schema<'MapView'>;

function raciTopOf(frequency: boolean, labelHeight: number | undefined): number {
  const label = labelHeight === undefined ? 0 : UNDER_STEP.gatewayLabel + labelHeight;
  return Math.max(label, frequency ? UNDER_STEP.frequencyTop + UNDER_STEP.frequencyHeight : 0) + UNDER_STEP.gap;
}

/**
 * Lays out the map for a presentation: `valueStream` stays false so no cartouche hangs under any step, yet gateway exits
 * whose share is known by the core carry their share text and a label box wide enough for both label and share (F-125).
 */
export function layoutPresentedMap(map: MapView, language: string, measure: TextMeasure, t: Translate, rows: LaneRows = {}): MapLayout {
  const base = layoutMap(map, language, measure, null, rows);
  const shares = new Map<string, FlowShareText>();
  for (const flow of map.flows) {
    const share = flowShareOf(map, flow.id, language);
    if (share !== null) shares.set(flow.id, share);
  }
  if (shares.size === 0) return base;
  const below = bandOf(false);
  const grid = gridOfMap(map, { below, rows });
  const stepsById = new Map(base.steps.map((figure) => [figure.step.id, figure]));
  const routingSteps = base.steps.map((figure) => routingStepOf(figure.step, figure.label, measure));
  const labelHeights = new Map(routingSteps.map((step) => [step.id, step.below?.height]));
  const routingFlows: RoutingFlow[] = [];
  for (const flow of map.flows) {
    const source = stepsById.get(flow.source_step_id);
    if (source === undefined || !stepsById.has(flow.target_step_id)) continue;
    const text = flowText(flow, source.step, language);
    const share = shares.get(flow.id) ?? null;
    const route = chosenRouteOf(flow.route);
    routingFlows.push({
      id: flow.id,
      sourceId: flow.source_step_id,
      targetId: flow.target_step_id,
      label: edgeLabelSize(labelWithShare(text, share, t), flow.documents.length, measure),
      ...(route === undefined ? {} : { route }),
    });
  }
  const { flows: routes, under } = layoutFlows({
    lanes: grid.lanes.map((id) => ({ id, order: grid.rank.get(id) ?? 0, rows: grid.rows.get(id) ?? 1 })),
    steps: routingSteps,
    flows: routingFlows,
    below,
  });
  const baseFlows = new Map(base.flows.map((flow) => [flow.route.id, flow]));
  return {
    ...base,
    steps: base.steps.map((figure) => ({
      ...figure,
      under: under.get(figure.step.id) ?? figure.under,
      raciTop: raciTopOf(figure.macro && figure.step.sheet.frequency !== null, labelHeights.get(figure.step.id)),
    })),
    flows: routes.map((route): FlowFigure => {
      const previous = baseFlows.get(route.id);
      return {
        route,
        text: previous?.text ?? '',
        untranslated: previous?.untranslated ?? false,
        documents: previous?.documents ?? [],
        documentNames: previous?.documentNames ?? [],
        share: shares.get(route.id) ?? null,
      };
    }),
  };
}
