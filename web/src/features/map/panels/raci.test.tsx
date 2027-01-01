// raci.test.tsx
// The RACI panel of a step and the matrix of the map: the lane R first, a button a letter, the call, the closing; the Matrix button with the layer, the table, the legend, the copy (annex B 2.11, B-2.1-32).

import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Schema } from '../../../api/client.ts';
import { i18next, loadLanguage } from '../../../shared/i18n/i18n.ts';
import { settleTexts, showEditor } from '../../../test/editor.tsx';
import { callsTo, fakeApi } from '../../../test/fakeApi.ts';
import { laneOf, replyOf, sampleMap } from '../../../test/maps.ts';

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Three lanes; the decision s3 of l1 is approved by l2. */
const map = (overrides: Partial<Schema<'MapView'>> = {}) => {
  const sample = sampleMap();
  return sampleMap({ lanes: [...sample.lanes, laneOf('l3', 2, { name: 'Direction' })], raci: [{ step_id: 's3', lane_id: 'l2', role: 'A' }], ...overrides });
};

/** The map shown with the RACI layer on, the panel of a step opened by a click on it. */
async function openPanel(stepId: string, overrides: Partial<Schema<'MapView'>> = {}) {
  const shown = await showEditor(map(overrides));
  act(() => {
    shown.editor.preferences.getState().set('showRaci', true);
  });
  fireEvent.click(shown.canvas.querySelector(`.react-flow__node[data-id="${stepId}"]`) as HTMLElement, { clientX: 200, clientY: 300 });
  return { ...shown, panel: screen.getByTestId('raci-panel') };
}

describe('the RACI panel (B-2.11-10, B-2.11-11, B-2.3-12)', () => {
  it('next to the click, titled by the step; its lane R first on its token, then the other lanes with a button a letter of the map', async () => {
    const { panel } = await openPanel('s3');
    expect([panel.style.left, panel.style.top, panel.getAttribute('aria-label')]).toEqual(['212px', '280px', 'Rôles RACI de Conforme ?']);
    const rows = within(panel).getAllByRole('row').map((row) => [within(row).getByRole('rowheader').textContent, within(row).queryAllByRole('button').map((button) => `${button.textContent}${button.getAttribute('aria-pressed') === 'true' ? ' *' : ''}`)]);
    expect(rows).toEqual([['Commercial', []], ['Comptabilité', ['A *', 'C', 'I']], ['Direction', ['A', 'C', 'I']]]);
    expect(within(panel).getByTitle('Réalise')).toHaveClass('raci-letter--R');
    expect(within(panel).getByRole('button', { name: 'Consulté : Direction' })).toHaveAttribute('title', 'Consulté');
  });

  it('offers the S when the map is set to ASCI (B-2.11-02)', async () => {
    const { panel } = await openPanel('s2', { raci_letters: 'ASCI' });
    const [, secondRow] = within(panel).getAllByRole('row');
    expect(within(secondRow as HTMLElement).getAllByRole('button').map((button) => button.textContent)).toEqual(['A', 'S', 'C', 'I']);
  });

  it('a letter not given is set, the letter given is taken back, with the version of the step; nothing before the reply', async () => {
    const sent = fakeApi({ 'PUT /api/steps/s3/raci': { json: replyOf(map()) } });
    const { panel } = await openPanel('s3');
    await userEvent.click(within(panel).getByRole('button', { name: 'Approuve : Direction' }));
    await userEvent.click(within(screen.getByTestId('raci-panel')).getByRole('button', { name: 'Approuve : Comptabilité' }));
    expect(callsTo(sent, 'PUT', '/api/steps/s3/raci').map((call) => [call.body, call.headers.get('If-Match')])).toEqual([[{ lane_id: 'l3', role: 'A' }, '"1"'], [{ lane_id: 'l2', role: null }, '"1"']]);
  });

  it('an S a lane carries on a map set to ACI has its button on that lane alone, pressed, and a press takes it back (3.7, review m2)', async () => {
    const sent = fakeApi({ 'PUT /api/steps/s3/raci': { json: replyOf(map({ raci: [] })) } });
    const { panel } = await openPanel('s3', { raci: [{ step_id: 's3', lane_id: 'l2', role: 'S' }] });
    const lettersOf = (lane: string) => [...panel.querySelectorAll(`[data-testid^="raci-${lane}-"]`)].map((button) => `${button.textContent}${button.getAttribute('aria-pressed') === 'true' ? ' *' : ''}`);
    // The letter keeps its place in A, S, C, I; the lane without it is offered the letters of the map only, which the host takes.
    expect([lettersOf('l2'), lettersOf('l3')]).toEqual([['A', 'S *', 'C', 'I'], ['A', 'C', 'I']]);
    expect(within(panel).getByTestId('raci-l2-S')).toHaveAccessibleName('Soutient : Comptabilité');
    await userEvent.click(within(panel).getByTestId('raci-l2-S'));
    expect(callsTo(sent, 'PUT', '/api/steps/s3/raci').map((call) => call.body)).toEqual([{ lane_id: 'l2', role: null }]);
  });

  it('closes on Escape and on a press outside it, not on the release of a key', async () => {
    const { editor } = await openPanel('s3');
    fireEvent.keyUp(document.body, { key: 'Escape' });
    expect(editor.floating.getState().floating).not.toBeNull();
    await userEvent.keyboard('{Escape}');
    expect(editor.floating.getState().floating).toBeNull();
    act(() => {
      editor.floating.getState().open({ kind: 'raci', stepId: 's3', at: { x: 10, y: 10 } });
    });
    fireEvent.pointerDown(document.body);
    expect(editor.floating.getState().floating).toBeNull();
  });
});

