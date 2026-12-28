// SheetNotesReply.test.tsx
// The card that reviews the sheet of a step proposed from its notes (3.6, lot 6 bis, ADR 143 and 144), with the editor of a map and the host faked: one line per section, a filled one unticked with its current value, the duration and its bounds on one line, what keeps « Appliquer à la fiche » inactive said, the notes that stay or leave in the same save, the application by the route of the sheet with the version of the reply, the turn applied kept with the thread.

import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Schema } from '../../../api/client.ts';
import { i18next, loadLanguage } from '../../../shared/i18n/i18n.ts';
import { trackWrites } from '../../../shared/state/pendingWrites.ts';
import { callsTo, fakeApi, type FakeRoutes } from '../../../test/fakeApi.ts';
import { editorOf } from '../../../test/editorStore.ts';
import { sampleMap } from '../../../test/maps.ts';
import { contentOf, sheetViewOf } from '../../../test/sheets.ts';
import { sheetNotesOf } from '../../map/state/actions/sheetNotesApply.ts';
import type { AssistantReply } from './assistantStore.ts';
import { SheetNotesReply } from './SheetNotesReply.tsx';
import type { ThreadContext } from './threadContext.ts';
import { ReplyCard } from './TurnCards.tsx';

type SheetNotes = Schema<'AssistantSheetNotesView'>;
type Proposed = Schema<'AssistantProposedSheetView'>;

const SHEET = '/api/steps/s2/sheet';
const NOTES = '﻿Commercial : vérifie la demande, 15 min.﻿';
const NONE: Proposed = {
  actor: null, purpose: null, tools: null, frequency: null, duration_minutes: null, duration_min_minutes: null, duration_max_minutes: null, lead_time: null, procedure: [],
};

const notesOf = (overrides: Partial<SheetNotes> = {}): SheetNotes => ({
  step_id: 's2', step_code: 'VIS-E002', step_label: 'Vérifier la demande', version: 3, changed_since_copy: false, status: 'draft',
  current: contentOf({ actor: 'Commercial', free_text: NOTES, rule_ids: ['RG-02', 'RG-01'] }),
  proposed: { ...NONE, actor: 'Assistant commercial', purpose: 'Vérifier la demande', tools: 'Calc', procedure: [{ text: 'Ouvrir la demande', tool: 'Calc', nature: 'check' }] },
  documents: [], pain_points: [], uncertainties: [], dropped_lines: [], dropped_fields: [], ...overrides,
});

const replyOf = (notes: SheetNotes | null): AssistantReply => ({
  form: 'sheet', message: 'Rubriques proposées.', questions: [], findings: [], proposal: null, objects: [], raw: '{}', duration_milliseconds: 900, cost: null, sheet_notes: notes,
});

/** The card of the turn 7 on the editor of the sample map, the host answering by the routes given. */
async function mount(notes: SheetNotes = notesOf(), routes: FakeRoutes = { [`PUT ${SHEET}`]: { json: sheetViewOf({ version: 4 }) } }) {
  const sent = fakeApi(routes);
  const { editor } = await editorOf(sampleMap(), sampleMap({ name: 'Visites relues' }));
  const context: ThreadContext = { store: editor.assistant, status: null, home: false, sheetNotes: sheetNotesOf(editor) };
  const view = render(<SheetNotesReply reply={replyOf(notes)} context={context} turnId={7} />);
  return { sent, editor, context, view };
}

