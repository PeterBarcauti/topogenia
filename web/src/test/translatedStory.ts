// translatedStory.ts
// A French map told in a presentation, in a video and on slides, translated into Japanese but two texts (lot 13): one fact a step, so that each stop says one sentence; a pain point and a document translated, a pain point and a document left in French, the flows that carry the documents.

import type { Schema } from '../api/client.ts';
import { flowOf, laneOf, mapOf, stepOf } from './maps.ts';

type MapView = Schema<'MapView'>;
type StepView = Schema<'StepView'>;

/** The texts of the story as they were entered in French, and the Japanese of those translated. */
export const STORY = {
  pain: { fr: 'Saisie en double', ja: '二重入力' }, painLeft: 'Relevé en retard',
  document: { fr: 'Bon de commande', ja: '注文書' }, documentLeft: 'Courrier client',
} as const;

const painful = (id: string, description: string, translation?: string): Partial<StepView> => ({
  markers: {
    documents: [], pain_points: [{ pain_point_id: id, code: `VIS-${id}`, description }], pain_point_languages: { [id]: 'fr' },
    pain_point_translations: translation === undefined ? {} : { [id]: { ja: translation } },
  },
});

/** What a step carries beside its label when it has nothing: the host gives the languages and the translations of its pain points all the same. */
const bare: Schema<'StepMarkersView'> = { documents: [], pain_points: [], pain_point_languages: {}, pain_point_translations: {} };

const writing = (id: string, name: string, translations: Readonly<Record<string, string>>): Partial<StepView> => ({
  markers: { ...bare, documents: [{ document_id: id, name, direction: 'output', language: 'fr', translations }] },
});

/** The map of the story: six steps in a row, from its start to its end. */
export const storyMap = (): MapView => mapOf({
  lanes: [laneOf('l1', 0, { name: 'Commercial', translations: { ja: '営業' } })],
  steps: [
    stepOf('s1', 'l1', 0, { type: 'start', label: 'Demande reçue', translations: { ja: '依頼受付' }, markers: bare }),
    stepOf('s2', 'l1', 1, { label: 'Vérifier', translations: { ja: '確認する' }, ...painful('p1', STORY.pain.fr, STORY.pain.ja) }),
    stepOf('s3', 'l1', 2, { label: 'Saisir', translations: { ja: '入力する' }, ...painful('p2', STORY.painLeft) }),
    stepOf('s4', 'l1', 3, { label: 'Classer', translations: { ja: '整理する' }, ...writing('d1', STORY.document.fr, { ja: STORY.document.ja }) }),
    stepOf('s5', 'l1', 4, { label: 'Envoyer', translations: { ja: '送る' }, ...writing('d2', STORY.documentLeft, {}) }),
    stepOf('s6', 'l1', 5, { type: 'end', label: 'Fin', translations: { ja: '終了' }, markers: bare }),
  ],
  flows: [
    flowOf('f1', 's1', 's2'), flowOf('f2', 's2', 's3'), flowOf('f3', 's3', 's4'),
    flowOf('f4', 's4', 's5', { documents: [STORY.document.fr], document_translations: [{ ja: STORY.document.ja }] }),
    flowOf('f5', 's5', 's6', { documents: [STORY.documentLeft], document_translations: [{}] }),
  ],
  languages: { origin: 'fr', total: 12, written: { fr: 12, ja: 10 } },
});

/** The same map without any translation of its pain points and its documents: what a map shown in its own language must stay. */
export const storyWithoutTranslations = (): MapView => {
  const map = storyMap();
  return {
    ...map,
    steps: map.steps.map((step) => ({
      ...step, markers: { ...step.markers, documents: step.markers.documents.map((document) => ({ ...document, translations: {} })), pain_point_translations: {} },
    })),
    flows: map.flows.map((flow) => ({ ...flow, document_translations: flow.documents.map(() => ({})) })),
  };
};
