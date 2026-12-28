// bpmnSource.ts
// The BPMN 2.0 diagram of the map shown, from its copy read by the host (ADR 106): read for the view without any event, read for a .bpmn as an export; in the language the map is shown in, its name and its summary from the .pmap.

import { api, type Schema } from '../../../api/client.ts';
import type { Translate } from '../../../shared/i18n/i18n.ts';
import { isWrittenIn, localizedName } from '../../../shared/i18n/localizedName.ts';
import { textLanguage } from '../../../shared/i18n/textLanguage.ts';
import { pmapOf, type PmapDocument, type PmapMap } from '../../../shared/pmap.ts';
import { writtenText } from '../export/translatedTexts.ts';
import { bpmnOf } from './model/bpmnCompile.ts';
import type { BpmnDefinitions } from './model/bpmnModel.ts';
import { shown } from './model/bpmnText.ts';

/** What the copy is read for: the view (no event) or a .bpmn (an export, with its event). */
export type BpmnPurpose = 'view' | 'bpmn';

/**
 * The copy of the map with the sheets as the person sees them: for a .bpmn, with the maps below it; for the view, the map
 * alone, without the places of its documents (audit of the copy 64, P2-03), its detailed steps known from the map.
 */
export async function readCopy(mapId: string, purpose: BpmnPurpose): Promise<PmapDocument> {
  return pmapOf(await api.get('/api/maps/{id}/pmap', { path: { id: mapId }, query: { purpose } }));
}

/** No step, no lane: the mark of a detail the copy of the view does not carry, which the view never draws (ADR 106). */
const DETAIL_MARK = { lanes: [], steps: [], flows: [] } as const;

/** The copy of the view with its detailed steps marked, as the map knows them: each is drawn as a sub-process with its [+]. */
export function withDetailsOfMap(document: PmapDocument, map: Schema<'MapView'>): PmapDocument {
  const detailed = new Set(map.steps.filter((step) => step.sub_map_id !== null).map((step) => step.code));
  return {
    ...document,
    map: { ...document.map, steps: (document.map.steps ?? []).map((step) => (step.sub_map === undefined && detailed.has(step.id) ? { ...step, sub_map: DETAIL_MARK } : step)) },
  };
}

/** What is asked of the diagram besides its copy. */
export interface BpmnAsked {
  readonly language: string;
  readonly withDetails: boolean;
  readonly withSubProcesses: boolean;
  /** The notes of the workshop left out, at every level. */
  readonly hideNotes: boolean;
  readonly classification: string | null;
  readonly t: Translate;
  /** The title of a rule in the language shown, from the rule set of the project (lot 4); null for a number without a rule. */
  readonly ruleTitle?: ((id: string) => string | null) | undefined;
}

/** Whether a step of the copy, at any level, cites a rule: the rule set is read only then. */
export function citesRules(map: PmapMap): boolean {
  return (map.steps ?? []).some((step) => (step.sheet?.rules ?? []).length > 0 || (step.sub_map !== undefined && citesRules(step.sub_map)));
}

/** The diagram of the map shown: its name in the language shown, its summary from its copy when it describes it. */
export function diagramOfMap(map: Schema<'MapView'>, document: PmapDocument, asked: BpmnAsked): BpmnDefinitions {
  const origin = document.project.language ?? asked.language;
  const summary = document.map.summary === undefined ? null : shown(document.map.summary.text, document.map.summary.translations, origin, asked.language).text;
  return bpmnOf(document, {
    language: asked.language, withSubProcesses: asked.withSubProcesses, withDetails: asked.withDetails, hideNotes: asked.hideNotes, classification: asked.classification, summary,
    mapTitle: localizedName({ name: map.name, source_language: map.source_language, name_translations: map.translations }, asked.language),
    exporterVersion: __APP_VERSION__, t: asked.t, ruleTitle: asked.ruleTitle,
  });
}

/** The language each text of the view is written in, as the browser needs it: nothing where it is the language of the page. */
export interface BpmnLanguages {
  /** The name of the map, written on the pool. */
  readonly map: string | undefined;
  /** The name of a lane, by its code. */
  readonly lane: (code: string) => string | undefined;
  /** The name of a step and the label of the flows that leave it, by its code. */
  readonly step: (code: string) => string | undefined;
  /** The name of a document as it is written: the language shown when it is translated, else the one it was entered in. */
  readonly document: (name: string) => string | undefined;
  /** The note of the pain points of a step, by its text: the language of the pain point whose description it is, else of the longest one it holds. */
  readonly note: (text: string) => string | undefined;
  /** A note of the workshop, by its text as it is written. */
  readonly workshop: (text: string) => string | undefined;
}

/** The language of the pain point a note is about: the one whose description is the text, else the longest description the text holds; none when it holds none. */
function noteLanguage(points: readonly { readonly description: string; readonly language: string }[], text: string): string | undefined {
  const held = points.filter((point) => point.description !== '' && text.includes(point.description));
  const exact = held.find((point) => point.description === text);
  return (exact ?? held.reduce<(typeof held)[number] | undefined>((longest, point) => (longest === undefined || point.description.length > longest.description.length ? point : longest), undefined))?.language;
}

/**
 * The languages of the texts of the view, read on the map shown, by the code of each lane and each step, without touching
 * the .pmap, which carries only the language of the project (decision 148, B8). A name is written in the language shown when
 * it is entered or translated in it, in its own language otherwise (ADR 083); a document, a pain point or a note alike, by
 * its text as it is written (lot 13), the language of the map where the host does not say it. `lang` is left out where the
 * language is that of the page, and where there is none (the rule shared with the screen, `textLanguage`); a note that
 * holds pain points of several languages carries one language only, that of its text or of its longest description.
 */
export function languagesOf(map: Schema<'MapView'>, language: string, page: string): BpmnLanguages {
  const apart = (written: string | null | undefined): string | undefined => textLanguage(written, page);
  const writtenIn = (name: string, own: string, translations: Readonly<Record<string, string>>): string =>
    isWrittenIn({ name, source_language: own, name_translations: translations }, language) ? language : own;
  const lanes = new Map(map.lanes.map((lane) => [lane.code, apart(writtenIn(lane.name, lane.source_language, lane.translations))]));
  const steps = new Map(map.steps.map((step) => [step.code, apart(writtenIn(step.label, step.source_language, step.translations))]));
  const documents = new Map<string, string>();
  const painPoints: { description: string; language: string }[] = [];
  for (const step of map.steps) {
    step.markers.documents.forEach((document) => {
      const name = writtenText(document.name, document.translations, document.language ?? map.source_language, language);
      if (!documents.has(name.text)) documents.set(name.text, name.language ?? map.source_language);
    });
    step.markers.pain_points.forEach((point) => {
      const own = step.markers.pain_point_languages?.[point.pain_point_id] ?? map.source_language;
      const description = writtenText(point.description, step.markers.pain_point_translations?.[point.pain_point_id], own, language);
      painPoints.push({ description: description.text, language: description.language ?? own });
    });
  }
  const notes = new Map((map.notes ?? []).map((note) => writtenText(note.text, note.translations, note.source_language, language)).map((note) => [note.text, note.language ?? map.source_language] as const));
  return {
    map: apart(writtenIn(map.name, map.source_language, map.translations)),
    lane: (code) => lanes.get(code),
    step: (code) => steps.get(code),
    document: (name) => apart(documents.get(name) ?? map.source_language),
    note: (text) => apart(noteLanguage(painPoints, text) ?? map.source_language),
    workshop: (text) => apart(notes.get(text) ?? map.source_language),
  };
}
