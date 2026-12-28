// workbookRows.ts
// The rows of the workbook of the translations before their order: the texts the host lists and the comments of presentation, the same shape for all; the part of the project a workbook holds, the map alone, the sheets, the notes or everything (lot 13, cadrage 6.2).

import type { Schema } from '../../../api/client.ts';

export type TextsToTranslate = Schema<'TranslationList'>;
type Text = Schema<'TranslatableText'>;

/** The type of the row of a comment of presentation: its identifier is its step; not one of the texts of the map (ADR 099 revised). */
export const COMMENT_TYPE = 'presentation_comment';

/** The type of the row of the comment of presentation of a flow: its identifier is its flow, as the row of the label of that flow, whose type is another (ADR 099, lot J10). */
export const FLOW_COMMENT_TYPE = 'flow_presentation_comment';

/** The most rows of a workbook the host takes (`TranslationImport.MaxRows`). */
export const ROWS_MAX = 100_000;

/** A row of the workbook: a text named by its type, its identifier and its field, or a comment of presentation, which has no field. */
export interface WorkbookRow {
  readonly type: string;
  readonly id: string;
  readonly field: Schema<'TranslationField'> | null;
  readonly code: string;
  readonly context: string;
  /** The language of origin of the text, whose column holds the original. */
  readonly language: string;
  readonly original: string;
  readonly translations: Readonly<Record<string, string>>;
  /** Who wrote each translation, by language: `manual`, or a source that is not a person. */
  readonly sources: Readonly<Record<string, string>>;
  /** The languages whose translation is « to review »; a comment has none. */
  readonly stale: readonly string[];
}

export const rowOfText = (text: Text): WorkbookRow => text;

export const rowOfComment = ({ step_id, ...comment }: Schema<'CommentText'>): WorkbookRow => ({ ...comment, type: COMMENT_TYPE, id: step_id, field: null, stale: [] });

export const rowOfFlowComment = ({ flow_id, ...comment }: Schema<'FlowCommentText'>): WorkbookRow => ({ ...comment, type: FLOW_COMMENT_TYPE, id: flow_id, field: null, stale: [] });

/** The comments of presentation a list gives to translate: those of the steps and those of the flows, texts to translate like the others. */
export function commentsIn(list: TextsToTranslate): number {
  return (list.comments ?? []).length + (list.flow_comments ?? []).length;
}

/** The part of the project a workbook holds. */
export type ContentCode = 'map' | 'sheets' | 'notes' | 'all';

export const CONTENTS: readonly ContentCode[] = ['map', 'sheets', 'notes', 'all'];

/** The types of the 3.5, which make the map with the name of the project. */
const MAP_TYPES: readonly Text['type'][] = ['map', 'lane', 'step', 'flow', 'summary'];

/** The part a text belongs to, as the coverage of the host counts it (`TranslationCatalog.PartOf`). */
function partOf(text: Text): ContentCode {
  if (text.type === 'note') return 'notes';
  const map = text.type === 'project' ? text.field === 'name' : MAP_TYPES.includes(text.type);
  return map ? 'map' : 'sheets';
}

/** A list cut to a part of the project; the comments of presentation go with the map, whose steps and flows they present. */
export function contentOf(list: TextsToTranslate, content: ContentCode): TextsToTranslate {
  if (content === 'all') return list;
  const comments = content === 'map' ? {} : { comments: [], flow_comments: [] };
  return { ...list, texts: list.texts.filter((text) => partOf(text) === content), ...comments };
}
