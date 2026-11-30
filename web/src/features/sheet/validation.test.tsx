// validation.test.tsx
// « Je valide ma fiche » after the last saving, a conflict included, what the foot says of the version the team sees, the clarification the facilitator asks (annex B 4).

import { act, fireEvent, screen } from '@testing-library/react';
import { i18next } from '../../shared/i18n/i18n.ts';
import { callsTo, heldReply } from '../../test/fakeApi.ts';
import { renderSheet } from '../../test/sheetPanel.tsx';
import { AUTHOR_ID, contentOf, documentOf, documentUseOf, inputOf, painPointOf, sheetViewOf } from '../../test/sheets.ts';
import { EMPTY_DRAFT } from './model/draft.ts';
import type { SheetValue } from './SheetContext.tsx';
import { validateSheet } from './state/sheetActions.ts';

const validated = { number: 1, validated_at: '2026-10-20T08:00:00Z', validated_by: AUTHOR_ID };
const facilitator = { fill: true, validate: true, request_clarification: true, assign: true };

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the validation (B-4-51 to B-4-53)', () => {
  it('saves what waits first, then validates with the version given back; the sheet validated is shown and said', async () => {
    const { sent, record } = await renderSheet(sheetViewOf({ status: 'draft', version: 2 }), {
      'PUT /api/steps/s2/sheet': { json: sheetViewOf({ status: 'draft', version: 3 }) },
      'POST /api/steps/s2/sheet/validate': { json: sheetViewOf({ status: 'validated', completeness: 80, validated, version: 3 }) },
    });
    fireEvent.change(screen.getByTestId('sheet-purpose'), { target: { value: 'Facturer' } });
    fireEvent.click(screen.getByRole('button', { name: 'Je valide ma fiche' }));
    await vi.waitFor(() => {
      expect(screen.getByTestId('sheet-state')).toHaveTextContent('validée');
    });
    expect(sent.filter((call) => call.method !== 'GET').map((call) => [call.method, call.path, call.headers.get('If-Match')])).toEqual([
      ['PUT', '/api/steps/s2/sheet', '"2"'], ['POST', '/api/steps/s2/sheet/validate', '"3"'],
    ]);
    expect([record.notes, record.summaries.at(-1)?.status]).toEqual([[['Fiche validée : elle est visible par l’équipe.', 'success']], 'validated']);
  });

  it('a saving that fails stops the validation: the host would fix another content than the one shown', async () => {
    const { sent } = await renderSheet(sheetViewOf({ status: 'draft' }), {
      'PUT /api/steps/s2/sheet': { refused: 503, code: 'HTTP_503', message: 'Indisponible.' },
    });
    fireEvent.change(screen.getByTestId('sheet-purpose'), { target: { value: 'Facturer' } });
    fireEvent.click(screen.getByRole('button', { name: 'Je valide ma fiche' }));
    await vi.waitFor(() => {
      expect(screen.getByTestId('sheet-saving')).toHaveTextContent('Non enregistré');
    });
    expect(callsTo(sent, 'POST', '/api/steps/s2/sheet/validate')).toEqual([]);
  });

  it('closed on an empty sheet until something is typed; once validated, the foot says by whom and when at once (B-4-52, B-4-54)', async () => {
    await renderSheet(sheetViewOf(), {
      'PUT /api/steps/s2/sheet': { json: sheetViewOf({ status: 'draft', completeness: 20, version: 1 }) },
      'POST /api/steps/s2/sheet/validate': { json: sheetViewOf({ status: 'validated', completeness: 20, validated, version: 2 }) },
    });
    expect(screen.getByRole('button', { name: 'Je valide ma fiche' })).toBeDisabled();
    fireEvent.change(screen.getByTestId('sheet-purpose'), { target: { value: 'Facturer' } });
    fireEvent.click(screen.getByRole('button', { name: 'Je valide ma fiche' }));
    await vi.waitFor(() => {
      expect(screen.getByTestId('sheet-state')).toHaveTextContent('validée');
    });
    expect(screen.getByTestId('sheet-foot-text')).toHaveTextContent('Fiche validée le 20/10/2026 par Camille Bernard.');
  });

  it('open on a draft and on a sheet to review, closed on a validated sheet until something is typed; absent without the right', async () => {
    const button = () => screen.queryByRole('button', { name: 'Je valide ma fiche' });
    const first = await renderSheet(sheetViewOf({ status: 'needs_review' }));
    expect(button()).toBeEnabled();
    first.unmount();
    const draft = await renderSheet(sheetViewOf({ status: 'draft', validated }));
    expect(button()).toBeEnabled();
    draft.unmount();
    const second = await renderSheet(sheetViewOf({ status: 'validated', validated }), { 'PUT /api/steps/s2/sheet': { pending: true } });
    expect(button()).toBeDisabled();
    fireEvent.change(screen.getByTestId('sheet-actor'), { target: { value: 'A' } });
    expect(button()).toBeEnabled();
    second.unmount();
    await renderSheet(sheetViewOf({ status: 'draft', permissions: { fill: true, validate: false, request_clarification: false, assign: false } }));
    expect(button()).toBeNull();
  });
});

