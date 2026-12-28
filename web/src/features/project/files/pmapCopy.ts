// pmapCopy.ts
// Downloads the .pmap copy of a project, named CODE_Short-name_yyyy-mm-dd.pmap (B-1.6-23, B-1.6-24, A-1.2-16).

import { api } from '../../../api/client.ts';
import { download, exportFileName } from '../../../shared/download.ts';

/** The options of a copy: the sheets, off by default (ADR 054), and the format of the version 3.5, without the notes, the marks and the images (3.6). */
export interface PmapCopyOptions {
  readonly withSheets?: boolean;
  readonly compatible35?: boolean;
}

/** Reads the copy as text and gives it to the browser. Gives the file name. */
export async function downloadPmapCopy(project: { readonly id: string; readonly code: string; readonly name: string }, { withSheets = false, compatible35 = false }: PmapCopyOptions = {}): Promise<string> {
  const query = { with_sheets: String(withSheets), ...(compatible35 ? { compatible_35: 'true' } : {}) };
  const text = await api.get('/api/projects/{id}/pmap', { path: { id: project.id }, query });
  const name = exportFileName(project.code, project.name, '.pmap');
  download(new Blob([text], { type: 'application/json' }), name);
  return name;
}
