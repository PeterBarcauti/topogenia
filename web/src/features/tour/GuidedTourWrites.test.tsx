// GuidedTourWrites.test.tsx
// The end of the guided tour is a write of the profile that waits as a pending write until the host answers it (F-299); the tour replayed from the Help menu writes nothing and leaves nothing waiting.

import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ProfileProvider } from '../../app/profile/ProfileProvider.tsx';
import type { Profile, ProfileSource } from '../../app/profile/profileStore.ts';
import { navigate } from '../../app/router.ts';
import { KeyboardProvider } from '../../shared/keyboard/KeyboardContext.tsx';
import { openProject, type OpenProject } from '../../shared/state/openProject.ts';
import { sendPendingWrites, writesWaiting } from '../../shared/state/pendingWrites.ts';
import { MAP_ID } from '../../test/maps.ts';
import { profileOf } from '../../test/profiles.ts';
import { GuidedTour } from './GuidedTour.tsx';
import { resetTourStore, tourPanel } from './tourStore.ts';

const mapProject = (): OpenProject => ({
  id: '0190a1b2-0000-7000-8000-00000000b001',
  code: 'VIS',
  canEdit: false,
  breadcrumb: [{ mapId: MAP_ID, name: 'Main process', sourceLanguage: 'fr', translations: {} }],
  openFileMenu: vi.fn(),
  languages: { origin: 'fr', total: 1, written: { fr: 1 } },
});

/** A host whose answer to the change of the profile is given by the test, when it chooses. */
function slowHost(profile: Profile) {
  const sent: unknown[] = [];
  let answer: (reply: Profile | Error) => void = () => undefined;
  const source: ProfileSource = {
    read: () => Promise.resolve(profile),
    change: (fields) => {
      sent.push(fields);
      return new Promise<Profile>((resolve, reject) => {
        answer = (reply) => { if (reply instanceof Error) reject(reply); else resolve(reply); };
      });
    },
    remember: () => Promise.resolve(profile),
  };
  return { source, sent, answer: (reply: Profile | Error) => { answer(reply); } };
}

const home = <p data-testid="home-empty">{'No project'}</p>;
const map = (
  <div data-testid="map-screen">
    <div data-testid="map-canvas" />
  </div>
);

function mount(source: ProfileSource, fixture: React.ReactNode) {
  return render(<KeyboardProvider><ProfileProvider source={source}>{fixture}<GuidedTour /></ProfileProvider></KeyboardProvider>);
}

beforeEach(() => {
  act(() => {
    resetTourStore();
    openProject.setState({ project: null });
  });
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  act(() => {
    resetTourStore();
    openProject.setState({ project: null });
  });
  window.history.replaceState(null, '', '/');
});

describe('the end of the tour is a write of the profile that waits (F-299)', () => {
  it('the end of the tour, by Finish or Skip, waits as a pending write until the profile is written, and quit sends it first', async () => {
    // Skip, on the home page.
    const skipped = slowHost(profileOf({ first_visit_done: false, version: 2 }));
    const first = mount(skipped.source, home);
    await screen.findByTestId('tour-dialog');
    expect(writesWaiting()).toBe(false);
    await userEvent.click(screen.getByTestId('tour-skip'));
    await waitFor(() => { expect(skipped.sent).toEqual([{ first_visit_done: true }]); });
    expect(writesWaiting()).toBe(true);
    let sent = false;
    const quitting = sendPendingWrites().then((value) => { sent = value; });
    await Promise.resolve();
    expect(sent).toBe(false);
    skipped.answer(profileOf({ first_visit_done: true, version: 3 }));
    await quitting;
    expect(sent).toBe(true);
    expect(writesWaiting()).toBe(false);
    first.unmount();

    // Finish, on the first map.
    act(() => {
      resetTourStore();
      openProject.setState({ project: mapProject() });
      navigate(`/maps/${MAP_ID}`);
    });
    const finished = slowHost(profileOf({ first_visit_done: false, version: 2 }));
    mount(finished.source, map);
    await screen.findByTestId('tour-dialog');
    while (screen.queryByTestId('tour-done') === null) await userEvent.click(screen.getByTestId('tour-next'));
    await userEvent.click(screen.getByTestId('tour-done'));
    await waitFor(() => { expect(finished.sent).toEqual([{ first_visit_done: true }]); });
    expect(writesWaiting()).toBe(true);
    finished.answer(new Error('refused'));
    await waitFor(() => { expect(writesWaiting()).toBe(false); });
  });

  it('the tour replayed from the Help menu writes nothing and leaves nothing waiting', async () => {
    const host = slowHost(profileOf({ first_visit_done: true }));
    mount(host.source, home);
    await waitFor(() => { expect(writesWaiting()).toBe(false); });
    act(() => {
      tourPanel.getState().replay();
    });
    await screen.findByTestId('tour-dialog');
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByTestId('tour-dialog')).not.toBeInTheDocument();
    expect(host.sent).toEqual([]);
    expect(writesWaiting()).toBe(false);
  });
});
