// sharingSubject.test.ts
// The project a gesture of the shared file acts on is the one of the screen, never the one of a gesture before (review R1 and R2, defects 1 to 3): after a gesture on a project A then the opening of a project B, each command of the group « Shared file », Ctrl+S, the button of the home page and each button of each dialog act on B (the link read, the file written, the flag raised or lifted, the project named in the dialog); a dialog keeps the project it was opened for, closes when the screen leaves it, when « Save as… » from it succeeds, and when the link of its project moved meanwhile.

import { act } from '@testing-library/react';
import { i18next, PACKAGE_EXTENSION } from '../../../shared/i18n/i18n.ts';
import { openProject, type OpenProject } from '../../../shared/state/openProject.ts';
import { behindProjects } from '../../../shared/state/pendingWrites.ts';
import { chooseProcessLanguage, processLanguage } from '../../../shared/state/processLanguage.ts';
import { contentOf, fakeFiles, fakeHost, fakeLinks, handleOf, HASH_1, HASH_2, HASH_3, type Journal } from '../../../test/fakeSharing.ts';
import type { MapContext } from '../../map/state/commands/context.ts';
import type { Link } from './model.ts';
import type { SaveDeps } from './save.ts';
import { SHARED_FILE_COMMANDS } from './sharingCommands.ts';
import { closeSharing, sharingStore } from './sharingStore.ts';
import { Sharing, type SharedProject, type SharingUi } from './sharingGestures.ts';
import { followPage, saveShown, sharing } from './useSharing.ts';

const NOW = new Date('2026-11-29T10:15:00Z');
const HASH_4 = '4'.repeat(64);
const NAMES: Readonly<Record<string, string>> = { CONGES: 'Conges', ESSAI: 'Essai' };
const fileOf = (code: string) => `${code}_file${PACKAGE_EXTENSION}`;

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
    notify: (text) => { said.push(text); },
    openMap: (mapId) => { opened.push(mapId); },
    retentionDays: () => Promise.resolve(30),
  };
  const linked = (code: string, hash: string) => {
    const handle = handleOf(fileOf(code));
    const { projectId } = host.fresh(code, contentOf(hash, code));
    const held = host.projects.get(projectId);
    if (held !== undefined) held.name = NAMES[code] ?? code;
    const stamp = disk.put(handle, contentOf(hash, code));
    const link: Link = { code, projectId, handle, fileName: handle.name, contentSha256: hash, structureVersion: 1, exchangedAt: '2026-11-28T09:00:00.000Z', stamp };
    store.kept.set(code, link);
    const project: SharedProject = { id: projectId, code, name: NAMES[code] ?? code };
    return { project, handle, link };
  };
  return { journal, disk, store, host, deps, said, opened, sharing: new Sharing(deps, ui), linked };
}

/** The project the map shows, as the editor declares it (its root map first in the breadcrumb), written in French and translated whole into the languages given. */
const show = (project: SharedProject | null, structureVersion = 1, translations: Readonly<Record<string, string>> = {}) => {
  act(() => {
    openProject.setState({
      project: project === null ? null : ({
        id: project.id, code: project.code, structureVersion, breadcrumb: [{ mapId: `m-${project.id}`, name: project.name, sourceLanguage: 'fr', translations }],
        languages: { origin: 'fr', total: 1, written: Object.fromEntries(Object.keys(translations).map((language) => [language, 1])) },
      } as unknown as OpenProject),
    });
  });
};

const settle = async () => {
  for (let i = 0; i < 4; i += 1) await act(() => new Promise<void>((resolve) => { setTimeout(resolve, 0); }));
};

const ends: (() => void)[] = [];
beforeEach(async () => { await i18next.changeLanguage('fr'); });
afterEach(() => {
  for (const end of ends.splice(0)) end();
  vi.restoreAllMocks();
  act(() => { openProject.setState({ project: null }); processLanguage.setState({ chosen: {} }); closeSharing(); });
});

/**
 * A and B, each linked to its file. A is modified and its file changed by a colleague: its Ctrl+S meets the conflict,
 * cancelled. Back to the home page, then B is opened (modified on the host when asked, its link removed when asked).
 */
