// sharingGestures.test.ts
// The gestures of the shared file on the doubles of its ports: the flag of the file behind raised as soon as the linked project is modified (a write of the project outside its maps included), lifted by a save, a reload, « Unlink » and the link gone, never by a return to the home page (D2, review 31) nor by the page left (audit FIAB-02); two tabs on one project, the save of one read again by the other, whose closing then hands nothing over (second reading of FIAB-02); a project linked to no file read with no request to the host; the permission still to ask offered again within a click; a refusal of the host said with nothing written.

import { act } from '@testing-library/react';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { openProject, type OpenProject } from '../../../shared/state/openProject.ts';
import { behindProjects } from '../../../shared/state/pendingWrites.ts';
import { send } from '../../../api/request.ts';
import { fakeApi } from '../../../test/fakeApi.ts';
import { contentOf, fakeFiles, fakeHost, fakeLinks, handleOf, HASH_1, HASH_2, HASH_3, type Journal } from '../../../test/fakeSharing.ts';
import { PACKAGE_EXTENSION } from '../../../shared/i18n/i18n.ts';
import { declareWrites } from '../../../app/desktopWrites.ts';
import type { Link } from './model.ts';
import type { SharingPeers } from './peers.ts';
import type { SaveDeps } from './save.ts';
import { closeSharing, sharingStore } from './sharingStore.ts';
import { Sharing, type SharedProject, type SharingUi } from './sharingGestures.ts';
import { followPage } from './useSharing.ts';

const NOW = new Date('2026-11-29T10:15:00Z');

function setUp() {
  const journal: Journal = [];
  const disk = fakeFiles(journal);
  const store = fakeLinks(journal);
  const host = fakeHost(journal);
  const deps: SaveDeps = {
    files: disk.files, links: store.links, api: host.api, now: () => NOW,
    lock: { request: (_name, run) => run(true) }, sendPendingWrites: () => Promise.resolve(true), formsUnsaved: () => false,
  };
  const said: string[] = [];
  const opened: string[] = [];
  const ui: SharingUi = {
    notify: (text) => {
      said.push(text);
    },
    openMap: (mapId) => {
      opened.push(mapId);
    },
    retentionDays: () => Promise.resolve(30),
  };
  const handle = handleOf(`CONGES_Conges${PACKAGE_EXTENSION}`);
  const { projectId } = host.fresh('CONGES', contentOf(HASH_1, 'CONGES'));
  const stamp = disk.put(handle, contentOf(HASH_1, 'CONGES'));
  const link: Link = {
    code: 'CONGES', projectId, handle, fileName: handle.name, contentSha256: HASH_1, structureVersion: 1, exchangedAt: '2026-11-28T09:00:00.000Z', stamp,
  };
  store.kept.set('CONGES', link);
  const sharing = new Sharing(deps, ui);
  const project: SharedProject = { id: projectId, code: 'CONGES', name: 'Conges' };
  return { journal, disk, store, host, deps, said, opened, sharing, handle, projectId, link, project };
}

/** The project shown by the editor, as the map declares it. */
const show = (id: string, structureVersion: number) => {
  act(() => {
    openProject.setState({ project: { id, code: 'CONGES', structureVersion } as unknown as OpenProject });
  });
};

const settle = () => act(() => new Promise<void>((resolve) => {
  setTimeout(resolve, 0);
}));

const ends: (() => void)[] = [];

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  for (const end of ends.splice(0)) end();
  vi.unstubAllGlobals();
  act(() => {
    openProject.setState({ project: null });
    closeSharing();
  });
});

/** A linked project followed, then modified on the host: the flag is raised. */
async function modified() {
  const set = setUp();
  ends.push(followPage(set.sharing), () => {
    set.sharing.leave();
  });
  show(set.projectId, 1);
  await settle();
  expect(set.sharing.state.getState().link).not.toBeNull();
  expect(behindProjects()).toEqual([]);
  set.host.change(set.projectId, contentOf(HASH_2, 'CONGES'));
  show(set.projectId, 2);
  await settle();
  return set;
}

