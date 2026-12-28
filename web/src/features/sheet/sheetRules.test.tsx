// sheetRules.test.tsx
// The rules of a sheet read against the rule set of the project (lot 4, B3): a pill opens its definition in the sheet, one at a time, Escape closes it and gives the focus back; a rule to define offers the load to the facilitator only; the proposals of the field are the rules of the project; a sheet saved that cites other rules reads the rule set again; a definition goes with its pill taken away; a retired rule is proposed last, said retired; a number typed through an input method, never cut during a conversion, cited and saved in ASCII (decision 152, point 9 and amendment 1), in the two orders of the end of a composition; while a conversion is open, Enter and Backspace are its own whatever key the browser gives, leaving the field cites nothing of it and its number is cited once at its end, the blur before or after it (a click in the page, the window left), one blur kept however many come, dropped by the focus back, nothing cited of a conversion emptied, the sheet going away cites only what was confirmed, after a blur kept too, what was confirmed before the conversion cited once in every order; a paste cut at every comma; the field of the tools left during a conversion for the field of the rules of the same sheet (1.10 r2); Escape marked while a conversion is open and no proposal is shown, in either field, kept by the guard of the page from the panel (1.10 r2 bis).

import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { i18next } from '../../shared/i18n/i18n.ts';
import { openSheetOf, showEditor } from '../../test/editor.tsx';
import { callsTo, fakeApi } from '../../test/fakeApi.ts';
import { PROJECT_ID, sampleMap } from '../../test/maps.ts';
import { renderSheet } from '../../test/sheetPanel.tsx';
import { contentOf, sheetViewOf } from '../../test/sheets.ts';
import type { RulesView } from '../rules/model/rulesTypes.ts';
import { EMPTY_RULES, rulesStore } from '../rules/rulesStore.ts';

const VIEW: RulesView = {
  project_version: 12, language: 'fr',
  rule_set: { loaded_at: '2026-11-28T09:15:00Z', source_name: 'prets.json', generated_at: null, default_language: 'fr', count: 2 },
  rules: [
    {
      id: 'PRET-001', status: 'approved', title: { language: 'fr', text: 'Prêt d’une œuvre' }, text: { language: 'fr', text: 'Toute sortie demande un constat.' },
      example: null, source_version: 2, approved_by: null, approved_on: null, updated_on: null, url: null, steps: [],
    },
    {
      id: 'PRET-002', status: 'retired', title: { language: 'fr', text: 'Retour d’une œuvre' }, text: { language: 'fr', text: 'Le retour se constate.' },
      example: null, source_version: null, approved_by: null, approved_on: null, updated_on: null, url: null, steps: [],
    },
  ],
  unknown: [{ id: 'ASSUR-7', steps: [] }], retired_still_cited: [],
};
const ROUTES = { 'GET /api/projects/p1/rules': { json: VIEW } };
const reader = { fill: false, validate: false, request_clarification: false, assign: false };
const validated = { number: 1, validated_at: '2026-10-21T08:00:00Z', validated_by: '0190a1b2-0000-7000-8000-00000000c001' };
const link = (canLoad: boolean, onLoad = vi.fn()) => ({ rules: { projectId: 'p1', canLoad, onLoad } });

/** A sheet read by a reader that cites a rule of the project and a number without a rule. */
const readSheet = (canLoad = false, onLoad = vi.fn()) =>
  renderSheet(sheetViewOf({ status: 'validated', is_draft: false, validated, permissions: reader, content: contentOf({ rule_ids: ['PRET-001', 'ASSUR-7'] }) }), ROUTES, link(canLoad, onLoad));

const pill = (name: string) => screen.findByRole('button', { name });