describe('the Matrix button and the matrix (B-2.1-32, B-2.11-14, B-2.11-18, B-6-30)', () => {
  it('the button stands in the zone Affichage only with the layer on, and opens the matrix', async () => {
    const { editor } = await showEditor(map());
    expect(screen.queryByTestId('ribbon-matrix')).toBeNull();
    act(() => {
      editor.preferences.getState().set('showRaci', true);
    });
    await userEvent.click(screen.getByTestId('ribbon-matrix'));
    expect(screen.getByTestId('raci-matrix')).toHaveClass('dialog--wide');
  });

  it('the steps concerned in rows, the lanes in columns with their letters, the legend of the letters of the map', async () => {
    const { editor } = await showEditor(map());
    act(() => {
      editor.floating.getState().open({ kind: 'matrix' });
    });
    const dialog = screen.getByTestId('raci-matrix');
    expect(within(dialog).getByRole('heading', { level: 2 })).toHaveTextContent('Matrice RACI – Visites');
    expect(within(dialog).getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual(['Code', 'Étape', 'Commercial', 'Comptabilité', 'Direction']);
    expect(within(dialog).getAllByRole('row').slice(1).map((row) => within(row).getAllByRole('cell').map((cell) => cell.textContent))).toEqual([
      ['VIS-E002', 'Vérifier la demande', 'R', '', ''], ['VIS-E003', 'Conforme ?', 'R', 'A', ''],
    ]);
    expect(within(dialog).getByText('A', { selector: 'td' })).toHaveClass('raci-cell', 'raci-cell--A');
    expect(within(dialog).getByTestId('raci-matrix-legend')).toHaveTextContent('R : réalise · A : approuve · C : consulté · I : informé');
  });

  it('the legend says the S a step carries on a map set to ACI, at its place, as the matrix shows it (3.7, E.4)', async () => {
    const { editor } = await showEditor(map({ raci: [{ step_id: 's3', lane_id: 'l2', role: 'A' }, { step_id: 's2', lane_id: 'l3', role: 'S' }] }));
    act(() => {
      editor.floating.getState().open({ kind: 'matrix' });
    });
    const dialog = screen.getByTestId('raci-matrix');
    expect(within(dialog).getAllByRole('row').slice(1).map((row) => within(row).getAllByRole('cell').map((cell) => cell.textContent))).toEqual([
      ['VIS-E002', 'Vérifier la demande', 'R', '', 'S'], ['VIS-E003', 'Conforme ?', 'R', 'A', ''],
    ]);
    expect(within(dialog).getByTestId('raci-matrix-legend').textContent).toBe('R : réalise · A : approuve · S : soutient · C : consulté · I : informé');
  });

  it('the legend leaves out an S the matrix does not show: on the lane of its step, or on a step without RACI (3.7, E.4)', async () => {
    const { editor } = await showEditor(map({ raci: [{ step_id: 's3', lane_id: 'l2', role: 'A' }, { step_id: 's2', lane_id: 'l1', role: 'S' }, { step_id: 's1', lane_id: 'l3', role: 'S' }] }));
    act(() => {
      editor.floating.getState().open({ kind: 'matrix' });
    });
    expect(screen.getByTestId('raci-matrix-legend').textContent).toBe('R : réalise · A : approuve · C : consulté · I : informé');
  });

  it('copies the table for Excel or PowerPoint and says so (B-2.11-15)', async () => {
    const written: unknown[] = [];
    vi.stubGlobal('ClipboardItem', class { constructor(readonly parts: Record<string, Blob>) {} });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { write: (items: unknown[]) => Promise.resolve(void written.push(...items)), writeText: () => Promise.reject(new Error('unused')) } });
    const { editor, notes } = await showEditor(map());
    act(() => {
      editor.floating.getState().open({ kind: 'matrix' });
    });
    await userEvent.click(screen.getByTestId('raci-matrix-copy'));
    await vi.waitFor(() => {
      expect(notes).toEqual([['Matrice copiée : la coller dans Excel, Word ou PowerPoint.', 'success']]);
    });
    expect(written).toHaveLength(1);
  });

  it('without a step concerned, says so and offers no copy', async () => {
    const { editor } = await showEditor(map({ steps: sampleMap().steps.filter((step) => step.type === 'start' || step.type === 'end') }));
    act(() => {
      editor.floating.getState().open({ kind: 'matrix' });
    });
    expect([screen.getByText('Aucune étape à afficher.').tagName, screen.getByTestId('raci-matrix-copy')]).toEqual(['P', expect.objectContaining({ disabled: true })]);
  });
});

