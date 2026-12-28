// pmapCode.test.tsx
// The code proposed at the opening of a file (decision 137, point 4; lot 1 of the 3.6, task 1.9): a file without code asks the host for the code of the name read, the same proposal as for a new project of that name, PROC then PROCA for a name without Latin letter, PROC for a mixed name; a table or a Mermaid by the name its conversion wrote; a code written in the file kept, a code in full width read as absent, as the host reads it; a proposal shown only for the name that produced it; a code typed never replaced; a .pmap without project name without proposal. Japanese and Chinese names; French files unchanged.

import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { KeyboardProvider } from '../../../shared/keyboard/KeyboardContext.tsx';
import { PMAP_FORMAT } from '../../../shared/pmap.ts';
import { callsTo, fakeApi, heldReply, type FakeRoutes, type SentCall } from '../../../test/fakeApi.ts';
import { CODE_PROPOSAL_DELAY_MS, useCodeProposal } from '../useCodeProposal.ts';
import { OpenPmapDialog } from './OpenPmapDialog.tsx';
import { headerOf } from './pmapText.ts';

const PROPOSAL = 'POST /api/projects/code-proposal';
const IMPORT = 'POST /api/projects/import-pmap';
const answer = (code: string | null) => ({ json: { code } });
const OPENED = { json: { id: 'p-new', code: 'NEW', root_map_id: 'm-new', maps: 1, lanes: 1, steps: 1, flows: 0, sheets: 0, uncertainties: [], remote_locations: 0 }, status: 201 };

/** The text of a .pmap whose project carries what is given. */
const pmapOf = (project: Record<string, unknown>): string => JSON.stringify({ format: PMAP_FORMAT, version: '1.1', project, maps: [] });

const box = (key: string) => screen.getByRole<HTMLInputElement>('textbox', { name: i18next.t(key) });
const codeField = () => box('project.code');
const nameField = () => box('files.name');
const paste = (project: Record<string, unknown>) => { fireEvent.change(box('files.or_paste'), { target: { value: pmapOf(project) } }); };
const openButton = () => screen.getByRole('button', { name: i18next.t('files.open_button') });

/** The dialog of the opening, the host answering by the routes given. */
function openDialog(routes: FakeRoutes, content?: string): SentCall[] {
  const sent = fakeApi(routes);
  render(<KeyboardProvider><OpenPmapDialog onClose={vi.fn()} content={content} /></KeyboardProvider>);
  return sent;
}

const asked = (sent: readonly SentCall[]) => callsTo(sent, 'POST', '/api/projects/code-proposal').map((call) => call.body);
const imported = (sent: readonly SentCall[]) => callsTo(sent, 'POST', '/api/projects/import-pmap').map((call) => call.body);

/** A check that waits for the host, with room for a loaded computer. */
const settled = (check: () => void) => waitFor(check, { timeout: 5_000 });

/** Twice the pause of the proposal, in real time: a request that was to be sent has been sent. */
const pastTheDelay = () => act(() => new Promise<void>((resolve) => { setTimeout(resolve, CODE_PROPOSAL_DELAY_MS * 2); }));