describe('a validation never fixes another content than the one shown (second reading, A)', () => {
  const routes = {
    'PUT /api/steps/s2/sheet': { json: sheetViewOf({ status: 'draft', version: 3, content: contentOf({ duration_minutes: 20 }) }) },
    'POST /api/steps/s2/sheet/validate': { json: sheetViewOf({ status: 'validated', validated, version: 3 }) },
  };
  const button = () => screen.getByRole('button', { name: 'Je valide ma fiche' });

  it('a bound out of order: the button is not offered, its reason heard; put in order, it comes back', async () => {
    const { sent } = await renderSheet(sheetViewOf({ status: 'draft', version: 2, content: contentOf({ duration_minutes: 20 }) }), routes);
    fireEvent.change(screen.getByTestId('sheet-duration-max'), { target: { value: '2' } });
    expect(button()).toBeDisabled();
    expect(button()).toHaveAccessibleDescription(expect.stringContaining('Durée et bornes non enregistrées'));
    fireEvent.click(button());
    fireEvent.change(screen.getByTestId('sheet-duration-max'), { target: { value: '25' } });
    expect(button()).toBeEnabled();
    expect(callsTo(sent, 'POST', '/api/steps/s2/sheet/validate')).toEqual([]);
  });

  it('a rule of a faulty form held back: the button is not offered, the numbers not saved heard', async () => {
    await renderSheet(sheetViewOf({ status: 'draft', version: 2 }), routes);
    fireEvent.change(screen.getByRole('combobox', { name: 'Règles appliquées' }), { target: { value: 'RÈG 1,' } });
    expect(button()).toBeDisabled();
    expect(button()).toHaveAccessibleDescription(expect.stringContaining('Pas enregistré : RÈG 1.'));
  });

  it('the guard lives in validateSheet: called while a fault is held, it sends nothing', async () => {
    const flush = vi.fn(() => Promise.resolve());
    const sheet = { draft: { ...EMPTY_DRAFT, duration: '20', durationMax: '2' }, save: { flush, failed: () => false, version: () => 2 }, props: { step: { id: 's2' } }, apply: vi.fn() };
    expect(await validateSheet(sheet as unknown as SheetValue)).toBe(false);
    expect(flush).not.toHaveBeenCalled();
  });
});

