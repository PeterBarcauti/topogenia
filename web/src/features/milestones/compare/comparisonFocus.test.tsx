// comparisonFocus.test.tsx
// The focus in the view of the comparison (cross review of lots 5 and 6, defect 2): Tab and Shift+Tab kept in the view as in a dialog, the map below inactive and its shortcuts silent while it is open.

import { act, fireEvent, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { showEditor } from '../../../test/editor.tsx';
import { sampleMap } from '../../../test/maps.ts';
import { ACH_PROJECT_ID, BEFORE_WORKSHOP_ID, comparisonApi } from '../../../test/milestones.ts';
import { CURRENT_STATE, type StateRef } from '../api/milestonesApi.ts';
import { comparisonView, type ComparisonMode } from '../comparisonView.ts';

const map = sampleMap({ project_id: ACH_PROJECT_ID });

beforeEach(async () => {
  // The map in the language of its origin: a facilitator may write on it (a translation shown would lock it).
  await i18next.changeLanguage('fr');
});

afterEach(async () => {
  act(() => { comparisonView.getState().close(); });
  vi.unstubAllGlobals();
  await i18next.changeLanguage('en');
});

const open = (before: StateRef, after: StateRef, mode: ComparisonMode = 'compare') => {
  act(() => { comparisonView.getState().open({ projectId: ACH_PROJECT_ID, before, after, mode }); });
};

const opened = async () => {
  const view = await screen.findByTestId('comparison');
  await within(view).findByTestId('comparison-before-canvas');
  return view;
};

describe('the focus kept in the view of a comparison', () => {
  it('Shift+Tab from the first control and Tab from the last one stay in the view, from its opening as well', async () => {
    comparisonApi();
    await showEditor(map);
    open(BEFORE_WORKSHOP_ID, CURRENT_STATE);
    const view = await opened();
    expect(view).toHaveFocus();
    await userEvent.tab({ shift: true });
    expect(view.contains(document.activeElement)).toBe(true);
    screen.getByTestId('comparison-before-state').focus();
    await userEvent.tab({ shift: true });
    expect(view.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).not.toBe(screen.getByTestId('comparison-before-state'));
    await userEvent.tab();
    expect(screen.getByTestId('comparison-before-state')).toHaveFocus();
  });

  it('makes the map below inactive while it is open, and active again once closed', async () => {
    comparisonApi();
    const { canvas } = await showEditor(map);
    open(BEFORE_WORKSHOP_ID, CURRENT_STATE);
    await opened();
    const behind = within(canvas).getByTestId('rf__node-s2');
    expect(behind.closest('[inert]')).not.toBeNull();
    expect(screen.getByTestId('comparison').closest('[inert]')).toBeNull();
    act(() => { comparisonView.getState().close(); });
    expect(behind.closest('[inert]')).toBeNull();
  });

  it('opens no menu of a step under the view, even one reached all the same: its menu would write while the view says « Read only »', async () => {
    const sent = comparisonApi();
    const { canvas } = await showEditor(map);
    open(BEFORE_WORKSHOP_ID, CURRENT_STATE);
    await opened();
    // A browser keeps the focus off an inert element; the test puts it there by force, then asks the menu (Shift+F10).
    const behind = within(canvas).getByTestId('rf__node-s2');
    behind.focus();
    fireEvent.keyDown(behind, { key: 'F10', shiftKey: true });
    fireEvent.contextMenu(behind);
    expect(screen.queryByRole('menu', { hidden: true })).toBeNull();
    expect(sent.filter((call) => call.method !== 'GET')).toEqual([]);
    // Once closed, the map has its menu again.
    act(() => { comparisonView.getState().close(); });
    fireEvent.contextMenu(behind);
    expect(screen.getByRole('menu')).toBeInTheDocument();
  });

  it('leaves the shortcuts of the map silent while it is open: nothing written, no menu opened', async () => {
    const sent = comparisonApi();
    const { canvas, editor } = await showEditor(map);
    fireEvent.click(within(canvas).getByTestId('rf__node-s2'));
    expect(editor.store.getState().selection.steps).toEqual(['s2']);
    open(BEFORE_WORKSHOP_ID, CURRENT_STATE);
    const view = await opened();
    for (const key of [{ key: 'Delete' }, { key: 'F2' }, { key: 'x', ctrlKey: true }, { key: 'F10', shiftKey: true }, { key: 'ArrowRight' }])
      fireEvent.keyDown(view, key);
    fireEvent.contextMenu(document.activeElement ?? view);
    expect(screen.queryByRole('menu', { hidden: true })).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(sent.filter((call) => call.method !== 'GET')).toEqual([]);
  });
});

describe('the focus gone out of the view of a comparison', () => {
  it('brings Tab and Shift+Tab back into the view when the focus has left it (a toast closed), and Escape still closes it', async () => {
    comparisonApi();
    await showEditor(map);
    open(BEFORE_WORKSHOP_ID, CURRENT_STATE);
    const view = await opened();
    // The close button of a toast, over the view and not inert, takes the focus away with it: the focus is on the page.
    const outside = () => { (document.activeElement as HTMLElement | null)?.blur(); expect(document.activeElement).toBe(document.body); };
    outside();
    await userEvent.tab();
    expect(view.contains(document.activeElement)).toBe(true);
    expect(screen.getByTestId('comparison-before-state')).toHaveFocus();
    outside();
    await userEvent.tab({ shift: true });
    expect(view.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).not.toBe(view);
    outside();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(screen.queryByTestId('comparison')).toBeNull();
  });

  it('brings it back past a hidden control at each end of the view, to the first and the last one Tab reaches (neutral audit P2-WEB-02)', async () => {
    comparisonApi();
    await showEditor(map);
    open(BEFORE_WORKSHOP_ID, CURRENT_STATE);
    const view = await opened();
    // A hidden control at each end, as a field of a file chosen by its button would be.
    for (const end of ['prepend', 'append'] as const) {
      const hidden = document.createElement('button');
      hidden.hidden = true;
      view[end](hidden);
    }
    const outside = () => {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      expect(document.activeElement).toBe(document.body);
    };
    outside();
    await userEvent.tab();
    expect(screen.getByTestId('comparison-before-state')).toHaveFocus();
    outside();
    await userEvent.tab({ shift: true });
    expect(within(view).getByText('Limites de la comparaison')).toHaveFocus();
  });
});
