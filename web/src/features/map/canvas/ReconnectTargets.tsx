// ReconnectTargets.tsx
// The outlines drawn while an end of a flow is dragged (ADR 119): each other step of the map allowed or refused, the one under the pointer aimed, and why a step refused is refused; transient, over the canvas, nothing added to the steps nor to the map.

import { useTranslation } from 'react-i18next';
import type { Schema } from '../../../api/client.ts';
import type { Point } from '../model/geometry/grid.ts';
import type { MapLayout } from '../model/mapLayout.ts';
import { reconnectTargetOf, type FlowEnd, type ReconnectAim } from '../model/reconnectTargets.ts';

const at = (point: Point) => ({ transform: `translate(${String(point.x)}px, ${String(point.y)}px)` });

interface ReconnectTargetsProps {
  readonly map: Schema<'MapView'>;
  readonly layout: MapLayout;
  readonly flowId: string;
  readonly end: FlowEnd;
  /** The step under the pointer, none in the void or near the step of the end held. */
  readonly aim: ReconnectAim | null;
}

/** The outlines of the steps an end dragged may go to or not, and the reason of a refusal under the step aimed. */
export function ReconnectTargets({ map, layout, flowId, end, aim }: ReconnectTargetsProps) {
  const { t } = useTranslation();
  const flow = map.flows.find((item) => item.id === flowId);
  if (flow === undefined) return null;
  const own = end === 'source' ? flow.source_step_id : flow.target_step_id;
  const refusal = aim === null || aim.target === 'allowed' ? null : aim.target === 'loop' ? 'map.reconnect.refused_loop' : 'map.reconnect.refused_duplicate';
  return (
    <>
      {layout.steps.filter((figure) => figure.step.id !== own).map(({ step, box }) => {
        const allowed = reconnectTargetOf(map, flowId, end, step.id) === 'allowed';
        const aimed = aim?.stepId === step.id ? ' is-aimed' : '';
        return (
          <span key={step.id} className={`reconnect-frame ${allowed ? 'is-allowed' : 'is-refused'}${aimed}`} aria-hidden="true" data-testid={`reconnect-frame-${step.id}`}
            style={{ ...at(box), width: box.width, height: box.height }} />
        );
      })}
      {aim !== null && refusal !== null && (
        <span className="reconnect-reason" role="status" data-testid="reconnect-reason" style={at({ x: aim.box.x, y: aim.box.y + aim.box.height })}>{t(refusal)}</span>
      )}
    </>
  );
}
