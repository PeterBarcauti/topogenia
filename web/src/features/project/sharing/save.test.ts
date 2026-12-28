// save.test.ts
// « Save » and « Save as » of a project linked to its shared file (ADR 129 points 5, 6 and 12): the permission first, the lock between tabs, the link read again, the writes sent before the file is read, nothing written in a conflict nor over a file of other languages or of another project, the link moved only by a file written.

import { PACKAGE_EXTENSION } from '../../../shared/i18n/i18n.ts';
import { contentOf, fakeFiles, fakeHost, fakeLinks, handleOf, HASH_1, HASH_2, HASH_3, type Journal } from '../../../test/fakeSharing.ts';
import type { Link } from './model.ts';
import { save, saveAs, type SaveDeps, type TabLock } from './save.ts';

const NOW = new Date('2026-11-29T10:15:00Z');

function setUp() {
  const journal: Journal = [];
  const disk = fakeFiles(journal);
  const store = fakeLinks(journal);
  const host = fakeHost(journal);
  const lock = { held: false };
  const tabLock: TabLock = {
    request: (name, run) => {
      journal.push(`lock ${name}`);
      return run(!lock.held);
    },
  };
  const pending = { sent: true, forms: false };
  const deps: SaveDeps = {
    files: disk.files, links: store.links, api: host.api, lock: tabLock, now: () => NOW,
    sendPendingWrites: () => {
      journal.push('sendPendingWrites');
      return Promise.resolve(pending.sent);
    },
    formsUnsaved: () => pending.forms,
  };
  // The project CONGES, saved once in its file: the link holds the hash of the file and the structure version of the project.
  const handle = handleOf(`CONGES_Conges${PACKAGE_EXTENSION}`);
  const { projectId } = host.fresh('CONGES', contentOf(HASH_1));
  const stamp = disk.put(handle, contentOf(HASH_1));
  const link: Link = {
    code: 'CONGES', projectId, handle, fileName: handle.name, contentSha256: HASH_1, structureVersion: 1,
    exchangedAt: '2026-11-28T09:00:00.000Z', stamp,
  };
  store.kept.set('CONGES', link);
  journal.length = 0;
  return { journal, disk, store, host, lock, pending, deps, handle, projectId, link };
}

const writes = (journal: Journal) => journal.filter((call) => call.startsWith('write ') || call.startsWith('link.put'));

