// sharingCommands.test.ts
// The group « Shared file » of the File menu (ADR 129 point 13): shown only in desktop mode, in a browser that has both pickers, to who may change the structure; save, reload and unlink for a linked project, relink for one that is not; its six commands in their group, Ctrl+S shown on « Save »; all six waiting while a gesture of the shared file runs.

import { menuItemsOf } from '../../../shared/commands/commands.ts';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { blocksOf } from '../../../shared/ui/menuBlocks.ts';
import { memoryStorage } from '../../../test/editor.tsx';
import { HASH_1, handleOf } from '../../../test/fakeSharing.ts';
import { MAP_ID, PROJECT_ID, sampleMap } from '../../../test/maps.ts';
import { contextOf, type MapContext } from '../../map/state/commands/context.ts';
import { FILE_SUBMENUS } from '../../map/state/commands/fileMenu.ts';
import { FILE_MENU, MAP_COMMANDS } from '../../map/state/commands/mapCommands.ts';
import { createMapEditor } from '../../map/state/editor.ts';
import type { Link } from './model.ts';
import { SHARED_FILE_COMMANDS } from './sharingCommands.ts';
import { runSharing } from './sharingStore.ts';
import { sharing } from './useSharing.ts';

const IDS = ['file.sharing_save', 'file.sharing_save_as', 'file.sharing_open', 'file.sharing_reload', 'file.sharing_relink', 'file.sharing_unlink'];

/** The context of the sample map for an editor in the mode and with the rights given. */
async function contextFor(desktop: boolean, facilitator = true): Promise<MapContext> {
  const map = sampleMap({ rights: { structure: facilitator, role: facilitator ? 'facilitator' : 'reader' } });
  const editor = createMapEditor({ source: () => Promise.resolve({ map, history: { undo: [], redo: [] } }), storage: memoryStorage(), admin: true, desktop });
  await editor.store.getState().load(MAP_ID);
  const context = contextOf(editor, null);
  if (context === null) throw new Error('No map.');
  return context;
}

/** The browser offers both pickers, as Chrome and Edge do. */
const offerPickers = () => {
  vi.stubGlobal('showOpenFilePicker', vi.fn());
  vi.stubGlobal('showSaveFilePicker', vi.fn());
};

const link = (projectId: string): Link => ({
  code: 'CONGES', projectId, handle: handleOf('CONGES_Conges.bin'), fileName: 'CONGES_Conges.bin', contentSha256: HASH_1, structureVersion: 1,
  exchangedAt: '2026-11-28T09:00:00.000Z', stamp: { lastModified: 1, size: 1 },
});

const linkedTo = (projectId: string | null) => {
  sharing.state.setState({
    project: { id: PROJECT_ID, code: 'CONGES', name: 'Conges' }, link: projectId === null ? null : link(projectId), modified: false, changedElsewhere: false,
  });
};

/** The entries of the group « Shared file » the File menu shows for a context. */
const shown = (context: MapContext) => {
  const blocks = blocksOf(menuItemsOf(MAP_COMMANDS, FILE_MENU, context), [], FILE_SUBMENUS);
  const group = blocks.find((block) => 'submenu' in block && block.submenu.id === 'sharing');
  return group !== undefined && 'items' in group ? group.items.map((item) => item.id) : [];
};

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  vi.unstubAllGlobals();
  sharing.state.setState({ project: null, link: null, modified: false, changedElsewhere: false });
});

describe('the group « Shared file » of the File menu (ADR 129 point 13)', () => {
  it('the group of the shared file shows only in desktop mode with the pickers', async () => {
    linkedTo(null);
    expect(shown(await contextFor(false))).toEqual([]);
    expect(shown(await contextFor(true))).toEqual([]);
    offerPickers();
    expect(shown(await contextFor(false))).toEqual([]);
    expect(shown(await contextFor(true))).toEqual(['file.sharing_save_as', 'file.sharing_open', 'file.sharing_relink']);
    // A reader of the project sees none of it.
    expect(shown(await contextFor(true, false))).toEqual([]);
  });

  it('save, reload and unlink show only for a linked project, relink only for one that is not', async () => {
    offerPickers();
    const context = await contextFor(true);
    linkedTo(PROJECT_ID);
    expect(shown(context)).toEqual(['file.sharing_save', 'file.sharing_save_as', 'file.sharing_open', 'file.sharing_reload', 'file.sharing_unlink']);
    // A link kept for another project of that code (one deleted, then created again) is no link of this one (E8).
    linkedTo('another-project');
    expect(shown(context)).toEqual(['file.sharing_save_as', 'file.sharing_open', 'file.sharing_relink']);
  });

  it('its six commands are in its group, the last of the menu, with the short labels of « Save » and « Reload » and Ctrl+S shown', () => {
    const group = FILE_SUBMENUS.at(-1);
    expect(group?.id).toBe('sharing');
    expect(group?.ids).toEqual(IDS);
    expect(SHARED_FILE_COMMANDS.map((command) => command.id)).toEqual(IDS);
    expect(i18next.t(group?.name ?? '')).toBe('Fichier partagé');
    expect(i18next.t(group?.texts?.['file.sharing_save'] ?? '')).toBe('Enregistrer');
    expect(i18next.t(group?.texts?.['file.sharing_reload'] ?? '')).toBe('Recharger le fichier');
    expect(SHARED_FILE_COMMANDS.map((command) => i18next.t(command.label))).toEqual([
      'Enregistrer dans le fichier partagé', 'Enregistrer sous…', 'Ouvrir un projet partagé…', 'Recharger la version du fichier', 'Relier à un fichier…', 'Délier du fichier',
    ]);
    expect(SHARED_FILE_COMMANDS[0]?.shortcuts).toEqual(['Ctrl+S']);
  });

  it('its six commands wait while a gesture of the shared file runs (audit I-06)', async () => {
    const context = await contextFor(true);
    expect(SHARED_FILE_COMMANDS.map((command) => command.enabled(context))).toEqual(IDS.map(() => true));
    let end: () => void = () => undefined;
    const running = runSharing(() => new Promise<void>((resolve) => { end = resolve; }));
    expect(SHARED_FILE_COMMANDS.map((command) => command.enabled(context))).toEqual(IDS.map(() => false));
    end();
    await running;
    expect(SHARED_FILE_COMMANDS.map((command) => command.enabled(context))).toEqual(IDS.map(() => true));
  });

  it('« Save » run while a gesture runs, its state skipped, starts nothing: the same door as Ctrl+S (R4-commande)', async () => {
    const context = await contextFor(true);
    const saving = vi.spyOn(sharing, 'save').mockResolvedValue(undefined);
    let end: () => void = () => undefined;
    const running = runSharing(() => new Promise<void>((resolve) => { end = resolve; }));
    SHARED_FILE_COMMANDS[0]?.run(context);
    expect(saving).not.toHaveBeenCalled();
    end();
    await running;
    SHARED_FILE_COMMANDS[0]?.run(context);
    expect(saving).toHaveBeenCalledTimes(1);
    saving.mockRestore();
  });
});
