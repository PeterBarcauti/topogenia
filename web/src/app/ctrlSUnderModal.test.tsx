// ctrlSUnderModal.test.tsx
// Ctrl+S on a linked project while a modal element holds the keys (audit I-02 and I-06): the presentation, a dialog of another feature, the guided tour; nothing of the shared file starts beneath it, the keys stay with that element, the person is told and the file stays « modified »; once it is closed, Ctrl+S saves.

import { StrictMode, useState } from 'react';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { linkStore } from '../features/project/sharing/linkStore.ts';
import { closeSharing, sharingStore } from '../features/project/sharing/sharingStore.ts';
import { sharing } from '../features/project/sharing/useSharing.ts';
import { i18next } from '../shared/i18n/i18n.ts';
import { useKeyLayer } from '../shared/keyboard/KeyboardContext.tsx';
import { openProject, type OpenProject } from '../shared/state/openProject.ts';
import { behindProjects } from '../shared/state/pendingWrites.ts';
import { Dialog } from '../shared/ui/Dialog.tsx';
import { toasts } from '../shared/ui/toasts.ts';
import { fakeApi } from '../test/fakeApi.ts';
import { fakeSource, profileOf } from '../test/profiles.ts';
import { App, SCREENS } from './App.tsx';
import type { Screens } from './Shell.tsx';

const GUID_A = '9d708a6e-1aca-f111-afa9-985f41535c4a';
const heard: string[] = [];

/** A stage that holds the keys as the presentation does (its modal layer), and says which ones it heard. */
function Stage() {
  useKeyLayer('modal', (event, chord) => {
    if (event.type === 'keydown') heard.push(chord);
    return true;
  });
  return <p data-testid="stage">stage</p>;
}

/** A dialog of another feature, open until it is closed. */
function OtherDialog() {
  const [open, setOpen] = useState(true);
  return open ? <Dialog title="Autre" testId="other" onClose={() => { setOpen(false); }}><p>autre</p></Dialog> : <p data-testid="other-closed" />;
}

/** The project CONGES shown, linked to its file, its structure version 4 against 3 in the link: modified. */
async function linkedAndModified(home: Screens['home']) {
  vi.stubGlobal('showOpenFilePicker', vi.fn());
  vi.stubGlobal('showSaveFilePicker', vi.fn());
  const queryPermission = vi.fn(() => Promise.resolve('denied'));
  const handle = { kind: 'file', name: 'CONGES_Conges.bin', queryPermission, requestPermission: queryPermission } as unknown as FileSystemFileHandle;
  vi.spyOn(linkStore, 'get').mockImplementation((code) => Promise.resolve(code !== 'CONGES' ? null : {
    code: 'CONGES', projectId: GUID_A, handle, fileName: handle.name, contentSha256: 'a'.repeat(64), structureVersion: 3,
    exchangedAt: '2026-11-28T09:00:00.000Z', stamp: { lastModified: 1, size: 1 },
  }));
  fakeApi({ [`GET /api/projects/${GUID_A}`]: { json: { id: GUID_A, code: 'CONGES', name: 'Conges', source_language: 'fr', name_translations: {}, version: 1, structure_version: 4 } } });
  render(<StrictMode><App source={fakeSource([profileOf({ desktop: true })]).source} screens={{ ...SCREENS, home }} /></StrictMode>);
  act(() => {
    openProject.setState({ project: {
      id: GUID_A, code: 'CONGES', structureVersion: 4, breadcrumb: [], canEdit: true, openFileMenu: vi.fn(), languages: { origin: 'fr', total: 0, written: {} },
    } satisfies OpenProject });
  });
  expect(await screen.findByTestId('sharing-status')).toHaveTextContent('CONGES_Conges.bin');
  expect(sharing.state.getState().modified).toBe(true);
  return { queryPermission };
}

const said = () => toasts.getState().toasts.map((toast) => toast.text);

beforeEach(async () => {
  await i18next.changeLanguage('fr');
  heard.length = 0;
});

afterEach(() => {
  act(() => {
    closeSharing();
    sharing.leave();
    sharing.state.setState({ project: null, link: null, modified: false, changedElsewhere: false });
    toasts.setState({ toasts: [] });
    openProject.setState({ project: null });
  });
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Ctrl+S under a modal element (audit I-02, I-06)', () => {
  it('in the presentation: nothing of the shared file starts, Escape and the arrows stay with the stage, the file stays modified', async () => {
    await linkedAndModified(() => <Stage />);
    const saving = vi.spyOn(sharing, 'save');
    await userEvent.keyboard('{Control>}s{/Control}');
    expect(saving).not.toHaveBeenCalled();
    expect(sharingStore.getState().dialog).toBeNull();
    expect(said()).toEqual([i18next.t('sharing.save_held')]);
    await userEvent.keyboard('{Escape}{ArrowRight} ');
    expect(heard).toEqual(['Escape', 'ArrowRight', 'Space']);
    expect(sharing.state.getState().modified).toBe(true);
    expect(behindProjects()).toEqual(['CONGES']);
  });

  it('over a dialog of another feature: no second dialog; once it is closed, Ctrl+S saves', async () => {
    const { queryPermission } = await linkedAndModified(() => <OtherDialog />);
    expect(screen.getByRole('dialog', { name: 'Autre' })).toBeInTheDocument();
    const saving = vi.spyOn(sharing, 'save');
    await userEvent.keyboard('{Control>}s{/Control}');
    expect(saving).not.toHaveBeenCalled();
    expect(said()).toEqual([i18next.t('sharing.save_held')]);
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    await userEvent.keyboard('{Escape}');
    expect(await screen.findByTestId('other-closed')).toBeInTheDocument();
    await userEvent.keyboard('{Control>}s{/Control}');
    expect(await screen.findByTestId('sharing-fault-text')).toHaveTextContent(i18next.t('sharing.fault.denied'));
    expect(saving).toHaveBeenCalledTimes(1);
    expect(queryPermission).toHaveBeenCalledWith({ mode: 'readwrite' });
  });
});