describe('the uses typed leave before the validation (audit of the 3.5, FIAB-01)', () => {
  const USE = '/api/steps/s2/uses/d1';
  const VALIDATE = '/api/steps/s2/sheet/validate';
  const quote = (use: Parameters<typeof documentUseOf>[2] = {}) => inputOf(documentOf('d1', { name: 'Devis' }), { used: true, use: documentUseOf('d1', 's2', { version: 3, ...use }) });
  /** The sheet once the host holds the pain point typed on the quote. */
  const noted = { inputs: [quote({ version: 4, pain_point_id: 'p1' })], pain_points: [painPointOf('p1', { description: 'Sans numéro' })] };
  const pain = () => screen.getByLabelText<HTMLTextAreaElement>('Irritant sur « Devis »');
  const button = () => screen.getByRole('button', { name: 'Je valide ma fiche' });
  const writes = (sent: Awaited<ReturnType<typeof renderSheet>>['sent']) =>
    sent.filter((call) => call.method !== 'GET').map((call) => [call.method, call.path, call.headers.get('If-Match')]);
  const settled = () => act(() => new Promise<void>((resolve) => { setTimeout(resolve, 20); }));

  it('a use typed and not sent leaves first; the sheet is validated once the host answered it', async () => {
    const use = heldReply();
    const { sent, record } = await renderSheet(sheetViewOf({ status: 'draft', version: 2, inputs: [quote()] }), {
      [`PUT ${USE}`]: use.reply, [`POST ${VALIDATE}`]: { json: sheetViewOf({ status: 'validated', validated, version: 2, ...noted }) },
    });
    fireEvent.change(pain(), { target: { value: 'Sans numéro' } });
    fireEvent.click(button());
    await vi.waitFor(() => {
      expect(callsTo(sent, 'PUT', USE).map((call) => (call.body as { pain_point: string | null }).pain_point)).toEqual(['Sans numéro']);
    });
    // The host has not answered the use: the validation waits for it.
    await settled();
    expect(callsTo(sent, 'POST', VALIDATE)).toEqual([]);
    use.give({ json: sheetViewOf({ status: 'draft', version: 2, ...noted }) });
    await vi.waitFor(() => {
      expect(screen.getByTestId('sheet-state')).toHaveTextContent('validée');
    });
    expect(writes(sent)).toEqual([['PUT', USE, '"3"'], ['POST', VALIDATE, '"2"']]);
    expect(record.notes).toEqual([['Fiche validée : elle est visible par l’équipe.', 'success']]);
  });

  it('a use already on its way is waited for too, and not sent again', async () => {
    const use = heldReply();
    const { sent } = await renderSheet(sheetViewOf({ status: 'draft', version: 2, inputs: [quote()] }), {
      [`PUT ${USE}`]: use.reply, [`POST ${VALIDATE}`]: { json: sheetViewOf({ status: 'validated', validated, version: 2, ...noted }) },
    });
    fireEvent.change(pain(), { target: { value: 'Sans numéro' } });
    fireEvent.blur(pain());
    await vi.waitFor(() => {
      expect(callsTo(sent, 'PUT', USE)).toHaveLength(1);
    });
    fireEvent.click(button());
    await settled();
    expect(callsTo(sent, 'POST', VALIDATE)).toEqual([]);
    use.give({ json: sheetViewOf({ status: 'draft', version: 2, ...noted }) });
    await vi.waitFor(() => {
      expect(screen.getByTestId('sheet-state')).toHaveTextContent('validée');
    });
    expect(writes(sent)).toEqual([['PUT', USE, '"3"'], ['POST', VALIDATE, '"2"']]);
  });

  it('a use refused is said, its typing kept; the sheet is validated all the same: its content is not the use', async () => {
    const { sent, record } = await renderSheet(sheetViewOf({ status: 'draft', version: 2, inputs: [quote()] }), {
      [`PUT ${USE}`]: { refused: 409, code: 'CONFLIT_VERSION', message: 'Modifié par quelqu’un d’autre.' },
      [`POST ${VALIDATE}`]: { json: sheetViewOf({ status: 'validated', validated, version: 2, inputs: [quote()] }) },
    });
    fireEvent.change(pain(), { target: { value: 'Sans numéro' } });
    fireEvent.click(button());
    await vi.waitFor(() => {
      expect(screen.getByTestId('sheet-state')).toHaveTextContent('validée');
    });
    expect(writes(sent)).toEqual([['PUT', USE, '"3"'], ['POST', VALIDATE, '"2"']]);
    expect([record.notes, pain().value]).toEqual([[['Modifié par quelqu’un d’autre.', 'error'], ['Fiche validée : elle est visible par l’équipe.', 'success']], 'Sans numéro']);
  });

  it('no use typed: the sheet is validated at once, no use sent', async () => {
    const { sent } = await renderSheet(sheetViewOf({ status: 'draft', version: 2, inputs: [quote({ wait_hours: 4 })] }), {
      [`POST ${VALIDATE}`]: { json: sheetViewOf({ status: 'validated', validated, version: 2, inputs: [quote({ wait_hours: 4 })] }) },
    });
    fireEvent.click(button());
    await vi.waitFor(() => {
      expect(screen.getByTestId('sheet-state')).toHaveTextContent('validée');
    });
    expect(writes(sent)).toEqual([['POST', VALIDATE, '"2"']]);
  });
});

describe('the validation after a conflict (B-4-44, B-4-53)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('the message of the host said, the typing kept; « Je valide » sends it with the version read again, then validates with the version given back', async () => {
    const { sent, record } = await renderSheet(sheetViewOf({ status: 'draft', version: 3 }), {
      'GET /api/steps/s2/sheet': [{ json: sheetViewOf({ status: 'draft', version: 3 }) }, { json: sheetViewOf({ status: 'draft', version: 9, content: contentOf({ purpose: 'Sa version' }) }) }],
      'PUT /api/steps/s2/sheet': [{ refused: 409, code: 'CONFLIT_VERSION', message: 'Modifiée par Alex Martin il y a 2 minutes.' }, { json: sheetViewOf({ status: 'draft', version: 10 }) }],
      'POST /api/steps/s2/sheet/validate': { json: sheetViewOf({ status: 'validated', validated, version: 10 }) },
    });
    fireEvent.change(screen.getByTestId('sheet-purpose'), { target: { value: 'Ma version' } });
    await act(() => vi.advanceTimersByTimeAsync(1200));
    await vi.waitFor(() => {
      expect(callsTo(sent, 'GET', '/api/steps/s2/sheet')).toHaveLength(2);
    });
    expect(record.notes).toEqual([['Modifiée par Alex Martin il y a 2 minutes.', 'error']]);
    expect(screen.getByTestId('sheet-purpose')).toHaveValue('Ma version');
    fireEvent.click(screen.getByRole('button', { name: 'Je valide ma fiche' }));
    await vi.waitFor(() => {
      expect(screen.getByTestId('sheet-state')).toHaveTextContent('validée');
    });
    const typed = { fields: { purpose: { value: 'Ma version', number: null } }, procedure: [], free_text: null, rules: [] };
    expect(sent.filter((call) => call.method !== 'GET').map((call) => [call.method, call.path, call.headers.get('If-Match'), call.method === 'PUT' ? call.body : null])).toEqual([
      ['PUT', '/api/steps/s2/sheet', '"3"', typed], ['PUT', '/api/steps/s2/sheet', '"9"', typed], ['POST', '/api/steps/s2/sheet/validate', '"10"', null],
    ]);
  });
});