async function afterA(options: { readonly bModified?: boolean; readonly bLinked?: boolean } = {}) {
  const set = setUp();
  const a = set.linked('CONGES', HASH_1);
  const b = set.linked('ESSAI', HASH_3);
  if (options.bLinked === false) set.store.kept.delete('ESSAI');
  ends.push(followPage(set.sharing), () => { set.sharing.leave(); });
  show(a.project);
  await settle();
  set.host.change(a.project.id, contentOf(HASH_2, 'CONGES'));
  show(a.project, 2);
  await settle();
  set.disk.put(a.handle, contentOf(HASH_4, 'CONGES'));
  await set.sharing.save(a.project);
  expect(sharingStore.getState().dialog).toEqual({ kind: 'conflict', fileName: fileOf('CONGES') });
  act(() => { closeSharing(); });
  show(null);
  await settle();
  show(b.project);
  await settle();
  if (options.bModified === true) {
    set.host.change(b.project.id, contentOf(HASH_2, 'ESSAI'));
    show(b.project, 2);
    await settle();
  }
  return { set, a, b };
}

type Scene = Awaited<ReturnType<typeof afterA>>;

/** A is left as it was: its link, its flag, its file, its project. */
const aUntouched = ({ set, a }: Scene) => {
  expect(set.store.kept.get('CONGES')).toBe(a.link);
  expect(behindProjects()).toContain('CONGES');
  expect(set.journal.filter((call) => call === `write ${fileOf('CONGES')}` || call.startsWith(`api.replace ${a.project.id}`) || call.startsWith(`api.exportShared ${a.project.id}`))).toEqual([]);
};

const suggested = ({ set }: Scene) => set.journal.filter((call) => call.startsWith('pickToSave')).at(-1);
const dialog = () => sharingStore.getState().dialog;

/** The map of a project, as a command of the File menu reads it. */
const onMap = (project: SharedProject) => ({
  map: { id: `m-${project.id}`, project_id: project.id, project_code: project.code, name: project.name, breadcrumb: [{ map_id: `m-${project.id}`, name: project.name, source_language: 'fr', translations: {} }] },
  editor: { desktop: true }, state: { shown: null }, canEdit: true,
}) as unknown as MapContext;

/** The commands of the menu run on the shared file of the page; here, the one of the doubles. */
const delegate = (target: Sharing) => {
  vi.spyOn(sharing, 'save').mockImplementation((project) => target.save(project));
  vi.spyOn(sharing, 'saveAs').mockImplementation((project) => target.saveAs(project));
  vi.spyOn(sharing, 'open').mockImplementation((project) => target.open(project));
  vi.spyOn(sharing, 'reload').mockImplementation((project) => target.reload(project));
  vi.spyOn(sharing, 'relink').mockImplementation((project) => target.relink(project));
  vi.spyOn(sharing, 'unlink').mockImplementation((project) => target.unlink(project));
};

const run = async (id: string, scene: Scene) => {
  const command = SHARED_FILE_COMMANDS.find((one) => one.id === id);
  if (command === undefined) throw new Error(`no command ${id}`);
  delegate(scene.set.sharing);
  command.run(onMap(scene.b.project));
  await settle();
};

