// model.ts
// The contract of the project in a shared file (ADR 129): the link kept by the browser, the faults of the access to the files, the preview of a file, the three ports (files, link, API) and the outcomes of saving, opening and relinking.

import type { Schema } from '../../../api/client.ts';

/** What the browser says of a file at a moment: its date of modification (milliseconds) and its size (bytes). */
export interface FileStamp {
  readonly lastModified: number;
  readonly size: number;
}

/**
 * A project linked to its shared file, one per project code (ADR 129 point 3): these eight fields and nothing else. The
 * handle stays in the browser, the host never sees it; the name is the one the handle gives, never a path.
 */
export interface Link {
  /** The code of the project, the key of the link: a code is never rewritten. */
  readonly code: string;
  /** The identifier of the project at the last exchange; a reload changes it and the link follows. */
  readonly projectId: string;
  /** The handle of the file the person chose. */
  readonly handle: FileSystemFileHandle;
  /** The name of the file, for the status of the editor. */
  readonly fileName: string;
  /** The content hash of the last exchange: 64 lower case hexadecimal digits. */
  readonly contentSha256: string;
  /** The structure version of the project at the last exchange. */
  readonly structureVersion: number;
  /** The time of the last exchange, in universal time (ending in `Z`). */
  readonly exchangedAt: string;
  /** The stamp of the file after the last exchange. */
  readonly stamp: FileStamp;
}

/**
 * A failure of the browser on a file, named by one fault (ADR 129 point 12); in each case nothing is written and the
 * link is kept. `changed`: the stamp read again just before writing is no longer the one of the reading.
 */
export type FileFault = 'not_found' | 'busy' | 'unreadable' | 'denied' | 'blocked' | 'full' | 'changed';

/** A failure of the access to a file, by its fault; its cause is the error of the browser when there is one. */
export class FileAccessError extends Error {
  readonly fault: FileFault;

  constructor(fault: FileFault, options?: ErrorOptions) {
    super(fault, options);
    this.name = 'FileAccessError';
    this.fault = fault;
  }
}

/** What the host says of a file read, before anything is written: the preview of the package, its hash and the languages left out here. */
export interface FilePreview {
  /** The project code the file holds. */
  readonly packageCode: string;
  /** Whether that code is free here, taken by a project, or in the trash. */
  readonly codeState: Schema<'CodeState'>;
  /** The content hash of the file, computed by the host: 64 lower case hexadecimal digits. */
  readonly contentSha256: string;
  /** The languages of the file that this installation does not configure, each once, in ordinal order. */
  readonly ignoredLanguages: readonly string[];
  /** The preview of the package, as the dialogs of the package show it. */
  readonly preview: Schema<'ImportPreview'>;
}

/** The access to the files by the browser: its only implementation stands on the pickers and the handles (ADR 129 point 2). */
export interface FileAccess {
  /** Whether the browser offers both pickers; without them, nothing of the shared file is shown. */
  available(): boolean;
  /** The picker of a file to open; `null` when the person cancels. */
  pickToOpen(): Promise<FileSystemFileHandle | null>;
  /** The picker of a file to save, the name suggested; `null` when the person cancels. */
  pickToSave(suggestedName: string): Promise<FileSystemFileHandle | null>;
  /** The permission to read and write the file; asked to the person only when `ask` is true. */
  permission(handle: FileSystemFileHandle, ask: boolean): Promise<'granted' | 'denied' | 'prompt'>;
  /** The content of the file and its stamp. */
  read(handle: FileSystemFileHandle): Promise<{ file: File; stamp: FileStamp }>;
  /** Writes the content when the stamp of the file is still `expected` (any stamp when `null`); gives the stamp of the file written. */
  write(handle: FileSystemFileHandle, content: Blob, expected: FileStamp | null): Promise<FileStamp>;
  /** Whether two handles are the same file, as the browser judges it, never by a name nor a path. */
  sameEntry(a: FileSystemFileHandle, b: FileSystemFileHandle): Promise<boolean>;
}

/** The links kept by the browser, one per project code; a storage that refuses gives no link and never throws. */
export interface LinkStore {
  get(code: string): Promise<Link | null>;
  /** Keeps the link; false when the storage of the browser refused it. */
  put(link: Link): Promise<boolean>;
  remove(code: string): Promise<void>;
}

/** What the shared file asks of the host: routes that exist, always without the members of the package and never with a code. */
export interface SharingApi {
  /** The preview of a file as a new project. */
  previewNew(file: Blob): Promise<FilePreview>;
  /** The preview of a file replacing the project. */
  previewReplacement(projectId: string, file: Blob): Promise<FilePreview>;
  /** The content hash of a file replacing the project, read by the host without its whole preview (Q3): a refused package is thrown. */
  contentHash(projectId: string, file: Blob): Promise<string>;
  /** The export of the project without the people and with its milestones, and the content hash the host gives with it. */
  exportShared(projectId: string): Promise<{ content: Blob; contentSha256: string }>;
  /** Imports a file as a new project, under the code it holds: its identifier and its root map. */
  importNew(file: Blob): Promise<{ projectId: string; rootMapId: string }>;
  /** Replaces the project, of this version, by the file: the new identifier and the root map. */
  replace(projectId: string, version: number, file: Blob): Promise<{ projectId: string; rootMapId: string }>;
  /** The project as it is now: its code, its name, its version and its structure version. */
  project(projectId: string): Promise<{ code: string; name: string; version: number; structureVersion: number }>;
  /** The living project of a code; `null` when there is none. */
  projectByCode(code: string): Promise<{ id: string; rootMapId: string } | null>;
}

/** What « Save » does, by whether the project changed and whether the file changed since the last exchange (ADR 129 point 5). */
export type SaveOutcome = 'nothing' | 'write' | 'offer_reload' | 'conflict';

/** What opening a shared file does, in the order of the table of ADR 129 point 7. */
export type OpenOutcome =
  /** The file holds languages this installation leaves out: no link, nothing written. */
  | { readonly kind: 'refuse_languages'; readonly languages: readonly string[] }
  /** The code is free: the preview, then the import and the link. */
  | { readonly kind: 'import_and_link' }
  /** The project is linked to this file and holds the same content: it opens, nothing written. */
  | { readonly kind: 'open' }
  /** Linked to this file, the file changed and the project did not: the reload. */
  | { readonly kind: 'reload' }
  /** Linked to this file, both changed: the conflict. */
  | { readonly kind: 'conflict' }
  /** A project of that code is not linked to this file: the name of the file it is linked to, or `null` when it is linked to none. */
  | { readonly kind: 'ask_link_and_replace'; readonly otherFile: string | null }
  /** A project of that code is in the trash: restore it or erase it first. */
  | { readonly kind: 'restore_or_erase_first' };

/** What relinking a project to a file does, in the order of ADR 129 point 9. */
export type RelinkOutcome =
  /** The file holds languages this installation leaves out: no link, nothing written. */
  | { readonly kind: 'refuse_languages'; readonly languages: readonly string[] }
  /** The file holds another project, by the code it holds: refused. */
  | { readonly kind: 'other_project'; readonly fileCode: string }
  /** The file and the project hold the same content: linked, nothing written. */
  | { readonly kind: 'same' }
  /** They differ: the three outcomes of the conflict. */
  | { readonly kind: 'differs' };
