// arrival.test.ts
// The object a mention of the control names on the map it leads to (F-64): kept for that map only, given once, a mention that names nothing forgetting it; the steps named, a step or the steps of a lane; a flow chosen with the step it leaves in view (ADR 132).

import { sampleMap } from '../../../test/maps.ts';
import { choiceOf, focusOnArrival, stepsNamed, takeArrival } from './arrival.ts';

describe('the object named on the map a mention leads to (F-64)', () => {
  it('is kept for that map only, given once, and a mention that names nothing forgets it', () => {
    focusOnArrival({ mapId: 'detail', stepId: 's9', laneId: null });
    expect(takeArrival('other')).toBeNull();
    expect(takeArrival('detail')).toEqual({ mapId: 'detail', stepId: 's9', laneId: null });
    expect(takeArrival('detail')).toBeNull();
    focusOnArrival({ mapId: 'detail', stepId: 's9', laneId: null });
    focusOnArrival({ mapId: 'detail', stepId: null, laneId: null });
    expect(takeArrival('detail')).toBeNull();
  });

  it('keeps a workshop note of the whole map, which names nothing else (3.6)', () => {
    const subject = { mapId: 'detail', stepId: null, laneId: null, flowId: null, noteId: 'n1' };
    focusOnArrival(subject);
    expect(takeArrival('detail')).toEqual(subject);
    focusOnArrival({ ...subject, noteId: null });
    expect(takeArrival('detail')).toBeNull();
  });

  it('names a step of the map, or the steps of a lane; nothing for a step or a lane not there', () => {
    const map = sampleMap();
    expect(stepsNamed(map, { stepId: 's3', laneId: null })).toEqual(['s3']);
    expect(stepsNamed(map, { stepId: null, laneId: 'l1' })).toEqual(['s1', 's2', 's3']);
    expect(stepsNamed(map, { stepId: 'gone', laneId: null })).toEqual([]);
    expect(stepsNamed(map, { stepId: null, laneId: null })).toEqual([]);
  });

  it('keeps a flow named for its map, and chooses it with the step it leaves in view (ADR 132)', () => {
    focusOnArrival({ mapId: 'detail', stepId: null, laneId: null, flowId: 'f3' });
    expect(takeArrival('detail')).toEqual({ mapId: 'detail', stepId: null, laneId: null, flowId: 'f3' });
    const map = sampleMap();
    expect(choiceOf(map, { stepId: null, laneId: null, flowId: 'f3' })).toEqual({ steps: [], flows: ['f3'], inView: ['s3'] });
    expect(choiceOf(map, { stepId: 's2', laneId: null })).toEqual({ steps: ['s2'], flows: [], inView: ['s2'] });
    expect(choiceOf(map, { stepId: null, laneId: 'l2' })).toEqual({ steps: ['s4'], flows: [], inView: ['s4'] });
    // A flow gone since chooses nothing, nor anything else.
    expect(choiceOf(map, { stepId: null, laneId: null, flowId: 'gone' })).toEqual({ steps: [], flows: [], inView: [] });
    expect(choiceOf(map, { stepId: null, laneId: null })).toEqual({ steps: [], flows: [], inView: [] });
  });
});
