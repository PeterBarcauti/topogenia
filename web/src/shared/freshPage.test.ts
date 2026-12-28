// freshPage.test.ts
// The nets that read the page again (3.6, lot 12): shown again from the memory of the browser, and after a file of its build is missing, once for the tab.

import { describe, expect, it } from 'vitest';
import { keepPageFresh } from './freshPage.ts';

function fakePage() {
  const heard = new Map<string, (event: Event) => void>();
  const page = { reloads: 0 };
  keepPageFresh(
    { addEventListener: (name, listener) => void heard.set(name, listener), location: { reload: () => { page.reloads += 1; } } },
    () => page.reloads > 0,
  );
  return { page, tell: (name: string, event: object = {}) => heard.get(name)?.(event as Event) };
}

describe('a page of a version before (3.6, lot 12)', () => {
  it('is read again when the browser shows it again from its memory, never at an ordinary opening', () => {
    const { page, tell } = fakePage();
    tell('pageshow', { persisted: false });
    expect(page.reloads).toBe(0);
    tell('pageshow', { persisted: true });
    expect(page.reloads).toBe(1);
  });

  it('is read again when a file of its build is missing, never when it was just read again: no loop', () => {
    const { page, tell } = fakePage();
    tell('vite:preloadError');
    tell('vite:preloadError');
    expect(page.reloads).toBe(1);
  });
});
