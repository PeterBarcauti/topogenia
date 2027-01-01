// stripModel.test.ts
// The strip of the documents computed (3.7, lot A, cadrage C10): the columns of a view, a cell right under its steps at two zooms, the images a step shows by its link and by its documents, an image of the map told from the one of a remainder, the pile of a cell too narrow with its count.

import { laneOf, mapOf, stepOf } from '../../../test/maps.ts';
import { imageOf } from '../../../test/workshopNotes.ts';
import { COLUMN_WIDTH, LANE_HEADER_WIDTH } from '../model/geometry/constants.ts';
import { isFreeImage } from './imageApi.ts';
import { addFits, columnItems, columnsOf, lotsOf, mapItems, packOf, spanOf, thumbWidth } from './stripModel.ts';

const placed = (code: string, x: number, y: number, width = 170) => ({ code, box: { x, y, width, height: 64 } });
const linked = (id: string, link: { step_id?: string | null; document_id?: string | null } = {}, size: { width_px?: number; height_px?: number } = {}) => ({ ...imageOf(id), ...link, ...size });

describe('the columns of a view', () => {
  it('are one per axis of the steps, the leftmost first, each as wide as a column of the grid and centred on its steps, from the top', () => {
    const columns = columnsOf([placed('E3', 470, 30), placed('E1', 30, 150), placed('E2', 30, 30), placed('G1', 290, 30, 90)]);
    expect(columns).toEqual([
      { x: 5, width: COLUMN_WIDTH, codes: ['E2', 'E1'] }, { x: 225, width: COLUMN_WIDTH, codes: ['G1'] }, { x: 445, width: COLUMN_WIDTH, codes: ['E3'] },
    ]);
    expect(columnsOf([])).toEqual([]);
  });

  it.each([
    [{ x: 184, y: 0, zoom: 1 }, LANE_HEADER_WIDTH], [{ x: 40, y: -300, zoom: 0.5 }, LANE_HEADER_WIDTH], [{ x: -260, y: 12, zoom: 2 }, LANE_HEADER_WIDTH],
    [{ x: 16, y: 30, zoom: 1 }, 0], [{ x: -75, y: 30, zoom: 0.4 }, 0],
  ])('a cell stands right under its steps at the view %j, the track starting %i pixels from the left: same centre on the screen, the width of the column at that zoom', (view, head) => {
    const step = placed('E2', 250, 30);
    const [column] = columnsOf([step]);
    if (column === undefined) throw new Error('No column.');
    const span = spanOf(column, view, head);
    const stepCentre = view.x + (step.box.x + step.box.width / 2) * view.zoom;
    expect(head + span.left + span.width / 2).toBeCloseTo(stepCentre, 6);
    expect(span.width).toBeCloseTo(COLUMN_WIDTH * view.zoom, 6);
  });
});

