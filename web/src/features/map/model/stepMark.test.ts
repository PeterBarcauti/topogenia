// stepMark.test.ts
// Where the mark « to check » of a step stands, for each of the seven forms (3.7, E.3): at the upper right corner of a card, whose upper left corner is the place of the warning of the layout; on the upper right side of the diamond of a gateway, whose code is written above its box; never on the code, nor on the warning, which stays read and reached under the pointer.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Schema } from '../../../api/client.ts';
import { STEP_HEIGHT, STEP_WIDTH } from './geometry/constants.ts';
import type { Point, Rect } from './geometry/grid.ts';
import { stepMark } from './notes.ts';

type StepType = Schema<'StepView'>['type'];

const FORMS: readonly StepType[] = ['task', 'wait', 'start', 'end', 'decision', 'parallel', 'inclusive'];
const GATEWAYS: readonly StepType[] = ['decision', 'parallel', 'inclusive'];
const CARDS = ['task', 'wait', 'start', 'end'] as const;
const BOX: Rect = { x: 250, y: 184, width: STEP_WIDTH, height: STEP_HEIGHT };

/** The badge of the mark, 18 px round its middle (`.review-badge`, `.review-mark`). */
const badgeOf = (middle: Point): Rect => ({ x: middle.x - 9, y: middle.y - 9, width: 18, height: 18 });

const overlap = (a: Rect, b: Rect): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/**
 * Where the code of a step may be written, as the style sheet lays it, whatever its length. A gateway writes it above its
 * box from its left side, on a line of 12 px ending 1 px over the box. A card writes it inside its padding: 14 px from
 * its left side (a stripe of 3 px, a padding of 11 px), 16 px for the pill of a start or an end, 1 px under its top, and
 * up to its padding on the right: 10 px, 16 px for the pill of a start or an end at least.
 */
function codeZone(type: StepType): Rect {
  if (GATEWAYS.includes(type)) return { x: BOX.x, y: BOX.y - 13, width: STEP_WIDTH, height: 12 };
  const [left, right] = type === 'start' || type === 'end' ? [16, 16] : [14, 10];
  return { x: BOX.x + left, y: BOX.y + 1, width: STEP_WIDTH - left - right, height: STEP_HEIGHT - 2 };
}

const sheet = readFileSync(join(import.meta.dirname, '..', '..', '..', 'styles', 'map.css'), 'utf8');

describe('the mark « to check » of a step, by its form (3.7, E.3)', () => {
  it('the style sheet writes the code of a gateway above its box and the code of a card inside it, as the zones of this test say', () => {
    expect(sheet).toContain('.step--gateway .step-code { position: absolute; left: 0; bottom: calc(100% + 1px); }');
    expect(sheet).toContain('.step-code { font-family: var(--font-mono); font-size: var(--font-size-code); line-height: 12px;');
    expect(sheet).toMatch(/\.step \{[^}]*padding: 2px 10px 2px 11px;/);
    expect(sheet).toMatch(/\.step--start, \.step--end \{[^}]*padding: 2px 18px 2px 16px; \}/);
    expect(sheet).toMatch(/\.step--end \{[^}]*padding: 0 16px; \}/);
    expect(sheet).toContain('.step--gateway .step-warning { left: 34px; top: 7.5px; }');
  });

  it.each(FORMS)('never covers the code of a step: %s', (type) => {
    expect(overlap(badgeOf(stepMark(type, BOX)), codeZone(type))).toBe(false);
  });

  it('the style sheet puts the warning of a card over its upper left corner and its badges at 10 px of its right side, as the zones of this test say', () => {
    expect(sheet).toMatch(/\.step-warning \{ position: absolute; left: -10px; top: -9px; width: 17px; height: 17px;[^}]*outline: 2px solid var\(--surface\); \}/);
    expect(sheet).toMatch(/\.step-detailed \{ position: absolute; top: -9px; right: 10px; height: 18px;/);
    expect(sheet).toMatch(/\.step-handoffs \{ position: absolute; top: -9px; right: 10px; height: 18px;/);
  });

  it.each(CARDS)('stands at the upper right corner of a card, off its warning, its badges and its points: %s', (type) => {
    const mark = stepMark(type, BOX);
    expect(mark).toEqual({ x: BOX.x + STEP_WIDTH, y: BOX.y });
    const badge = badgeOf(mark);
    // The warning with its outline of 2 px: the pointer reaches the whole of it, its tooltip is read.
    const warning: Rect = { x: BOX.x - 12, y: BOX.y - 11, width: 21, height: 21 };
    // The badge of a detailed step, or the handoffs of its detail: from 10 px of the right side leftward, whatever their width.
    const badges: Rect = { x: BOX.x, y: BOX.y - 9, width: STEP_WIDTH - 10, height: 18 };
    const points: Rect[] = [[STEP_WIDTH / 2, 0], [STEP_WIDTH, STEP_HEIGHT / 2], [STEP_WIDTH / 2, STEP_HEIGHT], [0, STEP_HEIGHT / 2]].map(([x, y]) => ({ x: BOX.x + (x ?? 0) - 5, y: BOX.y + (y ?? 0) - 5, width: 10, height: 10 }));
    for (const other of [warning, badges, ...points]) expect(overlap(badge, other)).toBe(false);
  });

  it.each(FORMS)('leaves the warning of the layout whole under the pointer, whatever the form: %s', (type) => {
    const gateway = GATEWAYS.includes(type);
    const warning: Rect = gateway ? { x: BOX.x + 32, y: BOX.y + 5.5, width: 21, height: 21 } : { x: BOX.x - 12, y: BOX.y - 11, width: 21, height: 21 };
    expect(overlap(badgeOf(stepMark(type, BOX)), warning)).toBe(false);
  });

  it.each(['decision', 'parallel', 'inclusive'] as const)('stands on the middle of the upper right side of the diamond of a gateway, off its warning, its marker and its points: %s', (type) => {
    const mark = stepMark(type, BOX);
    expect(mark).toEqual({ x: BOX.x + 127.5, y: BOX.y + 16 });
    // On the side that goes from the top point (85, 0) to the right point (170, 32).
    expect((mark.y - BOX.y) / (mark.x - BOX.x - STEP_WIDTH / 2)).toBeCloseTo((STEP_HEIGHT / 2) / (STEP_WIDTH / 2));
    const badge = badgeOf(mark);
    const warning: Rect = { x: BOX.x + 34, y: BOX.y + 7.5, width: 17, height: 17 };
    const marker: Rect = { x: BOX.x + STEP_WIDTH / 2 - 8, y: BOX.y + STEP_HEIGHT / 2 - 8, width: 16, height: 16 };
    const points: Rect[] = [[STEP_WIDTH / 2, 0], [STEP_WIDTH, STEP_HEIGHT / 2], [STEP_WIDTH / 2, STEP_HEIGHT], [0, STEP_HEIGHT / 2]].map(([x, y]) => ({ x: BOX.x + (x ?? 0) - 5, y: BOX.y + (y ?? 0) - 5, width: 10, height: 10 }));
    for (const other of [warning, marker, ...points]) expect(overlap(badge, other)).toBe(false);
  });
});
