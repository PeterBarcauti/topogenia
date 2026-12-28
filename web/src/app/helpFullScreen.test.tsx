// helpFullScreen.test.tsx
// F1 in the full screen of a presentation (audit I-13 a): the online help is not opened, its new tab would take the browser out of the full screen and end the presentation; the browser keeps its own help to itself all the same.

import { fireEvent, render, waitFor } from '@testing-library/react';
import { i18next } from '../shared/i18n/i18n.ts';
import { KeyboardProvider } from '../shared/keyboard/KeyboardContext.tsx';
import { fakeSource, profileOf } from '../test/profiles.ts';
import { HelpMenu } from './HelpMenu.tsx';
import { onHelpHeld } from './help.ts';
import { ProfileProvider } from './profile/ProfileProvider.tsx';

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  Reflect.deleteProperty(document, 'fullscreenElement');
  vi.restoreAllMocks();
});

/** The Help button under the keyboard manager, the profile read. */
async function renderHelp() {
  const { source } = fakeSource([profileOf()]);
  render(<KeyboardProvider><ProfileProvider source={source}><HelpMenu /></ProfileProvider></KeyboardProvider>);
  await waitFor(() => {
    expect(source.read).toHaveBeenCalledTimes(1);
  });
}

describe('F1 in the full screen of a presentation (audit I-13 a)', () => {
  it('opens no help while an element of the page is in full screen, and still keeps the browser from its own help', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    await renderHelp();
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => document.body });
    const pressed = fireEvent.keyDown(document.body, { key: 'F1' });
    expect([open.mock.calls, pressed]).toEqual([[], false]);
  });

  it('out of the full screen, F1 opens the help as before', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    await renderHelp();
    fireEvent.keyDown(document.body, { key: 'F1' });
    expect(open.mock.calls).toEqual([['/aide/index.html', '_blank', 'noopener']]);
  });

  it('F1 in full screen tells that the help is held, once a press, and still opens nothing', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    await renderHelp();
    const held = vi.fn();
    const stop = onHelpHeld(held);
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => document.body });
    fireEvent.keyDown(document.body, { key: 'F1' });
    fireEvent.keyDown(document.body, { key: 'F1' });
    stop();
    fireEvent.keyDown(document.body, { key: 'F1' });
    expect([held.mock.calls.length, open.mock.calls]).toEqual([2, []]);
  });

  it('says nothing out of the full screen, and nothing to a listener that has left', async () => {
    vi.spyOn(window, 'open').mockReturnValue(null);
    await renderHelp();
    const held = vi.fn();
    const stop = onHelpHeld(held);
    fireEvent.keyDown(document.body, { key: 'F1' });
    stop();
    expect(held).not.toHaveBeenCalled();
  });
});
