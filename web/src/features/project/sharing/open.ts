// open.ts
// « Open a shared project », reload, relink and unlink (ADR 129 points 7, 8, 9 and 12, E9, E10), and the stamp read for « changed elsewhere », against the ports of model.ts: the picker first, the preview before any import or replacement, the same bytes sent as previewed, the languages left out and another project code refused before any replacement; an outcome given to the caller, never a text.

import { openOutcome, relinkOutcome, saveRefusal, type LocalProject, type Refusal } from './decisions.ts';
import { FileAccessError, type FilePreview, type FileStamp, type Link } from './model.ts';
import { permissionRefused, type AskPermission, type SaveDeps, type SaveFault, type SharingDeps } from './save.ts';

/** A file read by its handle: the bytes previewed, sent as they are, and the stamp of the reading. */
export interface FileRead {
  readonly handle: FileSystemFileHandle;
  readonly file: File;
  readonly stamp: FileStamp;
}

/** A replacement of a project by a file, previewed and not yet done: the version of the project when it was previewed. */
export interface PendingReplacement {
  readonly code: string;
  readonly projectId: string;
  readonly version: number;
  readonly read: FileRead;
  readonly preview: FilePreview;
}

/** What opening a shared file gives, by the table of ADR 129 point 7; nothing is written in any of them. */
export type OpenResult =
  | { readonly kind: 'cancelled' }
  | { readonly kind: 'refuse_languages'; readonly languages: readonly string[] }
  /** The preview of a new project, to show before {@link importAndLink}. */
  | { readonly kind: 'import_and_link'; readonly read: FileRead; readonly preview: FilePreview }
  | { readonly kind: 'open'; readonly projectId: string; readonly rootMapId: string; readonly fileName: string }
  /** The preview of the reload, to show before {@link replaceFromFile}. */
  | { readonly kind: 'reload'; readonly pending: PendingReplacement }
  /** Both changed: « Save as » on the link, the reload of the pending replacement, or cancel. */
  | { readonly kind: 'conflict'; readonly link: Link; readonly pending: PendingReplacement }
  | { readonly kind: 'ask_link_and_replace'; readonly otherFile: string | null; readonly pending: PendingReplacement }
  | { readonly kind: 'restore_or_erase_first'; readonly code: string }
  | SaveFault;

/** A project linked by an import or a replacement: where to go, and whether the browser kept the link. */
export type Linked = { readonly projectId: string; readonly rootMapId: string; readonly fileName: string; readonly linkKept: boolean };

/** What a reload asked on a link gives: the preview of the replacement, or why there is none. */
export type ReloadResult =
  | { readonly kind: 'preview'; readonly pending: PendingReplacement }
  | { readonly kind: 'refuse_languages'; readonly languages: readonly string[]; readonly localChanged: boolean }
  | { readonly kind: 'other_project'; readonly fileCode: string; readonly localChanged: boolean }
  | AskPermission
  | SaveFault;

/** What relinking a project gives (ADR 129 point 9). */
export type RelinkResult =
  | { readonly kind: 'cancelled' }
  | Refusal
  | { readonly kind: 'linked_same'; readonly fileName: string; readonly linkKept: boolean }
  /** They differ: « Save as », the reload of the pending replacement, or cancel. */
  | { readonly kind: 'differs'; readonly pending: PendingReplacement }
  /** A typing could not reach the host: the project is not compared. */
  | { readonly kind: 'writes_not_sent' }
  | SaveFault;

/** A failure of the browser as an outcome; any other failure is thrown as it came. */
function asFault(error: unknown): SaveFault {
  if (error instanceof FileAccessError && error.fault !== 'changed') return { kind: 'fault', fault: error.fault };
  throw error;
}

async function readFile(deps: SharingDeps, handle: FileSystemFileHandle): Promise<FileRead> {
  const { file, stamp } = await deps.files.read(handle);
  return { handle, file, stamp };
}