describe('each command of the group « Shared file » acts on the project of the map shown (R1)', () => {
  it('« Save in the shared file » writes the file of B and lifts its flag only', async () => {
    const scene = await afterA({ bModified: true });
    expect(behindProjects()).toEqual(['CONGES', 'ESSAI']);
    await run('file.sharing_save', scene);
    expect(scene.set.journal).toContain(`write ${fileOf('ESSAI')}`);
    expect(behindProjects()).toEqual(['CONGES']);
    aUntouched(scene);
  });

  it('« Save as… » suggests and links B', async () => {
    const scene = await afterA();
    scene.set.disk.state.picked = handleOf(`copie${PACKAGE_EXTENSION}`);
    await run('file.sharing_save_as', scene);
    expect(suggested(scene)).toBe(`pickToSave ESSAI_Essai${PACKAGE_EXTENSION}`);
    expect(scene.set.store.kept.get('ESSAI')?.fileName).toBe(`copie${PACKAGE_EXTENSION}`);
    aUntouched(scene);
  });

  it('« Open a shared project… » refused by the host offers to save B, and « Save as… » saves B (defect 2)', async () => {
    const scene = await afterA({ bModified: true });
    const broken = handleOf(`demi${PACKAGE_EXTENSION}`);
    scene.set.disk.put(broken, { blob: new Blob(['cut']), hash: 'cut' });
    scene.set.disk.state.picked = broken;
    await run('file.sharing_open', scene);
    expect(dialog()).toMatchObject({ kind: 'host_refused', offerSaveAs: true });
    scene.set.disk.state.picked = handleOf(`copie${PACKAGE_EXTENSION}`);
    scene.set.sharing.actions.saveAs();
    await settle();
    expect(suggested(scene)).toBe(`pickToSave ESSAI_Essai${PACKAGE_EXTENSION}`);
    expect(scene.set.store.kept.get('ESSAI')?.fileName).toBe(`copie${PACKAGE_EXTENSION}`);
    aUntouched(scene);
  });

  it('« Reload the version of the file » reads the file of B and replaces B', async () => {
    const scene = await afterA();
    await run('file.sharing_reload', scene);
    expect(dialog()).toMatchObject({ kind: 'reload', fileName: fileOf('ESSAI') });
    scene.set.sharing.actions.confirmReload();
    await settle();
    expect(scene.set.journal).toContain(`api.replace ${scene.b.project.id} 1`);
    expect(scene.set.store.kept.get('ESSAI')?.fileName).toBe(fileOf('ESSAI'));
    aUntouched(scene);
  });

  it('« Link to a file… » links B', async () => {
    const scene = await afterA({ bLinked: false });
    const same = handleOf(`ESSAI_autre${PACKAGE_EXTENSION}`);
    scene.set.disk.put(same, contentOf(HASH_3, 'ESSAI'));
    scene.set.disk.state.picked = same;
    await run('file.sharing_relink', scene);
    expect(scene.set.store.kept.get('ESSAI')).toMatchObject({ projectId: scene.b.project.id, fileName: `ESSAI_autre${PACKAGE_EXTENSION}` });
    aUntouched(scene);
  });

  it('« Unlink from the file » unlinks B and lifts its flag only (defect 1)', async () => {
    const scene = await afterA({ bModified: true });
    await run('file.sharing_unlink', scene);
    expect(scene.set.store.kept.has('ESSAI')).toBe(false);
    expect(behindProjects()).toEqual(['CONGES']);
    aUntouched(scene);
  });
});

describe('Ctrl+S and the button of the home page act on the screen (R1)', () => {
  it('Ctrl+S writes the file of the project shown', async () => {
    const scene = await afterA({ bModified: true });
    expect(saveShown(scene.set.sharing)).toBe(true);
    await settle();
    expect(scene.set.journal).toContain(`write ${fileOf('ESSAI')}`);
    expect(behindProjects()).toEqual(['CONGES']);
    aUntouched(scene);
  });

  it('Ctrl+S on a conflict, then « Save as… », suggests the name of the project in the language it is shown in', async () => {
    const scene = await afterA({ bModified: true });
    show(scene.b.project, 2, { ja: '試行' });
    chooseProcessLanguage(scene.b.project.id, 'ja');
    scene.set.disk.put(scene.b.handle, contentOf(HASH_4, 'ESSAI'));
    expect(saveShown(scene.set.sharing)).toBe(true);
    await settle();
    expect(dialog()).toEqual({ kind: 'conflict', fileName: fileOf('ESSAI') });
    scene.set.disk.state.picked = null;
    scene.set.sharing.actions.saveAs();
    await settle();
    expect(suggested(scene)).toBe(`pickToSave ESSAI_試行${PACKAGE_EXTENSION}`);
  });

  it('« Open a shared project… » of the home page, refused, offers to save no project', async () => {
    const scene = await afterA({ bModified: true });
    show(null);
    await settle();
    const broken = handleOf(`demi${PACKAGE_EXTENSION}`);
    scene.set.disk.put(broken, { blob: new Blob(['cut']), hash: 'cut' });
    scene.set.disk.state.picked = broken;
    await scene.set.sharing.open(null);
    expect(dialog()).toMatchObject({ kind: 'host_refused', offerSaveAs: false });
    scene.set.sharing.actions.saveAs();
    await settle();
    expect(suggested(scene)).toBeUndefined();
    aUntouched(scene);
  });
});

