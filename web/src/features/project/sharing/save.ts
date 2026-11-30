// save.ts
// « Save » and « Save as » of a project linked to its shared file (ADR 129 points 5, 6 and 12), against the ports of model.ts: the permission first, the lock between tabs, the link read again, the writes sent, the file read and previewed, the refusals, the decision, then the export written over the stamp read; an outcome given to the caller, never a text.

import { shortName } from '../../../shared/download.ts';
import { PACKAGE_EXTENSION } from '../../../shared/i18n/i18n.ts';
import { saveOutcome, saveRefusal } from './decisions.ts';
import { FileAccessError, type FileAccess, type FileFault, type FileStamp, type Link, type LinkStore, type SharingApi } from './model.ts';

/** A lock between the tabs of the browser, taken without waiting: `run` learns whether it holds it. */
export interface TabLock {
  request<T>(name: string, run: (held: boolean) => Promise<T>): Promise<T>;
}

/** The lock of the browser (`navigator.locks`, if available); a browser without it runs unlocked. */
export const browserLock: TabLock = {
  request: (name, run) => ('locks' in navigator
    ? navigator.locks.request(name, { ifAvailable: true }, (lock) => run(lock !== null))
    : run(true)),
};

/** What the gestures of the shared file use: the files, the links, the host and the clock. */
export interface SharingDeps {
  readonly files: FileAccess;
  readonly links: LinkStore;
  readonly api: SharingApi;
  readonly now: () => Date;
}

/** What saving uses besides: the writes waiting, the forms not validated and the lock between tabs. */
export interface SaveDeps extends SharingDeps {
  readonly sendPendingWrites: () => Promise<boolean>;
  readonly formsUnsaved: () => boolean;
  readonly lock: TabLock;
}

/** A failure of the browser on a file, other than a stamp changed before writing (which is the conflict). */
export type SaveFault = { readonly kind: 'fault'; readonly fault: Exclude<FileFault, 'changed'> };

/** The file is written and the link follows it; `linkKept` false when the browser refused to keep the link. */
export type Saved = { readonly kind: 'saved'; readonly fileName: string; readonly formNotInFile: boolean; readonly linkKept: boolean };

/**
 * The permission is still to ask: the browser could not ask it outside a recent gesture of the person (W1b). The screen
 * offers the button that asks it again within a click, then saves; it is never told as refused.
 */
export type AskPermission = { readonly kind: 'ask_permission'; readonly fileName: string };

/** What « Save » gives: in every outcome but `saved`, the file and the link are as they were. */
export type SaveResult =
  | Saved
  | { readonly kind: 'nothing'; readonly fileName: string; readonly formNotInFile: boolean }
  | { readonly kind: 'offer_reload'; readonly fileName: string }
  | { readonly kind: 'conflict'; readonly fileName: string }
  /** The file holds languages left out here; « Save as » is offered when the project changed. */
  | { readonly kind: 'refuse_languages'; readonly languages: readonly string[]; readonly localChanged: boolean }
  /** The file holds another project; « Save as » is offered when the project changed. */
  | { readonly kind: 'other_project'; readonly fileCode: string; readonly localChanged: boolean }
  | { readonly kind: 'busy_other_tab' }
  /** Another tab reloaded the project: this tab shows an identifier gone, nothing is sent. */
  | { readonly kind: 'reloaded_elsewhere' }
  | { readonly kind: 'not_linked' }
  /** A typing could not reach the host: nothing is read nor written. */
  | { readonly kind: 'writes_not_sent' }
  | AskPermission
  | SaveFault;

/** What « Save as » gives. */
export type SaveAsResult = Saved | { readonly kind: 'cancelled' } | { readonly kind: 'busy_other_tab' } | { readonly kind: 'writes_not_sent' } | SaveFault;

const BUSY = { kind: 'busy_other_tab' } as const;
const lockName = (code: string) => `shared-file:${code}`;
const denied: SaveFault = { kind: 'fault', fault: 'denied' };

/** The permission on a handle, asked if needed: nothing when granted, else still to ask or refused. */
export async function permissionRefused(files: FileAccess, handle: FileSystemFileHandle): Promise<AskPermission | SaveFault | null> {
  const answer = await files.permission(handle, true);
  if (answer === 'granted') return null;
  return answer === 'prompt' ? { kind: 'ask_permission', fileName: handle.name } : denied;
}

/** A failure of the browser as an outcome (a stamp changed: the conflict); any other failure is thrown as it came. */
function faultOf(error: unknown, fileName: string): SaveFault | { readonly kind: 'conflict'; readonly fileName: string } {
  if (!(error instanceof FileAccessError)) throw error;
  return error.fault === 'changed' ? { kind: 'conflict', fileName } : { kind: 'fault', fault: error.fault };
}

/**
 * « Save » of the project shown, linked by `held` (the link the page holds, whose handle the permission is asked on while
 * the key is still a gesture of the person). In the order of ADR 129 point 5; a step that fails stops all and changes
 * neither the file nor the link. A failure of the host is thrown.
 */
