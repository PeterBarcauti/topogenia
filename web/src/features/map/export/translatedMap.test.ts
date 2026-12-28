// translatedMap.test.ts
// A map turned towards the language shown (lot 13): its pain points and its documents translated, each saying its language, those not translated as they were written; turned twice it is the same as once, so that the slides, whose map is turned before the timeline turns it again, never change; in the language it was entered in, its texts are untouched.

import type { Schema } from '../../../api/client.ts';
import { flowOf, mapOf, stepOf } from '../../../test/maps.ts';
import { STORY, storyMap } from '../../../test/translatedStory.ts';
import { mapInLanguage } from './translatedMap.ts';

type MapView = Schema<'MapView'>;

/** Every case of a text beside its translations: translated, not, blank, entered in the language shown with a translation in it, entered in another one, of no language said. */
const CASES: readonly { readonly text: string; readonly language: string | undefined; readonly translations: Readonly<Record<string, string>> | undefined }[] = [
  { text: 'Devis', language: 'fr', translations: { ja: '見積書', en: 'Quote' } },
  { text: 'Facture', language: 'fr', translations: {} },
  { text: 'Contrat', language: 'fr', translations: { ja: '  ' } },
  { text: '注文書', language: 'ja', translations: { ja: '別の名前', fr: 'Commande' } },
  { text: 'Lieferschein', language: 'de', translations: { ja: '納品書' } },
  { text: 'Avis', language: undefined, translations: { ja: '通知' } },
  { text: 'Reçu', language: undefined, translations: undefined },
];

function everyCase(): MapView {
  const documents = CASES.map(({ text, language, translations }, index): Schema<'DocumentMarkerView'> => ({
    document_id: `d${String(index)}`, name: text, direction: 'output', ...(language === undefined ? {} : { language }), ...(translations === undefined ? {} : { translations }),
  }));
  const pains = CASES.map(({ text }, index) => ({ pain_point_id: `p${String(index)}`, code: `VIS-I${String(index)}`, description: text }));
  const known = <T,>(of: (one: (typeof CASES)[number]) => T | undefined): Record<string, T> =>
    Object.fromEntries(CASES.flatMap((one, index) => { const value = of(one); return value === undefined ? [] : [[`p${String(index)}`, value]]; }));
  return mapOf({
    steps: [
      stepOf('a', 'l1', 0, { markers: { documents, pain_points: pains, pain_point_languages: known((one) => one.language), pain_point_translations: known((one) => one.translations) } }),
      stepOf('b', 'l1', 1),
    ],
    flows: [flowOf('f1', 'a', 'b', { documents: CASES.map((one) => one.text), document_translations: CASES.map((one) => one.translations ?? {}) })],
  });
}

describe('a map turned towards the language shown', () => {
  it('has its pain points and its documents translated, each with the language it is then in, and those not translated as they were written', () => {
    const { steps, flows } = mapInLanguage(storyMap(), 'ja');
    expect(steps.flatMap(({ markers }) => markers.pain_points.map((point) => [point.description, markers.pain_point_languages?.[point.pain_point_id]]))).toEqual([[STORY.pain.ja, 'ja'], [STORY.painLeft, 'fr']]);
    expect(steps.flatMap(({ markers }) => markers.documents.map((document) => [document.name, document.language]))).toEqual([[STORY.document.ja, 'ja'], [STORY.documentLeft, 'fr']]);
    expect(flows.flatMap((flow) => flow.documents)).toEqual([STORY.document.ja, STORY.documentLeft]);
  });

  it.each(['ja', 'fr', 'en', 'de'])('turned twice towards %s, is the same as turned once, whatever its texts lack', (shown) => {
    for (const map of [storyMap(), everyCase()]) {
      const once = mapInLanguage(map, shown);
      expect(mapInLanguage(once, shown)).toEqual(once);
    }
  });

  it('in the language it was entered in, is the map itself', () => {
    expect(mapInLanguage(storyMap(), 'fr')).toEqual(storyMap());
  });

  it('leaves the map given as it was', () => {
    const map = storyMap();
    mapInLanguage(map, 'ja');
    expect(map).toEqual(storyMap());
  });
});