/** Ctrl+S on B, with its file as the case asks. */
const saveB = async (scene: Scene) => {
  await scene.set.sharing.save(scene.b.project);
  await settle();
};

describe('each button of each dialog acts on the project the dialog was opened for (R1)', () => {
  it('the conflict: « Save as… » saves B, « Reload » reloads the file of B', async () => {
    const scene = await afterA({ bModified: true });
    scene.set.disk.put(scene.b.handle, contentOf(HASH_4, 'ESSAI'));
    await saveB(scene);
    expect(dialog()).toEqual({ kind: 'conflict', fileName: fileOf('ESSAI') });
    scene.set.disk.state.picked = null;
    scene.set.sharing.actions.saveAs();
    await settle();
    expect(suggested(scene)).toBe(`pickToSave ESSAI_Essai${PACKAGE_EXTENSION}`);
    scene.set.sharing.actions.reload();
    await settle();
    expect(dialog()).toMatchObject({ kind: 'reload', fileName: fileOf('ESSAI') });
    scene.set.sharing.actions.confirmReload();
    await settle();
    expect(scene.set.journal).toContain(`api.replace ${scene.b.project.id} 2`);
    expect(behindProjects()).toEqual(['CONGES']);
    aUntouched(scene);
  });

  it('the file changed elsewhere: « Reload » reloads the file of B', async () => {
    const scene = await afterA();
    scene.set.disk.put(scene.b.handle, contentOf(HASH_4, 'ESSAI'));
    await saveB(scene);
    expect(dialog()).toEqual({ kind: 'changed_elsewhere', fileName: fileOf('ESSAI') });
    scene.set.sharing.actions.reload();
    await settle();
    expect(dialog()).toMatchObject({ kind: 'reload', fileName: fileOf('ESSAI') });
    aUntouched(scene);
  });

  it('the file not found: « Save as… » saves B, « Unlink » unlinks B', async () => {
    const scene = await afterA({ bModified: true });
    scene.set.disk.disk.delete(scene.b.handle);
    await saveB(scene);
    expect(dialog()).toEqual({ kind: 'fault', fault: 'not_found' });
    scene.set.disk.state.picked = null;
    scene.set.sharing.actions.saveAs();
    await settle();
    expect(suggested(scene)).toBe(`pickToSave ESSAI_Essai${PACKAGE_EXTENSION}`);
    scene.set.sharing.actions.unlink();
    await settle();
    expect(scene.set.store.kept.has('ESSAI')).toBe(false);
    expect(behindProjects()).toEqual(['CONGES']);
    aUntouched(scene);
  });

  it('the permission to ask again: the button saves B', async () => {
    const scene = await afterA({ bModified: true });
    scene.set.disk.state.permission = 'prompt';
    await saveB(scene);
    expect(dialog()).toEqual({ kind: 'permission', fileName: fileOf('ESSAI') });
    scene.set.disk.state.permission = 'granted';
    scene.set.sharing.actions.askPermission();
    await settle();
    expect(scene.set.journal).toContain(`write ${fileOf('ESSAI')}`);
    aUntouched(scene);
  });
});

