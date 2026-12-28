// reconnect.test.tsx
// An end of a flow moved from the keyboard (ADR 119): Shift+F10 on a flow focused opens its menu with its two lines; the dialog lists only the steps allowed, by code and label; Rebrancher sends the end and the step chosen, Escape and Annuler close without sending, the focus given back.

import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { i18next, loadLanguage } from '../../../shared/i18n/i18n.ts';
import { settleTexts, showEditor } from '../../../test/editor.tsx';
import { callsTo, fakeApi } from '../../../test/fakeApi.ts';
import { replyOf, sampleMap } from '../../../test/maps.ts';

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const edgeOf = (canvas: HTMLElement, id: string) => canvas.querySelector(`.react-flow__edge[data-id="${id}"]`) as HTMLElement;

/** The map shown, the dialog of the end given of the flow given opened as its menu opens it. */
async function dialogOf(flowId: string, end: 'source' | 'target') {
  const shown = await showEditor(sampleMap());
  act(() => {
    shown.editor.floating.getState().open({ kind: 'reconnect', flowId, end });
  });
  return { ...shown, dialog: await screen.findByRole('dialog') };
}

describe('the menu of a flow from the keyboard (ADR 119, REGLES section 5)', () => {
  it('Shift+F10 on a focused flow opens its menu with the two lines', async () => {
    fakeApi({});
    const { canvas } = await showEditor(sampleMap());
    const edge = edgeOf(canvas, 'f1');
    act(() => {
      edge.focus();
    });
    expect(document.activeElement).toBe(edge);
    // Named for a screen reader by its label and its steps, as a step is by its text.
    expect([edge.getAttribute('aria-label'), edgeOf(canvas, 'f3').getAttribute('aria-label')]).toEqual(['Flèche de VIS-E001 vers VIS-E002', 'Flèche « oui » de VIS-E003 vers VIS-E004']);
    // Shift+F10 and the Menu key make the browser send a contextmenu event to the element focused.
    fireEvent.contextMenu(edge, { clientX: 300, clientY: 120 });
    const menu = screen.getByRole('menu', { name: 'Menu de la flèche' });
    expect(['Changer l’étape de départ…', 'Changer l’étape d’arrivée…'].map((name) => within(menu).getByRole('menuitem', { name }).getAttribute('aria-disabled')))
      .not.toContain('true');
    // Escape on the menu gives the focus back to the flow, as to a step.
    await userEvent.keyboard('{Escape}');
    expect(document.activeElement).toBe(edge);
    fireEvent.contextMenu(edge, { clientX: 300, clientY: 120 });
    await userEvent.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: 'Changer l’étape d’arrivée…' }));
    expect(screen.getByRole('dialog', { name: 'Étape d’arrivée' })).not.toBeNull();
  });

  it('has no line for a reader', async () => {
    fakeApi({});
    const { canvas, editor } = await showEditor(sampleMap({ rights: { structure: false, role: 'reader' } }));
    act(() => {
      editor.store.setState({ translating: true });
    });
    fireEvent.contextMenu(edgeOf(canvas, 'f1'), { clientX: 300, clientY: 120 });
    expect(screen.queryByRole('menuitem', { name: 'Changer l’étape de départ…' })).toBeNull();
    expect(screen.queryByRole('menuitem', { name: 'Changer l’étape d’arrivée…' })).toBeNull();
  });
});

