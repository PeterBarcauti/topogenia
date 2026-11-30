// fileAccess.ts
// The access to the files by the browser (ADR 129 points 2 and 13), the only implementation of FileAccess: the two pickers of the system, the handles read and written, the stamp read again before a writing, each failure of the browser named by one fault and an unknown one thrown as it came.

import { PACKAGE_EXTENSION } from '../../../shared/i18n/i18n.ts';
import { FileAccessError, type FileAccess, type FileFault, type FileStamp } from './model.ts';

/** The faults by the name of the error of the browser; any other name is not a fault of the file. */
const FAULTS: ReadonlyMap<string, FileFault> = new Map([
  ['NotFoundError', 'not_found'],
  ['NoModificationAllowedError', 'busy'],
  ['InvalidModificationError', 'busy'],
  ['InvalidStateError', 'busy'],
  ['NotReadableError', 'unreadable'],
  ['NotAllowedError', 'denied'],
  ['SecurityError', 'blocked'],
  ['QuotaExceededError', 'full'],
]);

/** The files the pickers offer: a package, by its extension, and nothing else. */
const PICKER = {
  types: [{ accept: { 'application/zip': [PACKAGE_EXTENSION] } }],
  excludeAcceptAllOption: true,
  // The browser opens both pickers in the folder last chosen with this name.
  id: 'shared-file',
};

/** The permission asked and read on a handle: always to read and to write. */
const READ_WRITE: FileSystemHandlePermissionDescriptor = { mode: 'readwrite' };

/** How long the stamp of a file just written is waited for before it is read again once. */
const STAMP_RETRY_MS = 100;

const nameOf = (error: unknown): string | null =>
  typeof error === 'object' && error !== null && 'name' in error && typeof error.name === 'string' ? error.name : null;

/** The error to throw for a failure of the browser: its fault when it has one, else the failure as it came. */
function translated(error: unknown): unknown {
  if (error instanceof FileAccessError) return error;
  const fault = FAULTS.get(nameOf(error) ?? '');
  return fault === undefined ? error : new FileAccessError(fault, { cause: error });
}

/** Runs a gesture of the browser, its failure named by its fault. */
async function guarded<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    throw translated(error);
  }
}

/** Runs a picker: `null` when the person cancels it. */
async function picked<T>(run: () => Promise<T>): Promise<T | null> {
  try {
    return await run();
  } catch (error) {
    if (nameOf(error) === 'AbortError') return null;
    throw translated(error);
  }
}

const stampOf = (file: File): FileStamp => ({ lastModified: file.lastModified, size: file.size });

const sameStamp = (a: FileStamp, b: FileStamp): boolean => a.lastModified === b.lastModified && a.size === b.size;

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * The stamp of a file just written. The writing is done once the writer is closed: a stamp that cannot be read (a
 * synchronisation tool or an antivirus holding the file) is read again once after a short wait, then given by the
 * writing itself; a wrong one only says « changed elsewhere », the content hash decides.
 */
async function stampAfterWriting(handle: FileSystemFileHandle, content: Blob): Promise<FileStamp> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return stampOf(await handle.getFile());
    } catch {
      if (attempt === 0) await pause(STAMP_RETRY_MS);
    }
  }
  return { lastModified: Date.now(), size: content.size };
}

/** Writes the content through a new writer; a writing that fails gives up the writer, the file left as it was. */
async function writeThrough(handle: FileSystemFileHandle, content: Blob): Promise<void> {
  const writer = await guarded(() => handle.createWritable());
  try {
    await writer.write(content);
    await writer.close();
  } catch (error) {
    await writer.abort().catch(() => undefined);
    throw translated(error);
  }
}

export const fileAccess: FileAccess = {
  available() {
    return typeof window.showOpenFilePicker === 'function' && typeof window.showSaveFilePicker === 'function';
  },

  // A browser without the pickers is told as one that blocks them (ADR 129 point 16): the caller shows neither.
  async pickToOpen() {
    const open = window.showOpenFilePicker;
    if (open === undefined) throw new FileAccessError('blocked');
    const handles = await picked(() => open.call(window, { ...PICKER, multiple: false }));
    return handles?.[0] ?? null;
  },

  async pickToSave(suggestedName) {
    const save = window.showSaveFilePicker;
    if (save === undefined) throw new FileAccessError('blocked');
    return picked(() => save.call(window, { ...PICKER, suggestedName }));
  },

  async permission(handle, ask) {
    const now = await guarded(() => handle.queryPermission(READ_WRITE));
    if (!ask || now !== 'prompt') return now;
    try {
      return await handle.requestPermission(READ_WRITE);
    } catch (error) {
      // Asked outside a recent gesture of the person, the browser refuses by a SecurityError: the permission is still
      // to ask, within a click; it is never told as a workstation that blocks the files.
      if (nameOf(error) === 'SecurityError') return 'prompt';
      throw translated(error);
    }
  },

  read(handle) {
    return guarded(async () => {
      const found = await handle.getFile();
      // The bytes are read now: a file changed afterwards neither changes them nor makes them unreadable later.
      const bytes = await found.arrayBuffer();
      return { file: new File([bytes], found.name, { type: found.type, lastModified: found.lastModified }), stamp: stampOf(found) };
    });
  },

  async write(handle, content, expected) {
    if (expected !== null) {
      const now = stampOf(await guarded(() => handle.getFile()));
      if (!sameStamp(now, expected)) throw new FileAccessError('changed');
    }
    await writeThrough(handle, content);
    return stampAfterWriting(handle, content);
  },

  sameEntry(a, b) {
    return guarded(() => a.isSameEntry(b));
  },
};