describe('the images a step shows', () => {
  const output = { document_id: 'd1', name: 'Bon de commande', direction: 'output' as const };
  const map = mapOf({
    lanes: [laneOf('l1', 0), laneOf('l2', 2)],
    steps: [stepOf('s1', 'l1', 0, { markers: { documents: [output], pain_points: [] } }), stepOf('s2', 'l2', 1, { markers: { documents: [{ ...output, direction: 'input' }], pain_points: [] } }), stepOf('s3', 'l2', 1, { row: 1 })],
  });
  const columns = columnsOf([placed('VIS-E001', 30, 30), placed('VIS-E002', 250, 30), placed('VIS-E002b', 250, 150)]);

  it('are those linked to it, in the order of the map, in the tint of its lane', () => {
    const images = [linked('a', { step_id: 's1' }), linked('b', { step_id: 's2' }), linked('c', { step_id: 's1' })];
    const items = columnItems(map, images, columns[0] as never);
    expect(items.map((item) => [item.key, item.step?.id, item.tint, item.held])).toEqual([['a:s1', 's1', 1, false], ['c:s1', 's1', 1, false]]);
    expect(columnItems(map, images, columns[1] as never).map((item) => [item.key, item.tint])).toEqual([['b:s2', 3]]);
    expect(mapItems(map, images)).toEqual([]);
  });

  it('an image of a document is shown under its step and under every step that produces or receives that document, once each', () => {
    const images = [linked('a', { step_id: 's1', document_id: 'd1' })];
    expect(columnItems(map, images, columns[0] as never).map((item) => item.key)).toEqual(['a:s1']);
    expect(columnItems(map, images, columns[1] as never).map((item) => item.key)).toEqual(['a:s2']);
  });

  it('an image without link is an image of the map; one that names a document and no step is the one of a remainder, never a free one, and stands under no step', () => {
    const free = linked('a');
    const explicit = linked('b', { step_id: null, document_id: null });
    const remainder = linked('c', { step_id: null, document_id: 'd1' });
    expect([free, explicit, remainder].map(isFreeImage)).toEqual([true, true, false]);
    const images = [free, explicit, remainder];
    expect(columns.flatMap((column) => columnItems(map, images, column))).toEqual([]);
    expect(mapItems(map, images).map((item) => [item.key, item.step, item.tint, item.held])).toEqual([['a', null, 0, false], ['b', null, 0, false], ['c', null, 0, true]]);
  });

  it('an image whose step is not on the map shown stays reachable, with the images of the map', () => {
    expect(mapItems(map, [linked('a', { step_id: 'elsewhere' })]).map((item) => item.key)).toEqual(['a']);
  });

  it('the items of a cell are lots, one per step', () => {
    const images = [linked('a', { step_id: 's2' }), linked('b', { step_id: 's3' }), linked('c', { step_id: 's2' })];
    const withThird = { ...map, steps: map.steps.map((step) => (step.id === 's3' ? { ...step, code: 'VIS-E002b' } : step)) };
    const lots = lotsOf(columnItems(withThird, images, columns[1] as never));
    expect(lots.map((lot) => lot.map((item) => item.key))).toEqual([['a:s2', 'c:s2'], ['b:s3']]);
  });
});

describe('the pile of a cell', () => {
  const landscape = { width_px: 1200, height_px: 800 };
  const some = (count: number) => Array.from({ length: count }, () => landscape);

  it('a thumbnail has the proportions of its image, a strip of paper or a banner cut rather than shrunk to a line', () => {
    expect([thumbWidth(landscape, 86), thumbWidth({ width_px: 100, height_px: 2000 }, 86), thumbWidth({ width_px: 4000, height_px: 100 }, 86), thumbWidth({ width_px: 0, height_px: 0 }, 86)]).toEqual([129, 39, 181, 86]);
  });

  it('one image is shown whole in a column at zoom 1; two are shown smaller; of three, one keeps its thumbnail beside the pile of the two others', () => {
    expect(packOf(some(1), 220)).toEqual({ shown: 1, scale: 1 });
    const two = packOf(some(2), 220);
    expect([two.shown, two.scale.toFixed(3)]).toEqual([2, '0.775']);
    const three = packOf(some(3), 220);
    expect(three).toEqual({ shown: 1, scale: 1 });
    // At a zoom of 1.1 the same three keep two thumbnails beside a pile of one, never under the smallest scale.
    const larger = packOf(some(3), 220 * 1.1);
    expect(larger.shown).toBe(2);
    expect(larger.scale).toBeGreaterThanOrEqual(0.6);
  });

  it('at a small zoom the cell keeps the pile alone, with its count: no thumbnail has room', () => {
    expect(packOf(some(3), 220 * 0.4)).toEqual({ shown: 0, scale: 1 });
    expect(packOf(some(1), 220 * 0.3)).toEqual({ shown: 0, scale: 1 });
  });

  it('at a large zoom every image has its thumbnail, at its full size and no larger', () => {
    expect(packOf(some(3), 220 * 2)).toEqual({ shown: 3, scale: 1 });
    expect(packOf([], 220)).toEqual({ shown: 0, scale: 1 });
  });
});

describe('the button of a cell beside its images (relecture A.8, m1)', () => {
  const wide = { width_px: 1200, height_px: 900 };

  it('has its room at the right of what the cell draws, centred: always in an empty cell, never in a cell its images fill', () => {
    expect(addFits([], 40)).toBe(true);
    // One thumbnail of 115 px in a cell of 228: 56 px free at each side, the button of 24 px holds there with its margins.
    expect(addFits([wide], 228)).toBe(true);
    expect(addFits([wide], 170)).toBe(false);
    expect(addFits([wide, wide], 228)).toBe(false);
  });
});
