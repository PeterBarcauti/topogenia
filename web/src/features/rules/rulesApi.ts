// rulesApi.ts
// The four calls of the API of the business rules (contract A of lot 2), the only module that calls them, through the typed client: the rule set read in a language, a file previewed, loaded with its name and the version read, the rule set removed. Read by the panel, the sheet, the PDF and the presentation alike, without the editor of the map.

import { api } from '../../api/client.ts';
import type { RulesPreview, RulesReply, RulesView } from './model/rulesTypes.ts';

/**
 * The rule set of a project as the person may see it, its texts chosen by the host for the language given: the language
 * of the interface, of the presentation or of the PDF, never the language shown of the process.
 */
export function readRules(projectId: string, language: string, signal?: AbortSignal): Promise<RulesView> {
  return api.get('/api/projects/{id}/rules', { path: { id: projectId }, query: { language }, ...(signal === undefined ? {} : { signal }) });
}

/** What a load of the file would write: the bytes of the File themselves, never its text, without a version; its name as it is, the client encodes it. */
export function previewRules(projectId: string, file: File): Promise<RulesPreview> {
  return api.post('/api/projects/{id}/rules/preview', { path: { id: projectId }, body: file, headers: { fileName: file.name } });
}

/** Loads the file in the place of the rule set at the version read; the rule set read again comes back in the language given. */
export function loadRules(projectId: string, file: File, version: number, language: string): Promise<RulesReply> {
  return api.put('/api/projects/{id}/rules', { path: { id: projectId }, body: file, version, query: { language }, headers: { fileName: file.name } });
}

/** Removes the rule set at the version read; no body. */
export function removeRules(projectId: string, version: number, language: string): Promise<RulesReply> {
  return api.delete('/api/projects/{id}/rules', { path: { id: projectId }, version, query: { language } });
}
