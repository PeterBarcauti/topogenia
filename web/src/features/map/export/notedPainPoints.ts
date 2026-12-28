// notedPainPoints.ts
// The pain points the team noted, as the report told by the AI lists them, in the language shown (3.6, lot 13): the host gives them as they were written, without their translations, which the map carries for the open ones and the action plan for all; a pain point takes those of the same code only where its text is still the text translated, else it stays as it was written. Pure: no request, no store.

import type { Schema } from '../../../api/client.ts';
import { mapInLanguage } from './translatedMap.ts';
import { planInLanguage } from './translatedTexts.ts';

type Noted = Schema<'AssistantReportView'>['noted'][number];

/** The texts of pain points in the language shown, each under its code and the very text it translates. */
export type NotedTexts = ReadonlyMap<string, string>;

const keyOf = (point: { readonly code: string; readonly description: string }): string => JSON.stringify([point.code, point.description]);

/** Those the steps of the map carry: the pain points not dealt with yet. */
export function textsOfMap(map: Schema<'MapView'>, shown: string): NotedTexts {
  const turned = mapInLanguage(map, shown).steps.flatMap((step) => step.markers.pain_points);
  return new Map(map.steps.flatMap((step) => step.markers.pain_points).map((point, rank) => [keyOf(point), turned[rank]?.description ?? point.description] as const));
}

/** Those of an action plan, whatever their status. */
export function textsOfPlan(plan: Schema<'ActionPlanView'>, shown: string): NotedTexts {
  const turned = planInLanguage(plan, shown).lines;
  return new Map(plan.lines.map((line, rank) => [keyOf(line), turned[rank]?.description ?? line.description] as const));
}

/** Whether every pain point noted has its text there. */
export const holdsAll = (noted: readonly Noted[], texts: NotedTexts): boolean => noted.every((point) => texts.has(keyOf(point)));

/** The pain points noted with their texts in the language shown, as they were written where it is not there. */
export const notedInLanguage = (noted: readonly Noted[], texts: NotedTexts): Noted[] =>
  noted.map((point) => ({ ...point, description: texts.get(keyOf(point)) ?? point.description }));
