// comparisonHead.test.tsx
// The head of the application while a comparison is open (cross audit of the interactions, I-01, I-07, I-10): the view covers it as the presentation does and it is inert with the map, what floated over the map is closed, Escape closes from the lists of the sides, and the focus goes back to the File menu once the head is active again.

import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Header } from '../../../app/Header.tsx';
import { ProfileProvider } from '../../../app/profile/ProfileProvider.tsx';
import { KeyboardProvider } from '../../../shared/keyboard/KeyboardContext.tsx';
import { openProject } from '../../../shared/state/openProject.ts';
import { memoryStorage } from '../../../test/editor.tsx';
import { sampleMap } from '../../../test/maps.ts';
import { ACH_PROJECT_ID, BEFORE_WORKSHOP_ID, comparisonApi } from '../../../test/milestones.ts';
import { fakeSource, profileOf } from '../../../test/profiles.ts';
import { MapScreen } from '../../map/MapScreen.tsx';
import { CURRENT_STATE } from '../api/milestonesApi.ts';
import { comparisonView } from '../comparisonView.ts';

const map = sampleMap({ project_id: ACH_PROJECT_ID });

async function mount() {
  const { source } = fakeSource([profileOf({ first_visit_done: true, is_admin: true, desktop: true })]);
  const mapSource = () => Promise.resolve({ map, history: { undo: [], redo: [] } });
  render(
    <KeyboardProvider>
      <ProfileProvider source={source}>
        <Header />
        <MapScreen mapId={map.id} admin desktop source={mapSource} storage={memoryStorage()} />
      </ProfileProvider>
    </KeyboardProvider>,
  );
  await screen.findByTestId('header-file');
}

const open = async () => {
  act(() => { comparisonView.getState().open({ projectId: ACH_PROJECT_ID, before: BEFORE_WORKSHOP_ID, after: CURRENT_STATE, mode: 'compare' }); });
  await screen.findByTestId('comparison-before-canvas');
};

afterEach(() => {
  act(() => {
    comparisonView.getState().close();
    openProject.setState({ project: null });
  });
  vi.unstubAllGlobals();
});

describe('the head of the application under a comparison', () => {
  it('is inert with the map while the view is open, the File menu already open closed, and active again once it is closed', async () => {
    comparisonApi();
    await mount();
    await userEvent.click(screen.getByTestId('header-file'));
    expect(screen.getByRole('menu')).toBeInTheDocument();
    await open();
    // The File menu offered writes (a milestone deleted, a file inserted, the project replaced): it is gone from the page, not only
    // hidden under an inert parent (read with `hidden`), and the head with all its controls is inert.
    expect(screen.queryByRole('menu', { hidden: true })).toBeNull();
    const head = screen.getByTestId('app-header');
    expect(head).toHaveAttribute('inert');
    for (const control of within(head).getAllByRole('button', { hidden: true })) expect(control.closest('[inert]')).toBe(head);
    act(() => { comparisonView.getState().close(); });
    expect(head).not.toHaveAttribute('inert');
    expect(screen.getByTestId('header-file')).toHaveFocus();
  });

  it('closes on Escape from the lists of the sides, which keep the keyboard from the layers', async () => {
    comparisonApi();
    await mount();
    for (const side of ['before', 'after'] as const) {
      await open();
      const list = screen.getByTestId(`comparison-${side}-state`);
      list.focus();
      fireEvent.keyDown(list, { key: 'Escape' });
      expect(screen.queryByTestId('comparison')).toBeNull();
      expect(screen.getByTestId('header-file')).toHaveFocus();
    }
  });
});
