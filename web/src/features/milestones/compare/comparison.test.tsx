// comparison.test.tsx
// The view of the comparison of two states over the map (ADR 130): read only, Before on the left, the older state on the left, its titles, the marks on each side and nothing drawn beside them, down into a detailed step and up, a map absent from a side, a refusal in place of the view, Escape and the focus given back.

import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { showEditor } from '../../../test/editor.tsx';
import { heldReply } from '../../../test/fakeApi.ts';
import { sampleMap } from '../../../test/maps.ts';
import {
  ACH_PROJECT_ID, AFTER_WORKSHOP_ID, BEFORE_WORKSHOP_ID, comparisonApi, comparisonOf, differenceOf, milestoneRoutes, ORIGIN, ORIGIN_ID, sideMapOf,
  targetMilestones,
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

/** The element of React Flow that carries the classes of a step of a side. */
const stepOn = (side: 'before' | 'after', code: string) =>
  within(screen.getByTestId(`comparison-${side}-canvas`)).getByTestId(`step-${code}`).closest('.react-flow__node');

const sideMaps = (sent: ReturnType<typeof comparisonApi>) => sent.filter((call) => call.path === routes.sideMap)
  .map((call) => `${call.query.get('state') ?? ''} ${call.query.get('parent_step') ?? 'root'}`);

describe('the view of a comparison', () => {
  it('opens over the map, read only, Before on the left and After on the right', async () => {
    const sent = comparisonApi();
    await showEditor(map);
    open(BEFORE_WORKSHOP_ID, CURRENT_STATE);
    const view = await screen.findByTestId('comparison');
    expect(await within(view).findByTestId('comparison-before-canvas')).toBeInTheDocument();
    expect(await within(view).findByTestId('comparison-after-canvas')).toBeInTheDocument();
    expect(screen.getByTestId('map-canvas')).toBeInTheDocument();
    const [left, right] = within(view).getAllByRole('heading', { level: 2 });
    expect(left).toHaveTextContent('Before: Avant l’atelier of Nov 26, 2026');
    expect(right).toHaveTextContent('After: Current state');
    expect(screen.getByTestId('comparison-read-only')).toHaveTextContent('Read only');
    const nodes = view.querySelectorAll('.react-flow__node');
    expect(nodes.length).toBeGreaterThan(0);
    expect([...nodes].some((node) => node.classList.contains('draggable') || node.classList.contains('selectable'))).toBe(false);
    // Nothing but readings: no write is possible on a side.
    expect(sent.every((call) => call.method === 'GET')).toBe(true);
  });

  it('puts the older state on the left whatever the order chosen', async () => {
    const sent = comparisonApi();
    await showEditor(map);
    open(CURRENT_STATE, BEFORE_WORKSHOP_ID);
    await screen.findByTestId('comparison-before-canvas');
    expect(sent.filter((call) => call.path === routes.comparison).map((call) => call.query.get('before'))).toContain(BEFORE_WORKSHOP_ID);
    expect(sent.filter((call) => call.path === routes.comparison).every((call) => call.query.get('after') === CURRENT_STATE)).toBe(true);
    // The current state chosen on the left of « Après l'atelier »: the two are put back in order.
    open(BEFORE_WORKSHOP_ID, AFTER_WORKSHOP_ID);
    await userEvent.selectOptions(await screen.findByTestId('comparison-before-state'), CURRENT_STATE);
    expect(comparisonView.getState().request).toMatchObject({ before: AFTER_WORKSHOP_ID, after: CURRENT_STATE });
    const after = screen.getByTestId<HTMLSelectElement>('comparison-after-state');
    await waitFor(() => { expect(after.value).toBe(CURRENT_STATE); });
    // The state of one side cannot be chosen on the other.
    expect(within(after).getByRole('option', { name: 'Après l’atelier' })).toBeDisabled();
  });

  it('titles Before by the name and the date of the origin in before and after', async () => {
    const origin = { state: 'milestone' as const, milestone: ORIGIN, project_code: 'ACH', source_language: 'fr' };
    comparisonApi({ list: { json: targetMilestones() }, comparison: { json: comparisonOf({ before: origin }) } });
    await showEditor(map);
    open(ORIGIN_ID, CURRENT_STATE, 'before_after');
    expect(await screen.findByRole('heading', { level: 1, name: 'Before and after' })).toBeInTheDocument();
    expect(await screen.findByText('Before: État d’origine of Nov 20, 2026')).toBeInTheDocument();
    expect(screen.getByTestId('comparison').textContent).not.toMatch(/source/i);
  });

});

describe('the marks of a comparison', () => {
  it('marks the elements of each side and draws nothing that is not on its map', async () => {
    comparisonApi();
    await showEditor(map);
    open(BEFORE_WORKSHOP_ID, CURRENT_STATE);
    await waitFor(() => { expect(stepOn('after', 'ACH-E012')).toHaveClass('is-diff-added'); });
    expect(stepOn('before', 'ACH-E007')).toHaveClass('is-diff-removed');
    expect(stepOn('before', 'ACH-E004')).toHaveClass('is-diff-changed');
    expect(stepOn('after', 'ACH-E004')).toHaveClass('is-diff-changed');
    const after = screen.getByTestId('comparison-after-canvas');
    // The step removed is not drawn on After, nor the one added on Before: no ghost, no label added.
    expect(within(after).queryByTestId('step-ACH-E007')).toBeNull();
    expect(within(screen.getByTestId('comparison-before-canvas')).queryByTestId('step-ACH-E012')).toBeNull();
    expect(after.querySelectorAll('.react-flow__node')).toHaveLength(5);
    expect(after.querySelectorAll('.react-flow__edge.is-diff-added')).toHaveLength(1);
  });

});

describe('the maps of a comparison', () => {
  it('goes down into a detailed step on both sides and up again', async () => {
    const sent = comparisonApi();
    await showEditor(map);
    open(BEFORE_WORKSHOP_ID, CURRENT_STATE);
    await waitFor(() => { expect(stepOn('after', 'ACH-E005')).not.toBeNull(); });
    fireEvent.doubleClick(stepOn('after', 'ACH-E005') as Element);
    await waitFor(() => { expect(stepOn('before', 'ACH-E020')).not.toBeNull(); });
    expect(stepOn('after', 'ACH-E021')).not.toBeNull();
    await userEvent.click(screen.getByTestId('comparison-up'));
    await waitFor(() => { expect(stepOn('before', 'ACH-E007')).not.toBeNull(); });
    expect(screen.queryByTestId('comparison-up')).toBeNull();
    expect(sideMaps(sent)).toEqual([`${BEFORE_WORKSHOP_ID} root`, 'current root', `${BEFORE_WORKSHOP_ID} 5`, 'current 5', `${BEFORE_WORKSHOP_ID} root`, 'current root']);
    // The comparison is asked once: the map shown is not a new pair of states.
    expect(sent.filter((call) => call.path === routes.comparison)).toHaveLength(1);
  });

  it('says a map absent from one side without asking it', async () => {
    // The list is cut: no change of the map says it; the map above of Before has its step 5 not detailed.
    const flat = sideMapOf('before');
    flat.view.steps = flat.view.steps.map((step) => (step.code === 'ACH-E005' ? { ...step, sub_map_id: null, sub_map_empty: true } : step));
    const sent = comparisonApi({
      comparison: { json: comparisonOf({ difference: differenceOf({ truncated: true }) }) },
      sideMap: (state, parent) => (state === CURRENT_STATE ? { json: sideMapOf('after', parent) } : { json: parent === null ? flat : sideMapOf('before', parent) }),
    });
    await showEditor(map);
    open(BEFORE_WORKSHOP_ID, CURRENT_STATE);
    await waitFor(() => { expect(stepOn('after', 'ACH-E005')).not.toBeNull(); });
    fireEvent.doubleClick(stepOn('after', 'ACH-E005') as Element);
    expect(await screen.findByText('This map does not exist on this side.')).toBeInTheDocument();
    await waitFor(() => { expect(stepOn('after', 'ACH-E020')).not.toBeNull(); });
    expect(sideMaps(sent)).not.toContain(`${BEFORE_WORKSHOP_ID} 5`);
  });

  it('says a detailed map the host does not find on a side as absent, the other side shown', async () => {
    comparisonApi({
      sideMap: (state, parent) => (state === CURRENT_STATE || parent === null
        ? { json: sideMapOf(state === CURRENT_STATE ? 'after' : 'before', parent) }
        : { refused: 404, code: 'INTROUVABLE', message: 'Introuvable.' }),
    });
    await showEditor(map);
    open(BEFORE_WORKSHOP_ID, CURRENT_STATE);
    await waitFor(() => { expect(stepOn('after', 'ACH-E005')).not.toBeNull(); });
    fireEvent.doubleClick(stepOn('after', 'ACH-E005') as Element);
    expect(await within(screen.getByTestId('comparison-before')).findByText('This map does not exist on this side.')).toBeInTheDocument();
    await waitFor(() => { expect(stepOn('after', 'ACH-E020')).not.toBeNull(); });
  });

});

describe('the end of a comparison', () => {
  it('shows the refusal JALON_ILLISIBLE in place of the view', async () => {
    const message = 'Le contenu de ce jalon ne peut pas être relu : il a peut-être été abîmé. Les autres jalons restent utilisables.';
    comparisonApi({ comparison: { refused: 409, code: 'JALON_ILLISIBLE', message } });
    await showEditor(map);
    open(BEFORE_WORKSHOP_ID, CURRENT_STATE);
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.queryByTestId('comparison-before')).toBeNull();
    // The other milestones stay offered.
    expect(within(screen.getByTestId('comparison-before-state')).getByRole('option', { name: 'Après l’atelier' })).toBeEnabled();
    await userEvent.click(screen.getByTestId('comparison-refused-close'));
    expect(screen.queryByTestId('comparison')).toBeNull();
  });

  it('closes on Escape and gives the focus back', async () => {
    comparisonApi();
    await showEditor(map);
    const file = document.createElement('button');
    file.dataset.testid = 'header-file';
    document.body.append(file);
    open(BEFORE_WORKSHOP_ID, CURRENT_STATE);
    await screen.findByTestId('comparison-before-canvas');
    expect(screen.getByTestId('comparison')).toHaveFocus();
    act(() => { fireEvent.keyDown(screen.getByTestId('comparison'), { key: 'Escape' }); });
    expect(screen.queryByTestId('comparison')).toBeNull();
    expect(file).toHaveFocus();
    file.remove();
  });
});

describe('a comparison that takes time', () => {
  it('the view is busy while it compares and stays closable', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const held = heldReply();
    comparisonApi({ comparison: held.reply });
    await showEditor(map);
    open(BEFORE_WORKSHOP_ID, CURRENT_STATE);
    const view = await screen.findByTestId('comparison');
    expect(view).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByText('Comparing…')).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(350); });
    for (const part of ['comparison-panel', 'comparison-before', 'comparison-after']) expect(within(screen.getByTestId(part)).getByText('Comparing…')).toBeInTheDocument();
    const call = vi.mocked(fetch).mock.calls.find(([address]) => typeof address === 'string' && address.includes('/comparison?'));
    act(() => { fireEvent.keyDown(view, { key: 'Escape' }); });
    expect(screen.queryByTestId('comparison')).toBeNull();
    // Closing cancels the call; its late reply is dropped.
    expect(call?.[1]?.signal?.aborted).toBe(true);
    held.give({ json: comparisonOf() });
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(screen.queryByTestId('comparison')).toBeNull();
    vi.useRealTimers();
  });
});