describe('save: the order of its steps', () => {
  it('asks the permission before anything else', async () => {
    const { journal, deps, link, projectId, disk } = setUp();
    disk.state.permission = 'denied';
    expect(await save(deps, link, projectId)).toEqual({ kind: 'fault', fault: 'denied' });
    expect(journal).toEqual([`permission CONGES_Conges${PACKAGE_EXTENSION} ask`]);
    disk.state.permission = 'granted';
    journal.length = 0;
    await save(deps, link, projectId);
    expect(journal[0]).toBe(`permission CONGES_Conges${PACKAGE_EXTENSION} ask`);
    expect(journal[1]).toBe('lock shared-file:CONGES');
  });

  it('a permission still to ask is offered again within a click, never told refused', async () => {
    // The browser could not ask (no recent gesture of the person): the permission is still to ask, nothing else is done.
    const { journal, deps, link, projectId, disk } = setUp();
    disk.state.permission = 'prompt';
    expect(await save(deps, link, projectId)).toEqual({ kind: 'ask_permission', fileName: `CONGES_Conges${PACKAGE_EXTENSION}` });
    expect(journal).toEqual([`permission CONGES_Conges${PACKAGE_EXTENSION} ask`]);
    // Asked again within the click, granted: the save goes on to its end.
    disk.state.permission = 'granted';
    expect((await save(deps, link, projectId)).kind).toBe('nothing');
  });

  it('refuses while another tab saves the same project', async () => {
    const { journal, deps, link, projectId, lock } = setUp();
    lock.held = true;
    expect(await save(deps, link, projectId)).toEqual({ kind: 'busy_other_tab' });
    expect(journal).toEqual([`permission CONGES_Conges${PACKAGE_EXTENSION} ask`, 'lock shared-file:CONGES']);
  });

  it('reads the link again before each save', async () => {
    const { journal, deps, link, projectId, store, host, disk, handle } = setUp();
    // Another tab saved meanwhile: the link it kept holds the new hash, the new version and the new stamp.
    host.change(projectId, contentOf(HASH_2));
    const stamp = disk.put(handle, contentOf(HASH_2));
    store.kept.set('CONGES', { ...link, contentSha256: HASH_2, structureVersion: 2, stamp });
    expect(await save(deps, link, projectId)).toEqual({ kind: 'nothing', fileName: `CONGES_Conges${PACKAGE_EXTENSION}`, formNotInFile: false });
    expect(journal.slice(2, 3)).toEqual(['link.get CONGES']);
    expect(writes(journal)).toEqual([]);
  });

  it('stops without sending nor writing anything when another tab reloaded the project', async () => {
    const { journal, deps, link, projectId, store } = setUp();
    store.kept.set('CONGES', { ...link, projectId: 'p-reloaded' });
    expect(await save(deps, link, projectId)).toEqual({ kind: 'reloaded_elsewhere' });
    expect(journal).not.toContain('sendPendingWrites');
    expect(writes(journal)).toEqual([]);
  });

  it('a link gone gives no save', async () => {
    const { deps, link, projectId, store } = setUp();
    store.kept.clear();
    expect(await save(deps, link, projectId)).toEqual({ kind: 'not_linked' });
  });

  it('sends the writes waiting before it reads the file', async () => {
    const { journal, deps, link, projectId, host } = setUp();
    host.change(projectId, contentOf(HASH_2));
    await save(deps, link, projectId);
    expect(journal.indexOf('sendPendingWrites')).toBeGreaterThan(journal.indexOf('link.get CONGES'));
    expect(journal.indexOf('sendPendingWrites')).toBeLessThan(journal.indexOf(`read CONGES_Conges${PACKAGE_EXTENSION}`));
  });

  it('stops when a typing could not reach the host, and reads nothing', async () => {
    const { journal, deps, link, projectId, pending } = setUp();
    pending.sent = false;
    expect(await save(deps, link, projectId)).toEqual({ kind: 'writes_not_sent' });
    expect(journal).not.toContain(`read CONGES_Conges${PACKAGE_EXTENSION}`);
  });

  it('says that a form not validated is not in the file', async () => {
    const { deps, link, projectId, host, pending } = setUp();
    pending.forms = true;
    host.change(projectId, contentOf(HASH_2));
    expect(await save(deps, link, projectId)).toMatchObject({ kind: 'saved', formNotInFile: true });
  });

});

