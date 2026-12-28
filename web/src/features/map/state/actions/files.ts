// files.ts
// What the File menu of the map does: the copy of the project downloaded, the copy of the map shown saved (F-208), each on option for the version 3.5 (3.6), the project to replace read before its dialog (annex B 2.4, ADR 058).

import { api, apiForFile, type Schema } from '../../../../api/client.ts';
import { download, exportFileName } from '../../../../shared/download.ts';
import { messageOf } from '../../../../shared/i18n/errorMessage.ts';
import { i18next } from '../../../../shared/i18n/i18n.ts';
import { sentences } from '../../../../shared/i18n/assembly.ts';
import { localizedName } from '../../../../shared/i18n/localizedName.ts';
import { leftOutText } from '../../../project/files/leftOut.ts';
import { downloadPmapCopy } from '../../../project/files/pmapCopy.ts';
import type { MapEditor } from '../editor.ts';

/** The days the trash keeps a project when the trash cannot be read (`trash_retention_days`, 30 by default). */
const DEFAULT_RETENTION_DAYS = 30;

/** A project of a map: its identifier, its code and its name. */
interface MapProject {
  readonly id: string;
  readonly code: string;
  readonly name: string;
}

/** The project of a map: its name is the one of its root map, first of the breadcrumb (1.x `nomProjet`), as it was entered: what a new project made from it starts from. */
export const projectOf = (map: Schema<'MapView'>): MapProject => ({ id: map.project_id, code: map.project_code, name: map.breadcrumb[0]?.name ?? map.name });

/** The same project under its name in the language shown: what names a file it leaves in, whatever languages the file carries. */
export function shownProjectOf(map: Schema<'MapView'>, language: string): MapProject {
  const root = map.breadcrumb[0] ?? map;
  return { ...projectOf(map), name: localizedName({ name: root.name, source_language: root.source_language, name_translations: root.translations }, language) };
}

/** The language the map is shown in: the one of the interface until the screen tells it. */
const languageOf = (editor: MapEditor): string => editor.store.getState().shown?.language ?? i18next.language;

/** « Télécharger une copie (.pmap) »: the maps without the sheets, saved by the browser under the name of the project in the language shown, then said (B-2.4-54, B-1.6-23, B-1.6-24); a failure is thrown to the dialog. */
export async function downloadCopy(editor: MapEditor, map: Schema<'MapView'>, compatible35: boolean): Promise<void> {
  await downloadPmapCopy(shownProjectOf(map, languageOf(editor)), { compatible35 });
  editor.notify(i18next.t('files.downloaded'), 'success');
}

/**
 * « Enregistrer la carte ouverte (.pmap) » (3.3, lot 4, F-208): the map shown with the maps detailed below it, its sheets as
 * the person sees them and its comments of presentation (.pmap 1.5), saved by the browser under the name of the map in the
 * language shown, then said, with what the file leaves out when there is any (`X-Pmap-Left-Out`, 3.6); an export with its
 * event, as the copy of a project. The file opens as a project, and later inserts as a detailed step of another map. A
 * failure is thrown to the dialog.
 */
export async function downloadMapCopy(editor: MapEditor, map: Schema<'MapView'>, compatible35: boolean): Promise<void> {
  const { content, headers } = await apiForFile.get('/api/maps/{id}/pmap', { path: { id: map.id }, query: { purpose: 'copy', ...(compatible35 ? { compatible_35: 'true' } : {}) } });
  const name = localizedName({ name: map.name, source_language: map.source_language, name_translations: map.translations }, languageOf(editor));
  download(new Blob([content], { type: 'application/json' }), exportFileName(map.project_code, name, '.pmap'));
  const left = leftOutText(headers.pmapLeftOut, i18next.t);
  editor.notify(sentences([i18next.t('files.map_downloaded'), ...(left === null ? [] : [left])], i18next.t), 'success');
}

/**
 * « Remplacer par un paquet » opens its dialog with the version of the project read now (If-Match of the replacement)
 * and the days its trash keeps the old one; a project that cannot be read is said instead.
 */
export async function askReplacement(editor: MapEditor, map: Schema<'MapView'>): Promise<void> {
  try {
    const [project, trash] = await Promise.all([
      api.get('/api/projects/{id}', { path: { id: map.project_id } }),
      api.get('/api/trash').catch(() => null),
    ]);
    const replaced = { id: project.id, code: project.code, version: project.version, retentionDays: trash?.retention_days ?? DEFAULT_RETENTION_DAYS };
    editor.floating.getState().open({ kind: 'replace', replaced });
  } catch (failure) {
    editor.notify(messageOf(failure), 'error');
  }
}
