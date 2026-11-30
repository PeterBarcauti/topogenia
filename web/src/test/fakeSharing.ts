// fakeSharing.ts
// Doubles of the three ports of the shared file for the tests of saving and opening: a disk of handles whose writes check the stamp, links in memory, a host whose previews and exports give the hash of the content they hold; every call written in one journal, in its order.

import type { Schema } from '../api/client.ts';
import { FileAccessError, type FileAccess, type FileFault, type FilePreview, type FileStamp, type Link, type LinkStore, type SharingApi } from '../features/project/sharing/model.ts';

export const HASH_1 = '1'.repeat(64);
export const HASH_2 = '2'.repeat(64);
export const HASH_3 = '3'.repeat(64);

/** A handle of the double: its name, nothing else. */
export const handleOf = (name: string): FileSystemFileHandle => ({ kind: 'file', name }) as unknown as FileSystemFileHandle;

/** A content of a file: a blob of the double, known to the host by its hash, the code it holds and its languages left out. */
export interface Content {
  readonly blob: Blob;
  readonly hash: string;
}

/** The journal of the calls, shared by the three doubles. */
export type Journal = string[];

/** A preview of a package as the host gives it, for the double. */
export function importPreview(code: string, codeState: Schema<'CodeState'> = 'taken'): Schema<'ImportPreview'> {
  return {
    package_code: code, project_code: code, code_state: codeState, with_people: false,
    counts: {} as Schema<'PackageCounts'>, unknown_logins: [], members: 0,
    settlement: { importer_added: false, released_lanes: 0, released_steps: 0 }, trash_code: null,
  };
}

const contents = new WeakMap<Blob, Content>();
const codes = new WeakMap<Blob, { code: string; languages: readonly string[] }>();

/** A content of the double: its blob holds a project code and its languages left out. */
export function contentOf(hash: string, code = 'CONGES', languages: readonly string[] = []): Content {
  const blob = new Blob([hash]);
  const content = { blob, hash };
  contents.set(blob, content);
  codes.set(blob, { code, languages });
  return content;
}

interface Held {
  content: Content;
  stamp: FileStamp;
}

/** The disk of the double: what each handle holds and its stamp; a write checks the stamp before it opens the writer. */
export function fakeFiles(journal: Journal) {
  const disk = new Map<FileSystemFileHandle, Held>();
  const state = {
    permission: 'granted' as 'granted' | 'denied' | 'prompt',
    picked: null as FileSystemFileHandle | null,
    readFault: null as FileFault | null,
    writeFault: null as FileFault | null,
    clock: 1_000,
  };
  const put = (handle: FileSystemFileHandle, content: Content): FileStamp => {
    state.clock += 1_000;
    const stamp = { lastModified: state.clock, size: content.hash.length };
    disk.set(handle, { content, stamp });
    return stamp;
  };
  const files: FileAccess = {
    available: () => true,
    pickToOpen: () => {
      journal.push('pickToOpen');
      return Promise.resolve(state.picked);
    },
    pickToSave: (suggestedName) => {
      journal.push(`pickToSave ${suggestedName}`);
      return Promise.resolve(state.picked);
    },
    permission: (handle, ask) => {
      journal.push(`permission ${handle.name} ${ask ? 'ask' : 'query'}`);
      return Promise.resolve(state.permission);
    },
    read: (handle) => {
      journal.push(`read ${handle.name}`);
      const held = disk.get(handle);
      if (state.readFault !== null) return Promise.reject(new FileAccessError(state.readFault));
      if (held === undefined) return Promise.reject(new FileAccessError('not_found'));
      return Promise.resolve({ file: held.content.blob as File, stamp: held.stamp });
    },
    write: (handle, content, expected) => {
      journal.push(`write ${handle.name}`);
      const held = disk.get(handle);
      if (expected !== null && (held === undefined || held.stamp.lastModified !== expected.lastModified || held.stamp.size !== expected.size)) {
        return Promise.reject(new FileAccessError('changed'));
      }
      if (state.writeFault !== null) return Promise.reject(new FileAccessError(state.writeFault));
      const known = contents.get(content);
      if (known === undefined) return Promise.reject(new Error('a content the double does not know'));
      return Promise.resolve(put(handle, known));
    },
    sameEntry: (a, b) => Promise.resolve(a === b),
  };
  /** Touches the date of a file without changing its content, as a synchronisation tool may. */
  const touch = (handle: FileSystemFileHandle) => {
    const held = disk.get(handle);
    if (held !== undefined) put(handle, held.content);
  };
  const stampOf = (handle: FileSystemFileHandle) => disk.get(handle)?.stamp;
  return { files, disk, state, put, touch, stampOf };
}