describe('the flag of the file behind (D2, review 31)', () => {
  it('is raised as soon as the linked project is modified', async () => {
    const { sharing } = await modified();
    expect(sharing.state.getState().modified).toBe(true);
    expect(behindProjects()).toEqual(['CONGES']);
  });

  it('is lifted by a successful save', async () => {
    const { sharing, said, project } = await modified();
    await sharing.save(project);
    expect(said[0]).toBe(`Enregistré dans CONGES_Conges${PACKAGE_EXTENSION}.`);
    expect(behindProjects()).toEqual([]);
    expect(sharing.state.getState().modified).toBe(false);
  });

  it('is not lifted by a save that writes nothing (the conflict)', async () => {
    const { sharing, disk, handle, project } = await modified();
    disk.put(handle, contentOf(HASH_3, 'CONGES'));
    await sharing.save(project);
    expect(sharingStore.getState().dialog).toEqual({ kind: 'conflict', fileName: `CONGES_Conges${PACKAGE_EXTENSION}` });
    expect(behindProjects()).toEqual(['CONGES']);
  });

  it('is lifted by a reload, which opens the root map of the new project', async () => {
    const { sharing, disk, handle, opened, journal, project } = await modified();
    disk.put(handle, contentOf(HASH_3, 'CONGES'));
    await sharing.save(project);
    sharing.actions.reload();
    await settle();
    expect(sharingStore.getState().dialog?.kind).toBe('reload');
    sharing.actions.confirmReload();
    await settle();
    expect(journal.some((call) => call.startsWith('api.replace '))).toBe(true);
    expect(opened).toHaveLength(1);
    expect(behindProjects()).toEqual([]);
  });

  it('is lifted by « Unlink »', async () => {
    const { sharing, store, project } = await modified();
    await sharing.unlink(project);
    expect(store.kept.has('CONGES')).toBe(false);
    expect(behindProjects()).toEqual([]);
  });

  it('is kept when the page is left: a tab closed has not brought its file up to date (audit FIAB-02)', async () => {
    await modified();
    window.dispatchEvent(new Event('pagehide'));
    expect(behindProjects()).toEqual(['CONGES']);
  });

});

describe('the flag of the file behind, beside the map (audit I-04, I-11)', () => {
  it('is lifted when the link of the project is gone: replaced by a package, a new identifier under its code (audit I-11)', async () => {
    const { sharing, store, link } = await modified();
    store.kept.set('CONGES', { ...link, projectId: 'another-project' });
    await sharing.refresh();
    expect(sharing.state.getState().link).toBeNull();
    expect(behindProjects()).toEqual([]);
  });

  it('is raised by a write of the project made outside its maps: rules, milestones, properties, translations (audit I-04)', async () => {
    const set = setUp();
    ends.push(followPage(set.sharing), () => {
      set.sharing.leave();
    });
    show(set.projectId, 1);
    await settle();
    expect(set.sharing.state.getState().modified).toBe(false);
    const writes = ['put rules', 'post milestones', 'put classification', 'post translations'] as const;
    fakeApi(Object.fromEntries(writes.map((write) => {
      const [method, part] = write.split(' ');
      return [`${String(method).toUpperCase()} /api/projects/${set.projectId}/${String(part)}`, { json: {} }];
    })));
    for (const write of writes) {
      set.host.change(set.projectId, contentOf(HASH_2, 'CONGES'));
      const [method, part] = write.split(' ') as ['put' | 'post', string];
      await send(method, `/api/projects/{id}/${part}`, { path: { id: set.projectId } });
      await settle();
      expect([write, set.sharing.state.getState().modified, behindProjects()]).toEqual([write, true, ['CONGES']]);
      await set.sharing.save(set.project);
      expect([write, behindProjects()]).toEqual([write, []]);
    }
  });

});

describe('a reading of the status of a project linked to no file (recheck of 12 h 15)', () => {
  it('asks the host nothing for a project without a link, and reads the project once for a linked one', async () => {
    const { sharing, store, journal, projectId } = setUp();
    store.kept.delete('CONGES');
    await sharing.follow({ id: projectId, code: 'CONGES' });
    await sharing.refresh();
    expect(journal.filter((entry) => entry.startsWith('api.project '))).toEqual([]);
    expect(sharing.state.getState()).toMatchObject({ project: { id: projectId, code: 'CONGES' }, link: null, modified: false, changedElsewhere: false });
    expect(behindProjects()).toEqual([]);

    const linked = setUp();
    linked.journal.length = 0;
    await linked.sharing.follow({ id: linked.projectId, code: 'CONGES' });
    expect(linked.journal.filter((entry) => entry.startsWith('api.project '))).toEqual([`api.project ${linked.projectId}`]);
    expect(linked.sharing.state.getState()).toMatchObject({ project: { name: 'CONGES' }, link: { code: 'CONGES' }, modified: false });
  });
});

