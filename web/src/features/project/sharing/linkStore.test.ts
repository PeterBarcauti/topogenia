// linkStore.test.ts
// The links kept by the browser (ADR 129 point 3): one row per project code given back, only the eight fields of a link written, a link removed, a storage absent or that refuses which gives no link and never throws; the database of the browser doubled by hand (test/fakeIndexedDb.ts).

import { PACKAGE_EXTENSION } from '../../../shared/i18n/i18n.ts';
import { FakeDatabases } from '../../../test/fakeIndexedDb.ts';
import { LINK_DATABASE, LINK_STORE, createLinkStore, linkStore } from './linkStore.ts';
import type { Link } from './model.ts';

const HASH_A = 'a'.repeat(64);
const HASH_B = '0123456789abcdef'.repeat(4);

/** A handle as the browser keeps it: an object it clones, never a path. */
const handle = (name: string) => ({ kind: 'file', name }) as unknown as FileSystemFileHandle;

const linkOf = (code: string, changes: Partial<Link> = {}): Link => ({
  code,
  projectId: `id-${code}`,
  handle: handle(`${code}_Conges${PACKAGE_EXTENSION}`),
  fileName: `${code}_Conges${PACKAGE_EXTENSION}`,
  contentSha256: HASH_A,
  structureVersion: 12,
  exchangedAt: '2026-11-29T08:00:00.000Z',
  stamp: { lastModified: 1_790_000_000_000, size: 2048 },
  ...changes,
});

const storeOn = (databases: FakeDatabases) => createLinkStore(() => databases);

describe('the links of the shared files (ADR 129 point 3)', () => {
  it('keeps one link per project code and gives it back', async () => {
    const databases = new FakeDatabases();
    const links = storeOn(databases);
    expect(await links.get('ESSAI')).toBeNull();
    expect(await links.put(linkOf('ESSAI'))).toBe(true);
    expect(await links.put(linkOf('CONGES'))).toBe(true);
    const again = linkOf('ESSAI', { projectId: 'id-reloaded', contentSha256: HASH_B, structureVersion: 13, exchangedAt: '2026-11-29T12:30:00+02:00' });
    expect(await links.put(again)).toBe(true);
    // The time is kept in universal time; the link of the code is the last one written.
    expect(await links.get('ESSAI')).toEqual({ ...again, exchangedAt: '2026-11-29T10:30:00.000Z' });
    expect(await links.get('CONGES')).toEqual(linkOf('CONGES'));
    expect([...databases.rowsOf(LINK_DATABASE, LINK_STORE).keys()].sort()).toEqual(['CONGES', 'ESSAI']);
    // Each gesture closes its connection.
    expect(databases.connections).toBe(0);
  });

  it('writes only the fields of a link', async () => {
    const databases = new FakeDatabases();
    const links = storeOn(databases);
    const heavier = { ...linkOf('ESSAI'), login: 'camille', content: 'the whole project', stamp: { lastModified: 5, size: 6, name: 'other' } };
    expect(await links.put(heavier)).toBe(true);
    const row = databases.rowsOf(LINK_DATABASE, LINK_STORE).get('ESSAI') as Record<string, unknown>;
    expect(Object.keys(row).sort()).toEqual(['code', 'contentSha256', 'exchangedAt', 'fileName', 'handle', 'projectId', 'stamp', 'structureVersion']);
    expect(row.stamp).toEqual({ lastModified: 5, size: 6 });
    expect(await links.get('ESSAI')).toEqual(linkOf('ESSAI', { stamp: { lastModified: 5, size: 6 } }));
    // A row of another shape read back is no link; a link that is not one is not written.
    databases.rowsOf(LINK_DATABASE, LINK_STORE).set('OLD', { code: 'OLD', path: `shared/OLD${PACKAGE_EXTENSION}` });
    expect(await links.get('OLD')).toBeNull();
    // A structure version is a whole number, zero or more: never NaN, a fraction or below zero.
    for (const wrong of [{ contentSha256: 'ABC' }, { exchangedAt: 'yesterday' }, { code: '' }, { structureVersion: Number.NaN }, { structureVersion: 1.5 }, { structureVersion: -1 }]) {
      expect(await links.put(linkOf('BAD', wrong))).toBe(false);
    }
    expect(databases.rowsOf(LINK_DATABASE, LINK_STORE).has('BAD')).toBe(false);
  });

  it('a link removed is gone and the others stay', async () => {
    const databases = new FakeDatabases();
    const links = storeOn(databases);
    await links.put(linkOf('ESSAI'));
    await links.put(linkOf('CONGES'));
    await links.remove('ESSAI');
    await links.remove('NONE');
    expect([await links.get('ESSAI'), await links.get('CONGES')]).toEqual([null, linkOf('CONGES')]);
  });

  it('a storage that refuses gives no link and never throws', async () => {
    // No database at all, as in this test page: the store of the browser itself.
    expect([await linkStore.get('ESSAI'), await linkStore.put(linkOf('ESSAI'))]).toEqual([null, false]);
    await expect(linkStore.remove('ESSAI')).resolves.toBeUndefined();
    // Reaching the databases throws (a blocked storage).
    Object.defineProperty(window, 'indexedDB', {
      configurable: true,
      get: () => {
        throw new DOMException('Blocked', 'SecurityError');
      },
    });
    try {
      expect([await createLinkStore().get('ESSAI'), await createLinkStore().put(linkOf('ESSAI'))]).toEqual([null, false]);
    } finally {
      Reflect.deleteProperty(window, 'indexedDB');
    }
    // An opening that throws or fails, and writings refused.
    for (const options of [{ throwOnOpen: true }, { failOpen: true }, { refuseWrites: true }]) {
      const databases = new FakeDatabases(options);
      const links = storeOn(databases);
      expect([await links.put(linkOf('ESSAI')), await links.get('ESSAI')]).toEqual([false, null]);
      await expect(links.remove('ESSAI')).resolves.toBeUndefined();
      expect(databases.connections).toBe(0);
    }
    // A writing refused keeps the link written before.
    const databases = new FakeDatabases();
    await storeOn(databases).put(linkOf('ESSAI'));
    const refusing = new FakeDatabases({ refuseWrites: true });
    refusing.databases.set(LINK_DATABASE, databases.databases.get(LINK_DATABASE) ?? { version: 1, stores: new Map() });
    expect(await storeOn(refusing).put(linkOf('ESSAI', { contentSha256: HASH_B }))).toBe(false);
    expect(await storeOn(refusing).get('ESSAI')).toEqual(linkOf('ESSAI'));
  });
});
