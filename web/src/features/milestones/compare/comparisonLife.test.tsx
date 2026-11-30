// comparisonLife.test.tsx
// The life of the comparison with its map (cross review of lots 5 and 6, defect 1): closed when the screen of the map leaves (Members, the breadcrumb, the home), and a comparison asked for one project never opened over the map of another.

import { act, cleanup, screen, waitFor } from '@testing-library/react';
import { showEditor } from '../../../test/editor.tsx';
import { sampleMap } from '../../../test/maps.ts';
import { ACH_PROJECT_ID, BEFORE_WORKSHOP_ID, comparisonApi, milestoneRoutes, milestonesOf } from '../../../test/milestones.ts';
import { CURRENT_STATE } from '../api/milestonesApi.ts';
import { comparisonView } from '../comparisonView.ts';

const OTHER_PROJECT_ID = '0193ffff-0000-7000-8000-00000000abcd';

afterEach(() => {
  act(() => { comparisonView.getState().close(); });
  vi.unstubAllGlobals();
});

describe('the comparison and its map', () => {
  it('is closed when the screen of its map leaves, and does not open again over the map of another project', async () => {
    const sent = comparisonApi({ routes: {
      [`GET ${milestoneRoutes(OTHER_PROJECT_ID).list}`]: { json: milestonesOf({ milestones: [], count: 0 }) },
      [`GET ${milestoneRoutes(OTHER_PROJECT_ID).comparison}`]: { refused: 404, code: 'INTROUVABLE', message: 'Introuvable.' },
    } });
    await showEditor(sampleMap({ project_id: ACH_PROJECT_ID }));
    act(() => { comparisonView.getState().open({ projectId: ACH_PROJECT_ID, before: BEFORE_WORKSHOP_ID, after: CURRENT_STATE, mode: 'compare' }); });
    await screen.findByTestId('comparison-before-canvas');
    // The person leaves by « Members », the breadcrumb or the home: the screen of the map is taken down.
    cleanup();
    expect(comparisonView.getState().request).toBeNull();
    await showEditor(sampleMap({ id: 'other-map', project_id: OTHER_PROJECT_ID }));
    await act(async () => { await Promise.resolve(); });
    expect(screen.queryByTestId('comparison')).toBeNull();
    expect(sent.some((call) => call.path === milestoneRoutes(OTHER_PROJECT_ID).comparison)).toBe(false);
  });

  it('never applies a comparison of another project to the map shown', async () => {
    const sent = comparisonApi();
    await showEditor(sampleMap({ project_id: ACH_PROJECT_ID }));
    act(() => { comparisonView.getState().open({ projectId: OTHER_PROJECT_ID, before: BEFORE_WORKSHOP_ID, after: CURRENT_STATE, mode: 'compare' }); });
    await act(async () => { await Promise.resolve(); });
    expect(screen.queryByTestId('comparison')).toBeNull();
    expect(sent.some((call) => call.path.endsWith('/comparison'))).toBe(false);
    // The same request on the project shown opens.
    act(() => { comparisonView.getState().open({ projectId: ACH_PROJECT_ID, before: BEFORE_WORKSHOP_ID, after: CURRENT_STATE, mode: 'compare' }); });
    await waitFor(() => { expect(screen.getByTestId('comparison')).toBeInTheDocument(); });
  });
});