/** « Ouvrir » clicked: what the opening sent. */
async function opened(sent: readonly SentCall[]): Promise<unknown> {
  await userEvent.click(openButton());
  await settled(() => { expect(imported(sent)).toHaveLength(1); });
  return imported(sent)[0];
}

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('a file without code (decision 137, point 4)', () => {
  it('a file without code proposes the code of its project name, as a new project does', async () => {
    const sent = openDialog({ [PROPOSAL]: answer('VISITE'), [IMPORT]: OPENED });
    paste({ name: 'Visites' });
    expect(codeField()).toHaveValue('');
    await settled(() => { expect(codeField()).toHaveValue('VISITE'); });
    expect(codeField()).toHaveAccessibleDescription(i18next.t('project.code_proposed'));
    expect(asked(sent)).toEqual([{ name: 'Visites' }]);
    expect(await opened(sent)).toMatchObject({ code: 'VISITE', name: 'Visites' });
  });

  it('a proposal of the assistant without code, given to the dialog, proposes the code of its project name too', async () => {
    const sent = openDialog({ [PROPOSAL]: answer('LEAVE') }, pmapOf({ name: 'Leave requests' }));
    await settled(() => { expect(codeField()).toHaveValue('LEAVE'); });
    expect(asked(sent)).toEqual([{ name: 'Leave requests' }]);
  });

  it('a file without code whose name carries no Latin letter receives PROC, the code the host proposes for a new project of that name', async () => {
    const sent = openDialog({ [PROPOSAL]: answer('PROC'), [IMPORT]: OPENED });
    paste({ name: '発注' });
    await settled(() => { expect(codeField()).toHaveValue('PROC'); });
    expect(codeField()).toHaveAccessibleDescription(i18next.t('project.code_proposed'));
    expect(asked(sent)).toEqual([{ name: '発注' }]);
    expect(await opened(sent)).toMatchObject({ code: 'PROC', name: '発注' });
  });

  it('a second file without code named in another script receives PROCA, the next free code, once PROC is taken by the first', async () => {
    const sent = openDialog({ [PROPOSAL]: [answer('PROC'), answer('PROCA')], [IMPORT]: OPENED });
    paste({ name: '発注' });
    await settled(() => { expect(codeField()).toHaveValue('PROC'); });
    expect(await opened(sent)).toMatchObject({ code: 'PROC' });
    cleanup();
    // PROC is now a live project: the host makes the same proposal free by the rule of the trash (decision 137, point 3).
    const again = openDialog({ [PROPOSAL]: answer('PROCA'), [IMPORT]: OPENED });
    paste({ name: '请假流程' });
    await settled(() => { expect(codeField()).toHaveValue('PROCA'); });
    expect(asked(again)).toEqual([{ name: '请假流程' }]);
    expect(await opened(again)).toMatchObject({ code: 'PROCA', name: '请假流程' });
  });

  it('a mixed name is sent whole, the same request as for a new project of that name, and receives PROC', async () => {
    for (const name of ['受注 A1', '2026 年度', '审批 B2B']) {
      const sent = openDialog({ [PROPOSAL]: answer('PROC') });
      paste({ name });
      await settled(() => { expect(codeField()).toHaveValue('PROC'); });
      const created = fakeApi({ [PROPOSAL]: answer('PROC') });
      const proposal = renderHook(() => useCodeProposal(name));
      await settled(() => { expect(proposal.result.current.code).toBe('PROC'); });
      expect([name, asked(sent)]).toEqual([name, asked(created)]);
      expect(asked(sent)).toEqual([{ name }]);
      cleanup();
    }
  });
});

describe('the name read (decision 137, point 4)', () => {
  it('a file named RH or 2026 asks the same route and receives no proposal: the field stays empty, to be typed', async () => {
    // The host leaves these names without proposal (decision 137, point 2), held by its own tests; here, what is sent and shown.
    const sent = openDialog({ [PROPOSAL]: answer(null) });
    paste({ name: 'RH' });
    await settled(() => { expect(asked(sent)).toHaveLength(1); });
    paste({ name: '2026' });
    await settled(() => { expect(asked(sent)).toHaveLength(2); });
    await pastTheDelay();
    expect([asked(sent), codeField().value]).toEqual([[{ name: 'RH' }, { name: '2026' }], '']);
    expect(codeField()).toHaveAccessibleDescription(i18next.t('project.code_help'));
  });

  it('a table or a Mermaid file proposes from the name its conversion wrote, the file name or the default name', async () => {
    const sent = openDialog({ [PROPOSAL]: [answer('PROC'), answer('PROCA'), answer('PROIMP'), answer('CONGES')] });
    const user = userEvent.setup({ applyAccept: false });
    const files = [
      new File(['ID;Étape;Couloir;Suivant\n1;受付;窓口;2\n2;確認;窓口;\n'], '発注一覧.csv', { type: 'text/csv' }),
      new File(['flowchart LR\n  A[申请] --> B[审核]\n'], '请假.mmd', { type: 'text/plain' }),
      new File(['ID;Étape;Couloir;Suivant\n1;Saisir;Demandeur;\n'], '.csv', { type: 'text/csv' }),
      new File(['flowchart LR\n  A[Saisir] --> B[Valider]\n'], 'conges.mmd', { type: 'text/plain' }),
    ];
    const names = ['発注一覧', '请假', i18next.t('files.table.default_project'), 'conges'];
    const codes = ['PROC', 'PROCA', 'PROIMP', 'CONGES'];
    for (const [index, file] of files.entries()) {
      await user.upload(screen.getByTestId('open-pmap-file'), file);
      await settled(() => { expect(nameField()).toHaveValue(names[index]); });
      await settled(() => { expect(codeField()).toHaveValue(codes[index]); });
    }
    expect(asked(sent)).toEqual(names.map((name) => ({ name })));
  });

  it('the name read is the one sent for the proposal, and the code of the host is shown', async () => {
    const sent = openDialog({ [PROPOSAL]: answer('PROC'), [IMPORT]: OPENED });
    paste({ name: '  请假流程  ' });
    await settled(() => { expect(codeField()).toHaveValue('PROC'); });
    expect(asked(sent)).toEqual([{ name: '请假流程' }]);
    // The name changed in the dialog is not a name read: no request, the code stays (decision 137, point 4).
    fireEvent.change(nameField(), { target: { value: 'Congés' } });
    await pastTheDelay();
    expect([asked(sent), codeField().value]).toEqual([[{ name: '请假流程' }], 'PROC']);
    expect(await opened(sent)).toMatchObject({ code: 'PROC', name: 'Congés' });
  });

  it('the help that says the code is proposed from the name falls as soon as the name of the field is no longer the name read', async () => {
    openDialog({ [PROPOSAL]: answer('PROC') });
    paste({ name: '発注' });
    await settled(() => { expect(codeField()).toHaveValue('PROC'); });
    expect(codeField()).toHaveAccessibleDescription(i18next.t('project.code_proposed'));
    fireEvent.change(nameField(), { target: { value: '受注' } });
    expect(codeField()).toHaveValue('PROC');
    expect(codeField()).toHaveAccessibleDescription(i18next.t('project.code_help'));
    // The name read given back, blanks around it, the help says so again.
    fireEvent.change(nameField(), { target: { value: ' 発注 ' } });
    expect(codeField()).toHaveAccessibleDescription(i18next.t('project.code_proposed'));
  });

  it('a .pmap without project name has no proposal', async () => {
    const sent = openDialog({ [PROPOSAL]: answer('PROC') });
    paste({});
    await pastTheDelay();
    paste({ name: '   ' });
    await pastTheDelay();
    // A name typed in the dialog is not read in the file: still no proposal.
    fireEvent.change(nameField(), { target: { value: '発注' } });
    await pastTheDelay();
    expect([asked(sent), codeField().value]).toEqual([[], '']);
    expect(codeField()).toHaveAccessibleDescription(i18next.t('project.code_help'));
  });
});