export async function save(deps: SaveDeps, held: Link, projectId: string): Promise<SaveResult> {
  try {
    const refused = await permissionRefused(deps.files, held.handle);
    if (refused !== null) return refused;
    return await deps.lock.request(lockName(held.code), (free) => (free ? saveLinked(deps, held, projectId) : Promise.resolve(BUSY)));
  } catch (error) {
    return faultOf(error, held.fileName);
  }
}

async function saveLinked(deps: SaveDeps, held: Link, projectId: string): Promise<SaveResult> {
  const link = await deps.links.get(held.code);
  if (link === null) return { kind: 'not_linked' };
  if (link.projectId !== projectId) return { kind: 'reloaded_elsewhere' };
  const refused = (await deps.files.sameEntry(link.handle, held.handle)) ? null : await permissionRefused(deps.files, link.handle);
  if (refused !== null) return refused;
  if (!(await deps.sendPendingWrites())) return { kind: 'writes_not_sent' };
  const formNotInFile = deps.formsUnsaved();
  const { file, stamp } = await deps.files.read(link.handle);
  // The hash alone first (Q3): a file that holds the content of the last exchange needs no whole preview.
  if ((await deps.api.contentHash(projectId, file)) === link.contentSha256) return saveOverSameFile(deps, link, { stamp, formNotInFile });
  const preview = await deps.api.previewReplacement(projectId, file);
  const { structureVersion } = await deps.api.project(projectId);
  const localChanged = structureVersion !== link.structureVersion;
  const refusal = saveRefusal(preview, link.code);
  if (refusal !== null) return { ...refusal, localChanged };
  const outcome = saveOutcome(localChanged, preview.contentSha256 !== link.contentSha256);
  if (outcome === 'nothing') return { kind: 'nothing', fileName: link.fileName, formNotInFile };
  if (outcome !== 'write') return { kind: outcome, fileName: link.fileName };
  return writeExport(deps, link, { structureVersion, stamp, formNotInFile });
}

/**
 * The file holds the content of the last exchange, by its hash alone: the file did not change, so the table gives
 * nothing to save or the writing, over the stamp read in this save. The languages and the code were those of the last
 * exchange, which the hash covers (project.json included): no refusal to judge again.
 */
async function saveOverSameFile(deps: SaveDeps, link: Link, read: { stamp: FileStamp; formNotInFile: boolean }): Promise<SaveResult> {
  const { structureVersion } = await deps.api.project(link.projectId);
  if (saveOutcome(structureVersion !== link.structureVersion, false) === 'nothing') return { kind: 'nothing', fileName: link.fileName, formNotInFile: read.formNotInFile };
  return writeExport(deps, link, { structureVersion, stamp: read.stamp, formNotInFile: read.formNotInFile });
}

/** Step 7: the export, nothing written when its hash is the one of the last exchange, else written over the stamp read in this save. */
async function writeExport(deps: SaveDeps, link: Link, read: { structureVersion: number; stamp: FileStamp; formNotInFile: boolean }): Promise<SaveResult> {
  const exported = await deps.api.exportShared(link.projectId);
  if (exported.contentSha256 === link.contentSha256) {
    await deps.links.put({ ...link, structureVersion: read.structureVersion });
    return { kind: 'nothing', fileName: link.fileName, formNotInFile: read.formNotInFile };
  }
  const stamp = await deps.files.write(link.handle, exported.content, read.stamp);
  const linkKept = await deps.links.put({
    ...link, contentSha256: exported.contentSha256, structureVersion: read.structureVersion, exchangedAt: deps.now().toISOString(), stamp,
  });
  return { kind: 'saved', fileName: link.fileName, formNotInFile: read.formNotInFile, linkKept };
}

/**
 * « Save as » (ADR 129 point 6): the picker first, while the click is a gesture of the person, then the lock, the writes
 * sent, the export written in the file chosen (any stamp: the system asked to replace a file that exists), and the link
 * of the project set or moved to it. A failure of the host is thrown.
 */
export async function saveAs(deps: SaveDeps, project: { id: string; code: string; name: string }): Promise<SaveAsResult> {
  try {
    const handle = await deps.files.pickToSave(`${shortName(project.code, project.name)}${PACKAGE_EXTENSION}`);
    if (handle === null) return { kind: 'cancelled' };
    return await deps.lock.request(lockName(project.code), (free) => (free ? writeNew(deps, project.id, handle) : Promise.resolve(BUSY)));
  } catch (error) {
    // No stamp is expected, so no `changed` comes: any other error is thrown as it came.
    if (error instanceof FileAccessError && error.fault !== 'changed') return { kind: 'fault', fault: error.fault };
    throw error;
  }
}

async function writeNew(deps: SaveDeps, projectId: string, handle: FileSystemFileHandle): Promise<SaveAsResult> {
  if (!(await deps.sendPendingWrites())) return { kind: 'writes_not_sent' };
  const formNotInFile = deps.formsUnsaved();
  const { code, structureVersion } = await deps.api.project(projectId);
  const exported = await deps.api.exportShared(projectId);
  const stamp = await deps.files.write(handle, exported.content, null);
  const linkKept = await deps.links.put({
    code, projectId, handle, fileName: handle.name, contentSha256: exported.contentSha256, structureVersion, exchangedAt: deps.now().toISOString(), stamp,
  });
  return { kind: 'saved', fileName: handle.name, formNotInFile, linkKept };
}
