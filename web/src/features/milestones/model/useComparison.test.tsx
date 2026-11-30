// useComparison.test.tsx
// The loading of a comparison and of the map of a side (contract 2.6, 2.7, ADR 130): once per pair of states, a pair given up cancelled and its late reply dropped, the wait said after 300 ms, the refusal with its message and code.

import { act, render, screen } from '@testing-library/react';
import { callsTo, fakeApi, heldReply } from '../../../test/fakeApi.ts';
import {
  ACH_PROJECT_ID, AFTER_WORKSHOP_ID, BEFORE_WORKSHOP_ID, comparisonOf, EMPTY_DIFFERENCE, milestoneRoutes, sideMapOf,
} from '../../../test/milestones.ts';
import { CURRENT_STATE, type StateRef } from '../api/milestonesApi.ts';
import { useComparison, useStateMap, useWaiting } from './useComparison.ts';

const routes = milestoneRoutes();

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** A view that shows what the hooks give: the comparison, the map of the side « after », the wait. */
function Probe({ before, after, parentStep = null, skip = false }: { before: StateRef; after: StateRef; parentStep?: number | null; skip?: boolean }) {
  const comparison = useComparison(ACH_PROJECT_ID, before, after);
  const side = useStateMap(ACH_PROJECT_ID, after, parentStep, skip);
  const waiting = useWaiting(comparison.state === 'loading');
  return (
    <>
      <p data-testid="comparison">
        {comparison.state === 'ready' ? `ready ${String(comparison.value.difference.changes.length)}` : comparison.state === 'failed' ? `failed ${comparison.code} ${comparison.message}` : comparison.state}
      </p>
      <p data-testid="side">{side.state === 'ready' ? `ready ${side.value.view.name}` : side.state === 'failed' ? `failed ${side.code}` : side.state}</p>
      <p data-testid="waiting">{waiting ? 'waiting' : 'still'}</p>
    </>
  );
}

const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });

describe('the loading of a comparison', () => {
  it('asks the comparison once a pair of states, not when the map shown changes', async () => {
    const sent = fakeApi({
      [`GET ${routes.comparison}`]: { json: comparisonOf() },
      [`GET ${routes.sideMap}`]: [{ json: sideMapOf('after') }, { json: sideMapOf('after', 5) }],
    });
    const view = render(<Probe before={BEFORE_WORKSHOP_ID} after={CURRENT_STATE} />);
    expect(await screen.findByText('ready 10')).toBeInTheDocument();
    expect(await screen.findByText('ready Achats')).toBeInTheDocument();
    view.rerender(<Probe before={BEFORE_WORKSHOP_ID} after={CURRENT_STATE} parentStep={5} />);
    expect(await screen.findByText('ready Recevoir')).toBeInTheDocument();
    expect(callsTo(sent, 'GET', routes.comparison)).toHaveLength(1);
    expect(callsTo(sent, 'GET', routes.comparison)[0]?.query.get('indicators')).toBe('true');
    expect(callsTo(sent, 'GET', routes.sideMap)).toHaveLength(2);
  });

  it('cancels the call of a pair given up and drops its late reply', async () => {
    const first = heldReply();
    const sent = fakeApi({
      [`GET ${routes.comparison}`]: [first.reply, { json: comparisonOf({ difference: EMPTY_DIFFERENCE }) }],
      [`GET ${routes.sideMap}`]: { json: sideMapOf('after') },
    });
    const view = render(<Probe before={BEFORE_WORKSHOP_ID} after={CURRENT_STATE} />);
    await flush();
    const signal = vi.mocked(fetch).mock.calls[0]?.[1]?.signal;
    view.rerender(<Probe before={AFTER_WORKSHOP_ID} after={CURRENT_STATE} />);
    expect(await screen.findByText('ready 0')).toBeInTheDocument();
    expect(signal?.aborted).toBe(true);
    first.give({ json: comparisonOf() });
    await flush();
    expect(screen.getByTestId('comparison')).toHaveTextContent('ready 0');
    expect(callsTo(sent, 'GET', routes.comparison).map((call) => call.query.get('before'))).toEqual([BEFORE_WORKSHOP_ID, AFTER_WORKSHOP_ID]);
  });

  it('says it waits after 300 ms only', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const held = heldReply();
    fakeApi({ [`GET ${routes.comparison}`]: held.reply, [`GET ${routes.sideMap}`]: { json: sideMapOf('after') } });
    render(<Probe before={BEFORE_WORKSHOP_ID} after={CURRENT_STATE} />);
    await act(async () => { await vi.advanceTimersByTimeAsync(250); });
    expect(screen.getByTestId('comparison')).toHaveTextContent('loading');
    expect(screen.getByTestId('waiting')).toHaveTextContent('still');
    await act(async () => { await vi.advanceTimersByTimeAsync(100); });
    expect(screen.getByTestId('waiting')).toHaveTextContent('waiting');
    held.give({ json: comparisonOf() });
    await flush();
    expect(screen.getByTestId('comparison')).toHaveTextContent('ready 10');
    expect(screen.getByTestId('waiting')).toHaveTextContent('still');
  });

  it('loads the map of a side by its state and parent step', async () => {
    const sent = fakeApi({ [`GET ${routes.comparison}`]: { json: comparisonOf() }, [`GET ${routes.sideMap}`]: { json: sideMapOf('after', 5) } });
    const view = render(<Probe before={BEFORE_WORKSHOP_ID} after={AFTER_WORKSHOP_ID} parentStep={5} />);
    expect(await screen.findByText('ready Recevoir')).toBeInTheDocument();
    const [call] = callsTo(sent, 'GET', routes.sideMap);
    expect(call?.query.get('state')).toBe(AFTER_WORKSHOP_ID);
    expect(call?.query.get('parent_step')).toBe('5');
    // A side not asked (its map absent) sends nothing.
    view.rerender(<Probe before={BEFORE_WORKSHOP_ID} after={AFTER_WORKSHOP_ID} parentStep={9} skip />);
    await flush();
    expect(screen.getByTestId('side')).toHaveTextContent('idle');
    expect(callsTo(sent, 'GET', routes.sideMap)).toHaveLength(1);
  });

  it('gives the message and the code of a refusal', async () => {
    const message = 'Le contenu de ce jalon ne peut pas être relu : il a peut-être été abîmé. Les autres jalons restent utilisables.';
    fakeApi({
      [`GET ${routes.comparison}`]: { refused: 409, code: 'JALON_ILLISIBLE', message },
      [`GET ${routes.sideMap}`]: { refused: 404, code: 'INTROUVABLE', message: 'Introuvable.' },
    });
    render(<Probe before={BEFORE_WORKSHOP_ID} after={CURRENT_STATE} />);
    expect(await screen.findByText(`failed JALON_ILLISIBLE ${message}`)).toBeInTheDocument();
    expect(await screen.findByText('failed INTROUVABLE')).toBeInTheDocument();
  });
});