describe('a code written in the file (B-1.6-08)', () => {
  it('a code written in the file is kept and never replaced by a proposal', async () => {
    const sent = openDialog({ [PROPOSAL]: answer('OTHER'), [IMPORT]: OPENED });
    paste({ code: 'VIS', name: 'Visites' });
    expect(codeField()).toHaveValue('VIS');
    await pastTheDelay();
    paste({ code: 'HAC', name: '発注' });
    await pastTheDelay();
    expect([asked(sent), codeField().value]).toEqual([[], 'HAC']);
    expect(codeField()).toHaveAccessibleDescription(i18next.t('project.code_help'));
    expect(await opened(sent)).toMatchObject({ code: 'HAC', name: '発注' });
  });

  it('a code written in full width in the file is read as absent, as the host reads it: the proposal of its name is shown and sent; typed in the field, it is folded', async () => {
    const sent = openDialog({ [PROPOSAL]: [answer('PROC'), answer('PROCA')], [IMPORT]: OPENED });
    paste({ code: 'ＫＡＩＺＥＮ', name: '改善活动' });
    expect(codeField()).toHaveValue('');
    await settled(() => { expect(codeField()).toHaveValue('PROC'); });
    expect(codeField()).toHaveAccessibleDescription(i18next.t('project.code_proposed'));
    paste({ code: 'ｋａｉｚｅｎ', name: '改善' });
    await settled(() => { expect(codeField()).toHaveValue('PROCA'); });
    expect(asked(sent)).toEqual([{ name: '改善活动' }, { name: '改善' }]);
    // Typed in the field in full width, the code is folded by the typing (decision 153), and it is the one sent.
    fireEvent.change(codeField(), { target: { value: 'ＫＡＩＺＥＮ' } });
    expect(codeField()).toHaveValue('KAIZEN');
    expect(await opened(sent)).toMatchObject({ code: 'KAIZEN', name: '改善' });
  });

  it('a code of two full width letters is read as absent too: the proposal of its name is shown and sent', async () => {
    const sent = openDialog({ [PROPOSAL]: answer('PROC'), [IMPORT]: OPENED });
    paste({ code: 'ｋａ', name: '改善' });
    expect(codeField()).toHaveValue('');
    await settled(() => { expect(codeField()).toHaveValue('PROC'); });
    expect(codeField()).toHaveAccessibleDescription(i18next.t('project.code_proposed'));
    expect(asked(sent)).toEqual([{ name: '改善' }]);
    expect(await opened(sent)).toMatchObject({ code: 'PROC', name: '改善' });
  });

  it('the code of a file is read as the host reads it: a code in full width is absent, as a malformed code in ASCII', () => {
    const codeOf = (code: string) => headerOf(JSON.stringify({ project: { code, name: 'X' } })).code;
    // KAIZEN, kaizen and ka in full width, K-A-I with full width hyphens, circled letters, half width katakana.
    expect(['ＫＡＩＺＥＮ', 'ｋａｉｚｅｎ', 'ｋａ', 'Ｋ－Ａ－Ｉ', 'ⒶⒷⒸ', 'ｶｲｾﾞﾝ'].map(codeOf)).toEqual(['', '', '', '', '', '']);
    // A code in ASCII: the 3.5 rule, unchanged.
    expect(['VIS', 'vis', 'VIS-2', 'VISITES', 'AB'].map(codeOf)).toEqual(['VIS', '', '', '', '']);
  });
});