describe('the flag of the file behind after a write that leaves the map shown as it is (audit I-04, recheck of 12 h 15)', () => {
  /** A sheet validated or its clarification, a comment of presentation, the status of a pain point: each one carried by the shared file. */
  const writes = [
    ['post', '/api/steps/{id}/sheet/validate'], ['post', '/api/steps/{id}/sheet/clarification'], ['put', '/api/steps/{id}/sheet/clarification'],
    ['delete', '/api/steps/{id}/sheet/clarification'], ['put', '/api/steps/{id}/presentation-comment'], ['put', '/api/flows/{id}/presentation-comment'],
    ['post', '/api/maps/{id}/presentation-comments'], ['put', '/api/steps/{id}/pain-points/{painPointId}/status'],
  ] as const;
  const concrete = (route: string) => route.replace('{id}', 'x1').replace('{painPointId}', 'pp1');

  it('is raised by each of them on a linked project up to date', async () => {
    const set = setUp();
    ends.push(followPage(set.sharing), () => {
      set.sharing.leave();
    });
    show(set.projectId, 1);
    await settle();
    expect(set.sharing.state.getState().modified).toBe(false);
    fakeApi(Object.fromEntries(writes.map(([method, route]) => [`${method.toUpperCase()} ${concrete(route)}`, { json: {} }])));
    for (const [method, route] of writes) {
      set.host.change(set.projectId, contentOf(HASH_2, 'CONGES'));
      await send(method, route, { path: { id: 'x1', painPointId: 'pp1' } });
      await settle();
      expect([route, set.sharing.state.getState().modified, behindProjects()]).toEqual([route, true, ['CONGES']]);
      await set.sharing.save(set.project);
      expect([route, behindProjects()]).toEqual([route, []]);
    }
  });

  it('is not read again by a write the map shown follows by its own version, nor by a request of the assistant', async () => {
    const set = setUp();
    ends.push(followPage(set.sharing), () => {
      set.sharing.leave();
    });
    show(set.projectId, 1);
    await settle();
    const followed = [['post', '/api/maps/{id}/steps'], ['patch', '/api/flows/{id}'], ['post', '/api/maps/{id}/assistant/prompt']] as const;
    fakeApi(Object.fromEntries(followed.map(([method, route]) => [`${method.toUpperCase()} ${concrete(route)}`, { json: {} }])));
    set.journal.length = 0;
    for (const [method, route] of followed) await send(method, route, { path: { id: 'x1' } });
    await settle();
    expect(set.journal.filter((entry) => entry.startsWith('api.project '))).toEqual([]);
  });
});

describe('a reading of the status begun before a gesture (review, minor 7)', () => {
  it('writes nothing once the gesture is done: no « modified » nor flag after a save that succeeded', async () => {
    const set = await modified();
    const project = set.deps.api.project.bind(set.deps.api);
    let release: () => void = () => undefined;
    let held = true;
    set.deps.api.project = (id) => {
      if (!held) return project(id);
      held = false;
      return new Promise((resolve, reject) => { release = () => { project(id).then(resolve, reject); }; });
    };
    const reading = set.sharing.refresh();
    await settle();
    await set.sharing.save(set.project);
    expect([set.sharing.state.getState().modified, behindProjects()]).toEqual([false, []]);
    release();
    await reading;
    await settle();
    expect([set.sharing.state.getState().modified, behindProjects()]).toEqual([false, []]);
  });
});

describe('the flag of the file behind, on the home page (D2)', () => {
  it('is not lifted by a return to the home page', async () => {
    const { sharing } = await modified();
    act(() => {
      openProject.setState({ project: null });
    });
    await settle();
    expect(sharing.state.getState().link).toBeNull();
    expect(behindProjects()).toEqual(['CONGES']);
  });
});

describe('what the gestures show', () => {
  it('a permission still to ask offers the button that asks it again within a click, never « refused »', async () => {
    const { sharing, disk, said, project } = await modified();
    disk.state.permission = 'prompt';
    await sharing.save(project);
    expect(sharingStore.getState().dialog).toEqual({ kind: 'permission', fileName: `CONGES_Conges${PACKAGE_EXTENSION}` });
    disk.state.permission = 'granted';
    sharing.actions.askPermission();
    await settle();
    expect(said).toEqual([`Enregistré dans CONGES_Conges${PACKAGE_EXTENSION}.`]);
  });

  it('a refusal of the host is said with its message, nothing written, « Save as » offered when the project changed', async () => {
    const { sharing, deps, journal, project } = await modified();
    deps.api.contentHash = () => Promise.reject(new Error('Le paquet est abîmé.'));
    await sharing.save(project);
    expect(sharingStore.getState().dialog).toMatchObject({ kind: 'host_refused', offerSaveAs: true });
    expect(journal.filter((call) => call.startsWith('write '))).toEqual([]);
  });
});