describe('the head of the RACI panel and the legend of the matrix, by the language of the screen (task 2.22, reprise c)', () => {
  afterEach(async () => {
    await i18next.changeLanguage('fr');
  });

  it('a middle dot between spaces in French, as the 3.5 wrote it', async () => {
    const { panel } = await openPanel('s3');
    expect(panel.querySelector('.raci-panel-title')?.textContent).toBe('VIS-E003 · Conforme ?');
  });

  it('the Japanese middle dot without a space in Japanese', async () => {
    await loadLanguage('ja');
    await i18next.changeLanguage('ja');
    const { panel, editor } = await openPanel('s3');
    expect(panel.querySelector('.raci-panel-title')?.textContent).toBe('VIS-E003・Conforme ?');
    act(() => {
      editor.floating.getState().open({ kind: 'matrix' });
    });
    expect(screen.getByTestId('raci-matrix-legend').textContent).toBe('R：実行者・A：承認者・C：相談先・I：報告先');
  });

  it.each([['ja', 'R：実行者・A：承認者・S：支援者・C：相談先・I：報告先'], ['en', 'R: responsible · A: accountable · S: supports · C: consulted · I: informed']])('the S of a map set to ACI in the legend, in %s (3.7, E.4)', async (language, legend) => {
    await loadLanguage(language);
    await i18next.changeLanguage(language);
    const { editor } = await showEditor(map({ raci: [{ step_id: 's3', lane_id: 'l2', role: 'S' }] }));
    act(() => {
      editor.floating.getState().open({ kind: 'matrix' });
    });
    expect(screen.getByTestId('raci-matrix-legend').textContent).toBe(legend);
  });
});

describe('the head of the RACI panel keeps the language of the interface, whatever the language the map is shown in (task 2.22, reprise c r1 bis)', () => {
  afterEach(async () => {
    await i18next.changeLanguage('fr');
  });

  /** The head of the panel of s3, its label as given, the interface and the map shown in the languages given. */
  async function headIn(screenLanguage: string, shown: string, label: { label: string; source_language: string }): Promise<string | undefined> {
    await loadLanguage('ja');
    await i18next.changeLanguage(screenLanguage);
    const sample = map();
    const { canvas, editor } = await showEditor({ ...sample, steps: sample.steps.map((step) => (step.id === 's3' ? { ...step, ...label, translations: {} } : step)) });
    act(() => {
      editor.store.getState().show({ language: shown, origin: label.source_language, locked: false });
      editor.preferences.getState().set('showRaci', true);
    });
    fireEvent.click(canvas.querySelector('.react-flow__node[data-id="s3"]') as HTMLElement, { clientX: 200, clientY: 300 });
    await settleTexts();
    return screen.getByTestId('raci-panel').querySelector('.raci-panel-title')?.textContent;
  }

  it('the interface in French, a Japanese label, the map shown in Japanese: the middle dot between spaces', async () => {
    expect(await headIn('fr', 'ja', { label: '適合', source_language: 'ja' })).toBe('VIS-E003 · 適合');
  });

  it('the interface in Japanese, a French label, the map shown in French: the Japanese middle dot', async () => {
    expect(await headIn('ja', 'fr', { label: 'Conforme ?', source_language: 'fr' })).toBe('VIS-E003・Conforme ?');
  });
});