describe('the dialog that moves an end of a flow (ADR 119)', () => {
  it('the dialog lists only the steps allowed, by code and label', async () => {
    fakeApi({});
    const { dialog } = await dialogOf('f3', 'target');
    expect(within(dialog).getByRole('heading').textContent).toBe('Étape d’arrivée');
    const field = within(dialog).getByRole('combobox', { name: 'Rebrancher sur' });
    // f3 goes from s3 to s4: s2 is joined already by f4, s3 is its other end, s4 its arrival.
    expect(within(field).getAllByRole('option').map((option) => option.textContent)).toEqual(['Choisir une étape', 'VIS-E001 · Demande reçue']);
    expect(within(dialog).getByRole('button', { name: 'Rebrancher' }).hasAttribute('disabled')).toBe(true);
  });

  it('lists the steps allowed for a departure in the order of the map', async () => {
    fakeApi({});
    const { dialog } = await dialogOf('f1', 'source');
    expect(within(dialog).getByRole('heading').textContent).toBe('Étape de départ');
    // f1 goes from s1 to s2: s2 is its other end, f4 already goes from s3 to s2; only s4 is left.
    expect(within(within(dialog).getByRole('combobox')).getAllByRole('option').map((option) => option.getAttribute('value'))).toEqual(['', 's4']);
  });

  it('Rebrancher sends the end and the step chosen, then closes', async () => {
    const sent = fakeApi({ 'POST /api/flows/f1/reconnect': { json: replyOf(sampleMap()) } });
    const { dialog, editor, notes } = await dialogOf('f1', 'target');
    await userEvent.selectOptions(within(dialog).getByRole('combobox'), 's4');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Rebrancher' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    await vi.waitFor(() => {
      expect(callsTo(sent, 'POST', '/api/flows/f1/reconnect').map((call) => [call.body, call.headers.get('If-Match')])).toEqual([[{ end: 'target', step_id: 's4' }, '"1"']]);
    });
    await vi.waitFor(() => {
      expect(notes.at(-1)).toEqual(['Flèche rebranchée. Son tracé est redevenu automatique.', 'success']);
    });
    expect(editor.floating.getState().floating).toBeNull();
  });

  it('Escape and Annuler close without sending, the focus given back', async () => {
    const sent = fakeApi({});
    const { canvas, editor } = await showEditor(sampleMap());
    const edge = edgeOf(canvas, 'f1');
    act(() => {
      edge.focus();
    });
    fireEvent.contextMenu(edge, { clientX: 300, clientY: 120 });
    await userEvent.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: 'Changer l’étape de départ…' }));
    const dialog = screen.getByRole('dialog', { name: 'Étape de départ' });
    expect(dialog.contains(document.activeElement)).toBe(true);
    await userEvent.selectOptions(within(dialog).getByRole('combobox'), 's4');
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(edge);
    act(() => {
      editor.floating.getState().open({ kind: 'reconnect', flowId: 'f1', end: 'target' });
    });
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Annuler' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(sent).toEqual([]);
  });
});

describe('the steps offered to move an end of a flow, by the language of the screen (task 2.22, reprise c)', () => {
  it('join the code and the label by the Japanese middle dot without a space in Japanese', async () => {
    fakeApi({});
    await loadLanguage('ja');
    await i18next.changeLanguage('ja');
    const { dialog } = await dialogOf('f3', 'target');
    expect(within(dialog).getAllByRole('option').slice(1).map((option) => option.textContent)).toEqual(['VIS-E001・Demande reçue']);
  });
});

describe('the steps offered to move an end of a flow keep the language of the interface, the map shown in Japanese (task 2.22, reprise c r1)', () => {
  it('a Japanese label after its code, joined by the middle dot between spaces of the French interface: a dialog follows the interface', async () => {
    fakeApi({});
    await loadLanguage('ja');
    const base = sampleMap();
    const shown = await showEditor(sampleMap({ steps: base.steps.map((step) => (step.id === 's1' ? { ...step, label: '依頼受付', source_language: 'ja' } : step)) }));
    act(() => {
      shown.editor.store.getState().show({ language: 'ja', origin: 'fr', locked: false });
      shown.editor.floating.getState().open({ kind: 'reconnect', flowId: 'f3', end: 'target' });
    });
    const dialog = await screen.findByRole('dialog');
    await settleTexts();
    expect(within(dialog).getAllByRole('option').slice(1).map((option) => option.textContent)).toEqual(['VIS-E001 · 依頼受付']);
  });
});
