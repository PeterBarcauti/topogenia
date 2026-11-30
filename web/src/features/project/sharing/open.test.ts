// open.test.ts
// « Open a shared project », reload, relink and unlink (ADR 129 points 7, 8, 9 and 12): the picker first, the preview before any import, a project linked to that file opened without writing, a reload with the bytes of its preview, the languages left out and another project code refused before any replacement, the stamp read only when the browser already allows it.

import { PACKAGE_EXTENSION } from '../../../shared/i18n/i18n.ts';
import { contentOf, fakeFiles, fakeHost, fakeLinks, handleOf, HASH_1, HASH_2, HASH_3, type Journal } from '../../../test/fakeSharing.ts';
import type { Link } from './model.ts';
import { changedElsewhere, importAndLink, openShared, reload, relink, replaceFromFile, unlink } from './open.ts';
import type { SaveDeps } from './save.ts';

const NOW = new Date('2026-11-29T11:30:00Z');

function setUp() {
  const journal: Journal = [];
  const disk = fakeFiles(journal);
  const store = fakeLinks(journal);
  const host = fakeHost(journal);
  const deps: SaveDeps = {
    files: disk.files, links: store.links, api: host.api, now: () => NOW,
    lock: { request: (_name, run) => run(true) },
    sendPendingWrites: () => {
      journal.push('sendPendingWrites');
      return Promise.resolve(true);
    },
    formsUnsaved: () => false,
  };
  const handle = handleOf(`CONGES_Conges${PACKAGE_EXTENSION}`);
  return { journal, disk, store, host, deps, handle };
}

/** The project CONGES here, linked to its file, both holding the content of the first hash. */
function linkedProject(world: ReturnType<typeof setUp>) {
  const { host, disk, store, handle, journal } = world;
  const { projectId, rootMapId } = host.fresh('CONGES', contentOf(HASH_1));
  const stamp = disk.put(handle, contentOf(HASH_1));
  const link: Link = {
    code: 'CONGES', projectId, handle, fileName: handle.name, contentSha256: HASH_1, structureVersion: 1,
    exchangedAt: '2026-11-28T09:00:00.000Z', stamp,
  };
  store.kept.set('CONGES', link);
  journal.length = 0;
  return { projectId, rootMapId, link };
}

const written = (journal: Journal) => journal.filter((call) => /^(write |link\.put|link\.remove|api\.importNew|api\.replace)/.test(call));

describe('openShared: the picker, the import and a project linked here', () => {
  it('opens the picker first', async () => {
    const world = setUp();
    expect(await openShared(world.deps)).toEqual({ kind: 'cancelled' });
    expect(world.journal).toEqual(['pickToOpen']);
  });

  it('imports and links a file of a free code after its preview', async () => {
    const world = setUp();
    world.disk.put(world.handle, contentOf(HASH_1));
    world.disk.state.picked = world.handle;
    const opened = await openShared(world.deps);
    expect(opened.kind).toBe('import_and_link');
    if (opened.kind !== 'import_and_link') return;
    expect(opened.preview.packageCode).toBe('CONGES');
    expect(written(world.journal)).toEqual([]);
    const linked = await importAndLink(world.deps, opened.read, opened.preview);
    expect(linked).toEqual({ kind: 'linked', projectId: 'p1', rootMapId: 'm-p1', fileName: `CONGES_Conges${PACKAGE_EXTENSION}`, linkKept: true });
    expect(world.journal.indexOf('api.previewNew')).toBeLessThan(world.journal.indexOf('api.importNew'));
    expect(world.store.kept.get('CONGES')).toEqual({
      code: 'CONGES', projectId: 'p1', handle: world.handle, fileName: `CONGES_Conges${PACKAGE_EXTENSION}`, contentSha256: HASH_1, structureVersion: 1,
      exchangedAt: '2026-11-29T11:30:00.000Z', stamp: world.disk.stampOf(world.handle),
    });
  });

  it('opens a project already linked to that file without writing', async () => {
    const world = setUp();
    const { projectId, rootMapId } = linkedProject(world);
    world.disk.state.picked = world.handle;
    expect(await openShared(world.deps)).toEqual({ kind: 'open', projectId, rootMapId, fileName: `CONGES_Conges${PACKAGE_EXTENSION}` });
    expect(written(world.journal)).toEqual([]);
  });

  it('reloads a linked project whose file changed, or gives the conflict when the project changed too', async () => {
    const world = setUp();
    const { projectId, link } = linkedProject(world);
    world.disk.put(world.handle, contentOf(HASH_2));
    world.disk.state.picked = world.handle;
    expect(await openShared(world.deps)).toMatchObject({ kind: 'reload', pending: { code: 'CONGES', projectId, version: 1 } });
    world.host.change(projectId, contentOf(HASH_3));
    expect(await openShared(world.deps)).toMatchObject({ kind: 'conflict', link, pending: { code: 'CONGES', projectId, version: 2 } });
    expect(written(world.journal)).toEqual([]);
  });

});