/** The links of the double, in memory; `refuse` makes the storage refuse. */
export function fakeLinks(journal: Journal) {
  const kept = new Map<string, Link>();
  const state = { refuse: false };
  const links: LinkStore = {
    get: (code) => {
      journal.push(`link.get ${code}`);
      return Promise.resolve(kept.get(code) ?? null);
    },
    put: (link) => {
      journal.push(`link.put ${link.code}`);
      if (state.refuse) return Promise.resolve(false);
      kept.set(link.code, link);
      return Promise.resolve(true);
    },
    remove: (code) => {
      journal.push(`link.remove ${code}`);
      kept.delete(code);
      return Promise.resolve();
    },
  };
  return { links, kept, state };
}

interface Project {
  id: string;
  code: string;
  name: string;
  version: number;
  structureVersion: number;
  rootMapId: string;
  content: Content;
}

/** The host of the double: the projects by identifier, the preview of a blob by the content it holds. */
export function fakeHost(journal: Journal) {
  const projects = new Map<string, Project>();
  const state = { trash: new Set<string>(), nextId: 1, hashRefused: false };
  const previewOf = (file: Blob): FilePreview => {
    const content = contents.get(file);
    const held = codes.get(file);
    if (content === undefined || held === undefined) throw new Error('a file the double does not know');
    const living = [...projects.values()].some((project) => project.code === held.code);
    const codeState = living ? 'taken' : state.trash.has(held.code) ? 'in_trash' : 'free';
    return { packageCode: held.code, codeState, contentSha256: content.hash, ignoredLanguages: held.languages, preview: importPreview(held.code, codeState) };
  };
  const fresh = (code: string, content: Content): { projectId: string; rootMapId: string } => {
    const id = `p${String(state.nextId)}`;
    state.nextId += 1;
    projects.set(id, { id, code, name: code, version: 1, structureVersion: 1, rootMapId: `m-${id}`, content });
    return { projectId: id, rootMapId: `m-${id}` };
  };
  const api: SharingApi = {
    previewNew: (file) => {
      journal.push('api.previewNew');
      return Promise.resolve(previewOf(file));
    },
    previewReplacement: (projectId, file) => {
      journal.push(`api.previewReplacement ${projectId}`);
      return Promise.resolve(previewOf(file));
    },
    exportShared: (projectId) => {
      journal.push(`api.exportShared ${projectId}`);
      const project = projects.get(projectId);
      if (project === undefined) return Promise.reject(new Error('no such project'));
      return Promise.resolve({ content: project.content.blob, contentSha256: project.content.hash });
    },
    importNew: (file) => {
      journal.push('api.importNew');
      const held = codes.get(file);
      const content = contents.get(file);
      if (held === undefined || content === undefined) return Promise.reject(new Error('a file the double does not know'));
      return Promise.resolve(fresh(held.code, content));
    },
    replace: (projectId, version, file) => {
      journal.push(`api.replace ${projectId} ${String(version)}`);
      const old = projects.get(projectId);
      const content = contents.get(file);
      if (old === undefined || content === undefined) return Promise.reject(new Error('no such project'));
      projects.delete(projectId);
      return Promise.resolve(fresh(old.code, content));
    },
    project: (projectId) => {
      journal.push(`api.project ${projectId}`);
      const project = projects.get(projectId);
      if (project === undefined) return Promise.reject(new Error('no such project'));
      return Promise.resolve({ code: project.code, name: project.name, version: project.version, structureVersion: project.structureVersion });
    },
    projectByCode: (code) => {
      journal.push(`api.projectByCode ${code}`);
      const project = [...projects.values()].find((one) => one.code === code);
      return Promise.resolve(project === undefined ? null : { id: project.id, rootMapId: project.rootMapId });
    },
    contentHash: (projectId, file) => {
      journal.push(`api.contentHash ${projectId}`);
      // A package the host cannot read (an archive cut short): refused as the preview refuses it.
      if (state.hashRefused) return Promise.reject(new Error('PAQUET_INVALIDE'));
      const content = contents.get(file);
      return content === undefined ? Promise.reject(new Error('a file the double does not know')) : Promise.resolve(content.hash);
    },
  };
  /** Changes a project here: its content and its structure version move on. */
  const change = (projectId: string, content: Content) => {
    const project = projects.get(projectId);
    if (project !== undefined) projects.set(projectId, { ...project, content, structureVersion: project.structureVersion + 1, version: project.version + 1 });
  };
  return { api, projects, state, fresh, change };
}
