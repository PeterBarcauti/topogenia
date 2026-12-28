// cargo.ts
// The language of the label of the documents a flow carries beside the light of a passage (ADR 097, lot 13), read the same way by the stage of a presentation and by its video, so that the characters several writings share take the forms of that language.

import type { Schema } from '../../../../api/client.ts';
import type { MapLayout } from '../../model/mapLayout.ts';

/** A language as the view gives it: trimmed, and the fallback when it is empty, blank or not given. */
export function languageOr(language: string | null | undefined, fallback: string): string {
  const own = language?.trim() ?? '';
  return own === '' ? fallback : own;
}

/** What a story tells of its map: the map in the language shown, laid out, and that language. */
interface Told {
  readonly map: Pick<Schema<'MapView'>, 'source_language' | 'steps'>;
  readonly layout: Pick<MapLayout, 'flows'>;
  readonly language: string;
}

/**
 * The language of the label of the documents a flow carries: that of the marker of its first document when the view gives it
 * (the language shown once the name is translated), else that of the map. One label has one language: documents of several
 * languages carry the first one's (limit).
 */
export function cargoLanguage({ map, layout, language }: Told, flowId: string): string {
  const mapLanguage = languageOr(map.source_language, language);
  const first = layout.flows.find((figure) => figure.route.id === flowId)?.documents.find((name) => name.trim() !== '');
  if (first === undefined) return mapLanguage;
  for (const step of map.steps) {
    const marker = step.markers.documents.find((document) => document.name === first);
    if (marker !== undefined) return languageOr(marker.language, mapLanguage);
  }
  return mapLanguage;
}