describe('each button of the refusals and of the previews acts on the project the dialog was opened for (R1)', () => {
  it('the refusal of the host, of the languages and of another project: « Save as… » saves B, the dialog names B', async () => {
    const scene = await afterA({ bModified: true });
    scene.set.host.state.hashRefused = true;
    await saveB(scene);
    expect(dialog()).toMatchObject({ kind: 'host_refused', offerSaveAs: true });
    scene.set.disk.state.picked = null;
    scene.set.sharing.actions.saveAs();
    await settle();
    expect(suggested(scene)).toBe(`pickToSave ESSAI_Essai${PACKAGE_EXTENSION}`);
    scene.set.host.state.hashRefused = false;
    scene.set.disk.put(scene.b.handle, contentOf(HASH_4, 'ESSAI', ['de']));
    act(() => { closeSharing(); });
    await saveB(scene);
    expect(dialog()).toMatchObject({ kind: 'refuse_languages', offerSaveAs: true });
    scene.set.sharing.actions.saveAs();
    await settle();
    expect(scene.set.journal.filter((call) => call === `pickToSave ESSAI_Essai${PACKAGE_EXTENSION}`)).toHaveLength(2);
    scene.set.disk.put(scene.b.handle, contentOf(HASH_4, 'CONGES'));
    act(() => { closeSharing(); });
    await saveB(scene);
    expect(dialog()).toEqual({ kind: 'other_project', fileCode: 'CONGES', code: 'ESSAI', offerSaveAs: true });
    scene.set.sharing.actions.saveAs();
    await settle();
    expect(scene.set.journal.filter((call) => call === `pickToSave ESSAI_Essai${PACKAGE_EXTENSION}`)).toHaveLength(3);
    aUntouched(scene);
  });

  it('a file that differs at « Link to a file… »: « Save as… » saves B, « Reload » replaces B', async () => {
    const scene = await afterA({ bLinked: false });
    const other = handleOf(`ESSAI_autre${PACKAGE_EXTENSION}`);
    scene.set.disk.put(other, contentOf(HASH_4, 'ESSAI'));
    scene.set.disk.state.picked = other;
    await run('file.sharing_relink', scene);
    expect(dialog()).toEqual({ kind: 'differs', fileName: `ESSAI_autre${PACKAGE_EXTENSION}` });
    scene.set.disk.state.picked = null;
    scene.set.sharing.actions.saveAs();
    await settle();
    expect(suggested(scene)).toBe(`pickToSave ESSAI_Essai${PACKAGE_EXTENSION}`);
    scene.set.sharing.actions.reload();
    await settle();
    expect(dialog()).toMatchObject({ kind: 'reload', fileName: `ESSAI_autre${PACKAGE_EXTENSION}` });
    scene.set.sharing.actions.confirmReload();
    await settle();
    expect(scene.set.journal).toContain(`api.replace ${scene.b.project.id} 1`);
    expect(scene.set.store.kept.get('ESSAI')?.fileName).toBe(`ESSAI_autre${PACKAGE_EXTENSION}`);
    aUntouched(scene);
  });

  it('« Link and replace », opened from B for a file of B: names B and replaces B', async () => {
    const scene = await afterA();
    const other = handleOf(`ESSAI_autre${PACKAGE_EXTENSION}`);
    scene.set.disk.put(other, contentOf(HASH_4, 'ESSAI'));
    scene.set.disk.state.picked = other;
    await run('file.sharing_open', scene);
    expect(dialog()).toMatchObject({ kind: 'link_replace', code: 'ESSAI', otherFile: fileOf('ESSAI') });
    scene.set.sharing.actions.confirmLinkReplace();
    await settle();
    expect(scene.set.journal).toContain(`api.replace ${scene.b.project.id} 1`);
    expect(scene.set.store.kept.get('ESSAI')?.fileName).toBe(`ESSAI_autre${PACKAGE_EXTENSION}`);
    aUntouched(scene);
  });

  it('the preview of an opening, from B: imports the file chosen and leaves B and A as they were', async () => {
    const scene = await afterA();
    scene.set.host.projects.delete(scene.a.project.id);
    const fresh = handleOf(`CONGES_neuf${PACKAGE_EXTENSION}`);
    scene.set.disk.put(fresh, contentOf(HASH_4, 'CONGES'));
    scene.set.disk.state.picked = fresh;
    await run('file.sharing_open', scene);
    expect(dialog()).toMatchObject({ kind: 'open', fileName: `CONGES_neuf${PACKAGE_EXTENSION}` });
    scene.set.sharing.actions.confirmOpen();
    await settle();
    expect(scene.set.journal).toContain('api.importNew');
    expect(scene.set.store.kept.get('ESSAI')).toBe(scene.b.link);
    expect(scene.set.store.kept.get('CONGES')?.fileName).toBe(`CONGES_neuf${PACKAGE_EXTENSION}`);
  });
});

