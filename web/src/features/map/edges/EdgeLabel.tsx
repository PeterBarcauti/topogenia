// EdgeLabel.tsx
// The label of a flow in the box the routing placed: its text, shown to translate when it is not written in the language shown (ADR 083), the share of its cases under the value stream layer (spec 14.5), the document icon with the count, their names on hover (B-3.4-35 to B-3.4-39); faded with its flow.

import { EdgeLabelRenderer, useReactFlow } from '@xyflow/react';
import { FileText } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { factSeparator, listed } from '../../../shared/i18n/assembly.ts';
import type { Translate } from '../../../shared/i18n/i18n.ts';
import { useTextLanguage } from '../../../shared/i18n/textLanguage.ts';
import { Icon } from '../../../shared/ui/Icon.tsx';
import type { FlowEdge, MapNode } from '../canvas/flowElements.ts';
import { EDGE_LABEL } from '../model/geometry/constants.ts';
import type { Rect } from '../model/geometry/grid.ts';
import type { FlowShareText } from '../model/valueStream.ts';
import { useMapLanguage } from '../state/EditorContext.tsx';

/**
 * The share after the text, in the same line as the routing measured it (« non · 15 % », `labelWithShare`): the remainder
 * of a decision in italics, an unknown share in the warning colour. Its separator is of the texts the label was measured in
 * when given (a presentation, in the language shown), else of the interface; its help, a tooltip, of the interface.
 */
function Share({ share, after, texts }: { share: FlowShareText; after: boolean; texts: Translate | undefined }) {
  const { t } = useTranslation();
  const help = t(share.unknown ? 'stream.share.unknown' : share.remainder ? 'stream.share.remainder' : 'stream.share.entered');
  const classes = ['edge-share', share.remainder && 'is-remainder', share.unknown && 'is-unknown'].filter(Boolean).join(' ');
  return <>{after && factSeparator(texts ?? t)}<span className={classes} title={help} data-testid="edge-share">{share.text}</span></>;
}

/** The language of the text of a flow: that of its start step while it is not written in the language shown, else the language shown (A-2.14-06). */
function useTextOfFlow(id: string, untranslated: boolean): string | undefined {
  const flow = useReactFlow<MapNode, FlowEdge>();
  const shown = useMapLanguage();
  const tag = useTextLanguage();
  const start = flow.getNode(flow.getEdge(id)?.source ?? '');
  return tag(untranslated && start?.type === 'step' ? start.data.figure.step.source_language : shown);
}

export function EdgeLabel({ id, box, text, untranslated = false, documents, share = null, faded = false, texts }: {
  id: string; box: Rect; text: string; untranslated?: boolean; documents: readonly string[]; share?: FlowShareText | null; faded?: boolean; texts?: Translate | undefined;
}) {
  const { t } = useTranslation();
  const lang = useTextOfFlow(id, untranslated);
  const names = t('map.flow_documents', { count: documents.length, names: listed(documents, t) });
  return (
    <EdgeLabelRenderer>
      <div className={`edge-label nodrag nopan${faded ? ' is-faded' : ''}`} style={{ transform: `translate(${String(box.x)}px, ${String(box.y)}px)`, width: box.width, height: box.height }}
        data-testid={`edge-label-${id}`} data-flow-id={id}>
        {(text !== '' || share !== null) && (
          <span className="edge-label-text">
            {text !== '' && <span className={untranslated ? 'untranslated' : undefined} lang={lang}>{text}</span>}
            {share !== null && <Share share={share} after={text !== ''} texts={texts} />}
          </span>
        )}
        {documents.length > 0 && (
          <span className="edge-documents" role="img" aria-label={names} title={names} data-testid="edge-documents">
            <Icon icon={FileText} size={EDGE_LABEL.iconSize} strokeWidth={2.25} />
            {documents.length}
          </span>
        )}
      </div>
    </EdgeLabelRenderer>
  );
}
