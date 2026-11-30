// comparisonPicker.test.tsx
// The lists of the two sides in the head of a comparison (cross review of lots 5 and 6, defects 3, 4 and 5): the focus kept in the list once a state is chosen, a new pair on the root map, the title of « Before and after » given up for another pair, a state never named by its identifier.

import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { showEditor } from '../../../test/editor.tsx';
import { heldReply } from '../../../test/fakeApi.ts';
import { sampleMap } from '../../../test/maps.ts';
import {
  ACH_PROJECT_ID, AFTER_WORKSHOP_ID, BEFORE_WORKSHOP_ID, comparisonApi, milestoneRoutes, ORIGIN_ID, targetMilestones,
} from '../../../test/milestones.ts';
import { CURRENT_STATE, type StateRef } from '../api/milestonesApi.ts';
import { comparisonView, type ComparisonMode } from '../comparisonView.ts';

const routes = milestoneRoutes();
const map = sampleMap({ project_id: ACH_PROJECT_ID });

afterEach(() => {
  act(() => { comparisonView.getState().close(); });
  vi.unstubAllGlobals();
});

const open = (before: StateRef, after: StateRef, mode: ComparisonMode = 'compare') => {
  act(() => { comparisonView.getState().open({ projectId: ACH_PROJECT_ID, before, after, mode }); });
};

const opened = async () => {
  const view = await screen.findByTestId('comparison');
  await within(view).findByTestId('comparison-before-canvas');
  return view;
};

const stepOn = (side: 'before' | 'after', code: string) =>
  within(screen.getByTestId(`comparison-${side}-canvas`)).queryByTestId(`step-${code}`)?.closest('.react-flow__node') ?? null;

const optionTexts = (side: 'before' | 'after') =>
  within(screen.getByTestId(`comparison-${side}-state`)).getAllByRole('option').map((option) => option.textContent);

describe('the list of a side', () => {
  it('keeps the focus once a state is chosen in it, the same list in place', async () => {
    const sent = comparisonApi();
    await showEditor(map);
    open(BEFORE_WORKSHOP_ID, CURRENT_STATE);
    await opened();
    const list = screen.getByTestId<HTMLSelectElement>('comparison-after-state');
    await userEvent.selectOptions(list, AFTER_WORKSHOP_ID);
    await waitFor(() => { expect(comparisonView.getState().request).toMatchObject({ before: BEFORE_WORKSHOP_ID, after: AFTER_WORKSHOP_ID }); });
    await screen.findByTestId('comparison-before-canvas');
    expect(screen.getByTestId('comparison-after-state')).toHaveFocus();
    expect(screen.getByTestId('comparison-after-state')).toBe(list);
    await waitFor(() => { expect(sent.filter((call) => call.path === routes.comparison).map((call) => call.query.get('after'))).toEqual([CURRENT_STATE, AFTER_WORKSHOP_ID]); });
  });

  it('shows a new pair of states on the root map, even from a detailed one', async () => {
    comparisonApi();
    await showEditor(map);
    open(BEFORE_WORKSHOP_ID, CURRENT_STATE);
    await waitFor(() => { expect(stepOn('after', 'ACH-E005')).not.toBeNull(); });
    fireEvent.doubleClick(stepOn('after', 'ACH-E005') as Element);
    await screen.findByTestId('comparison-up');
    await userEvent.selectOptions(screen.getByTestId('comparison-after-state'), AFTER_WORKSHOP_ID);
    await waitFor(() => { expect(stepOn('after', 'ACH-E012')).not.toBeNull(); });
    expect(screen.queryByTestId('comparison-up')).toBeNull();
  });
});

describe('the title of the view', () => {
  it('says « Before and after » for the origin and the current state only', async () => {
    comparisonApi({ list: { json: targetMilestones() } });
    await showEditor(map);
    open(ORIGIN_ID, CURRENT_STATE, 'before_after');
    await opened();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Before and after');
    await waitFor(() => { expect(optionTexts('after')).toContain('Avant l’atelier'); });
    await userEvent.selectOptions(screen.getByTestId('comparison-after-state'), BEFORE_WORKSHOP_ID);
    await waitFor(() => { expect(comparisonView.getState().request).toMatchObject({ before: ORIGIN_ID, after: BEFORE_WORKSHOP_ID, mode: 'compare' }); });
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Compare');
  });
});

describe('a state the list does not name', () => {
  it('is named by the reply of the comparison when the list cannot be read, never by its identifier', async () => {
    comparisonApi({ list: { refused: 500, code: 'ERREUR_INTERNE', message: 'Erreur.' } });
    await showEditor(map);
    open(BEFORE_WORKSHOP_ID, CURRENT_STATE);
    await opened();
    await waitFor(() => { expect(optionTexts('before')).toContain('Avant l’atelier'); });
    expect(optionTexts('before').join(' ')).not.toContain(BEFORE_WORKSHOP_ID);
  });

  it('is named « Milestone » while nothing names it yet', async () => {
    const held = heldReply();
    comparisonApi({ list: { refused: 500, code: 'ERREUR_INTERNE', message: 'Erreur.' }, comparison: held.reply });
    await showEditor(map);
    open(BEFORE_WORKSHOP_ID, CURRENT_STATE);
    await screen.findByTestId('comparison');
    expect(optionTexts('before')).toEqual(['Current state', 'Milestone']);
  });
});
