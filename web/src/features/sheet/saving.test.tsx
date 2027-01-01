// saving.test.tsx
// The sheet saved as it is typed in its panel: once after the last keystroke, a bound of the duration out of order holding nothing back, the durations accepted last sent until it is in order, cleaned, one send at a time, what the form sends, a failure and a conflict kept, the closing, the tab left, the command « Quit »; the gauges of the map and of the panel (annex B 4).

import { act, fireEvent, screen } from '@testing-library/react';
import { i18next } from '../../shared/i18n/i18n.ts';
import { sendPendingWrites } from '../../shared/state/pendingWrites.ts';
import { callsTo } from '../../test/fakeApi.ts';
import { renderSheet } from '../../test/sheetPanel.tsx';
import { contentOf, sheetViewOf } from '../../test/sheets.ts';

const saved = (version: number, overrides = {}) => ({ json: sheetViewOf({ status: 'draft', completeness: 20, version, ...overrides }) });
const type = (testId: string, value: string) => {
  fireEvent.change(screen.getByTestId(testId), { target: { value } });
};
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(async () => {
  await i18next.changeLanguage('fr');
  vi.useFakeTimers({ shouldAdvanceTime: true });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('the saving as typed (B-4-39 to B-4-42, B-4-47, B-4-50)', () => {
  it('leaves once, 1200 ms after the last keystroke, cleaned, with the version 0 of a sheet never saved; the reply gives the map its gauge', async () => {
    const { sent, record } = await renderSheet(sheetViewOf(), { 'PUT /api/steps/s2/sheet': saved(1, { content: contentOf({ purpose: 'Facturer' }) }) });
    type('sheet-purpose', ' Facturer ');
    await wait(600);
    type('sheet-actor', 'Assistante');
    await wait(1100);
    expect([callsTo(sent, 'PUT', '/api/steps/s2/sheet'), screen.getByTestId('sheet-saving').textContent]).toEqual([[], 'Modifications en attente…']);
    await wait(100);
    const calls = callsTo(sent, 'PUT', '/api/steps/s2/sheet');
    expect(calls.map((call) => [call.body, call.headers.get('If-Match')])).toEqual([[
      { fields: { actor: { value: 'Assistante', number: null }, purpose: { value: 'Facturer', number: null } }, procedure: [], free_text: null, rules: [] }, '"0"',
    ]]);
    await vi.waitFor(() => {
      expect(screen.getByTestId('sheet-saving')).toHaveTextContent('Enregistré');
    });
    expect([screen.getByTestId('sheet-purpose'), screen.getByTestId('sheet-actor')].map((field) => (field as HTMLInputElement).value)).toEqual([' Facturer ', 'Assistante']);
    expect(record.summaries.at(-1)).toEqual({ status: 'draft', completeness: 20, can_fill: true, frequency: null, duration_minutes: null, lead_time: null });
  });

  it('a keystroke during a send waits for it, then leaves with the version given back, the typing never replaced', async () => {
    const { sent } = await renderSheet(sheetViewOf({ version: 3 }), { 'PUT /api/steps/s2/sheet': [saved(4, { content: contentOf({ purpose: 'F' }) }), saved(5)] });
    type('sheet-purpose', 'F');
    await wait(1200);
    type('sheet-purpose', 'Fa');
    await wait(1200);
    expect(callsTo(sent, 'PUT', '/api/steps/s2/sheet').map((call) => [(call.body as { fields: { purpose: { value: string } } }).fields.purpose.value, call.headers.get('If-Match')]))
      .toEqual([['F', '"3"'], ['Fa', '"4"']]);
    expect(screen.getByTestId('sheet-purpose')).toHaveValue('Fa');
  });

  it('a bound of the duration out of order holds nothing: the durations leave as the host accepted them last, said not saved, until the keystroke that puts them in order (ADR 095, M5 point 1; cross review 2, S6)', async () => {
    const accepted = saved(1, { content: contentOf({ duration_minutes: 20 }) });
    const { sent, record } = await renderSheet(sheetViewOf({ content: contentOf({ duration_minutes: 20 }) }), { 'PUT /api/steps/s2/sheet': [accepted, saved(2)] });
    type('sheet-duration-max', '2');
    await wait(1200);
    expect(screen.getByTestId('sheet-duration-max')).toHaveAccessibleDescription(expect.stringContaining('Durée et bornes non enregistrées tant qu’elles ne sont pas dans l’ordre.'));
    type('sheet-duration-max', '25');
    await wait(1200);
    expect(callsTo(sent, 'PUT', '/api/steps/s2/sheet').map((call) => (call.body as { fields: object }).fields)).toEqual([
      { duration_minutes: { value: null, number: 20 } },
      { duration_minutes: { value: null, number: 20 }, duration_max_minutes: { value: null, number: 25 } },
    ]);
    expect(screen.getByTestId('sheet-duration-max')).not.toHaveAccessibleDescription(expect.stringContaining('non enregistrées'));
    expect(record.notes).toEqual([]);
  });

  it('a bound out of order loses nothing typed with it when the panel closes: the rest leaves, the faulty durations stay out (audit 3.1 V3, U2; cross review 2, S6)', async () => {
    const { sent, record, unmount } = await renderSheet(sheetViewOf({ content: contentOf({ duration_minutes: 20 }) }), { 'PUT /api/steps/s2/sheet': saved(1) });
    type('sheet-duration-max', '2');
    type('sheet-purpose', 'Facturer le client');
    await wait(600);
    unmount();
    await wait(10_000);
    expect(callsTo(sent, 'PUT', '/api/steps/s2/sheet').map((call) => (call.body as { fields: object }).fields)).toEqual([
      { duration_minutes: { value: null, number: 20 }, purpose: { value: 'Facturer le client', number: null } },
    ]);
    expect(record.notes).toEqual([]);
  });

  /** A percentage with a plain space for its no-break one, narrow or not by the data of the browser (3.7, E.6). */
  const plain = (text: string | null | undefined) => text?.replace(/[\u00a0\u202f]/g, ' ');

  it('the gauge of the panel takes the completeness of the reply, under the help that no rubric is required (B-4-10, B-4-11)', async () => {
    await renderSheet(sheetViewOf(), { 'PUT /api/steps/s2/sheet': saved(1) });
    const gauge = () => screen.getByRole('progressbar', { name: 'Complétude de la fiche' });
    expect([gauge().getAttribute('aria-valuenow'), plain(gauge().parentElement?.querySelector('b')?.textContent)]).toEqual(['0', '0 %']);
    type('sheet-purpose', 'Facturer');
    await wait(1200);
    await vi.waitFor(() => {
      expect(gauge()).toHaveAttribute('aria-valuenow', '20');
    });
    const head = gauge().parentElement;
    expect([plain(head?.querySelector('b')?.textContent), head?.getAttribute('title')])
      .toEqual(['20 %', 'Part des rubriques renseignées, calculée par le serveur. Aucune n’est obligatoire.']);
  });
});

describe('a bound out of order and the durations typed (second reading, B)', () => {
  it('a valid duration typed just before a bound out of order is never replaced by an old one: the faulty bound alone stays out (second reading, B)', async () => {
    const { sent, unmount } = await renderSheet(sheetViewOf({ content: contentOf({ duration_minutes: 20 }) }), { 'PUT /api/steps/s2/sheet': saved(1) });
    type('sheet-duration', '30');
    await wait(500);
    type('sheet-duration-min', '45');
    unmount();
    await wait(3000);
    expect(callsTo(sent, 'PUT', '/api/steps/s2/sheet').map((call) => (call.body as { fields: object }).fields)).toEqual([{ duration_minutes: { value: null, number: 30 } }]);
  });
});

describe('what the panel sends of its form (B-4-20, B-4-24 to B-4-37, B-4-47)', () => {
  const sentBodies = (sent: Awaited<ReturnType<typeof renderSheet>>['sent']) => callsTo(sent, 'PUT', '/api/steps/s2/sheet').map((call) => call.body);

  it('the procedure as typed: a second line made by Enter, a nature on it, a tool on the first, the second moved up', async () => {
    const { sent } = await renderSheet(sheetViewOf(), { 'PUT /api/steps/s2/sheet': saved(1) });
    type('procedure-text-1', 'A');
    fireEvent.keyDown(screen.getByTestId('procedure-text-1'), { key: 'Enter' });
    expect(screen.getByTestId('procedure-text-2')).toHaveFocus();
    type('procedure-text-2', 'B');
    type('procedure-nature-2', 'check');
    type('procedure-tool-1', 'Calc');
    fireEvent.click(screen.getByRole('button', { name: 'Monter l’opération 2' }));
    await wait(1200);
    expect(sentBodies(sent)).toEqual([
      { fields: {}, procedure: [{ id: null, text: 'B', tool: null, nature: 'check' }, { id: null, text: 'A', tool: 'Calc', nature: null }], free_text: null, rules: [] },
    ]);
  });

  it('the tools completed by a pill, whatever their case, the frequency taken from another step and the duration leave together', async () => {
    const view = sheetViewOf({ content: contentOf({ tools: 'Tableur' }), suggestions: { frequency: { frequency: 'monthly', step_code: 'VIS-E001' }, tools: ['tableur', 'Calc'] } });
    const { sent } = await renderSheet(view, { 'PUT /api/steps/s2/sheet': saved(1) });
    fireEvent.click(screen.getByTestId('sheet-tool-offers'));
    expect(screen.queryByRole('button', { name: 'Ajouter tableur' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter Calc' }));
    fireEvent.click(screen.getByRole('button', { name: 'Reprendre « Mensuelle » (étape VIS-E001)' }));
    type('sheet-duration', '45');
    await wait(1200);
    expect(sentBodies(sent)).toEqual([{
      fields: { tools: { value: 'Tableur, Calc', number: null }, frequency: { value: 'monthly', number: null }, duration_minutes: { value: null, number: 45 } },
      procedure: [], free_text: null, rules: [],
    }]);
  });

  it('the free text and the answers of the form leave in the same send', async () => {
    const { sent } = await renderSheet(sheetViewOf({ content: contentOf({ purpose: 'Facturer' }) }), { 'PUT /api/steps/s2/sheet': saved(1) });
    fireEvent.click(screen.getByRole('radio', { name: 'Écrire librement' }));
    type('sheet-free-text', 'Le fichier arrive le 2 du mois.');
    await wait(1200);
    expect(sentBodies(sent)).toEqual([{ fields: { purpose: { value: 'Facturer', number: null } }, procedure: [], free_text: 'Le fichier arrive le 2 du mois.', rules: [] }]);
  });
});

describe('a send that fails (B-4-42 to B-4-44)', () => {
  it('« Non enregistré » in red, the refusal said, the typing kept and sent again at the next keystroke', async () => {
    const { sent, record } = await renderSheet(sheetViewOf(), {
      'PUT /api/steps/s2/sheet': [{ refused: 503, code: 'HTTP_503', message: 'Serveur indisponible.' }, saved(1)],
    });
    type('sheet-purpose', 'Facturer');
    await wait(1200);
    await vi.waitFor(() => {
      expect(screen.getByTestId('sheet-saving')).toHaveClass('sheet-saving--failed');
    });
    expect([screen.getByTestId('sheet-saving').textContent, record.notes]).toEqual(['Non enregistré', [['Serveur indisponible.', 'error']]]);
    expect(screen.getByTestId('sheet-purpose')).toHaveValue('Facturer');
    type('sheet-actor', 'A');
    await wait(1200);
    const bodies = callsTo(sent, 'PUT', '/api/steps/s2/sheet').map((call) => Object.keys((call.body as { fields: object }).fields));
    expect(bodies).toEqual([['purpose'], ['actor', 'purpose']]);
  });

  it('a conflict reads the sheet again for its version, the typing left as it is; the next send carries the version read', async () => {
    const { sent, record } = await renderSheet(sheetViewOf({ version: 3 }), {
      'GET /api/steps/s2/sheet': [{ json: sheetViewOf({ version: 3 }) }, { json: sheetViewOf({ version: 5, content: contentOf({ purpose: 'Autre texte' }) }) }],
      'PUT /api/steps/s2/sheet': [{ refused: 409, code: 'CONFLIT_VERSION', message: 'Modifiée par quelqu’un d’autre.' }, saved(6)],
    });
    type('sheet-purpose', 'Mon texte');
    await wait(1200);
    await vi.waitFor(() => {
      expect(callsTo(sent, 'GET', '/api/steps/s2/sheet')).toHaveLength(2);
    });
    expect(record.notes).toEqual([['Modifiée par quelqu’un d’autre.', 'error']]);
    expect(screen.getByTestId('sheet-purpose')).toHaveValue('Mon texte');
    type('sheet-purpose', 'Mon texte.');
    await wait(1200);
    expect(callsTo(sent, 'PUT', '/api/steps/s2/sheet').map((call) => call.headers.get('If-Match'))).toEqual(['"3"', '"5"']);
  });
});

describe('leaving the sheet (B-4-45, B-4-46)', () => {
  it('closing the panel sends at once what is left', async () => {
    const { sent, unmount } = await renderSheet(sheetViewOf(), { 'PUT /api/steps/s2/sheet': saved(1) });
    type('sheet-purpose', 'Facturer');
    unmount();
    await vi.waitFor(() => {
      expect(callsTo(sent, 'PUT', '/api/steps/s2/sheet')).toHaveLength(1);
    });
  });

  it('the browser asks before the tab closes while something typed is not on the host, and sends it', async () => {
    const { sent } = await renderSheet(sheetViewOf(), { 'PUT /api/steps/s2/sheet': saved(1) });
    const leave = () => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(leave()).toBe(false);
    type('sheet-purpose', 'Facturer');
    expect(leave()).toBe(true);
    await vi.waitFor(() => {
      expect(screen.getByTestId('sheet-saving')).toHaveTextContent('Enregistré');
    });
    expect([callsTo(sent, 'PUT', '/api/steps/s2/sheet').length, leave()]).toEqual([1, false]);
  });

  it('what is typed waits in the queue the command « Quit » sends first, at once, then nothing is left (spec 5.2)', async () => {
    const { sent, unmount } = await renderSheet(sheetViewOf(), { 'PUT /api/steps/s2/sheet': saved(1) });
    type('sheet-purpose', 'Facturer');
    expect(await act(() => sendPendingWrites())).toBe(true);
    expect(callsTo(sent, 'PUT', '/api/steps/s2/sheet')).toHaveLength(1);
    expect(await sendPendingWrites()).toBe(true);
    unmount();
  });
});

const typeRules = (text: string) => {
  fireEvent.change(screen.getByRole('combobox', { name: 'Règles appliquées' }), { target: { value: text } });
};
const sheetBodies = (sent: Awaited<ReturnType<typeof renderSheet>>['sent']) => callsTo(sent, 'PUT', '/api/steps/s2/sheet').map((call) => call.body);

describe('the rules of the sheet (lot 4, B2)', () => {

  it('a sheet that cites only a rule is sent, the whole list in the order typed', async () => {
    const { sent } = await renderSheet(sheetViewOf(), { 'PUT /api/steps/s2/sheet': saved(1, { content: contentOf({ rule_ids: ['PRET-001', 'ASSUR-7'] }) }) });
    typeRules('PRET-001,ASSUR-7,');
    await wait(1200);
    expect(sheetBodies(sent)).toEqual([{ fields: {}, procedure: [], free_text: null, rules: ['PRET-001', 'ASSUR-7'] }]);
  });

  it('a refusal on rules is shown under the field, until the rules change', async () => {
    const refusal = { refused: 400, code: 'VALEUR_INVALIDE', message: 'La valeur du champ rules n’est pas valide.', details: { field: 'rules', max: 50 } };
    await renderSheet(sheetViewOf(), { 'PUT /api/steps/s2/sheet': [refusal, saved(1)] });
    typeRules('PRET-001,');
    await wait(1200);
    await vi.waitFor(() => {
      expect(screen.getByTestId('sheet-rules-faults')).toHaveTextContent('La valeur du champ rules n’est pas valide.');
    });
    typeRules('ASSUR-7,');
    expect(screen.queryByTestId('sheet-rules-faults')).toBeNull();
  });

  it('a refusal on another field is not said under the rules', async () => {
    const refusal = { refused: 400, code: 'VALEUR_INVALIDE', message: 'La valeur du champ purpose n’est pas valide.', details: { field: 'purpose' } };
    await renderSheet(sheetViewOf(), { 'PUT /api/steps/s2/sheet': refusal });
    typeRules('PRET-001,');
    await wait(1200);
    await vi.waitFor(() => {
      expect(screen.getByTestId('sheet-saving')).toHaveClass('sheet-saving--failed');
    });
    expect(screen.queryByTestId('sheet-rules-faults')).toBeNull();
  });

  it('citing a rule leaves the gauge as it was', async () => {
    const view = sheetViewOf({ status: 'draft', completeness: 40, content: contentOf({ purpose: 'Prêter' }) });
    await renderSheet(view, { 'PUT /api/steps/s2/sheet': saved(1, { completeness: 40, content: contentOf({ purpose: 'Prêter', rule_ids: ['PRET-001'] }) }) });
    const gauge = () => screen.getByRole('progressbar', { name: 'Complétude de la fiche' });
    expect(gauge()).toHaveAttribute('aria-valuenow', '40');
    typeRules('PRET-001,');
    expect(gauge()).toHaveAttribute('aria-valuenow', '40');
    await wait(1200);
    await vi.waitFor(() => {
      expect(screen.getByTestId('sheet-saving')).not.toHaveTextContent('Modifications en attente…');
    });
    expect(gauge()).toHaveAttribute('aria-valuenow', '40');
  });
});

describe('a fault of the rules never loses a typing (cross review 2, R2-1, R2-9)', () => {
  it('a fault of the numbers holds nothing: the sheet leaves with its valid numbers, a number cited twice once, then with the list put right (cross review 2, R2-1, R2-9)', async () => {
    const { sent } = await renderSheet(sheetViewOf(), { 'PUT /api/steps/s2/sheet': saved(1) });
    typeRules('PRET-001,PRET-001,');
    await wait(1200);
    expect(sheetBodies(sent)).toEqual([{ fields: {}, procedure: [], free_text: null, rules: ['PRET-001'] }]);
    fireEvent.click(screen.getByTestId('sheet-rule-remove-1'));
    await wait(1200);
    expect(sheetBodies(sent)).toEqual([{ fields: {}, procedure: [], free_text: null, rules: ['PRET-001'] }, { fields: {}, procedure: [], free_text: null, rules: ['PRET-001'] }]);
  });

  it('with a fault, the list shown leaves without its faulty numbers alone: a valid change made with it is saved, the numbers left out said (cross review 2, R2-9)', async () => {
    const start = contentOf({ rule_ids: ['PRET-001'] });
    const { sent, unmount } = await renderSheet(sheetViewOf({ content: start }), { 'PUT /api/steps/s2/sheet': saved(1, { content: contentOf({ rule_ids: [] }) }) });
    fireEvent.click(screen.getByTestId('sheet-rule-remove-0'));
    typeRules('ASSUR 7,');
    await wait(1200);
    expect(screen.getByTestId('sheet-rules-faults')).toHaveTextContent('Pas enregistré : ASSUR 7.');
    unmount();
    await wait(2000);
    expect(sheetBodies(sent).map((body) => (body as { rules: string[] }).rules)).toEqual([[]]);
  });

  it('a fault left in the numbers never loses what is typed elsewhere in the sheet, before or at its closing (cross review 2, R2-1)', async () => {
    const accepted = contentOf({ purpose: 'Facturer le client', actor: 'Assistante', rule_ids: ['PRET-001'] });
    const { sent, unmount, record } = await renderSheet(sheetViewOf({ content: contentOf({ rule_ids: ['PRET-001'] }) }), { 'PUT /api/steps/s2/sheet': saved(1, { content: accepted }) });
    // A word ended by a comma in the rules: the word is cited, its fault said (left without an end, it is dropped, R2-11).
    typeRules('prêt,');
    type('sheet-purpose', 'Facturer le client');
    type('sheet-actor', 'Assistante');
    await wait(1200);
    const filled = { fields: { purpose: { value: 'Facturer le client', number: null }, actor: { value: 'Assistante', number: null } }, procedure: [], free_text: null, rules: ['PRET-001'] };
    expect(sheetBodies(sent)).toEqual([filled]);
    expect(screen.getByTestId('sheet-rules-faults')).toHaveTextContent('Caractère non permis : ê');
    expect(screen.getByTestId('sheet-saving').textContent).not.toBe('Modifications en attente…');
    unmount();
    await wait(2000);
    expect([sheetBodies(sent).filter((body) => JSON.stringify(body).includes('prêt')), record.notes]).toEqual([[], []]);
  });
});