describe('a dialog belongs to the project it was opened for (R1)', () => {
  it('closes when the screen leaves its project, and its buttons then act on nothing', async () => {
    const set = setUp();
    const a = set.linked('CONGES', HASH_1);
    const b = set.linked('ESSAI', HASH_3);
    ends.push(followPage(set.sharing), () => { set.sharing.leave(); });
    show(a.project);
    await settle();
    set.host.change(a.project.id, contentOf(HASH_2, 'CONGES'));
    show(a.project, 2);
    await settle();
    set.disk.put(a.handle, contentOf(HASH_4, 'CONGES'));
    await set.sharing.save(a.project);
    expect(dialog()?.kind).toBe('conflict');
    show(b.project);
    await settle();
    expect(dialog()).toBeNull();
    set.sharing.actions.saveAs();
    set.sharing.actions.reload();
    set.sharing.actions.unlink();
    await settle();
    expect(set.journal.filter((call) => call.startsWith('pickToSave') || call.startsWith('link.remove'))).toEqual([]);
    expect(dialog()).toBeNull();
    expect(set.store.kept.get('CONGES')).toBe(a.link);
    expect(set.store.kept.get('ESSAI')).toBe(b.link);
  });

  it('a gesture whose answer comes once the screen shows another project shows no dialog over it, and says nothing was done', async () => {
    const set = setUp();
    const a = set.linked('CONGES', HASH_1);
    const b = set.linked('ESSAI', HASH_3);
    ends.push(followPage(set.sharing), () => { set.sharing.leave(); });
    show(a.project);
    await settle();
    set.host.change(a.project.id, contentOf(HASH_2, 'CONGES'));
    show(a.project, 2);
    await settle();
    set.disk.put(a.handle, contentOf(HASH_4, 'CONGES'));
    let answer: () => void = () => undefined;
    const hash = set.deps.api.contentHash.bind(set.deps.api);
    set.deps.api.contentHash = (projectId, file) => new Promise((resolve, reject) => {
      answer = () => { hash(projectId, file).then(resolve, reject); };
    });
    const saving = set.sharing.save(a.project);
    await settle();
    show(b.project);
    await settle();
    answer();
    await saving;
    await settle();
    expect(dialog()).toBeNull();
    expect(set.said.at(-1)).toBe(i18next.t('sharing.screen_changed', { code: 'CONGES' }));
    expect(set.journal.filter((call) => call.startsWith('write '))).toEqual([]);
  });
});

