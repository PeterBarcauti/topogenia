// viewHandover.test.ts
// The place of the view handed between the map and its view in BPMN 2.0 (trial of the 3.3): the step nearest the middle, put back at the same point of the page at the same zoom, only between the two views of one map.

import { anchorOf, handedPlace, handedView, tellView, viewAt } from './viewHandover.ts';

const steps = [
  { code: 'A', box: { x: 0, y: 0, width: 100, height: 50 } },
  { code: 'B', box: { x: 400, y: 300, width: 100, height: 50 } },
];

describe('the place of the view handed between the two views of a map', () => {
  it('takes the step nearest the middle of the screen, where it stands on the page', () => {
    const anchor = anchorOf(steps, { x: 0, y: 0, zoom: 1 }, { width: 900, height: 650 }, { x: 10, y: 60 });
    expect(anchor).toEqual({ code: 'B', page: { x: 460, y: 385 }, zoom: 1 });
    expect(anchorOf(steps, { x: 0, y: 0, zoom: 1 }, { width: 0, height: 0 }, { x: 0, y: 0 })).toBeNull();
  });

  it('puts the step back at the same point of the page, at the same zoom, in a drawing placed otherwise', () => {
    const anchor = anchorOf(steps, { x: -120, y: 40, zoom: 0.5 }, { width: 800, height: 600 }, { x: 0, y: 100 });
    if (anchor === null) throw new Error('no anchor');
    const box = { x: 900, y: 500, width: 170, height: 64 };
    const view = viewAt(anchor, box, { x: 0, y: 140 });
    expect(view.zoom).toBe(0.5);
    expect([view.x + (box.x + box.width / 2) * view.zoom, 140 + view.y + (box.y + box.height / 2) * view.zoom]).toEqual([anchor.page.x, anchor.page.y]);
  });

  it('hands the view only to the other view of the same map', () => {
    const anchor = { code: 'A', page: { x: 1, y: 2 }, zoom: 1 };
    tellView('m1', 'map', () => anchor);
    expect([handedView('m1', 'bpmn'), handedView('m1', 'map'), handedView('m2', 'bpmn')]).toEqual([anchor, null, null]);
  });
});

describe('the top of the drawing handed between the two views (F-298)', () => {
  const screenOf = { width: 900, height: 650 };
  const origin = { x: 0, y: 0 };
  /** A root lower than the one that told, by the height of a bar. */
  const lowerRoot = (top: number) => ({ getBoundingClientRect: () => ({ left: 0, top }) }) as unknown as HTMLElement;
  const handFrom = (mapId: string, viewY: number) => {
    const anchor = anchorOf(steps, { x: 0, y: viewY, zoom: 1 }, screenOf, origin);
    tellView(mapId, 'map', () => anchor);
    return anchor;
  };

  it('tells the top of the drawing only when it is on the screen', () => {
    expect(anchorOf(steps, { x: 0, y: 40, zoom: 1 }, screenOf, origin)?.top).toBe(40);
    expect(anchorOf(steps, { x: 0, y: 650, zoom: 1 }, screenOf, origin)?.top).toBe(650);
    expect(anchorOf(steps, { x: 0, y: -30, zoom: 1 }, screenOf, origin)?.top).toBeUndefined();
    expect(anchorOf(steps, { x: 0, y: 700, zoom: 1 }, screenOf, origin)?.top).toBeUndefined();
  });

  it('a view handed from a screen that showed the top of its drawing never puts that top higher on the other screen', () => {
    // The step B, nearest the middle, is 325 below the top: on a screen 44 lower, the top would stand 24 above it.
    const anchor = handFrom('m-top', 20);
    expect(anchor?.top).toBe(20);
    const view = handedPlace('m-top', 'bpmn', steps, lowerRoot(44));
    expect(view?.y).toBe(20);
    expect(view?.x).toBe((anchor?.page.x ?? 0) - 450);
    // A top that falls lower than it stood is left where it falls (a root 50 higher).
    const low = handFrom('m-low', 300);
    expect(handedPlace('m-low', 'bpmn', steps, lowerRoot(-50))?.y).toBe((low?.page.y ?? 0) + 50 - 325);
  });

  it('a view handed from a screen scrolled below the top of its drawing keeps the step at its point of the page', () => {
    const anchor = handFrom('m-scrolled', -200);
    expect(anchor?.top).toBeUndefined();
    const view = handedPlace('m-scrolled', 'bpmn', steps, lowerRoot(44));
    expect(44 + (view?.y ?? 0) + 325 * (view?.zoom ?? 0)).toBe(anchor?.page.y);
    expect(view?.y).toBeLessThan(0);
  });
});