const apply = () => screen.getByTestId('assistant-notes-apply');
const line = (section: string) => screen.getAllByTestId('assistant-notes-section').find((item) => item.dataset.section === section) as HTMLElement;
const box = (section: string) => within(line(section)).getByTestId<HTMLInputElement>('assistant-notes-take');

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the sections of a sheet proposed from its notes (ADR 143)', () => {
  it('one line per section: checked when empty, unchecked when filled, with the current value', async () => {
    await mount();
    expect(screen.getByTestId('assistant-notes-step')).toHaveTextContent(i18next.t('assistant.notes.step', { code: 'VIS-E002', label: 'Vérifier la demande' }));
    expect(screen.getAllByTestId('assistant-notes-section').map((item) => item.dataset.section)).toEqual(['actor', 'purpose', 'tools', 'procedure']);
    expect(['actor', 'purpose', 'tools', 'procedure'].map((section) => box(section).checked)).toEqual([false, true, true, true]);
    expect(within(line('actor')).getByTestId('assistant-notes-current')).toHaveTextContent(i18next.t('assistant.notes.current', { value: 'Commercial' }));
    expect(within(line('purpose')).queryByTestId('assistant-notes-current')).toBeNull();
    // The value proposed, to correct once ticked.
    const actor = within(line('actor')).getByTestId('assistant-notes-value');
    expect(actor).toHaveValue('Assistant commercial');
    expect(actor).toBeDisabled();
    expect(within(line('procedure')).getByTestId('assistant-notes-procedure-line')).toHaveValue('Ouvrir la demande');
  });

  it('in its card, the reply says it brings a proposed sheet, never the key of its title', async () => {
    const { context } = await mount();
    render(<ReplyCard turn={{ kind: 'reply', id: 8, reply: replyOf(notesOf()), cost: null, elapsed: 0, pasted: true }} context={context} />);
    const card = screen.getAllByTestId('assistant-reply')[0] as HTMLElement;
    expect(card).toHaveTextContent('Fiche proposée');
    expect(card).not.toHaveTextContent('assistant.');
    expect(within(card).getByTestId('assistant-sheet-notes')).toBeInTheDocument();
  });

  it('duration and bounds form one line, unchecked when one of the three is filled, replacing the whole triplet', async () => {
    const current = contentOf({ duration_minutes: 30, free_text: NOTES });
    const { sent } = await mount(notesOf({ current, proposed: { ...NONE, duration_min_minutes: 10, duration_max_minutes: 25 } }));
    expect(screen.getAllByTestId('assistant-notes-section').map((item) => item.dataset.section)).toEqual(['duration']);
    expect(within(line('duration')).getByText(i18next.t('assistant.notes.duration'))).toBeInTheDocument();
    expect(['assistant-notes-duration', 'assistant-notes-duration-min', 'assistant-notes-duration-max'].map((id) => screen.getByTestId<HTMLInputElement>(id).value))
      .toEqual(['', '10', '25']);
    expect(box('duration').checked).toBe(false);
    expect(within(line('duration')).getByTestId('assistant-notes-current')).toHaveTextContent(i18next.t('assistant.notes.current', { value: '30 minutes' }));
    await userEvent.click(box('duration'));
    await userEvent.click(apply());
    expect(callsTo(sent, 'PUT', SHEET)[0]?.body).toMatchObject({ fields: { duration_min_minutes: { value: null, number: 10 }, duration_max_minutes: { value: null, number: 25 } } });
    expect((callsTo(sent, 'PUT', SHEET)[0]?.body as Schema<'SaveSheetBody'>).fields).not.toHaveProperty('duration_minutes');
  });

  it('Apply stays inactive while shortest <= duration <= longest does not hold, with the message of the form', async () => {
    await mount(notesOf({ current: contentOf({ free_text: NOTES }), proposed: { ...NONE, duration_minutes: 15 } }));
    expect(apply()).toBeEnabled();
    await userEvent.type(screen.getByTestId('assistant-notes-duration-min'), '30');
    await userEvent.type(screen.getByTestId('assistant-notes-duration-max'), '10');
    expect(apply()).toBeDisabled();
    expect(within(line('duration')).getByRole('alert')).toHaveTextContent(i18next.t('sheet.duration_bounds_order'));
    await userEvent.clear(screen.getByTestId('assistant-notes-duration-min'));
    await userEvent.type(screen.getByTestId('assistant-notes-duration-min'), '10');
    await userEvent.clear(screen.getByTestId('assistant-notes-duration-max'));
    await userEvent.type(screen.getByTestId('assistant-notes-duration-max'), '30');
    expect(apply()).toBeEnabled();
    expect(within(line('duration')).queryByRole('alert')).toBeNull();
  });

  it('Apply stays inactive when nothing would change', async () => {
    await mount(notesOf({ proposed: { ...NONE, actor: 'Assistant commercial' } }));
    // The only section proposed is filled: unticked, nothing would change.
    expect(apply()).toBeDisabled();
    await userEvent.click(box('actor'));
    expect(apply()).toBeEnabled();
    const actor = within(line('actor')).getByTestId('assistant-notes-value');
    await userEvent.clear(actor);
    await userEvent.type(actor, 'Commercial');
    expect(apply()).toBeDisabled();
  });
});