describe('save: what it decides', () => {
  it('writes nothing and gives the conflict when the file changed elsewhere', async () => {
    const { journal, deps, link, projectId, host, disk, handle } = setUp();
    host.change(projectId, contentOf(HASH_2));
    disk.put(handle, contentOf(HASH_3));
    expect(await save(deps, link, projectId)).toEqual({ kind: 'conflict', fileName: `CONGES_Conges${PACKAGE_EXTENSION}` });
    expect(journal).not.toContain(`api.exportShared ${projectId}`);
    expect(writes(journal)).toEqual([]);
    expect(disk.disk.get(handle)?.content.hash).toBe(HASH_3);
  });

  it('writes nothing and gives the conflict when the file changed between its reading and the writing', async () => {
    const { deps, link, projectId, host, disk, handle, store } = setUp();
    host.change(projectId, contentOf(HASH_2));
    const read = disk.files.read.bind(disk.files);
    disk.files.read = async (one) => {
      const got = await read(one);
      disk.put(handle, contentOf(HASH_3));
      return got;
    };
    expect(await save(deps, link, projectId)).toEqual({ kind: 'conflict', fileName: `CONGES_Conges${PACKAGE_EXTENSION}` });
    expect(disk.disk.get(handle)?.content.hash).toBe(HASH_3);
    expect(store.kept.get('CONGES')).toBe(link);
  });

  it('offers to reload when only the file changed, and writes nothing', async () => {
    const { journal, deps, link, projectId, disk, handle } = setUp();
    disk.put(handle, contentOf(HASH_2));
    expect(await save(deps, link, projectId)).toEqual({ kind: 'offer_reload', fileName: `CONGES_Conges${PACKAGE_EXTENSION}` });
    expect(writes(journal)).toEqual([]);
  });

  it('says there is nothing to save, without any export, when neither changed', async () => {
    const { journal, deps, link, projectId } = setUp();
    expect(await save(deps, link, projectId)).toEqual({ kind: 'nothing', fileName: `CONGES_Conges${PACKAGE_EXTENSION}`, formNotInFile: false });
    expect(journal).not.toContain(`api.exportShared ${projectId}`);
    expect(writes(journal)).toEqual([]);
  });

  it('refuses to save over a file that holds languages left out here, and offers save as when the project changed', async () => {
    const { journal, deps, link, projectId, disk, handle, host } = setUp();
    disk.put(handle, contentOf(HASH_2, 'CONGES', ['de']));
    expect(await save(deps, link, projectId)).toEqual({ kind: 'refuse_languages', languages: ['de'], localChanged: false });
    host.change(projectId, contentOf(HASH_3));
    expect(await save(deps, link, projectId)).toEqual({ kind: 'refuse_languages', languages: ['de'], localChanged: true });
    expect(journal).not.toContain(`api.exportShared ${projectId}`);
    expect(writes(journal)).toEqual([]);
  });

  it('refuses to save over a file of another project, before any decision', async () => {
    const { journal, deps, link, projectId, disk, handle, host } = setUp();
    host.change(projectId, contentOf(HASH_2));
    // Another project holds another content: its hash differs from the one of the link (the hash covers project.json).
    disk.put(handle, contentOf(HASH_3, 'ESSAI'));
    expect(await save(deps, link, projectId)).toEqual({ kind: 'other_project', fileCode: 'ESSAI', localChanged: true });
    expect(writes(journal)).toEqual([]);
  });

});

describe('save: the writing', () => {
  it('writes nothing when the content hash of the export is the one of the last exchange', async () => {
    const { journal, deps, link, projectId, host, store } = setUp();
    // The structure version moved on, the content did not (a change undone): nothing is written, the version is kept.
    host.change(projectId, contentOf(HASH_1));
    expect(await save(deps, link, projectId)).toEqual({ kind: 'nothing', fileName: `CONGES_Conges${PACKAGE_EXTENSION}`, formNotInFile: false });
    expect(journal).toContain(`api.exportShared ${projectId}`);
    expect(journal.filter((call) => call.startsWith('write '))).toEqual([]);
    expect(store.kept.get('CONGES')).toEqual({ ...link, structureVersion: 2 });
  });

  it('writes the export and keeps the new hash, the version read, the time and the stamp', async () => {
    const { journal, deps, link, projectId, host, store, disk, handle } = setUp();
    host.change(projectId, contentOf(HASH_2));
    expect(await save(deps, link, projectId)).toEqual({ kind: 'saved', fileName: `CONGES_Conges${PACKAGE_EXTENSION}`, formNotInFile: false, linkKept: true });
    expect(journal.slice(-2)).toEqual([`write CONGES_Conges${PACKAGE_EXTENSION}`, 'link.put CONGES']);
    expect(disk.disk.get(handle)?.content.hash).toBe(HASH_2);
    expect(store.kept.get('CONGES')).toEqual({
      ...link, contentSha256: HASH_2, structureVersion: 2, exchangedAt: '2026-11-29T10:15:00.000Z', stamp: disk.stampOf(handle),
    });
  });

  it('writes against the stamp read in this save, never the one of the link', async () => {
    const { deps, link, projectId, host, disk, handle } = setUp();
    // A synchronisation tool touched the date of the file without changing its content.
    disk.touch(handle);
    host.change(projectId, contentOf(HASH_2));
    expect(await save(deps, link, projectId)).toMatchObject({ kind: 'saved' });
    expect(disk.disk.get(handle)?.content.hash).toBe(HASH_2);
  });

  it('says when the browser did not keep the link of a file written', async () => {
    const { deps, link, projectId, host, store } = setUp();
    store.state.refuse = true;
    host.change(projectId, contentOf(HASH_2));
    expect(await save(deps, link, projectId)).toMatchObject({ kind: 'saved', linkKept: false });
  });

  it('keeps the old link when the writing fails, and gives its fault', async () => {
    const { deps, link, projectId, host, store, disk, handle } = setUp();
    host.change(projectId, contentOf(HASH_2));
    disk.state.writeFault = 'busy';
    expect(await save(deps, link, projectId)).toEqual({ kind: 'fault', fault: 'busy' });
    expect(store.kept.get('CONGES')).toBe(link);
    expect(disk.disk.get(handle)?.content.hash).toBe(HASH_1);
  });

  it('gives the fault of a file that cannot be read, and writes nothing', async () => {
    const { journal, deps, link, projectId, disk } = setUp();
    disk.state.readFault = 'unreadable';
    expect(await save(deps, link, projectId)).toEqual({ kind: 'fault', fault: 'unreadable' });
    expect(writes(journal)).toEqual([]);
  });

  it('exports without the people and with the milestones', async () => {
    const { journal, deps, link, projectId, host } = setUp();
    host.change(projectId, contentOf(HASH_2));
    await save(deps, link, projectId);
    // The only export of the port is the one of the shared file: without the people, with the milestones (ADR 129 point 10).
    expect(journal.filter((call) => call.startsWith('api.export'))).toEqual([`api.exportShared ${projectId}`]);
    // The file holds the hash of the last exchange: its hash alone, no whole preview (Q3).
    expect(journal.filter((call) => call.startsWith('api.preview') || call.startsWith('api.contentHash'))).toEqual([`api.contentHash ${projectId}`]);
  });

  it('a failure of the host is thrown and writes nothing', async () => {
    const { journal, deps, link, projectId, disk, handle } = setUp();
    disk.put(handle, contentOf(HASH_2));
    deps.api.previewReplacement = () => Promise.reject(new Error('PAQUET_INVALIDE'));
    await expect(save(deps, link, projectId)).rejects.toThrow('PAQUET_INVALIDE');
    expect(writes(journal)).toEqual([]);
  });
});

