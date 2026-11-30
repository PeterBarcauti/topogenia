// linkStore.ts
// The links of the projects to their shared files, kept by the browser (ADR 129 point 3): the only implementation of LinkStore and, with the preferences, the only module that touches the storage of the browser; one database, one store, one row per project code holding the eight fields of a link and nothing else; a storage absent or that refuses gives no link and never throws.

import type { FileStamp, Link, LinkStore } from './model.ts';

/** The database of the links at the origin of the application, its version and its one store. */
export const LINK_DATABASE = 'shared-files';
const LINK_DATABASE_VERSION = 1;
export const LINK_STORE = 'links';

/** The part of the databases of the browser the links use. */
export type LinkDatabases = Pick<IDBFactory, 'open'>;

/** The databases of the browser, or null where there are none or reaching them throws (a blocked storage). */
function browserDatabases(): LinkDatabases | null {
  try {
    // Typed as always there, it is absent from some pages (a test page, an older browser).
    return 'indexedDB' in window ? window.indexedDB : null;
  } catch {
    return null;
  }
}

const HASH = /^[0-9a-f]{64}$/;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/** The stamp, made again field by field; null when it is not one. */
function stampOf(value: unknown): FileStamp | null {
  if (!isObject(value) || typeof value.lastModified !== 'number' || typeof value.size !== 'number') return null;
  return { lastModified: value.lastModified, size: value.size };
}

/**
 * The link made again field by field, its time in universal time; null when it is not one (a row of another shape, a
 * hash or a time that is not one). Never the object given: what the browser keeps is these eight fields only.
 */
function linkOf(value: unknown): Link | null {
  if (!isObject(value)) return null;
  const { code, projectId, handle, fileName, contentSha256, structureVersion, exchangedAt } = value;
  const stamp = stampOf(value.stamp);
  const time = typeof exchangedAt === 'string' ? Date.parse(exchangedAt) : Number.NaN;
  if (typeof code !== 'string' || code === '' || typeof projectId !== 'string' || !isObject(handle) || typeof fileName !== 'string'
    || typeof contentSha256 !== 'string' || !HASH.test(contentSha256) || typeof structureVersion !== 'number' || !Number.isInteger(structureVersion) || structureVersion < 0 || Number.isNaN(time) || stamp === null) return null;
  return {
    code, projectId, handle: handle as unknown as FileSystemFileHandle, fileName, contentSha256, structureVersion,
    exchangedAt: new Date(time).toISOString(), stamp,
  };
}

/** The result of a request, or its failure. */
function resultOf<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => {
      resolve(request.result);
    };
    request.onerror = () => {
      reject(request.error ?? new Error('The request failed.'));
    };
  });
}

/** Opens the database, made with its store the first time; fails when the browser refuses or another tab holds it. */
function opened(databases: LinkDatabases): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const request = databases.open(LINK_DATABASE, LINK_DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(LINK_STORE)) database.createObjectStore(LINK_STORE, { keyPath: 'code' });
    };
    request.onsuccess = () => {
      const database = request.result;
      if (settled) {
        database.close();
        return;
      }
      settled = true;
      // A later version opened by another tab is never held back by this one.
      database.onversionchange = () => {
        database.close();
      };
      resolve(database);
    };
    request.onerror = () => {
      settled = true;
      reject(request.error ?? new Error('The storage refused.'));
    };
    request.onblocked = () => {
      settled = true;
      reject(new Error('The storage is held by another tab.'));
    };
  });
}

/** Runs one transaction on the store, the connection closed after it; its failure, or the transaction aborted, rejects. */
async function within<T>(databases: LinkDatabases, mode: IDBTransactionMode, run: (store: IDBObjectStore) => Promise<T>): Promise<T> {
  const database = await opened(databases);
  try {
    const transaction = database.transaction(LINK_STORE, mode);
    const done = new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => {
        resolve();
      };
      transaction.onabort = () => {
        reject(transaction.error ?? new Error('The storage refused.'));
      };
    });
    // The failure of a request also aborts the transaction: it is told once, by `done`.
    done.catch(() => undefined);
    const result = await run(transaction.objectStore(LINK_STORE));
    await done;
    return result;
  } finally {
    database.close();
  }
}

/** The links kept by the browser; `databases` is read at each call (the browser's by default, a double in the tests). */
export function createLinkStore(databases: () => LinkDatabases | null = browserDatabases): LinkStore {
  return {
    async get(code) {
      try {
        const found = databases();
        if (found === null) return null;
        const link = linkOf(await within(found, 'readonly', (store) => resultOf(store.get(code))));
        return link?.code === code ? link : null;
      } catch {
        return null;
      }
    },

    async put(link) {
      try {
        const row = linkOf(link);
        const found = databases();
        if (row === null || found === null) return false;
        await within(found, 'readwrite', (store) => resultOf(store.put(row)));
        return true;
      } catch {
        return false;
      }
    },

    async remove(code) {
      try {
        const found = databases();
        if (found !== null) await within(found, 'readwrite', (store) => resultOf(store.delete(code)));
      } catch {
        // The storage refused: the link may stay, a later gesture removes it again.
      }
    },
  };
}

/** The links of this browser, at the origin of the application. */
export const linkStore: LinkStore = createLinkStore();
