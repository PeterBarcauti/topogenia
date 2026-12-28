// sharingApi.ts
// The only implementation of SharingApi (ADR 129): the routes of the exchange package that exist, always without the members of the package and never with a code; the hash of a preview and of an export, and the languages left out, read and checked, never made up.

import { api, apiForFile, type Schema } from '../../../api/client.ts';
import { ApiError, INVALID_REPLY } from '../../../api/errors.ts';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { localizedName } from '../../../shared/i18n/localizedName.ts';
import { languageShownOf } from '../../../shared/state/openProject.ts';
import type { FilePreview, SharingApi } from './model.ts';

/** The members of the package are never taken: the shared file carries no people (ADR 129 point 10). */
const WITHOUT_MEMBERS = { with_members: 'false' } as const;

/** A content hash as the format gives it: 64 lower case hexadecimal digits. */
const CONTENT_HASH = /^[0-9a-f]{64}$/;

/** The fields of the preview that the shared file reads (H1), typed loosely until the contract that declares them is generated. */
type PreviewReply = Schema<'ImportPreview'> & { readonly content_sha256?: unknown; readonly ignored_languages?: unknown };

/** A reply that has not what the contract announces: a failure, as the client says it (B-0-20). */
const invalidReply = () => new ApiError(0, INVALID_REPLY, '');

/** A content hash read from a reply: refused unless it has its form, never taken empty. */
function contentHashOf(value: unknown): string {
  if (typeof value !== 'string' || !CONTENT_HASH.test(value)) throw invalidReply();
  return value;
}

function languagesOf(value: unknown): readonly string[] {
  const list: unknown = value;
  if (!Array.isArray(list) || !list.every((language): language is string => typeof language === 'string')) throw invalidReply();
  return list;
}

function filePreviewOf(reply: PreviewReply): FilePreview {
  return {
    packageCode: reply.package_code, codeState: reply.code_state, contentSha256: contentHashOf(reply.content_sha256),
    ignoredLanguages: languagesOf(reply.ignored_languages), preview: reply,
  };
}

/**
 * The option of the preview of a replacement that gives the content hash alone, without rebuilding the project (H1b,
 * Q3): `fingerprint_only`, whose reply holds `content_sha256` alone.
 */
const HASH_ONLY = { ...WITHOUT_MEMBERS, fingerprint_only: 'true' } as const;

/**
 * The reply of the hash alone: the contract declares it an `ImportPreview` (one type a status), but in this mode the host
 * gives `content_sha256` alone (H1b): nothing else of the reply is read.
 */
interface FingerprintReply {
  readonly content_sha256?: unknown;
}

/** The body of the export of a shared file: without the people, with the milestones (VII.2 question 4), both said. */
const SHARED_EXPORT: Schema<'ExportPackageBody'> & { readonly with_milestones: boolean } = { without_people: true, with_milestones: true };

export const sharingApi: SharingApi = {
  previewNew: async (file) => {
    const reply: PreviewReply = await api.post('/api/projects/import/preview', { body: file, query: WITHOUT_MEMBERS });
    return filePreviewOf(reply);
  },

  previewReplacement: async (projectId, file) => {
    const reply: PreviewReply = await api.post('/api/projects/{id}/import/preview', { path: { id: projectId }, body: file, query: WITHOUT_MEMBERS });
    return filePreviewOf(reply);
  },

  contentHash: async (projectId, file) => {
    const query: { readonly with_members: string } = HASH_ONLY;
    const reply: FingerprintReply = await api.post('/api/projects/{id}/import/preview', { path: { id: projectId }, body: file, query });
    return contentHashOf(reply.content_sha256);
  },

  exportShared: async (projectId) => {
    const { content, headers } = await apiForFile.post('/api/projects/{id}/export', { path: { id: projectId }, body: SHARED_EXPORT });
    return { content, contentSha256: contentHashOf(headers.contentSha256) };
  },

  importNew: async (file) => {
    const imported = await api.post('/api/projects/import', { body: file, query: WITHOUT_MEMBERS });
    return { projectId: imported.id, rootMapId: imported.root_map_id };
  },

  replace: async (projectId, version, file) => {
    const imported = await api.post('/api/projects/{id}/import', { path: { id: projectId }, body: file, query: WITHOUT_MEMBERS, version });
    return { projectId: imported.id, rootMapId: imported.root_map_id };
  },

  project: async (projectId) => {
    const detail = await api.get('/api/projects/{id}', { path: { id: projectId } });
    const structureVersion: unknown = detail.structure_version;
    if (typeof structureVersion !== 'number' || !Number.isInteger(structureVersion)) throw invalidReply();
    return { code: detail.code, name: localizedName(detail, languageShownOf(projectId, i18next.language)), version: detail.version, structureVersion };
  },

  projectByCode: async (code) => {
    const projects = await api.get('/api/projects');
    const project = projects.find((one) => one.code === code);
    return project === undefined ? null : { id: project.id, rootMapId: project.root_map_id };
  },
};