describe('a « Save as… » done from a dialog closes it (R2, defect 3)', () => {
  /** Ctrl+S on B meets the dialog the case gives, then « Save as… » to a new file. */
  const savedAsFrom = async (scene: Scene, kind: string) => {
    await saveB(scene);
    expect(dialog()?.kind).toBe(kind);
    scene.set.disk.state.picked = handleOf(`copie${PACKAGE_EXTENSION}`);
    scene.set.sharing.actions.saveAs();
    await settle();
    expect(scene.set.journal).toContain(`write copie${PACKAGE_EXTENSION}`);
    expect(dialog()).toBeNull();
  };

  it('the conflict closes, and its « Reload » can no longer read the new file', async () => {
    const scene = await afterA({ bModified: true });
    scene.set.disk.put(scene.b.handle, contentOf(HASH_4, 'ESSAI'));
    await savedAsFrom(scene, 'conflict');
    const before = scene.set.journal.length;
    scene.set.sharing.actions.reload();
    await settle();
    expect(dialog()).toBeNull();
    expect(scene.set.journal.slice(before).filter((call) => call.startsWith('read ') || call.startsWith('api.preview'))).toEqual([]);
    aUntouched(scene);
  });

  it('the file not found and the refusal of the host close as well', async () => {
    const lost = await afterA({ bModified: true });
    lost.set.disk.disk.delete(lost.b.handle);
    await savedAsFrom(lost, 'fault');
    const refused = await afterA({ bModified: true });
    refused.set.host.state.hashRefused = true;
    await savedAsFrom(refused, 'host_refused');
  });

  it('a picker cancelled leaves the dialog, its buttons still on B', async () => {
    const scene = await afterA({ bModified: true });
    scene.set.disk.put(scene.b.handle, contentOf(HASH_4, 'ESSAI'));
    await saveB(scene);
    scene.set.disk.state.picked = null;
    scene.set.sharing.actions.saveAs();
    await settle();
    expect(dialog()).toEqual({ kind: 'conflict', fileName: fileOf('ESSAI') });
  });

  it('a button of a dialog whose project changed of link meanwhile closes it and acts on nothing', async () => {
    const scene = await afterA({ bModified: true });
    scene.set.disk.put(scene.b.handle, contentOf(HASH_4, 'ESSAI'));
    await saveB(scene);
    expect(dialog()?.kind).toBe('conflict');
    const moved = handleOf(`ailleurs${PACKAGE_EXTENSION}`);
    scene.set.store.kept.set('ESSAI', { ...scene.b.link, handle: moved, fileName: moved.name });
    const before = scene.set.journal.length;
    scene.set.sharing.actions.reload();
    await settle();
    expect(dialog()).toBeNull();
    expect(scene.set.said.at(-1)).toBe(i18next.t('sharing.link_moved', { code: 'ESSAI' }));
    expect(scene.set.journal.slice(before).filter((call) => !call.startsWith('link.get'))).toEqual([]);
  });
});

describe('the second reading of the morning fixes (R4)', () => {
  it('the permission to ask again, the link changed meanwhile of its fingerprint only: no write, the dialog closed, said (R4-permission)', async () => {
    const scene = await afterA({ bModified: true });
    scene.set.disk.state.permission = 'prompt';
    await saveB(scene);
    expect(dialog()).toEqual({ kind: 'permission', fileName: fileOf('ESSAI') });
    scene.set.store.kept.set('ESSAI', { ...scene.b.link, contentSha256: HASH_4 });
    scene.set.disk.state.permission = 'granted';
    scene.set.sharing.actions.askPermission();
    await settle();
    expect(scene.set.journal.filter((call) => call.startsWith('write '))).toEqual([]);
    expect(dialog()).toBeNull();
    expect(scene.set.said.at(-1)).toBe(i18next.t('sharing.link_moved', { code: 'ESSAI' }));
  });

  it('a save that writes, the screen changed before its answer: the file of the first project written, none of the second, the notice names it (R4-avis)', async () => {
    const set = setUp();
    const a = set.linked('CONGES', HASH_1);
    const b = set.linked('ESSAI', HASH_3);
    ends.push(followPage(set.sharing), () => { set.sharing.leave(); });
    show(a.project);
    await settle();
    set.host.change(a.project.id, contentOf(HASH_2, 'CONGES'));
    show(a.project, 2);
    await settle();
    let answer: () => void = () => undefined;
    const hash = set.deps.api.contentHash.bind(set.deps.api);
    set.deps.api.contentHash = (projectId, file) => new Promise((resolve, reject) => {
      answer = () => { hash(projectId, file).then(resolve, reject); };
    });
    const saving = set.sharing.save(a.project);
    await settle();
    show(b.project);
    await settle();
    answer();
    await saving;
    await settle();
    expect(set.journal.filter((call) => call.startsWith('write '))).toEqual([`write ${fileOf('CONGES')}`]);
    expect(set.said).toContain(i18next.t('sharing.saved_not_shown', { code: 'CONGES', file: fileOf('CONGES') }));
    expect(set.said).not.toContain(i18next.t('sharing.saved', { file: fileOf('CONGES') }));
    // The flag lifted is the one of CONGES, whose file now has its version; ESSAI was never behind.
    expect(behindProjects()).toEqual([]);
    expect(set.store.kept.get('ESSAI')).toBe(b.link);
  });
});