const linkOf = (deps: SharingDeps, code: string, projectId: string, read: FileRead, hash: string, structureVersion: number): Link => ({
  code, projectId, handle: read.handle, fileName: read.handle.name, contentSha256: hash, structureVersion,
  exchangedAt: deps.now().toISOString(), stamp: read.stamp,
});

async function pendingOf(deps: SharingDeps, projectId: string, read: FileRead): Promise<PendingReplacement> {
  const preview = await deps.api.previewReplacement(projectId, read.file);
  const { code, version } = await deps.api.project(projectId);
  return { code, projectId, version, read, preview };
}

/** « Open a shared project… »: the picker first, then the file read and previewed as a new project, then the first outcome that holds. */
export async function openShared(deps: SharingDeps): Promise<OpenResult> {
  try {
    const handle = await deps.files.pickToOpen();
    if (handle === null) return { kind: 'cancelled' };
    const read = await readFile(deps, handle);
    const preview = await deps.api.previewNew(read.file);
    const { local, link, project } = await localOf(deps, preview, handle);
    const outcome = openOutcome(preview, local);
    if (outcome.kind === 'refuse_languages') return outcome;
    if (outcome.kind === 'import_and_link') return { kind: 'import_and_link', read, preview };
    if (outcome.kind === 'restore_or_erase_first') return { kind: 'restore_or_erase_first', code: preview.packageCode };
    // The host says the code is taken while no project of it is seen here: nothing to replace, a failure of the host.
    if (project === null) throw new Error(`the code ${preview.packageCode} is taken by no project seen here`);
    if (outcome.kind === 'open') return { kind: 'open', projectId: project.id, rootMapId: project.rootMapId, fileName: handle.name };
    const pending = await pendingOf(deps, project.id, read);
    if (outcome.kind === 'reload') return { kind: 'reload', pending };
    if (outcome.kind === 'ask_link_and_replace') return { kind: 'ask_link_and_replace', otherFile: outcome.otherFile, pending };
    if (link === null) throw new Error('a conflict without a link');
    return { kind: 'conflict', link, pending };
  } catch (error) {
    return asFault(error);
  }
}

/** What the projects and the links here say of the code of a file: a link whose project is no longer the one of its code is lost (E8). */
async function localOf(deps: SharingDeps, preview: FilePreview, handle: FileSystemFileHandle) {
  const project = await deps.api.projectByCode(preview.packageCode);
  const kept = project === null ? null : await deps.links.get(preview.packageCode);
  const link = kept !== null && kept.projectId === project?.id ? kept : null;
  const linkedHere = link !== null && (await deps.files.sameEntry(link.handle, handle));
  const localChanged = linkedHere && project !== null && (await deps.api.project(project.id)).structureVersion !== link.structureVersion;
  const local: LocalProject = {
    exists: project !== null, inTrash: preview.codeState === 'in_trash', linkedHere,
    sameHash: linkedHere && preview.contentSha256 === link.contentSha256, otherFile: link !== null && !linkedHere ? link.fileName : null, localChanged,
  };
  return { local, link, project };
}

/** « Open »: the file previewed imported as a new project, under the code it holds (never another), then linked. */
export async function importAndLink(deps: SharingDeps, read: FileRead, preview: FilePreview): Promise<Refusal | ({ readonly kind: 'linked' } & Linked)> {
  const refusal = saveRefusal(preview, preview.packageCode);
  if (refusal !== null) return refusal;
  const { projectId, rootMapId } = await deps.api.importNew(read.file);
  const { structureVersion } = await deps.api.project(projectId);
  const linkKept = await deps.links.put(linkOf(deps, preview.packageCode, projectId, read, preview.contentSha256, structureVersion));
  return { kind: 'linked', projectId, rootMapId, fileName: read.handle.name, linkKept };
}