describe('openShared: a code taken or in the trash', () => {
  it('asks before linking and replacing a project of that code not linked to this file, and names the other file', async () => {
    const world = setUp();
    const { projectId } = linkedProject(world);
    const other = handleOf(`CONGES_autre${PACKAGE_EXTENSION}`);
    world.disk.put(other, contentOf(HASH_2));
    world.disk.state.picked = other;
    expect(await openShared(world.deps)).toMatchObject({ kind: 'ask_link_and_replace', otherFile: `CONGES_Conges${PACKAGE_EXTENSION}`, pending: { projectId } });
    world.store.kept.clear();
    expect(await openShared(world.deps)).toMatchObject({ kind: 'ask_link_and_replace', otherFile: null, pending: { projectId } });
    expect(written(world.journal)).toEqual([]);
  });

  it('a link to a project of that code deleted then made again is lost', async () => {
    const world = setUp();
    const { link } = linkedProject(world);
    world.store.kept.set('CONGES', { ...link, projectId: 'p-gone' });
    world.disk.state.picked = world.handle;
    expect(await openShared(world.deps)).toMatchObject({ kind: 'ask_link_and_replace', otherFile: null });
  });

  it('asks to restore or erase first a code in the trash', async () => {
    const world = setUp();
    world.host.state.trash.add('CONGES');
    world.disk.put(world.handle, contentOf(HASH_1));
    world.disk.state.picked = world.handle;
    expect(await openShared(world.deps)).toEqual({ kind: 'restore_or_erase_first', code: 'CONGES' });
  });

  it('refuses and names the languages left out', async () => {
    const world = setUp();
    world.disk.put(world.handle, contentOf(HASH_1, 'CONGES', ['de', 'it']));
    world.disk.state.picked = world.handle;
    expect(await openShared(world.deps)).toEqual({ kind: 'refuse_languages', languages: ['de', 'it'] });
    expect(written(world.journal)).toEqual([]);
  });

  it('gives the fault of a file that cannot be read', async () => {
    const world = setUp();
    world.disk.state.picked = world.handle;
    expect(await openShared(world.deps)).toEqual({ kind: 'fault', fault: 'not_found' });
  });
});

