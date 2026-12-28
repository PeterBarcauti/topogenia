// detailedTranslations.ts
// A fictional project of the 3.6 to translate, every kind of text among them in the reading order of the host: two steps with the sheet, the operation, the document, the pain point and the note of the first, a flow with its note, the texts of the map and of the project; its comments of presentation beside, as the host gives them (lot 13, cadrage 3.2 and 6.2).

import type { Schema } from '../api/client.ts';
import { commentOf, FLOW, flowCommentOf, PROJECT, STEP } from './translations.ts';

type Text = Schema<'TranslatableText'>;

/** The identifier of a record of the sample, by its rank. */
export const idOf = (rank: number): string => `0192f0a0-0000-7000-8000-0000000001${String(rank).padStart(2, '0')}`;

export const SHEET = idOf(1);
export const OPERATION = idOf(2);
export const DOCUMENT = idOf(3);
export const PAIN_POINT = idOf(4);
export const STEP_NOTE = idOf(5);
export const SECOND_STEP = idOf(6);
export const FLOW_NOTE = idOf(7);
export const LANE = idOf(8);
export const TOOL = idOf(9);
export const MAP = idOf(10);
const MAP_PAIN_POINT = idOf(11);
const MAP_NOTE = idOf(12);

/** A text with its English of today: typed by hand, automatic, or typed by hand and « to review ». */
export function textOf(type: Text['type'], id: string, field: Text['field'], code: string, context: string, original: string, english?: readonly [string, 'manual' | 'auto', 'stale'?]): Text {
  const sources = (english === undefined ? {} : { en: english[1] }) as Text['sources'];
  return { type, id, field, code, context, language: 'fr', original, translations: english === undefined ? {} : { en: english[0] }, sources, stale: english?.[2] === undefined ? [] : ['en'] };
}

const FIRST = ['VIS-E001', 'Visites / Commercial'] as const;
const BETWEEN = ['VIS-E001 > VIS-E002', 'Saisir la commande > Valider'] as const;

/** Every text of the project, in the order the host lists them (`TranslationCatalog.Texts`). */
export const everyText = (): readonly Text[] => [
  textOf('project', PROJECT, 'name', 'VIS', '', 'Visites', ['Visits', 'manual']),
  textOf('project', PROJECT, 'description', 'VIS', '', 'Suivre les visites.'),
  textOf('lane', LANE, 'name', 'VIS-C01', 'Visites', 'Commercial', ['Sales', 'auto']),
  textOf('step', STEP, 'label', ...FIRST, 'Saisir la commande', ['Enter the order', 'manual']),
  textOf('sheet', SHEET, 'actor', ...FIRST, 'Assistante', ['Assistant', 'auto']),
  textOf('sheet', SHEET, 'purpose', ...FIRST, 'Enregistrer la commande.', ['Record the order.', 'manual', 'stale']),
  textOf('sheet', SHEET, 'free_text', ...FIRST, 'Première ligne.\nSeconde ligne.'),
  textOf('operation', OPERATION, 'text', 'VIS-E001 #1', FIRST[1], 'Ouvrir le portail'),
  textOf('document', DOCUMENT, 'name', ...FIRST, 'Devis'),
  textOf('pain_point', PAIN_POINT, 'description', 'VIS-I01', FIRST[1], 'Double saisie'),
  textOf('pain_point', PAIN_POINT, 'action', 'VIS-I01', FIRST[1], 'Relier les deux outils'),
  textOf('note', STEP_NOTE, 'text', ...FIRST, 'Voir avec le magasin'),
  textOf('step', SECOND_STEP, 'label', 'VIS-E002', 'Visites / Responsable', 'Valider'),
  textOf('flow', FLOW, 'label', ...BETWEEN, 'oui'),
  textOf('note', FLOW_NOTE, 'text', ...BETWEEN, 'À confirmer'),
  textOf('summary', MAP, 'label', 'VIS', 'Visites', 'De la demande à la visite.'),
  textOf('pain_point', MAP_PAIN_POINT, 'description', 'VIS-I02', '', 'Trop de courriels'),
  textOf('note', MAP_NOTE, 'text', 'VIS', 'Visites', 'Atelier du lundi'),
  textOf('tool', TOOL, 'name', '', '', 'Portail client'),
];

/** The comment of presentation of the second step, without a translation. */
export const secondComment = (): Schema<'CommentText'> => ({
  step_id: SECOND_STEP, code: 'VIS-E002', context: 'Visites / Responsable', language: 'fr', original: 'Le responsable valide.', translations: {}, sources: {},
});

/** The project as the host lists it for a scope: its texts, then its comments of presentation apart, those of the steps then that of the flow. */
export function detailedTexts(scope = 'all', texts: readonly Text[] = everyText()): Schema<'TranslationList'> {
  return {
    project_id: PROJECT, project_code: 'VIS', scope, languages: ['fr', 'en'], texts: [...texts],
    comments: [commentOf(), secondComment()], flow_comments: [flowCommentOf()],
  };
}
