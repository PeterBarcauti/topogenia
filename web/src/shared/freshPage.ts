// freshPage.ts
// The page of a version before never goes on after an update (F-116; 3.6, lot 12): shown again from the memory of the browser, or missing a file of its build that the new version no longer has, it is read again from the host.

/** What the page listens to and reads again: the window, a fake in the tests. */
export interface PageTarget {
  readonly addEventListener: (name: string, heard: (event: Event) => void) => void;
  readonly location: { readonly reload: () => void };
}

/**
 * Whether the page shown was itself read again (the kind of its navigation, as the browser tells it): nothing is
 * stored for that (B-7-05).
 */
export type ReadAgain = () => boolean;

/**
 * Two nets under the rule of the host, which never lets the browser keep the page:
 * a page the browser shows again from its memory when the person goes back (`pageshow`, persisted) is read again;
 * a page left open during an update asks a file of its build that is gone (`vite:preloadError`): read again, never
 * when it was just read again, so that a file really missing makes no loop.
 */
export function keepPageFresh(target: PageTarget, readAgain: ReadAgain): void {
  target.addEventListener('pageshow', (event) => {
    if ((event as PageTransitionEvent).persisted) target.location.reload();
  });
  target.addEventListener('vite:preloadError', () => {
    if (!readAgain()) target.location.reload();
  });
}