describe('what the foot says (B-4-54, B-4-55)', () => {
  it('« Fiche validée le… par… » on a validated sheet saved, not while a change waits', async () => {
    await renderSheet(sheetViewOf({ status: 'validated', validated }), { 'PUT /api/steps/s2/sheet': { pending: true } });
    expect(screen.getByTestId('sheet-foot-text')).toHaveTextContent('Fiche validée le 20/10/2026 par Camille Bernard.');
    fireEvent.change(screen.getByTestId('sheet-actor'), { target: { value: 'A' } });
    expect(screen.getByTestId('sheet-foot-text').textContent).toBe('');
  });

  it('on a draft over a validated version, the team still sees the version validated on its day; a first draft says how to share it, and who sees it meanwhile (audit 3.2 UX-MAJ-07)', async () => {
    const first = await renderSheet(sheetViewOf({ status: 'draft', validated }));
    expect(screen.getByTestId('sheet-foot-text')).toHaveTextContent('l’équipe voit la version validée le 20/10/2026');
    first.unmount();
    await renderSheet(sheetViewOf({ status: 'draft' }));
    // Who sees the draft: who may fill the sheet, and the facilitators (SheetViewer.SeesDraft).
    expect(screen.getByTestId('sheet-foot-text')).toHaveTextContent(
      'La fiche reste en brouillon tant qu’elle n’est pas validée ; avant, seuls ceux qui peuvent la remplir la voient : les animateurs, le contributeur de l’étape et celui du couloir.');
  });
});

describe('the clarification the facilitator asks (B-4-56, B-4-57)', () => {
  it('on a validated sheet: a question of 1000 characters, sent with the version, then the sheet is « à revoir »', async () => {
    const { sent, record } = await renderSheet(sheetViewOf({ status: 'validated', validated, permissions: facilitator, version: 4 }), {
      'POST /api/steps/s2/sheet/clarification': { json: sheetViewOf({ status: 'needs_review', clarification_request: 'Quel outil ?', permissions: facilitator, version: 5 }) },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Demander une précision…' }));
    const question = screen.getByLabelText('Question à l’auteur de la fiche');
    expect([question.getAttribute('maxlength'), document.activeElement === question]).toEqual(['1000', true]);
    expect(screen.getByTestId('sheet-clarification-send')).toBeDisabled();
    fireEvent.change(question, { target: { value: '  Quel outil ?  ' } });
    await act(async () => {
      fireEvent.click(screen.getByTestId('sheet-clarification-send'));
      await Promise.resolve();
    });
    await vi.waitFor(() => {
      expect(screen.getByTestId('sheet-state')).toHaveTextContent('à revoir');
    });
    const call = callsTo(sent, 'POST', '/api/steps/s2/sheet/clarification')[0];
    expect([call?.body, call?.headers.get('If-Match'), record.notes]).toEqual([{ text: 'Quel outil ?' }, '"4"', [['Demande envoyée : la fiche passe « à revoir ».', 'success']]]);
    expect(screen.getByRole('note')).toHaveTextContent('Quel outil ?');
  });

  it('none on a draft, nor for who may not ask; « Annuler » puts the question away', async () => {
    const first = await renderSheet(sheetViewOf({ status: 'draft', permissions: facilitator }));
    expect(screen.queryByRole('button', { name: 'Demander une précision…' })).toBeNull();
    first.unmount();
    const second = await renderSheet(sheetViewOf({ status: 'validated', validated }));
    expect(screen.queryByRole('button', { name: 'Demander une précision…' })).toBeNull();
    second.unmount();
    await renderSheet(sheetViewOf({ status: 'validated', validated, permissions: facilitator }));
    fireEvent.click(screen.getByRole('button', { name: 'Demander une précision…' }));
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(screen.queryByLabelText('Question à l’auteur de la fiche')).toBeNull();
    expect(screen.getByRole('button', { name: 'Demander une précision…' })).toBeInTheDocument();
  });
});
