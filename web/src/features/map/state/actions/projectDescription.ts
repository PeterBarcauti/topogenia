// projectDescription.ts
// The description of a project in the language shown (lot 13, 13.28): the project the host gives has it as it was written, without its translations, which its copies carry; read from the copy an export already has, else from the view of a map, which leaves no event of export.

import { api, type Schema } from '../../../../api/client.ts';
import { pmapOf, type PmapProject } from '../../../../shared/pmap.ts';
import { writtenText, type WrittenText } from '../../export/translatedTexts.ts';

/** What the description of a project is read from: its text, the language it is written in. */
type Described = Pick<Schema<'ProjectDetail'>, 'description' | 'source_language'>;

/**
 * The description in the language shown when it is translated, else as it was written; null for a project without one.
 * A project shown in the language it is written in reads nothing more.
 */
export async function projectDescription(project: Described, mapId: string, shown: string, copy: PmapProject | null, signal: AbortSignal): Promise<WrittenText | null> {
  const { description, source_language: source } = project;
  if (description === null || description.trim() === '') return null;
  if (shown === source) return { text: description, language: source };
  const read = copy ?? pmapOf(await api.get('/api/maps/{id}/pmap', { path: { id: mapId }, query: { purpose: 'view' }, signal })).project;
  return writtenText(description, read.description_translations, source, shown);
}