describe('reload', () => {
  it('reloads with the bytes of its preview and keeps the hash of the file read', async () => {
    const world = setUp();
    const { projectId, link } = linkedProject(world);
    const content = contentOf(HASH_2);
    world.disk.put(world.handle, content);
    const shown = await reload(world.deps, link);
    expect(shown.kind).toBe('preview');
    if (shown.kind !== 'preview') return;
    expect(shown.pending.read.file).toBe(content.blob);
    // A colleague writes the file again after the preview: the reload still sends what was shown, and keeps its hash.
    world.disk.put(world.handle, contentOf(HASH_3));
    const replaced = await replaceFromFile(world.deps, shown.pending);
    expect(replaced).toMatchObject({ kind: 'reloaded' });
    expect(world.journal).toContain(`api.replace ${projectId} 1`);
    expect(world.host.projects.get('p2')?.content.hash).toBe(HASH_2);
    expect(world.store.kept.get('CONGES')).toMatchObject({ contentSha256: HASH_2, stamp: shown.pending.read.stamp });
  });

  it('a reload links the new project and gives its root map', async () => {
    const world = setUp();
    const { link } = linkedProject(world);
    world.disk.put(world.handle, contentOf(HASH_2));
    const shown = await reload(world.deps, link);
    if (shown.kind !== 'preview') throw new Error(shown.kind);
    expect(await replaceFromFile(world.deps, shown.pending)).toEqual({
      kind: 'reloaded', projectId: 'p2', rootMapId: 'm-p2', fileName: `CONGES_Conges${PACKAGE_EXTENSION}`, linkKept: true,
    });
    expect(world.store.kept.get('CONGES')).toEqual({
      code: 'CONGES', projectId: 'p2', handle: world.handle, fileName: `CONGES_Conges${PACKAGE_EXTENSION}`, contentSha256: HASH_2, structureVersion: 1,
      exchangedAt: '2026-11-29T11:30:00.000Z', stamp: shown.pending.read.stamp,
    });
  });

  it('a reload refuses a file that holds languages left out here, and says whether the project changed', async () => {
    const world = setUp();
    const { projectId, link } = linkedProject(world);
    world.disk.put(world.handle, contentOf(HASH_2, 'CONGES', ['de']));
    expect(await reload(world.deps, link)).toEqual({ kind: 'refuse_languages', languages: ['de'], localChanged: false });
    world.host.change(projectId, contentOf(HASH_3));
    expect(await reload(world.deps, link)).toEqual({ kind: 'refuse_languages', languages: ['de'], localChanged: true });
    expect(written(world.journal)).toEqual([]);
  });

  it('a replacement always refuses the languages left out and another code, whoever prepared it', async () => {
    const world = setUp();
    const { projectId } = linkedProject(world);
    const read = { handle: world.handle, file: contentOf(HASH_2).blob as File, stamp: { lastModified: 1, size: 1 } };
    const preview = { packageCode: 'CONGES', codeState: 'taken' as const, contentSha256: HASH_2, ignoredLanguages: ['de'], preview: {} as never };
    expect(await replaceFromFile(world.deps, { code: 'CONGES', projectId, version: 1, read, preview })).toEqual({ kind: 'refuse_languages', languages: ['de'] });
    const other = { ...preview, packageCode: 'ESSAI', ignoredLanguages: [] };
    expect(await replaceFromFile(world.deps, { code: 'CONGES', projectId, version: 1, read, preview: other })).toEqual({ kind: 'other_project', fileCode: 'ESSAI' });
    expect(written(world.journal)).toEqual([]);
  });

  it('refuses a file of another project code before any replacement', async () => {
    const world = setUp();
    const { link } = linkedProject(world);
    world.disk.put(world.handle, contentOf(HASH_2, 'ESSAI'));
    expect(await reload(world.deps, link)).toEqual({ kind: 'other_project', fileCode: 'ESSAI', localChanged: false });
    expect(written(world.journal)).toEqual([]);
  });

  it('asks the permission of the file before it reads it', async () => {
    const world = setUp();
    const { link } = linkedProject(world);
    world.disk.state.permission = 'denied';
    expect(await reload(world.deps, link)).toEqual({ kind: 'fault', fault: 'denied' });
    expect(world.journal).toEqual([`permission CONGES_Conges${PACKAGE_EXTENSION} ask`]);
    // Still to ask (no recent gesture): offered again within a click, never told refused.
    world.disk.state.permission = 'prompt';
    expect(await reload(world.deps, link)).toEqual({ kind: 'ask_permission', fileName: `CONGES_Conges${PACKAGE_EXTENSION}` });
  });
});

