// sheetKeyboard.test.tsx
// The sheet at the keyboard (neutral audit ERGO-01): why « Je valide ma fiche » stays closed is read on the screen, and the tick of an input keeps the focus while the host answers, a press made meanwhile sending nothing (the correction described by lot 12, task C8).

import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { i18next, loadLanguage } from '../../shared/i18n/i18n.ts';
import { callsTo, heldReply } from '../../test/fakeApi.ts';
import { renderSheet } from '../../test/sheetPanel.tsx';
import { contentOf, documentOf, documentUseOf, inputOf, sheetViewOf } from '../../test/sheets.ts';

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('why « Je valide ma fiche » stays closed (neutral audit ERGO-01)', () => {
  it('a bound out of order: its reason is read on the screen in the foot of the sheet, not only heard', async () => {
    await renderSheet(sheetViewOf({ status: 'draft', version: 2, content: contentOf({ duration_minutes: 10 }) }));
    fireEvent.change(screen.getByTestId('sheet-duration-min'), { target: { value: '20' } });
    const button = screen.getByRole('button', { name: 'Je valide ma fiche' });
    expect(button).toBeDisabled();
    const foot = button.closest('footer');
    if (foot === null) throw new Error('No foot.');
    expect(within(foot).getByText('Durée et bornes non enregistrées tant qu’elles ne sont pas dans l’ordre.')).toBeVisible();
  });

  it('a bound out of order and a number of rule that cannot be saved: both reasons, one sentence after the other (task 2.22)', async () => {
    await renderSheet(sheetViewOf({ status: 'draft', version: 2, content: contentOf({ duration_minutes: 10 }) }));
    fireEvent.change(screen.getByTestId('sheet-duration-min'), { target: { value: '20' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Règles appliquées' }), { target: { value: 'RG 01,' } });
    expect(screen.getByTestId('sheet-validate-reason').textContent).toBe('Durée et bornes non enregistrées tant qu’elles ne sont pas dans l’ordre. Pas enregistré : RG 01.');
  });

  it('in Japanese, the two reasons one sentence after the other without a space (task 2.22)', async () => {
    await loadLanguage('ja');
    await i18next.changeLanguage('ja');
    await renderSheet(sheetViewOf({ status: 'draft', version: 2, content: contentOf({ duration_minutes: 10 }) }));
    fireEvent.change(screen.getByTestId('sheet-duration-min'), { target: { value: '20' } });
    fireEvent.change(screen.getByTestId('sheet-rules'), { target: { value: 'RG 01,' } });
    expect(screen.getByTestId('sheet-validate-reason').textContent).toBe('作業時間とその範囲は、正しい順序になるまで保存されません。RG 01 は保存されていません。');
  });
});

describe('the tick of an input while the host answers (neutral audit ERGO-01)', () => {
  it('stays focusable and is said unavailable; pressed again meanwhile, it sends nothing more', async () => {
    const write = heldReply();
    const path = '/api/steps/s2/uses/d1';
    const { sent } = await renderSheet(sheetViewOf({ inputs: [inputOf(documentOf('d1', { name: 'Devis' }))] }), { [`PUT ${path}`]: write.reply });
    const tick = screen.getByTestId('input-tick-d1');
    await userEvent.click(tick);
    await vi.waitFor(() => {
      expect(callsTo(sent, 'PUT', path)).toHaveLength(1);
    });
    expect([tick.hasAttribute('disabled'), tick.getAttribute('aria-disabled'), document.activeElement]).toEqual([false, 'true', tick]);
    await userEvent.click(tick);
    expect(callsTo(sent, 'PUT', path)).toHaveLength(1);
    // Once the host has answered, the press made meanwhile has not waited in the queue to leave after it.
    write.give({ json: sheetViewOf({ inputs: [inputOf(documentOf('d1', { name: 'Devis' }), { used: true, use: documentUseOf('d1', 's2') })] }) });
    await vi.waitFor(() => {
      expect(screen.getByTestId('input-tick-d1')).not.toHaveAttribute('aria-disabled');
    });
    expect([callsTo(sent, 'PUT', path).length, callsTo(sent, 'DELETE', path).length]).toEqual([1, 0]);
  });
});