describe('the application of a sheet proposed from its notes (ADR 143)', () => {
  it('applies by the route of the sheet with the version of the reply, the rules cited and the notes as the host read them', async () => {
    const { sent } = await mount();
    await userEvent.click(apply());
    const [put] = callsTo(sent, 'PUT', SHEET);
    expect(put?.headers.get('If-Match')).toBe('"3"');
    expect(put?.body).toEqual({
      fields: { actor: { value: 'Commercial', number: null }, purpose: { value: 'Vérifier la demande', number: null }, tools: { value: 'Calc', number: null } },
      procedure: [{ id: null, text: 'Ouvrir la demande', tool: 'Calc', nature: 'check' }], free_text: NOTES, rules: ['RG-02', 'RG-01'],
    });
    expect(await screen.findByTestId('assistant-notes-applied')).toHaveTextContent(i18next.t('assistant.notes.applied'));
  });

  it('Remove the notes, unchecked, keeps them; checked, warns and empties them in the same save', async () => {
    const { sent } = await mount();
    expect(screen.getByTestId('assistant-notes-stay')).toHaveTextContent(i18next.t('assistant.notes.notes_stay'));
    const remove = screen.getByTestId<HTMLInputElement>('assistant-notes-remove');
    expect([remove.checked, screen.queryByTestId('assistant-notes-remove-warning')]).toEqual([false, null]);
    await userEvent.click(remove);
    expect(screen.getByTestId('assistant-notes-remove-warning')).toHaveTextContent(i18next.t('assistant.notes.remove_warning'));
    await userEvent.click(apply());
    expect(callsTo(sent, 'PUT', SHEET)[0]?.body).toMatchObject({ free_text: null, fields: { purpose: { value: 'Vérifier la demande', number: null } } });
  });
});

describe('what keeps a sheet proposed from its notes from being applied (ADR 143, ADR 144)', () => {
  it('a sheet changed since the reading: nothing written, the card says it', async () => {
    const { sent, editor, context } = await mount(notesOf(), { [`PUT ${SHEET}`]: { refused: 409, code: 'CONFLIT_VERSION', message: 'Modifié entre-temps.' } });
    await userEvent.click(apply());
    expect(await screen.findByTestId('assistant-notes-changed')).toHaveTextContent(i18next.t('assistant.notes.changed'));
    // Sent with the version of the reply, refused: the card offers it no more, the turn is not applied, the map not read again.
    expect(callsTo(sent, 'PUT', SHEET).map((call) => call.headers.get('If-Match'))).toEqual(['"3"']);
    expect(apply()).toBeDisabled();
    expect([context.store.getState().outcomes[7], editor.store.getState().map?.name]).toEqual([undefined, 'Visites']);
  });

  it('a sheet changed since the copy: the card says it, Apply inactive', async () => {
    await mount(notesOf({ changed_since_copy: true }));
    expect(screen.getByTestId('assistant-notes-changed-since-copy')).toHaveTextContent(i18next.t('assistant.notes.changed_since_copy'));
    expect(apply()).toBeDisabled();
  });

  it('a marked step: Apply inactive, the card says to reopen the sheet', async () => {
    const { editor } = await mount();
    const lost = i18next.t('assistant.panel.failures.sheet_lost');
    expect(lost).not.toBe('assistant.panel.failures.sheet_lost');
    expect(screen.queryByTestId('assistant-notes-lost')).toBeNull();
    act(() => { editor.sheetMarks.getState().mark('s2'); });
    expect(screen.getByTestId('assistant-notes-lost')).toHaveTextContent(lost);
    expect(apply()).toBeDisabled();
    // Reopened and closed, the sheet drops its mark: the card offers to apply again.
    act(() => { editor.sheetMarks.getState().drop('s2'); });
    expect(apply()).toBeEnabled();
  });

  it('waits for the writes of the sheets before applying, sends nothing when they fail, and the card says a sheet entry is not saved', async () => {
    const { sent } = await mount();
    let unsaved = true;
    let end: () => void = () => undefined;
    const flushed = new Promise<void>((resolve) => { end = resolve; });
    const stop = trackWrites({ unsaved: () => unsaved, flush: () => flushed });
    await userEvent.click(apply());
    expect(callsTo(sent, 'PUT', SHEET)).toHaveLength(0);
    act(() => { end(); });
    expect(await screen.findByTestId('assistant-notes-unsaved')).toHaveTextContent(i18next.t('assistant.panel.failures.sheet_unsaved'));
    expect(callsTo(sent, 'PUT', SHEET)).toHaveLength(0);
    // Once the typing is saved, the same click applies.
    unsaved = false;
    stop();
    await userEvent.click(apply());
    expect(await screen.findByTestId('assistant-notes-applied')).toBeInTheDocument();
    expect(screen.queryByTestId('assistant-notes-unsaved')).toBeNull();
  });

  it('a validated sheet: the card says it goes back to draft', async () => {
    const { view } = await mount(notesOf({ status: 'validated' }));
    expect(screen.getByTestId('assistant-notes-back-to-draft')).toHaveTextContent(i18next.t('assistant.notes.back_to_draft'));
    view.unmount();
    // A sheet to review is not validated: the card never says it is.
    const toReview = await mount(notesOf({ status: 'needs_review' }));
    expect(screen.queryByTestId('assistant-notes-back-to-draft')).toBeNull();
    expect(screen.queryByText(i18next.t('assistant.notes.back_to_draft'))).toBeNull();
    toReview.view.unmount();
    await mount(notesOf({ status: 'draft' }));
    expect(screen.queryByTestId('assistant-notes-back-to-draft')).toBeNull();
  });
});