describe('a proposal tied to the name that produced it (task 1.9 r1)', () => {
  it('a second file without code never shows nor sends the code proposed for the first, while its own request is out', async () => {
    const held = heldReply();
    const sent = openDialog({ [PROPOSAL]: [answer('VISITE'), held.reply, answer(null)], [IMPORT]: OPENED });
    paste({ name: 'Visites' });
    await settled(() => { expect(codeField()).toHaveValue('VISITE'); });
    paste({ name: '発注' });
    expect(codeField()).toHaveValue('');
    expect(openButton()).toBeDisabled();
    await pastTheDelay();
    expect(asked(sent)).toEqual([{ name: 'Visites' }, { name: '発注' }]);
    expect(codeField()).toHaveValue('');
    expect(openButton()).toBeDisabled();
    await act(async () => { held.give(answer('PROC')); await Promise.resolve(); });
    await settled(() => { expect(codeField()).toHaveValue('PROC'); });
    // A name the host leaves without proposal never shows the code of the name before.
    paste({ name: 'RH' });
    expect(codeField()).toHaveValue('');
    expect(openButton()).toBeDisabled();
    await settled(() => { expect(asked(sent)).toHaveLength(3); });
    await pastTheDelay();
    expect(codeField()).toHaveValue('');
    expect(openButton()).toBeDisabled();
    expect(imported(sent)).toEqual([]);
  });
});

describe('a code typed by the person (B-1.6-09)', () => {
  it('a code typed by the person is never replaced', async () => {
    const held = heldReply();
    const sent = openDialog({ [PROPOSAL]: held.reply });
    paste({ name: '発注' });
    await settled(() => { expect(asked(sent)).toHaveLength(1); });
    fireEvent.change(codeField(), { target: { value: 'kai' } });
    await act(async () => { held.give(answer('PROC')); await Promise.resolve(); });
    await pastTheDelay();
    expect(codeField()).toHaveValue('KAI');
    paste({ name: '请假流程' });
    paste({ code: 'VIS', name: 'Visites' });
    await pastTheDelay();
    expect([asked(sent), codeField().value]).toEqual([[{ name: '発注' }], 'KAI']);
    // Emptied by the person, the field stays empty for the next files too, as before.
    fireEvent.change(codeField(), { target: { value: '' } });
    paste({ name: '受注' });
    paste({ code: 'HAC', name: '発注' });
    await pastTheDelay();
    expect([asked(sent), codeField().value]).toEqual([[{ name: '発注' }], '']);
  });

  it('a composition begun in the code field is a typing of the person: before the proposal the host is not asked, after it the proposal becomes the code of the person', async () => {
    const sent = openDialog({ [PROPOSAL]: answer('PROC') });
    paste({ name: '発注' });
    fireEvent.compositionStart(codeField());
    fireEvent.change(codeField(), { target: { value: 'かい' } });
    await pastTheDelay();
    expect([asked(sent), codeField().value]).toEqual([[], 'かい']);
    fireEvent.compositionEnd(codeField(), { data: 'かい' });
    expect(codeField()).toHaveValue('');
    cleanup();
    // A Chinese composition after the code proposed: the code stays, and the next file asks nothing.
    const again = openDialog({ [PROPOSAL]: answer('PROC') });
    paste({ name: '请假流程' });
    await settled(() => { expect(codeField()).toHaveValue('PROC'); });
    fireEvent.compositionStart(codeField());
    fireEvent.change(codeField(), { target: { value: 'PROC改善' } });
    fireEvent.compositionEnd(codeField(), { data: '改善' });
    paste({ name: '审批流程' });
    await pastTheDelay();
    expect([asked(again), codeField().value]).toEqual([[{ name: '请假流程' }], 'PROC']);
  });
});
