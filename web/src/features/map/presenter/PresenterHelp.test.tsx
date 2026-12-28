// PresenterHelp.test.tsx
// F1 in a presentation (F-290): in the full screen it opens nothing and the stage says, in a short line, that the help does not open there; out of the full screen it opens the help and the stage says nothing.

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HelpMenu } from '../../../app/HelpMenu.tsx';
import { ProfileProvider } from '../../../app/profile/ProfileProvider.tsx';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { KeyboardProvider } from '../../../shared/keyboard/KeyboardContext.tsx';
import { TOAST_DELAYS } from '../../../shared/ui/toasts.ts';
import { showEditor } from '../../../test/editor.tsx';
import { sampleMap } from '../../../test/maps.ts';
import { fakeSource, profileOf } from '../../../test/profiles.ts';

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  Reflect.deleteProperty(document, 'fullscreenElement');
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const press = (name: string) => {
  act(() => {
    fireEvent.keyDown(document.activeElement ?? document.body, { key: name });
  });
};

/** A presentation open on a sample map, the Help button of the header beside it, the profile read. */
async function presenting() {
  const { editor } = await showEditor(sampleMap());
  const { source } = fakeSource([profileOf()]);
  render(<KeyboardProvider><ProfileProvider source={source}><HelpMenu /></ProfileProvider></KeyboardProvider>);
  await waitFor(() => {
    expect(source.read).toHaveBeenCalledTimes(1);
  });
  press('F5');
  const stage = screen.getByTestId('presenter');
  return { editor, stage };
}

const LINE = 'L’aide (F1) ne s’ouvre pas en plein écran : elle arrêterait la présentation.';

describe('F1 in a presentation (F-290)', () => {
  it('F1 in the full screen of a presentation says in its stage, in a short line, that the help does not open there; the presentation stays open', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const { editor, stage } = await presenting();
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => stage });
    press('F1');
    const alert = await screen.findByTestId('presenter-alert');
    expect([alert.textContent, stage.contains(alert), open.mock.calls, editor.presenter.getState().active]).toEqual([LINE, true, [], true]);
  });

  it('the line leaves by itself after the time of an error, as the other alerts of the stage', async () => {
    vi.spyOn(window, 'open').mockReturnValue(null);
    const { stage } = await presenting();
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => stage });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    press('F1');
    expect(screen.getByTestId('presenter-alert')).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(TOAST_DELAYS.error - 1);
    });
    expect(screen.queryByTestId('presenter-alert')).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(2);
    });
    expect(screen.queryByTestId('presenter-alert')).toBeNull();
  });

  it('out of the full screen, F1 opens the help and says nothing in the stage', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const { editor } = await presenting();
    press('F1');
    expect([open.mock.calls, screen.queryByTestId('presenter-alert'), editor.presenter.getState().active]).toEqual([[['/aide/index.html', '_blank', 'noopener']], null, true]);
  });
});