describe('what the reply noted besides the sections of the sheet (ADR 143)', () => {
  it('nothing to sort: the card says it, Apply inactive', async () => {
    await mount(notesOf({ proposed: NONE, uncertainties: ['La durée n’est pas donnée.'] }));
    expect(screen.getByTestId('assistant-notes-nothing')).toHaveTextContent(i18next.t('assistant.notes.nothing'));
    expect(screen.queryAllByTestId('assistant-notes-section')).toHaveLength(0);
    expect(screen.queryByTestId('assistant-notes-remove')).toBeNull();
    expect(apply()).toBeDisabled();
    expect(screen.getByTestId('assistant-notes-uncertainties')).toHaveTextContent('La durée n’est pas donnée.');
  });

  it('dropped lines and sections are said with their rank or their name', async () => {
    await mount(notesOf({
      dropped_lines: [{ rank: 51, code: 'VALEUR_INVALIDE' }, { rank: 2, code: 'CHAMP_OBLIGATOIRE' }, { rank: 4, code: 'TEXTE_TROP_LONG' }],
      dropped_fields: [{ field: 'tools', code: 'TEXTE_HTML_INTERDIT' }, { field: 'duration_minutes', code: 'VALEUR_INVALIDE' }],
    }));
    const lines = screen.getAllByTestId('assistant-notes-dropped-line');
    expect(lines.map((item) => [item.textContent, item.title])).toEqual([
      [i18next.t('assistant.notes.dropped_line', { rank: 2 }), i18next.t('assistant.notes.reason.empty')],
      [i18next.t('assistant.notes.dropped_line', { rank: 4 }), i18next.t('assistant.notes.reason.too_long')],
      [i18next.t('assistant.notes.dropped_line', { rank: 51 }), i18next.t('assistant.notes.reason.invalid')],
    ]);
    // Named as the sheet names them, in the order of the sheet whatever the order of the reply.
    expect(screen.getAllByTestId('assistant-notes-dropped-field').map((item) => [item.textContent, item.title])).toEqual([
      [i18next.t('assistant.notes.dropped_field', { field: i18next.t('sheet.tools') }), i18next.t('assistant.notes.reason.invalid')],
      [i18next.t('assistant.notes.dropped_field', { field: i18next.t('sheet.duration') }), i18next.t('assistant.notes.reason.invalid')],
    ]);
  });

  it('documents and pain points are a list to enter in the sheet', async () => {
    await mount(notesOf({ documents: ['Bon de commande', 'Devis'], pain_points: ['Ressaisie dans Calc'], uncertainties: ['Qui signe ?'] }));
    const documents = screen.getByTestId('assistant-notes-documents');
    expect(documents).toHaveTextContent(i18next.t('assistant.notes.documents'));
    expect(within(documents).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Bon de commande', 'Devis']);
    const pains = screen.getByTestId('assistant-notes-pain-points');
    expect(pains).toHaveTextContent(i18next.t('assistant.notes.pain_points'));
    expect(within(pains).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Ressaisie dans Calc']);
    expect(screen.getByTestId('assistant-notes-uncertainties')).toHaveTextContent(i18next.t('assistant.notes.uncertainties'));
    // Nothing of them is written by the application: they are no section.
    expect(screen.getAllByTestId('assistant-notes-section').map((item) => item.dataset.section)).toEqual(['actor', 'purpose', 'tools', 'procedure']);
  });
});

describe('the turn applied (ADR 143)', () => {
  it('the turn applied stays applied when the panel opens again, the map read again', async () => {
    const { sent, editor, context, view } = await mount();
    await userEvent.click(apply());
    await screen.findByTestId('assistant-notes-applied');
    expect([context.store.getState().outcomes[7], editor.store.getState().map?.name]).toEqual(['applied', 'Visites relues']);
    view.unmount();
    render(<SheetNotesReply reply={replyOf(notesOf())} context={context} turnId={7} />);
    expect(screen.getByTestId('assistant-notes-applied')).toBeInTheDocument();
    expect(screen.queryByTestId('assistant-notes-apply')).toBeNull();
    expect(screen.getAllByTestId('assistant-notes-take').every((input) => (input as HTMLInputElement).disabled)).toBe(true);
    expect(callsTo(sent, 'PUT', SHEET)).toHaveLength(1);
  });

  it('no review without its view, and no button to apply without a map', async () => {
    const { context } = await mount();
    const empty = render(<SheetNotesReply reply={replyOf(null)} context={context} turnId={9} />);
    expect(empty.container).toBeEmptyDOMElement();
    const home = render(<SheetNotesReply reply={replyOf(notesOf())} context={{ ...context, sheetNotes: undefined }} turnId={10} />);
    expect(within(home.container).getByTestId('assistant-sheet-notes')).toBeInTheDocument();
    expect(within(home.container).queryByTestId('assistant-notes-apply')).toBeNull();
  });
});

describe('the middle dots of the sheet proposed and of the cost, by the language of the screen (task 2.22, reprise c)', () => {
  afterEach(async () => {
    await i18next.changeLanguage('fr');
  });

  const COST = { model: 'claude-opus-5-5', input_tokens: 1200, cache_read_tokens: 0, cache_write_tokens: 0, output_tokens: 300, estimated_usd: 0.125 };
  /** The amount as the language writes it, its own spaces included: the number is not the matter here. */
  const dollars = (language: string) => new Intl.NumberFormat(language, { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 3 }).format(0.125);

  /** The procedure the sheet read has, two lines; the tool and the nature of the line proposed; the cost of a turn after it. */
  async function dots(): Promise<(string | null | undefined)[]> {
    const current = contentOf({ actor: 'Commercial', procedure: [{ text: 'Ouvrir la demande', tool: null, nature: null }, { text: 'Classer', tool: null, nature: null }] });
    const { context } = await mount(notesOf({ current }));
    const procedure = line('procedure');
    render(<ReplyCard turn={{ kind: 'reply', id: 8, reply: replyOf(null), cost: COST, elapsed: 0, pasted: true }} context={context} />);
    return [within(procedure).getByTestId('assistant-notes-current').textContent, procedure.querySelector('.notes-procedure .field-hint')?.textContent,
      screen.getByTestId('assistant-cost').textContent];
  }

  it('a middle dot between spaces in French, as the 3.5 wrote them', async () => {
    expect(await dots()).toEqual(['Actuel : Ouvrir la demande · Classer', 'Calc · Contrôler', `1200 jetons envoyés, dont 0 lus en cache, 300 reçus · claude-opus-5-5 · ≈ ${dollars('fr')}`]);
  });

  it('the Japanese middle dot without a space in Japanese', async () => {
    await loadLanguage('ja');
    await i18next.changeLanguage('ja');
    expect(await dots()).toEqual(['現在：Ouvrir la demande・Classer', 'Calc・確認', `送信 1200 トークン（うちキャッシュから 0）、受信 300 トークン・claude-opus-5-5・≈ ${dollars('ja')}`]);
  });
});