describe('saveAs', () => {
  it('save as writes a new file and moves the link to it', async () => {
    const { journal, deps, link, projectId, host, store, disk } = setUp();
    host.change(projectId, contentOf(HASH_2));
    const other = handleOf(`CONGES_Conges-copie${PACKAGE_EXTENSION}`);
    disk.state.picked = other;
    expect(await saveAs(deps, { id: projectId, code: 'CONGES', name: 'Conges' })).toEqual({
      kind: 'saved', fileName: `CONGES_Conges-copie${PACKAGE_EXTENSION}`, formNotInFile: false, linkKept: true,
    });
    expect(journal[0]).toBe(`pickToSave CONGES_Conges${PACKAGE_EXTENSION}`);
    expect(journal.indexOf('sendPendingWrites')).toBeLessThan(journal.indexOf(`api.exportShared ${projectId}`));
    expect(disk.disk.get(other)?.content.hash).toBe(HASH_2);
    expect(disk.disk.get(link.handle)?.content.hash).toBe(HASH_1);
    expect(store.kept.get('CONGES')).toEqual({
      code: 'CONGES', projectId, handle: other, fileName: other.name, contentSha256: HASH_2, structureVersion: 2,
      exchangedAt: '2026-11-29T10:15:00.000Z', stamp: disk.stampOf(other),
    });
  });

  it('a cancelled picker does nothing', async () => {
    const { journal, deps, projectId } = setUp();
    expect(await saveAs(deps, { id: projectId, code: 'CONGES', name: 'Conges' })).toEqual({ kind: 'cancelled' });
    expect(journal).toEqual([`pickToSave CONGES_Conges${PACKAGE_EXTENSION}`]);
  });

  it('save as proposes a name in any writing under its own form, and never a reserved code alone (ADR 148 point 5)', async () => {
    const { journal, deps, projectId } = setUp();
    await saveAs(deps, { id: projectId, code: 'CONGES', name: '受注・出荷' });
    await saveAs(deps, { id: projectId, code: 'CONGES', name: 'Заявка на отпуск' });
    await saveAs(deps, { id: projectId, code: 'CON', name: '!!!' });
    expect(journal).toEqual([
      `pickToSave CONGES_受注-出荷${PACKAGE_EXTENSION}`, `pickToSave CONGES_Заявка-на-отпуск${PACKAGE_EXTENSION}`, `pickToSave _CON${PACKAGE_EXTENSION}`,
    ]);
  });

  it('save as refuses while another tab saves the same project, and keeps the link when the writing fails', async () => {
    const { deps, projectId, lock, disk, store, link } = setUp();
    disk.state.picked = handleOf(`autre${PACKAGE_EXTENSION}`);
    lock.held = true;
    expect(await saveAs(deps, { id: projectId, code: 'CONGES', name: 'Conges' })).toEqual({ kind: 'busy_other_tab' });
    lock.held = false;
    disk.state.writeFault = 'full';
    expect(await saveAs(deps, { id: projectId, code: 'CONGES', name: 'Conges' })).toEqual({ kind: 'fault', fault: 'full' });
    expect(store.kept.get('CONGES')).toBe(link);
  });
});