/** Tabs of one browser joined as its channel joins them: what one tells, every tab hears, itself included, on a later task. */
function oneBrowser(): () => SharingPeers {
  const tabs = new Set<(code: string) => void>();
  return () => ({
    tell: (code) => {
      for (const heard of [...tabs]) setTimeout(() => { heard(code); }, 0);
    },
    listen: (heard) => {
      tabs.add(heard);
      return () => { tabs.delete(heard); };
    },
  });
}

/** The names the host holds a shared file behind under: the last declaration of each name wins (`DesktopWrites.Declare`). */
function heldBehind(sent: ReturnType<typeof fakeApi>): string[] {
  const last = new Map<string, unknown>();
  for (const call of sent.filter((one) => one.path === '/api/desktop/writes')) last.set((call.body as { tab: string }).tab, call.body);
  return [...last].filter(([, body]) => (body as { behind?: boolean }).behind === true).map(([name]) => name).sort();
}

/** Two tabs A and B of one browser on the linked project, both showing it modified; the tab declares to the host. */
async function twoTabs() {
  const sent = fakeApi({ 'POST /api/desktop/writes': { json: null, status: 204 } });
  const set = setUp();
  const join = oneBrowser();
  const ui: SharingUi = { notify: () => undefined, openMap: () => undefined, retentionDays: () => Promise.resolve(30) };
  const tabA = new Sharing(set.deps, ui, join());
  const tabB = new Sharing(set.deps, ui, join());
  let followB: (() => void) | null = followPage(tabB);
  /** Tab B no longer follows the screen (it shows another page): once. */
  const stopB = () => {
    followB?.();
    followB = null;
  };
  ends.push(declareWrites('tab-a'), followPage(tabA), stopB, () => {
    tabA.leave();
    tabB.leave();
  });
  show(set.projectId, 1);
  await settle();
  set.host.change(set.projectId, contentOf(HASH_2, 'CONGES'));
  show(set.projectId, 2);
  await settle();
  expect([tabA.state.getState().modified, tabB.state.getState().modified, behindProjects()]).toEqual([true, true, ['CONGES']]);
  return { ...set, sent, tabA, tabB, stopB, tell: join().tell };
}

describe('two tabs on one linked project (second reading of audit FIAB-02)', () => {
  it('the file saved in tab B, then tab A closed: A has lifted its flag, nothing is handed over, the icon asks nothing', async () => {
    const { tabB, project, sent } = await twoTabs();
    await tabB.save(project);
    await vi.waitFor(() => {
      expect(behindProjects()).toEqual([]);
    });
    window.dispatchEvent(new Event('pagehide'));
    expect(heldBehind(sent)).toEqual([]);
  });

  it('tab A changes the project again after the save of tab B: its flag is raised again, its closing hands the file over', async () => {
    const { tabB, project, sent, host, projectId } = await twoTabs();
    await tabB.save(project);
    await vi.waitFor(() => {
      expect(behindProjects()).toEqual([]);
    });
    host.change(projectId, contentOf(HASH_3, 'CONGES'));
    show(projectId, 3);
    await vi.waitFor(() => {
      expect(behindProjects()).toEqual(['CONGES']);
    });
    window.dispatchEvent(new Event('pagehide'));
    expect(heldBehind(sent)).toEqual(['file-CONGES']);
  });

  it('tab A changes the project while it reads again the code told by tab B: its flag stays (a reading begun meanwhile)', async () => {
    const { tabB, project, host, projectId, deps, stopB } = await twoTabs();
    stopB();
    await tabB.save(project);
    // The reading of the project by tab A is answered with the version of before the change, after the change is read.
    const read = deps.api.project.bind(deps.api);
    const held: { answer?: () => void } = {};
    deps.api.project = (id) => {
      if (held.answer !== undefined) return read(id);
      const value = read(id);
      return new Promise((resolve) => {
        held.answer = () => { resolve(value); };
      });
    };
    await vi.waitFor(() => {
      expect(held.answer).toBeDefined();
    });
    host.change(projectId, contentOf(HASH_3, 'CONGES'));
    show(projectId, 3);
    await settle();
    held.answer?.();
    await settle();
    expect(behindProjects()).toEqual(['CONGES']);
  });

  it('a code told while its file is still behind leaves the flags of the tabs as they are', async () => {
    const { tell, journal } = await twoTabs();
    tell('CONGES');
    await vi.waitFor(() => {
      expect(journal.filter((call) => call === 'api.projectByCode CONGES')).toHaveLength(2);
    });
    await settle();
    expect(behindProjects()).toEqual(['CONGES']);
  });
});