/**
 * The replacement previewed, done (ADR 129 point 8): refused, whoever prepared it, while the file holds languages left
 * out here or another project code; else the same bytes as the preview, under the version previewed, and the link set
 * to the new project with the hash of the preview and the stamp of the reading.
 */
export async function replaceFromFile(deps: SharingDeps, pending: PendingReplacement): Promise<Refusal | ({ readonly kind: 'reloaded' } & Linked)> {
  const refusal = saveRefusal(pending.preview, pending.code);
  if (refusal !== null) return refusal;
  const { projectId, rootMapId } = await deps.api.replace(pending.projectId, pending.version, pending.read.file);
  const { structureVersion } = await deps.api.project(projectId);
  const linkKept = await deps.links.put(linkOf(deps, pending.code, projectId, pending.read, pending.preview.contentSha256, structureVersion));
  return { kind: 'reloaded', projectId, rootMapId, fileName: pending.read.handle.name, linkKept };
}

/** « Reload the version of the file » of a linked project: the permission, the file read and previewed as a replacement, the refusals. */
export async function reload(deps: SharingDeps, link: Link): Promise<ReloadResult> {
  try {
    const refused = await permissionRefused(deps.files, link.handle);
    if (refused !== null) return refused;
    const pending = await pendingOf(deps, link.projectId, await readFile(deps, link.handle));
    const refusal = saveRefusal(pending.preview, link.code);
    if (refusal === null) return { kind: 'preview', pending };
    const { structureVersion } = await deps.api.project(link.projectId);
    return { ...refusal, localChanged: structureVersion !== link.structureVersion };
  } catch (error) {
    return asFault(error);
  }
}

/**
 * « Link to a file… » of a project not linked (E9): the picker first, the file read and previewed, the refusals, then the
 * project exported (an audit event, as any export) to compare the hashes; the same content links without writing.
 */
export async function relink(deps: SaveDeps, projectId: string): Promise<RelinkResult> {
  try {
    const handle = await deps.files.pickToOpen();
    if (handle === null) return { kind: 'cancelled' };
    const pending = await pendingOf(deps, projectId, await readFile(deps, handle));
    const refusal = saveRefusal(pending.preview, pending.code);
    if (refusal !== null) return refusal;
    if (!(await deps.sendPendingWrites())) return { kind: 'writes_not_sent' };
    const { structureVersion } = await deps.api.project(projectId);
    const exported = await deps.api.exportShared(projectId);
    const outcome = relinkOutcome(pending.preview, pending.code, exported.contentSha256);
    if (outcome.kind === 'differs') return { kind: 'differs', pending };
    if (outcome.kind !== 'same') return outcome;
    const linkKept = await deps.links.put(linkOf(deps, pending.code, projectId, pending.read, pending.preview.contentSha256, structureVersion));
    return { kind: 'linked_same', fileName: handle.name, linkKept };
  } catch (error) {
    return asFault(error);
  }
}

/** « Unlink from the file »: the link removed, and nothing else (E10). */
export async function unlink(deps: SharingDeps, code: string): Promise<{ readonly kind: 'unlinked'; readonly fileName: string } | { readonly kind: 'not_linked' }> {
  const link = await deps.links.get(code);
  if (link === null) return { kind: 'not_linked' };
  await deps.links.remove(code);
  return { kind: 'unlinked', fileName: link.fileName };
}

/**
 * Whether the file changed elsewhere since the last exchange, by its stamp (ADR 129 point 4): read only when the browser
 * already allows it, never asked; a file that cannot be read tells nothing. A hint for the status: the hash decides at
 * the next gesture.
 */
export async function changedElsewhere(deps: SharingDeps, link: Link): Promise<boolean> {
  if ((await deps.files.permission(link.handle, false)) !== 'granted') return false;
  try {
    const { stamp } = await deps.files.read(link.handle);
    return stamp.lastModified !== link.stamp.lastModified || stamp.size !== link.stamp.size;
  } catch (error) {
    if (error instanceof FileAccessError) return false;
    throw error;
  }
}
