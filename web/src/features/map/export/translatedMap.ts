// translatedMap.ts
// A map as an export, the presentation and its video read it in the language shown (lot 13, 13.28): the names of its documents and the descriptions of its pain points, which the host gives as they were written with their translations beside, turned towards that language where they are translated, each still saying the language it is in; its lanes, its steps and its flows are named by the layout. Turned twice towards one language, it is the same as once. Pure: no request, no store.

import type { Schema } from '../../../api/client.ts';
import { writtenText } from './translatedTexts.ts';

type MapView = Schema<'MapView'>;
type StepView = Schema<'StepView'>;

/** A step with its documents and its pain points in the language shown. */
function stepInLanguage(step: StepView, shown: string): StepView {
  const { markers } = step;
  const languages = { ...markers.pain_point_languages };
  const painPoints = markers.pain_points.map((point) => {
    const id = point.pain_point_id;
    const { text, language } = writtenText(point.description, markers.pain_point_translations?.[id], languages[id], shown);
    if (language !== undefined) languages[id] = language;
    return { ...point, description: text };
  });
  const documents = markers.documents.map((document) => {
    const { text, language } = writtenText(document.name, document.translations, document.language ?? undefined, shown);
    return { ...document, name: text, ...(language === undefined ? {} : { language }) };
  });
  return { ...step, markers: { ...markers, documents, pain_points: painPoints, pain_point_languages: languages } };
}

/** The map with the names of its documents, on its steps and on its flows, and its pain points in the language shown, else as they were written. */
export const mapInLanguage = (map: MapView, shown: string): MapView => ({
  ...map,
  steps: map.steps.map((step) => stepInLanguage(step, shown)),
  flows: map.flows.map((flow) => ({ ...flow, documents: flow.documents.map((name, index) => writtenText(name, flow.document_translations?.[index], undefined, shown).text) })),
});