describe('save: the hash alone first (Q3)', () => {
  it('writes by the short path, without the whole preview, when the file holds the hash of the last exchange', async () => {
    const { journal, deps, link, projectId, host, disk, handle, store } = setUp();
    // A synchronisation tool touched the date of the file, not its content: the stamp read in this save is the one written over.
    disk.touch(handle);
    host.change(projectId, contentOf(HASH_2));
    expect(await save(deps, link, projectId)).toEqual({ kind: 'saved', fileName: link.fileName, formNotInFile: false, linkKept: true });
    expect(journal.indexOf(`api.contentHash ${projectId}`)).toBeGreaterThan(journal.indexOf(`read ${link.fileName}`));
    expect(journal).not.toContain(`api.previewReplacement ${projectId}`);
    expect(journal.slice(-3)).toEqual([`api.exportShared ${projectId}`, `write ${link.fileName}`, `link.put ${link.code}`]);
    expect(disk.disk.get(handle)?.content.hash).toBe(HASH_2);
    expect(store.kept.get(link.code)).toMatchObject({ contentSha256: HASH_2, structureVersion: 2, stamp: disk.stampOf(handle) });
  });

  it('a file whose hash differs goes through the whole preview and gives the conflict, writing nothing', async () => {
    const { journal, deps, link, projectId, host, disk, handle, store } = setUp();
    host.change(projectId, contentOf(HASH_2));
    disk.put(handle, contentOf(HASH_3));
    expect(await save(deps, link, projectId)).toEqual({ kind: 'conflict', fileName: link.fileName });
    expect(journal.indexOf(`api.previewReplacement ${projectId}`)).toBeGreaterThan(journal.indexOf(`api.contentHash ${projectId}`));
    expect(journal).not.toContain(`api.exportShared ${projectId}`);
    expect(writes(journal)).toEqual([]);
    expect(disk.disk.get(handle)?.content.hash).toBe(HASH_3);
    expect(store.kept.get(link.code)).toBe(link);
  });

  it('the languages left out and another code are still refused on the long path', async () => {
    const { journal, deps, link, projectId, host, disk, handle } = setUp();
    host.change(projectId, contentOf(HASH_2));
    disk.put(handle, contentOf(HASH_3, link.code, ['de']));
    expect(await save(deps, link, projectId)).toEqual({ kind: 'refuse_languages', languages: ['de'], localChanged: true });
    disk.put(handle, contentOf(HASH_3, 'LEAVE'));
    expect(await save(deps, link, projectId)).toEqual({ kind: 'other_project', fileCode: 'LEAVE', localChanged: true });
    expect(journal.filter((call) => call.startsWith('api.previewReplacement'))).toHaveLength(2);
    expect(journal).not.toContain(`api.exportShared ${projectId}`);
    expect(writes(journal)).toEqual([]);
  });

  it('a hash alone that the host refuses never leads to a writing', async () => {
    const { journal, deps, link, projectId, host, store } = setUp();
    host.change(projectId, contentOf(HASH_2));
    host.state.hashRefused = true;
    await expect(save(deps, link, projectId)).rejects.toThrow('PAQUET_INVALIDE');
    expect(journal).not.toContain(`api.exportShared ${projectId}`);
    expect(writes(journal)).toEqual([]);
    expect(store.kept.get(link.code)).toBe(link);
  });
});