beforeEach(async () => {
  await i18next.changeLanguage('fr');
  rulesStore.setState({ ...EMPTY_RULES });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the rules of a sheet and their definition', () => {
  it('the pills take the state of the rule set read in the language of the interface', async () => {
    const { sent } = await readSheet();
    expect(await pill('Règle PRET-001, approuvée')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Règle ASSUR-7, à définir' })).toBeInTheDocument();
    expect(callsTo(sent, 'GET', '/api/projects/p1/rules').map((call) => call.query.get('language'))).toEqual(['fr']);
  });

  it('a click on a pill shows its definition in the sheet', async () => {
    await readSheet();
    fireEvent.click(await pill('Règle PRET-001, approuvée'));
    expect(screen.getByTestId('rule-definition')).toHaveTextContent('Toute sortie demande un constat.');
    expect(screen.getByRole('button', { name: 'Règle PRET-001, approuvée' })).toHaveAttribute('aria-expanded', 'true');
    // One at a time: another pill shows its own, a second click closes it.
    fireEvent.click(screen.getByRole('button', { name: 'Règle ASSUR-7, à définir' }));
    expect(screen.queryByTestId('rule-definition')).toBeNull();
    expect(screen.getByTestId('sheet-rule-unknown')).toHaveTextContent('ASSUR-7 Règle à définir');
    fireEvent.click(screen.getByRole('button', { name: 'Règle ASSUR-7, à définir' }));
    expect(screen.queryByTestId('sheet-rule-unknown')).toBeNull();
  });

  it('Escape closes it and gives the focus back to the pill, the sheet staying open', async () => {
    const user = userEvent.setup();
    const { record } = await readSheet();
    const approved = await pill('Règle PRET-001, approuvée');
    approved.focus();
    await user.keyboard('{Enter}');
    expect(screen.getByTestId('rule-definition')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByTestId('rule-definition')).toBeNull();
    expect(approved).toHaveFocus();
    expect(record.events).not.toContain('close');
    await user.keyboard('{Escape}');
    expect(record.events).toContain('close');
  });

  it('a rule to define offers the load to the facilitator only', async () => {
    const shown = await readSheet(false);
    fireEvent.click(await pill('Règle ASSUR-7, à définir'));
    expect(screen.queryByRole('button', { name: 'Charger un fichier de règles…' })).toBeNull();
    shown.unmount();
    await readSheet(true);
    fireEvent.click(await pill('Règle ASSUR-7, à définir'));
    expect(screen.getByRole('button', { name: 'Charger un fichier de règles…' })).toBeInTheDocument();
    // A rule of the rule set offers its definition, never the load.
    fireEvent.click(screen.getByRole('button', { name: 'Règle PRET-001, approuvée' }));
    expect(screen.queryByRole('button', { name: 'Charger un fichier de règles…' })).toBeNull();
  });

  it('the shortcut opens the dialog of the load', async () => {
    const onLoad = vi.fn();
    await readSheet(true, onLoad);
    fireEvent.click(await pill('Règle ASSUR-7, à définir'));
    fireEvent.click(screen.getByRole('button', { name: 'Charger un fichier de règles…' }));
    expect(onLoad).toHaveBeenCalledTimes(1);
  });

  it('the proposals of the field come from the rules of the project', async () => {
    await renderSheet(sheetViewOf({ status: 'draft', content: contentOf({ rule_ids: ['PRET-001'] }) }), ROUTES, link(false));
    await pill('Règle PRET-001, approuvée');
    fireEvent.change(screen.getByRole('combobox', { name: 'Règles appliquées' }), { target: { value: 'pret' } });
    await waitFor(() => {
      expect(within(screen.getByRole('listbox', { name: 'Règles du référentiel' })).getAllByRole('option').map((option) => option.textContent)).toEqual(['PRET-002Retour d’une œuvreretirée']);
    });
  });

  it('the field alone is named sheet-rules, the block of the rules sheet-rules-applied (cross review 2, R2-5)', async () => {
    await renderSheet(sheetViewOf({ status: 'draft', content: contentOf({ rule_ids: ['PRET-001'] }) }), ROUTES, link(false));
    await pill('Règle PRET-001, approuvée');
    expect(screen.getAllByTestId('sheet-rules')).toEqual([screen.getByRole('combobox', { name: 'Règles appliquées' })]);
    expect(screen.getByTestId('sheet-rules-applied')).toContainElement(screen.getByTestId('sheet-rules'));
  });

  it('a sheet without its map reads no rule set: every number is a rule to define', async () => {
    const { sent } = await renderSheet(sheetViewOf({ status: 'validated', is_draft: false, validated, permissions: reader, content: contentOf({ rule_ids: ['PRET-001'] }) }));
    expect(screen.getByRole('button', { name: 'Règle PRET-001, à définir' })).toBeInTheDocument();
    expect(callsTo(sent, 'GET', '/api/projects/p1/rules')).toEqual([]);
  });
});

describe('the rules of a sheet opened from the map', () => {
  /** The map shown for the role given, the sheet of s2 open, citing a number without a rule. */
  async function openFromTheMap(structure: boolean) {
    fakeApi({
      'GET /api/steps/s2/sheet': { json: sheetViewOf({ permissions: reader, status: 'validated', is_draft: false, validated, content: contentOf({ rule_ids: ['ASSUR-7'] }) }) },
      [`GET /api/projects/${PROJECT_ID}`]: { json: { members: [], sharing_group_label: null } },
      [`GET /api/projects/${PROJECT_ID}/rules`]: { json: { ...VIEW, unknown: [] } },
    });
    const shown = await showEditor(sampleMap({ rights: { structure, role: structure ? 'facilitator' : 'contributor' } }));
    openSheetOf(shown.canvas, 's2');
    fireEvent.click(await pill('Règle ASSUR-7, à définir'));
    return shown;
  }

  it('the shortcut of a rule to define opens the dialog of the load for the facilitator', async () => {
    const { editor } = await openFromTheMap(true);
    fireEvent.click(screen.getByRole('button', { name: 'Charger un fichier de règles…' }));
    expect(editor.floating.getState().floating).toEqual({ kind: 'rules-load' });
    expect(await screen.findByRole('dialog', { name: 'Charger un fichier de règles' })).toBeInTheDocument();
  });

  it('a contributor is offered no load', async () => {
    await openFromTheMap(false);
    expect(screen.getByTestId('sheet-rule-unknown')).toHaveTextContent('ASSUR-7 Règle à définir');
    expect(screen.queryByRole('button', { name: 'Charger un fichier de règles…' })).toBeNull();
  });
});

describe('the rule set read again after a sheet saved (cross review 1, defect 1)', () => {
  const STEP = { step_id: '0190a1b2-0000-7000-8000-0000000000a2', map_id: '0190a1b2-0000-7000-8000-0000000000b1', code: 'E2', label: 'Facturer' };
  const savedCiting = (ruleIds: string[]) => ({ json: sheetViewOf({ status: 'draft', version: 1, content: contentOf({ rule_ids: ruleIds }) }) });
  const typeRule = (number: string) => {
    const field = screen.getByRole('combobox', { name: 'Règles appliquées' });
    fireEvent.change(field, { target: { value: number } });
    fireEvent.keyDown(field, { key: 'Enter' });
  };

  it('a sheet saved that cites another rule reads the rule set again: the counts of the panel follow', async () => {
    const after: RulesView = { ...VIEW, rules: VIEW.rules.map((rule) => (rule.id === 'PRET-001' ? { ...rule, steps: [STEP] } : rule)) };
    const routes = { 'GET /api/projects/p1/rules': [{ json: VIEW }, { json: after }], 'PUT /api/steps/s2/sheet': savedCiting(['PRET-001']) };
    const { sent } = await renderSheet(sheetViewOf({ status: 'draft' }), routes, link(false));
    await waitFor(() => {
      expect(rulesStore.getState().view).not.toBeNull();
    });
    typeRule('PRET-001');
    await waitFor(() => {
      expect(rulesStore.getState().view?.rules.find((rule) => rule.id === 'PRET-001')?.steps).toEqual([STEP]);
    }, { timeout: 4000 });
    expect(callsTo(sent, 'GET', '/api/projects/p1/rules').map((call) => call.query.get('language'))).toEqual(['fr', 'fr']);
  });

  it('a sheet saved whose rules did not change reads nothing again', async () => {
    const routes = { 'GET /api/projects/p1/rules': { json: VIEW }, 'PUT /api/steps/s2/sheet': savedCiting(['PRET-001']) };
    const { sent } = await renderSheet(sheetViewOf({ status: 'draft', content: contentOf({ rule_ids: ['PRET-001'] }) }), routes, link(false));
    await pill('Règle PRET-001, approuvée');
    fireEvent.change(screen.getByTestId('sheet-purpose'), { target: { value: 'Facturer' } });
    await waitFor(() => {
      expect(callsTo(sent, 'PUT', '/api/steps/s2/sheet')).toHaveLength(1);
    }, { timeout: 4000 });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(callsTo(sent, 'GET', '/api/projects/p1/rules')).toHaveLength(1);
  });
});

describe('the definition and the proposals of the field (cross review 2, R2-4, R2-10)', () => {
  const editable = () => renderSheet(sheetViewOf({ status: 'draft', content: contentOf({ rule_ids: ['PRET-001'] }) }),
    { ...ROUTES, 'PUT /api/steps/s2/sheet': { json: sheetViewOf({ status: 'draft' }) } }, link(false));

  it('a definition open whose pill is taken away closes with it: the rule cited again opens nothing, Escape goes to the sheet', async () => {
    const { record } = await editable();
    fireEvent.click(await pill('Règle PRET-001, approuvée'));
    expect(screen.getByTestId('rule-definition')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('sheet-rule-remove-0'));
    expect(screen.queryByTestId('rule-definition')).toBeNull();
    const field = screen.getByRole('combobox', { name: 'Règles appliquées' });
    fireEvent.change(field, { target: { value: 'PRET-001' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(await pill('Règle PRET-001, approuvée')).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId('rule-definition')).toBeNull();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    fireEvent.keyUp(document.body, { key: 'Escape' });
    expect(record.events).toContain('close');
  });

  it('a retired rule is proposed last, said retired', async () => {
    const retiredFirst: RulesView = { ...VIEW, rules: [...VIEW.rules].reverse().map((rule) => (rule.status === 'retired' ? { ...rule, id: 'PRET-000' } : rule)) };
    await renderSheet(sheetViewOf({ status: 'draft' }), { 'GET /api/projects/p1/rules': { json: retiredFirst } }, link(false));
    await waitFor(() => {
      expect(rulesStore.getState().view).not.toBeNull();
    });
    fireEvent.change(screen.getByRole('combobox', { name: 'Règles appliquées' }), { target: { value: 'pret' } });
    await waitFor(() => {
      expect(within(screen.getByRole('listbox', { name: 'Règles du référentiel' })).getAllByRole('option').map((option) => option.textContent))
        .toEqual(['PRET-001Prêt d’une œuvre', 'PRET-000Retour d’une œuvreretirée']);
    });
  });
});

describe('a number typed and not ended when the sheet goes away (cross review 2, R2-11)', () => {
  const routes = { 'GET /api/projects/p1/rules': { json: VIEW }, 'PUT /api/steps/s2/sheet': { json: sheetViewOf({ status: 'draft', version: 1 }) } };
  const rulesSent = (sent: Awaited<ReturnType<typeof renderSheet>>['sent']) => callsTo(sent, 'PUT', '/api/steps/s2/sheet').map((call) => (call.body as { rules: string[] }).rules);
  const typeInField = (text: string) => {
    fireEvent.change(screen.getByRole('combobox', { name: 'Règles appliquées' }), { target: { value: text } });
  };

  it('a number typed whole, the caret still in the field, is cited when the sheet goes away with no blur', async () => {
    const { sent, unmount } = await renderSheet(sheetViewOf({ status: 'draft' }), routes, link(false));
    typeInField('ASSUR-7');
    unmount();
    await waitFor(() => {
      expect(rulesSent(sent)).toEqual([['ASSUR-7']]);
    });
  });

  it('a search by a title is dropped without a word when the sheet goes away, the rest saved', async () => {
    const { sent, unmount } = await renderSheet(sheetViewOf({ status: 'draft' }), routes, link(false));
    fireEvent.change(screen.getByTestId('sheet-purpose'), { target: { value: 'Facturer' } });
    typeInField('prêt');
    unmount();
    await waitFor(() => {
      expect(rulesSent(sent)).toEqual([[]]);
    });
  });

  it('Escape in the field with no proposal leaves the field, citing the number, then closes the sheet', async () => {
    const { sent, record, unmount } = await renderSheet(sheetViewOf({ status: 'draft' }), routes, link(false));
    const field = screen.getByRole('combobox', { name: 'Règles appliquées' });
    field.focus();
    typeInField('ASSUR-7');
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(record.events).toContain('close');
    unmount();
    await waitFor(() => {
      expect(rulesSent(sent)).toEqual([['ASSUR-7']]);
    });
  });
});

/** The legacy key code of an event, declared alone as keyboard.ts reads it (decision 152, point 2): the DOM types mark it deprecated. */
interface LegacyKeyCode {
  readonly keyCode: number;
}

const legacy = (keyCode: number): LegacyKeyCode => ({ keyCode });

// The helpers of the rule number typed through an input method, shared by the describes below, one by gesture.
const routes = { 'GET /api/projects/p1/rules': { json: VIEW }, 'PUT /api/steps/s2/sheet': { json: sheetViewOf({ status: 'draft', version: 1 }) } };
const rulesSent = (sent: Awaited<ReturnType<typeof renderSheet>>['sent']) => callsTo(sent, 'PUT', '/api/steps/s2/sheet').map((call) => (call.body as { rules: string[] }).rules);
const toolsSent = (sent: Awaited<ReturnType<typeof renderSheet>>['sent']) => callsTo(sent, 'PUT', '/api/steps/s2/sheet').map((call) => (call.body as { fields: { tools?: { value: string } } }).fields.tools?.value);
const field = () => screen.getByRole<HTMLInputElement>('combobox', { name: 'Règles appliquées' });
const tools = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Outils' });
const pills = () => [...screen.getByTestId('sheet-rules-field').querySelectorAll('.rule-pill')].map((pill) => pill.getAttribute('aria-label'));
const editable = async () => {
  const shown = await renderSheet(sheetViewOf({ status: 'draft' }), routes, link(false));
  await waitFor(() => {
    expect(rulesStore.getState().view).not.toBeNull();
  });
  return shown;
};

/** The value the browser writes in the field without telling React: a composition that ends before its last input. */
const written = (text: string) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field(), text);
};

type Ending = 'input-then-end' | 'end-then-input';

/**
 * A composition typed after what the field holds, ended on its last state: the last input before compositionend
 * (Chromium, Firefox) or after it (WebKit). Gives what the field shows and its pills at each input before the end.
 */
function compose(states: readonly string[], ending: Ending): [string, (string | null)[]][] {
  const held = field().value;
  const last = `${held}${states.at(-1) ?? ''}`;
  const seen: [string, (string | null)[]][] = [];
  fireEvent.compositionStart(field());
  for (const state of ending === 'input-then-end' ? states : states.slice(0, -1)) {
    fireEvent.change(field(), { target: { value: `${held}${state}` } });
    seen.push([field().value, pills()]);
  }
  if (ending === 'end-then-input') written(last);
  fireEvent.compositionEnd(field(), { data: states.at(-1) ?? '' });
  if (ending === 'end-then-input') fireEvent.change(field(), { target: { value: last } });
  return seen;
}

const ENDINGS: readonly Ending[] = ['input-then-end', 'end-then-input'];

/** A key pressed or released in a field (the rules unless told) as a browser gives it, its legacy code included: the guard of the page hears it first, on the window. */
const key = (type: 'keydown' | 'keyup', init: KeyboardEventInit, target: HTMLElement = field()) => {
  fireEvent(target, new KeyboardEvent(type, { bubbles: true, cancelable: true, ...init }));
};

/** A conversion begun after what the field shows: its start, then one input for each state composed. */
const opened = (states: readonly string[], before = '') => {
  fireEvent.compositionStart(field());
  for (const state of states) fireEvent.change(field(), { target: { value: `${before}${state}` } });
};

/** A field (the rules unless told) takes the focus of its page, as a click in it gives. */
const focusIn = (target: HTMLElement = field()) => {
  act(() => {
    target.focus();
  });
};

/** The focus goes elsewhere in the page: the field loses it. */
const leaveInPage = () => {
  act(() => {
    field().blur();
  });
};

const NUMBER = ['Ｐ', 'ＰＲＥＴ', 'ＰＲＥＴ－００１'];
// A click elsewhere in the page: compositionend, then the blur (Chromium); the window left: the blur, the field keeping
// the focus of its page, then compositionend with no input (Chromium); a blur, then compositionend and a last input;
// the sheet taken away with no move of the focus: no blur, no compositionend.
const ORDERS = ['end then blur', 'window: blur then end', 'blur then end then input', 'taken away, no end', 'window, then taken away'] as const;
const LABELS: Readonly<Record<string, string>> = { 'PRET-001': 'Règle PRET-001, approuvée', 'ASSUR-7': 'Règle ASSUR-7, à définir', 'PRET-002': 'Règle PRET-002, retirée' };
const labelled = (ids: readonly string[]) => ids.map((id) => LABELS[id] ?? id);
// What was confirmed before the conversion, the conversion, the numbers cited at its end, the number typed after it:
// nothing before; a number confirmed, ended by the ideographic comma of the conversion that begins the next one.
const RUNS = [
  { before: '', states: NUMBER, cited: ['PRET-001'], next: 'ASSUR-7' },
  { before: 'PRET-001', states: ['、', '、Ａ', '、ＡＳＳＵＲ－７'], cited: ['PRET-001', 'ASSUR-7'], next: 'PRET-002' },
] as const;
const ORDER_RUNS = ORDERS.flatMap((order) => RUNS.map((run) => [order, run.before, run] as const));

describe('a rule number typed through an input method (decision 152, point 9 and amendment 1)', () => {
  it.each(ENDINGS)('a rule number is not cut during a conversion, and is cited at its end when a comma ends it (%s)', async (ending) => {
    const { sent } = await editable();
    const shown = (states: readonly string[]) => (ending === 'input-then-end' ? states : states.slice(0, -1));
    // Japanese: a number in full width, the ideographic comma, and the next number begun in the same composition.
    const japanese = ['Ｐ', 'ＰＲＥＴ', 'ＰＲＥＴ－００１', 'ＰＲＥＴ－００１、', 'ＰＲＥＴ－００１、Ａ', 'ＰＲＥＴ－００１、ＡＳＳ'];
    expect(compose(japanese, ending)).toEqual(shown(japanese).map((state) => [state, []]));
    expect([pills(), field().value]).toEqual([['Règle PRET-001, approuvée'], 'ＡＳＳ']);
    // Chinese: the full width comma of a pinyin input method ends the number at the end of the composition.
    const chinese = ['Ｕ', 'ＵＲ－', 'ＵＲ－７', 'ＵＲ－７，'];
    expect(compose(chinese, ending)).toEqual(shown(chinese).map((state) => [`ＡＳＳ${state}`, ['Règle PRET-001, approuvée']]));
    expect([pills(), field().value]).toEqual([['Règle PRET-001, approuvée', 'Règle ASSUR-7, à définir'], '']);
    await waitFor(() => {
      expect(rulesSent(sent).at(-1)).toEqual(['PRET-001', 'ASSUR-7']);
    }, { timeout: 4000 });
  });

  it.each(ENDINGS)('a number typed in full width through a conversion is cited and saved in ASCII, by Enter and by leaving the field (%s)', async (ending) => {
    const { sent } = await editable();
    // Japanese, Shift held: the composition confirmed, then Enter.
    compose(['Ｐ', 'ＰＲＥＴ', 'ＰＲＥＴ－００１'], ending);
    fireEvent.keyDown(field(), { key: 'Enter' });
    expect([pills(), field().value]).toEqual([['Règle PRET-001, approuvée'], '']);
    // Chinese, in full width: the composition confirmed, then the field left.
    compose(['Ａ', 'ＡＳＳＵＲ', 'ＡＳＳＵＲ－７'], ending);
    fireEvent.blur(field());
    expect([pills(), field().value]).toEqual([['Règle PRET-001, approuvée', 'Règle ASSUR-7, à définir'], '']);
    await waitFor(() => {
      expect(rulesSent(sent).at(-1)).toEqual(['PRET-001', 'ASSUR-7']);
    }, { timeout: 4000 });
  });
});

describe('a rule number while a conversion is open: leaving the field (decision 152, point 9; 1.10 r1)', () => {
  it.each(ORDER_RUNS)('a number whose conversion is open when the field is left is cited once, folded, at its end only, before or after the blur (%s; confirmed before it: « %s »)', async (order, _before, { before, states, cited, next }) => {
    const { sent, unmount } = await editable();
    fireEvent.change(screen.getByTestId('sheet-purpose'), { target: { value: 'Facturer' } });
    focusIn();
    if (before !== '') fireEvent.change(field(), { target: { value: before } });
    opened(states, before);
    const last = `${before}${states.at(-1) ?? ''}`;
    if (order === 'window, then taken away') {
      fireEvent.blur(field());
      // Left before its end: nothing cited, not even what was confirmed before it.
      expect(pills()).toEqual([]);
    }
    if (order === 'taken away, no end' || order === 'window, then taken away') {
      // Never confirmed: the sheet going away cites nothing of it, and what was confirmed before it.
      unmount();
      await waitFor(() => {
        expect(rulesSent(sent)).toEqual([before === '' ? [] : [before]]);
      });
      return;
    }
    if (order === 'end then blur') {
      fireEvent.compositionEnd(field(), { data: states.at(-1) ?? '' });
      leaveInPage();
    } else {
      if (order === 'window: blur then end') fireEvent.blur(field());
      else leaveInPage();
      // Left before its end: nothing cited of a number not confirmed.
      expect(pills()).toEqual([]);
      if (order === 'blur then end then input') written(last);
      fireEvent.compositionEnd(field(), { data: states.at(-1) ?? '' });
      if (order === 'blur then end then input') fireEvent.change(field(), { target: { value: last } });
    }
    expect([pills(), field().value]).toEqual([labelled(cited), '']);
    // The field taken back: what is typed is passed at each change again, and cut at its comma.
    fireEvent.change(field(), { target: { value: `${next},` } });
    expect(pills()).toEqual(labelled([...cited, next]));
    await waitFor(() => {
      expect(rulesSent(sent).at(-1)).toEqual([...cited, next]);
    }, { timeout: 4000 });
  });

  it.each(['open', 'after a blur kept'] as const)('the sheet going away during a conversion cites what was confirmed before it, nothing of the conversion (%s)', async (when) => {
    const { sent, unmount } = await editable();
    focusIn();
    fireEvent.change(field(), { target: { value: 'PRET-001' } });
    opened(['ａ'], 'PRET-001');
    if (when === 'after a blur kept') fireEvent.blur(field());
    // Nothing cited before the sheet goes away, the blur kept or not.
    expect(pills()).toEqual([]);
    unmount();
    await waitFor(() => {
      expect(rulesSent(sent)).toEqual([['PRET-001']]);
    });
  });
});

describe('a rule number while a conversion is open: a blur kept (decision 152, point 9; 1.10 r1)', () => {
  // What was confirmed before it, if anything: a leaving that one of the blurs would add would cite it.
  it.each(RUNS)('two blurs before the end of a conversion cite its numbers once (confirmed before it: « $before »)', async ({ before, states, cited }) => {
    await editable();
    focusIn();
    if (before !== '') fireEvent.change(field(), { target: { value: before } });
    opened(states, before);
    fireEvent.blur(field());
    fireEvent.blur(field());
    expect(pills()).toEqual([]);
    fireEvent.compositionEnd(field(), { data: states.at(-1) ?? '' });
    expect([pills(), field().value]).toEqual([labelled(cited), '']);
  });

  it('the focus back before the end of a conversion drops the blur kept: its number stays typed, cited by the real leaving', async () => {
    await editable();
    focusIn();
    opened(NUMBER);
    // The window left, then back, the conversion still open.
    fireEvent.blur(field());
    fireEvent.focus(field());
    fireEvent.compositionEnd(field(), { data: 'ＰＲＥＴ－００１' });
    expect([pills(), field().value]).toEqual([[], 'ＰＲＥＴ－００１']);
    leaveInPage();
    expect([pills(), field().value]).toEqual([['Règle PRET-001, approuvée'], '']);
  });

  it('a conversion emptied after a blur kept cites nothing', async () => {
    await editable();
    focusIn();
    // A whole number, cited if it were read.
    opened(NUMBER);
    fireEvent.blur(field());
    // Escape, or Backspace, empties the conversion, which ends empty.
    fireEvent.change(field(), { target: { value: '' } });
    fireEvent.compositionEnd(field(), { data: '' });
    expect([pills(), field().value]).toEqual([[], '']);
  });
});

describe('a rule number while a conversion is open: Enter (decision 152, point 9; 1.10 r1)', () => {
  it.each(['Process 229', 'Enter composing', 'end then Enter 229', 'Enter as it is'] as const)('Enter while a conversion is open confirms it and cites nothing; the next Enter cites the number (%s)', async (browser) => {
    const { sent } = await editable();
    focusIn();
    // What was confirmed before the conversion: the start of the number, typed as it is.
    fireEvent.change(field(), { target: { value: 'PRET-' } });
    opened(['０', '００', '００１'], 'PRET-');
    // Windows: « Process » 229 then the end; a browser that names Enter, isComposing true; WebKit: the end, then Enter 229; Enter as it is.
    if (browser === 'end then Enter 229') fireEvent.compositionEnd(field(), { data: '００１' });
    if (browser === 'Process 229') key('keydown', { key: 'Process', code: 'Enter', isComposing: true, ...legacy(229) });
    if (browser === 'Enter composing') key('keydown', { key: 'Enter', code: 'Enter', isComposing: true, ...legacy(13) });
    if (browser === 'Enter as it is') key('keydown', { key: 'Enter', code: 'Enter', ...legacy(13) });
    if (browser === 'end then Enter 229') key('keydown', { key: 'Enter', code: 'Enter', ...legacy(229) });
    else fireEvent.compositionEnd(field(), { data: '００１' });
    key('keyup', { key: 'Enter', code: 'Enter', ...legacy(13) });
    expect([pills(), field().value]).toEqual([[], 'PRET-００１']);
    key('keydown', { key: 'Enter', code: 'Enter', ...legacy(13) });
    expect([pills(), field().value]).toEqual([['Règle PRET-001, approuvée'], '']);
    await waitFor(() => {
      expect(rulesSent(sent).at(-1)).toEqual(['PRET-001']);
    }, { timeout: 4000 });
  });
});

describe('a rule number while a conversion is open: Backspace (decision 152, point 9; 1.10 r1)', () => {
  it.each([
    ['Process 229', { key: 'Process', code: 'Backspace', isComposing: true, ...legacy(229) }],
    ['Backspace composing', { key: 'Backspace', code: 'Backspace', isComposing: true, ...legacy(8) }],
    ['Backspace as it is', { key: 'Backspace', code: 'Backspace', ...legacy(8) }],
  ] as const)('Backspace while a conversion is open keeps the number before it; the next Backspace removes it (%s)', async (_browser, press) => {
    await editable();
    focusIn();
    fireEvent.change(field(), { target: { value: 'PRET-001,' } });
    opened(['ａ']);
    key('keydown', press);
    expect([pills(), field().value]).toEqual([['Règle PRET-001, approuvée'], 'ａ']);
    // The conversion emptied by that key ends empty; the key comes up under its name.
    fireEvent.change(field(), { target: { value: '' } });
    fireEvent.compositionEnd(field(), { data: '' });
    key('keyup', { key: 'Backspace', code: 'Backspace', ...legacy(8) });
    expect(pills()).toEqual(['Règle PRET-001, approuvée']);
    key('keydown', { key: 'Backspace', code: 'Backspace', ...legacy(8) });
    expect(pills()).toEqual([]);
  });
});

describe('a rule number pasted (decision 152, point 9; 1.10 r1)', () => {
  it('a paste that mixes the commas cuts at each one, and leaving the field cites the last number', async () => {
    const user = userEvent.setup();
    const { sent } = await editable();
    await user.click(field());
    await user.paste('PRET-001、ASSUR-7, PRET-002');
    // The last one stays typed as it came, its space kept as in 3.5.
    expect([pills(), field().value]).toEqual([['Règle PRET-001, approuvée', 'Règle ASSUR-7, à définir'], ' PRET-002']);
    fireEvent.blur(field());
    expect([pills(), field().value]).toEqual([['Règle PRET-001, approuvée', 'Règle ASSUR-7, à définir', 'Règle PRET-002, retirée'], '']);
    await waitFor(() => {
      expect(rulesSent(sent).at(-1)).toEqual(['PRET-001', 'ASSUR-7', 'PRET-002']);
    }, { timeout: 4000 });
  });
});

describe('from the field of the tools to the field of the rules of the same sheet, a conversion open (decision 152, point 9; 1.10 r2)', () => {
  const toolPills = () => [...screen.getByTestId('sheet-tools-field').querySelectorAll('.tool-pill')].map((pill) => pill.textContent);

  // A click in the field of the rules: compositionend, then the focus moved (Chromium); the focus moved, then compositionend and its last input (WebKit).
  it.each(['end then blur', 'blur then end then input'] as const)('the tool confirmed is placed once, nothing of it cited in the rules, whose number typed is cited (%s)', async (order) => {
    const { sent } = await editable();
    focusIn(tools());
    fireEvent.compositionStart(tools());
    for (const value of ['わ', 'わーど', 'ワード']) fireEvent.change(tools(), { target: { value } });
    if (order === 'end then blur') fireEvent.compositionEnd(tools(), { data: 'ワード' });
    focusIn();
    if (order === 'blur then end then input') {
      fireEvent.compositionEnd(tools(), { data: 'ワード' });
      fireEvent.change(tools(), { target: { value: 'ワード' } });
    }
    expect([toolPills(), tools().value, pills(), field().value, field()]).toEqual([['ワード'], '', [], '', document.activeElement]);
    fireEvent.change(field(), { target: { value: 'PRET-001' } });
    fireEvent.keyDown(field(), { key: 'Enter' });
    expect([toolPills(), pills()]).toEqual([['ワード'], ['Règle PRET-001, approuvée']]);
    await waitFor(() => {
      expect([toolsSent(sent).at(-1), rulesSent(sent).at(-1)]).toEqual(['ワード', ['PRET-001']]);
    }, { timeout: 4000 });
  });
});

// Escape marked as composing, or by the code 229 alone; in the rules and in the tools, a text confirmed before the conversion.
const MARKS = [['isComposing', { isComposing: true, ...legacy(27) }], ['229', legacy(229)]] as const;
const ESCAPES = (['rules', 'tools'] as const).flatMap((name) => MARKS.map(([mark, init]) => [name, mark, init] as const));

describe('Escape while a conversion is open and no proposal is shown, under the guard of the page (decision 152, point 9; 1.10 r2 bis)', () => {
  it.each(ESCAPES)('Escape marked in the %s (%s) keeps the sheet and the text; once the conversion is over, Escape closes the sheet and the text is sent', async (name, _mark, marked) => {
    const { sent, record, unmount } = await editable();
    const [input, typed]: [HTMLInputElement, string] = name === 'rules' ? [field(), 'ASSUR-7'] : [tools(), 'Visio'];
    focusIn(input);
    fireEvent.change(input, { target: { value: typed } });
    fireEvent.compositionStart(input);
    fireEvent.change(input, { target: { value: `${typed}わ` } });
    for (const type of ['keydown', 'keyup'] as const) key(type, { key: 'Escape', code: 'Escape', ...marked }, input);
    expect([record.events.includes('close'), input.value, screen.queryByRole('listbox'), pills()]).toEqual([false, `${typed}わ`, null, []]);
    // The input method gives its conversion up: what was typed before it stays.
    fireEvent.change(input, { target: { value: typed } });
    fireEvent.compositionEnd(input, { data: '' });
    key('keydown', { key: 'Escape', code: 'Escape', ...legacy(27) }, input);
    expect(record.events).toContain('close');
    unmount();
    await waitFor(() => {
      expect(name === 'rules' ? rulesSent(sent).at(-1) : toolsSent(sent).at(-1)).toEqual(name === 'rules' ? [typed] : typed);
    });
  });
});
