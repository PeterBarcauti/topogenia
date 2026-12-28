// useSending.test.tsx
// One sending at a time: two clicks that come before the page is drawn again, the button not yet held, run one call to the host and no more; the sending over, the next one runs; a call that fails frees the dialog too (capture directe, lot 13).

import { act, render, screen, waitFor } from '@testing-library/react';
import { i18next } from '../../../shared/i18n/i18n.ts';
import french from '../../../shared/i18n/fragments/36-lot13-t30.fr.json';
import { KeyboardProvider } from '../../../shared/keyboard/KeyboardContext.tsx';
import { PROCESS } from '../../../test/captureAnswers.ts';
import { callsTo, fakeApi, heldReply } from '../../../test/fakeApi.ts';
import { CaptureDialog } from './CaptureDialog.tsx';
import { useSending } from './useSending.ts';

/** A button that sends what the test gives it, and says what came back. */
function Sender({ call }: { call: () => Promise<string> }) {
  const { sending, send } = useSending();
  return <button type="button" data-sending={String(sending)} onClick={() => { void send(call, (result) => { document.title = result; }, () => { document.title = 'failed'; }); }}>send</button>;
}

/** Two clicks in the same turn of the page: nothing is drawn between them, as when they come faster than the page draws. */
const twice = (button: HTMLElement) => {
  act(() => {
    button.click();
    button.click();
  });
};

describe('one sending at a time', () => {
  it('two clicks before the page is drawn again run one call, and the next sending runs once the first is over', async () => {
    const waiting: ((value: string) => void)[] = [];
    const call = vi.fn(() => new Promise<string>((resolve) => { waiting.push(resolve); }));
    render(<Sender call={call} />);
    const button = screen.getByRole('button');
    twice(button);
    expect(call).toHaveBeenCalledTimes(1);
    await act(async () => {
      waiting[0]?.('first');
      await Promise.resolve();
    });
    await waitFor(() => { expect([document.title, button.dataset.sending]).toEqual(['first', 'false']); });
    twice(button);
    expect(call).toHaveBeenCalledTimes(2);
  });

  it('a call that fails frees the sending for the next one', async () => {
    const call = vi.fn<() => Promise<string>>().mockRejectedValueOnce(new Error('refused')).mockResolvedValueOnce('second');
    render(<Sender call={call} />);
    const button = screen.getByRole('button');
    twice(button);
    await waitFor(() => { expect(document.title).toBe('failed'); });
    twice(button);
    await waitFor(() => { expect(document.title).toBe('second'); });
    expect(call).toHaveBeenCalledTimes(2);
  });

  it('« Créer le projet » clicked twice before the page is drawn again sends the file to the host once', async () => {
    i18next.addResourceBundle('fr', 'translation', french, true, true);
    await i18next.changeLanguage('fr');
    const held = heldReply();
    const sent = fakeApi({ 'POST /api/projects/code-proposal': { json: { code: 'PRET' } }, 'POST /api/projects/import-pmap': held.reply });
    render(<KeyboardProvider><CaptureDialog onClose={vi.fn()} /></KeyboardProvider>);
    act(() => {
      const area = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Réponse de l’IA :' });
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(area, JSON.stringify(PROCESS));
      area.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const create = screen.getByRole('button', { name: 'Créer le projet' });
    await waitFor(() => { expect(create).toBeEnabled(); });
    twice(create);
    expect(callsTo(sent, 'POST', '/api/projects/import-pmap')).toHaveLength(1);
    vi.unstubAllGlobals();
  });
});
