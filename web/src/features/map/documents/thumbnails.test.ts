// thumbnails.test.ts
// The thumbnails written and caught up (3.7, lot A, cadrage C8): after a join; for the images that have none, by who may write alone, one exchange at a time, once per content and never again after a failure; asked of the host first, so that an image another page caught up meanwhile is not written twice; nothing of a version.

import { imageOf } from '../../../test/workshopNotes.ts';
import { createThumbnailKeeper, hasThumbnail, type ThumbnailDeps } from './thumbnails.ts';

const THUMBNAIL = new Blob(['small'], { type: 'image/webp' });
const image = (id: string, has = false) => ({ ...imageOf(id), has_thumbnail: has });

/** A host and a browser that count what is asked of them, and how many exchanges run at once. */
function keeperOf(overrides: Partial<ThumbnailDeps> = {}, twins: Readonly<Record<string, readonly string[]>> = {}, already: readonly string[] = []) {
  const calls: string[] = [];
  const running = { now: 0, most: 0 };
  const slow = async <T,>(value: T): Promise<T> => {
    running.now += 1;
    running.most = Math.max(running.most, running.now);
    await new Promise((resolve) => setTimeout(resolve, 0));
    running.now -= 1;
    return value;
  };
  const keeper = createThumbnailKeeper({
    has: (id) => { calls.push(`ask ${id}`); return slow(already.includes(id)); },
    content: (id) => { calls.push(`read ${id}`); return slow(new Blob([id])); },
    make: () => { calls.push('make'); return slow<Blob | null>(THUMBNAIL); },
    write: (id) => { calls.push(`write ${id}`); return slow({ ids: twins[id] ?? [id] }); },
    ...overrides,
  });
  return { keeper, calls, running };
}

describe('the thumbnails caught up', () => {
  it('are made for the images without one only, one exchange at a time, in the order of the map', async () => {
    const { keeper, calls, running } = keeperOf();
    await keeper.catchUp([image('a'), image('b', true), image('c'), image('d')], true);
    expect(calls).toEqual(['ask a', 'read a', 'make', 'write a', 'ask c', 'read c', 'make', 'write c', 'ask d', 'read d', 'make', 'write d']);
    expect(running.most).toBe(1);
    expect(keeper.store.getState().known).toEqual({ a: 'written', c: 'written', d: 'written' });
  });

  it('sixty images are sixty exchanges in a row, never abreast', async () => {
    const { keeper, calls, running } = keeperOf();
    await keeper.catchUp(Array.from({ length: 60 }, (_, index) => image(`i${String(index)}`)), true);
    expect(calls.filter((call) => call.startsWith('write'))).toHaveLength(60);
    expect(running.most).toBe(1);
  });

  it('never for who may not write: a reader, a contributor, a shared file', async () => {
    const { keeper, calls } = keeperOf();
    await keeper.catchUp([image('a')], false);
    expect(calls).toEqual([]);
    expect(keeper.store.getState().known).toEqual({});
  });

  it('once: asked again at each display, an image caught up is not tried twice, nor one whose try is running', async () => {
    const { keeper, calls } = keeperOf();
    const first = keeper.catchUp([image('a')], true);
    void keeper.catchUp([image('a')], true);
    await first;
    await keeper.catchUp([image('a')], true);
    expect(calls).toEqual(['ask a', 'read a', 'make', 'write a']);
  });

  it('two pages on one map: an image the other page gave its thumbnail since the map was read is found, not read, not drawn, not written again', async () => {
    const { keeper, calls } = keeperOf({}, {}, ['a', 'c']);
    await keeper.catchUp([image('a'), image('b'), image('c')], true);
    expect(calls).toEqual(['ask a', 'ask b', 'read b', 'make', 'write b', 'ask c']);
    expect(keeper.store.getState().known).toEqual({ a: 'written', b: 'written', c: 'written' });
    await keeper.catchUp([image('a'), image('c')], true);
    expect(calls).toHaveLength(6);
  });

  it('once per content: the host names every image that shows it, and none of them is tried', async () => {
    const { keeper, calls } = keeperOf({}, { a: ['a', 'b', 'x'] });
    await keeper.catchUp([image('a'), image('b'), image('c')], true);
    expect(calls).toEqual(['ask a', 'read a', 'make', 'write a', 'ask c', 'read c', 'make', 'write c']);
    expect(keeper.store.getState().known).toEqual({ a: 'written', b: 'written', x: 'written', c: 'written' });
    await keeper.catchUp([image('x')], true);
    expect(calls).toHaveLength(8);
  });

  it.each([
    ['its content is not read', { content: () => Promise.reject(new Error('404')) }],
    ['the browser draws none', { make: () => Promise.resolve(null) }],
    ['the host refuses it', { write: () => Promise.reject(new Error('422')) }],
  ] as const)('no loop on a failure: when %s, the image is marked and never tried again, the next ones are', async (_case, failing) => {
    let tries = 0;
    const counted = Object.fromEntries(Object.entries(failing).map(([name, fail]) => [name, (...given: never[]) => {
      tries += 1;
      return tries === 1 ? (fail as (...all: never[]) => unknown)(...given) : Promise.resolve(name === 'content' ? new Blob(['b']) : name === 'make' ? THUMBNAIL : { ids: [] });
    }]));
    const { keeper } = keeperOf(counted);
    await keeper.catchUp([image('a'), image('b')], true);
    expect(keeper.store.getState().known).toEqual({ a: 'failed', b: 'written' });
    await keeper.catchUp([image('a'), image('b')], true);
    await keeper.catchUp([image('a')], true);
    expect(tries).toBe(2);
    expect(hasThumbnail(image('a'), keeper.store.getState().known)).toBe(false);
  });

  it('a host that cannot say whether the thumbnail is there is taken as having none: the image is caught up', async () => {
    const { keeper, calls } = keeperOf({ has: () => Promise.reject(new Error('offline')) });
    await keeper.catchUp([image('a')], true);
    expect(calls).toEqual(['read a', 'make', 'write a']);
    expect(keeper.store.getState().known).toEqual({ a: 'written' });
  });
});

describe('the thumbnail sent after a join', () => {
  it('is made from the bytes joined, without reading them again, and the image is then known to have one', async () => {
    const { keeper, calls } = keeperOf();
    await keeper.send('n', new Blob(['joined']));
    // An image just joined is new to every page: nothing is asked before its thumbnail is written.
    expect(calls).toEqual(['make', 'write n']);
    expect(hasThumbnail(image('n'), keeper.store.getState().known)).toBe(true);
    await keeper.catchUp([image('n')], true);
    expect(calls).toHaveLength(2);
  });

  it('never throws: a host that refuses leaves the image without thumbnail, shown whole', async () => {
    const { keeper } = keeperOf({ write: () => Promise.reject(new Error('refused')) });
    await expect(keeper.send('n', new Blob(['joined']))).resolves.toBeUndefined();
    expect(keeper.store.getState().known).toEqual({ n: 'failed' });
  });
});
