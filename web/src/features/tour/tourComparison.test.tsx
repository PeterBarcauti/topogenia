// tourComparison.test.tsx
// The guided tour and the view of a comparison (counter audit of the guided tour, 29/11): the tour opened closes the comparison, so that it never opens hidden under it, and it never aims at an element made inert.

import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ProfileProvider } from '../../app/profile/ProfileProvider.tsx';
import { i18next } from '../../shared/i18n/i18n.ts';
import { KeyboardProvider } from '../../shared/keyboard/KeyboardContext.tsx';
import { openProject, type OpenProject } from '../../shared/state/openProject.ts';
import { MAP_ID } from '../../test/maps.ts';
import { fakeSource, profileOf } from '../../test/profiles.ts';
import { CURRENT_STATE } from '../milestones/api/milestonesApi.ts';
import { comparisonView } from '../milestones/comparisonView.ts';
import { GuidedTour } from './GuidedTour.tsx';
import { resetTourStore, tourPanel } from './tourStore.ts';

const PROJECT: OpenProject = {
  id: '0190a1b2-0000-7000-8000-00000000b001',
  code: 'VIS',
  canEdit: true,
  breadcrumb: [{ mapId: MAP_ID, name: 'Processus principal', sourceLanguage: 'fr', translations: {} }],
  openFileMenu: vi.fn(),
  languages: { origin: 'fr', total: 1, written: { fr: 1 } },
};

/** A map screen whose ribbon is inert or not, as under an open comparison. */
function MapFixture({ inertRibbon }: { inertRibbon: boolean }) {
  return (
    <div data-testid="map-screen">
      <button type="button" data-testid="header-file">{'Fichier'}</button>
      <nav data-testid="breadcrumb">{'Processus principal'}</nav>
      <button type="button" data-testid="header-help">{'Aide'}</button>
      <div inert={inertRibbon}>
        <div data-testid="ribbon">
          <div data-testid="ribbon-group-shapes">{'Formes'}</div>
          <button type="button" data-testid="ribbon-present">{'Présenter'}</button>
          <button type="button" data-testid="ribbon-assistant">{'Assistant'}</button>
        </div>
      </div>
      <div data-testid="map-canvas"><div className="step" data-testid="step-E1">{'Étape 1'}</div></div>
    </div>
  );
}

async function mount(inertRibbon: boolean) {
  window.history.replaceState(null, '', `/maps/${MAP_ID}`);
  act(() => { openProject.setState({ project: PROJECT }); });
  const { source } = fakeSource([profileOf({ first_visit_done: true })]);
  render(<KeyboardProvider><ProfileProvider source={source}><MapFixture inertRibbon={inertRibbon} /><GuidedTour /></ProfileProvider></KeyboardProvider>);
  await waitFor(() => { expect(source.read).toHaveBeenCalledTimes(1); });
}

/** The step of the tour shown after so many « Next », and whether it is anchored to its target. */
async function stepAfter(nexts: number): Promise<[string | null, string | null]> {
  for (let count = 0; count < nexts; count += 1) await userEvent.click(screen.getByTestId('tour-next'));
  const dialog = screen.getByTestId('tour-dialog');
  return [dialog.getAttribute('data-step'), dialog.getAttribute('data-anchored')];
}

beforeEach(async () => {
  await i18next.changeLanguage('fr');
  act(() => { resetTourStore(); });
  // jsdom lays nothing out: every element is given a box, so that a step found on its target is anchored to it.
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(300, 100, 120, 30));
});

afterEach(() => {
  vi.restoreAllMocks();
  act(() => {
    resetTourStore();
    comparisonView.getState().close();
    openProject.setState({ project: null });
  });
  window.history.replaceState(null, '', '/');
});

describe('the guided tour over a comparison', () => {
  it('closes the comparison once opened, from Help as on a first visit', async () => {
    await mount(false);
    act(() => { comparisonView.getState().open({ projectId: PROJECT.id, before: 'm1', after: CURRENT_STATE, mode: 'compare' }); });
    act(() => { tourPanel.getState().replay(); });
    await screen.findByTestId('tour-dialog');
    expect(comparisonView.getState().request).toBeNull();
    act(() => { tourPanel.getState().closeReplay(); });
    act(() => { comparisonView.getState().open({ projectId: PROJECT.id, before: 'm1', after: CURRENT_STATE, mode: 'compare' }); });
    act(() => { tourPanel.getState().openAuto(); });
    await screen.findByTestId('tour-dialog');
    expect(comparisonView.getState().request).toBeNull();
  });

  it('aims at the ribbon while it is not inert', async () => {
    await mount(false);
    act(() => { tourPanel.getState().replay(); });
    await screen.findByTestId('tour-dialog');
    expect(await stepAfter(3)).toEqual(['map_assistant', 'true']);
    act(() => { tourPanel.getState().closeReplay(); });
  });

  it('centres the steps of an inert ribbon, the others anchored', async () => {
    await mount(true);
    act(() => { tourPanel.getState().replay(); });
    await screen.findByTestId('tour-dialog');
    expect(await stepAfter(1)).toEqual(['map_add_step', 'false']);
    expect(await stepAfter(2)).toEqual(['map_assistant', 'false']);
    expect(await stepAfter(1)).toEqual(['map_present', 'false']);
    expect(await stepAfter(1)).toEqual(['map_export', 'true']);
  });
});