describe('relink', () => {
  it('relinks without writing when the file and the project hold the same content', async () => {
    const world = setUp();
    const { projectId } = world.host.fresh('CONGES', contentOf(HASH_1));
    world.disk.put(world.handle, contentOf(HASH_1));
    world.disk.state.picked = world.handle;
    world.journal.length = 0;
    expect(await relink(world.deps, projectId)).toEqual({ kind: 'linked_same', fileName: `CONGES_Conges${PACKAGE_EXTENSION}`, linkKept: true });
    expect(world.journal[0]).toBe('pickToOpen');
    expect(world.journal.filter((call) => call.startsWith('write '))).toEqual([]);
    expect(world.store.kept.get('CONGES')).toMatchObject({ projectId, contentSha256: HASH_1, structureVersion: 1 });
  });

  it('a relink of a file that differs gives the three choices', async () => {
    const world = setUp();
    const { projectId } = world.host.fresh('CONGES', contentOf(HASH_1));
    world.disk.put(world.handle, contentOf(HASH_2));
    world.disk.state.picked = world.handle;
    world.journal.length = 0;
    expect(await relink(world.deps, projectId)).toMatchObject({ kind: 'differs', pending: { code: 'CONGES', projectId, version: 1 } });
    expect(written(world.journal)).toEqual([]);
  });

  it('a relink refuses the languages left out first, then a file of another project', async () => {
    const world = setUp();
    const { projectId } = world.host.fresh('CONGES', contentOf(HASH_1));
    world.disk.put(world.handle, contentOf(HASH_2, 'ESSAI', ['de']));
    world.disk.state.picked = world.handle;
    expect(await relink(world.deps, projectId)).toEqual({ kind: 'refuse_languages', languages: ['de'] });
    world.disk.put(world.handle, contentOf(HASH_2, 'ESSAI'));
    expect(await relink(world.deps, projectId)).toEqual({ kind: 'other_project', fileCode: 'ESSAI' });
    expect(written(world.journal)).toEqual([]);
  });
});

describe('unlink', () => {
  it('unlink removes the link only', async () => {
    const world = setUp();
    const { projectId, link } = linkedProject(world);
    world.store.kept.set('ESSAI', { ...link, code: 'ESSAI' });
    expect(await unlink(world.deps, 'CONGES')).toEqual({ kind: 'unlinked', fileName: `CONGES_Conges${PACKAGE_EXTENSION}` });
    expect(world.journal).toEqual(['link.get CONGES', 'link.remove CONGES']);
    expect([...world.store.kept.keys()]).toEqual(['ESSAI']);
    expect(world.host.projects.has(projectId)).toBe(true);
    expect(world.disk.stampOf(world.handle)).toBeDefined();
    expect(await unlink(world.deps, 'CONGES')).toEqual({ kind: 'not_linked' });
  });
});

describe('changedElsewhere', () => {
  it('tells a file changed elsewhere only when the browser already allows reading', async () => {
    const world = setUp();
    const { link } = linkedProject(world);
    expect(await changedElsewhere(world.deps, link)).toBe(false);
    world.disk.put(world.handle, contentOf(HASH_2));
    expect(await changedElsewhere(world.deps, link)).toBe(true);
    world.disk.state.permission = 'prompt';
    world.journal.length = 0;
    expect(await changedElsewhere(world.deps, link)).toBe(false);
    expect(world.journal).toEqual([`permission CONGES_Conges${PACKAGE_EXTENSION} query`]);
  });

  it('a file that cannot be read is no change told', async () => {
    const world = setUp();
    const { link } = linkedProject(world);
    world.disk.state.readFault = 'unreadable';
    expect(await changedElsewhere(world.deps, link)).toBe(false);
  });
});
