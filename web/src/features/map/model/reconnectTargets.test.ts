// reconnectTargets.test.ts
// The steps an end of a flow may be moved to (ADR 119, contract B section 7): the step already at that end changes nothing, the other end is a loop, a live flow already joining the steps in that direction is a duplicate, any other step is allowed.

import { flowOf, sampleMap } from '../../../test/maps.ts';
import { reconnectAimAt, reconnectChoices, reconnectTargetOf } from './reconnectTargets.ts';

describe('the steps an end of a flow may be moved to (ADR 119)', () => {
  it('the step already at that end is the same, no call', () => {
    const map = sampleMap();
    expect(reconnectTargetOf(map, 'f1', 'target', 's2')).toBe('same');
    expect(reconnectTargetOf(map, 'f1', 'source', 's1')).toBe('same');
  });

  it('the other end is a loop', () => {
    const map = sampleMap();
    expect(reconnectTargetOf(map, 'f1', 'target', 's1')).toBe('loop');
    expect(reconnectTargetOf(map, 'f1', 'source', 's2')).toBe('loop');
  });

  it('a live flow already joining the steps in that direction is a duplicate, one in the other direction is not', () => {
    const map = sampleMap();
    // f3 s3 to s4 moved to s2: f4 already goes from s3 to s2.
    expect(reconnectTargetOf(map, 'f3', 'target', 's2')).toBe('duplicate');
    // f4 s3 to s2 moved to leave s1: f1 already goes from s1 to s2.
    expect(reconnectTargetOf(map, 'f4', 'source', 's1')).toBe('duplicate');
    // f2 s2 to s3 moved to leave s4: no flow goes from s4 to s3; f3 goes the other way.
    expect(reconnectTargetOf(map, 'f2', 'source', 's4')).toBe('allowed');
    // f1 s1 to s2 moved to reach s3: f4 goes from s3 to s2, not from s1 to s3.
    expect(reconnectTargetOf(map, 'f1', 'target', 's3')).toBe('allowed');
  });

  it('any other step is allowed, whatever its type', () => {
    const map = sampleMap();
    // s1 is a start, s3 a decision, s4 an end: none is refused for its type.
    expect(['s3', 's4'].map((step) => reconnectTargetOf(map, 'f1', 'target', step))).toEqual(['allowed', 'allowed']);
    expect(reconnectTargetOf(map, 'f2', 'source', 's1')).toBe('allowed');
    expect(reconnectTargetOf(map, 'gone', 'target', 's3')).toBeNull();
  });

  it('gives the steps allowed for an end in the order of the map, none when every other step is refused', () => {
    const map = sampleMap();
    expect(reconnectChoices(map, 'f1', 'target').map((step) => step.id)).toEqual(['s3', 's4']);
    expect(reconnectChoices(map, 'f3', 'target').map((step) => step.id)).toEqual(['s1']);
    const crowded = sampleMap({ flows: [flowOf('f1', 's1', 's2'), flowOf('g3', 's1', 's3'), flowOf('g4', 's1', 's4')] });
    expect(reconnectChoices(crowded, 'f1', 'target')).toEqual([]);
    expect(reconnectChoices(map, 'gone', 'target')).toEqual([]);
  });

  it('reads the step under the pointer other than the one of the end held, and what it is for that end', () => {
    const map = sampleMap();
    const steps = [
      { step: { id: 's1' }, box: { x: 0, y: 0, width: 170, height: 64 } },
      { step: { id: 's2' }, box: { x: 220, y: 0, width: 170, height: 64 } },
      { step: { id: 's3' }, box: { x: 440, y: 0, width: 170, height: 64 } },
    ];
    expect(reconnectAimAt(map, steps, 'f1', 'target', { x: 500, y: 30 })).toEqual({ stepId: 's3', target: 'allowed', box: steps[2]?.box });
    expect(reconnectAimAt(map, steps, 'f1', 'target', { x: 10, y: 63 })?.target).toBe('loop');
    // In the box of the step of the end held, or in the void: none.
    expect(reconnectAimAt(map, steps, 'f1', 'target', { x: 300, y: 30 })).toBeNull();
    expect(reconnectAimAt(map, steps, 'f1', 'target', { x: 200, y: 30 })).toBeNull();
    expect(reconnectAimAt(map, steps, 'f1', 'target', { x: 500, y: 65 })).toBeNull();
    expect(reconnectAimAt(map, steps, 'gone', 'target', { x: 500, y: 30 })).toBeNull();
  });
});
