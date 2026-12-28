// improvementSheetDialog.test.tsx
// « Feuille de synthèse… » of the File menu (§ 2.9 of the lot 6): its entry after the PDF of the project for every member; the states before in their order, each with its date, the origin chosen by default; the paper; the currency and the rate, offered with a currency only, said not used when empty, zero or negative, kept by the browser and read again, in no request; the sign-off block; the qualitative effect bounded and greyed for none; the progress, Cancel and Escape; the refusal said in the dialog; a project without any state before, Escape while the list is read; a rate typed with a comma or in wide digits, as the field takes it today.

import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import t5fr from '../../../shared/i18n/fragments/36-lot6-t5.fr.json';
import t7fr from '../../../shared/i18n/fragments/36-lot6-t7.fr.json';
import { menuItemsOf } from '../../../shared/commands/commands.ts';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { captureDownloads } from '../../../test/downloads.ts';
import { memoryStorage, renderMapScreen, sourceOf } from '../../../test/editor.tsx';
import { editorOf } from '../../../test/editorStore.ts';
import { fakeApi, heldReply, type FakeRoutes, type SentCall } from '../../../test/fakeApi.ts';
import { chooseFileEntry } from '../../../test/fileMenu.ts';
import { SHEET_PROJECT, milestoneComparison, photoOf, referenceOf, snapshotsOf } from '../../../test/improvementSheet.ts';
import { MAP_ID, PROJECT_ID, sampleMap } from '../../../test/maps.ts';
import { AFTER_WORKSHOP, BEFORE_WORKSHOP, ORIGIN, milestonesOf } from '../../../test/milestones.ts';
import { snapshotDate } from '../model/snapshots.ts';
import { beforeChoices, exportImprovementSheet, type ImprovementSheetAsk, type ImprovementSheetOutcome, type ImprovementSheetRun } from '../state/actions/improvementSheet.ts';
import { contextOf, type MapContext } from '../state/commands/context.ts';
import { FILE_MENU, MAP_COMMANDS } from '../state/commands/mapCommands.ts';
import { createMapEditor, type MapEditor } from '../state/editor.ts';
import type { PreferenceStorage } from '../state/preferences.ts';

// The task kept as it is for the readings of the states before and their names; its export held by each test, or run for the abandon.
vi.mock('../state/actions/improvementSheet.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('../state/actions/improvementSheet.ts')>();
  return { ...real, beforeChoices: vi.fn(real.beforeChoices), exportImprovementSheet: vi.fn(real.exportImprovementSheet) };
});

/** What a call of the task was given, and how to end it. */
interface Pending {
  readonly ask: ImprovementSheetAsk;
  readonly run: ImprovementSheetRun;
  readonly end: (outcome: ImprovementSheetOutcome) => void;
}

let pending: Pending | null = null;
let sent: SentCall[] = [];

const PROJECT = `/api/projects/${PROJECT_ID}`;
const LATER_PHOTO = photoOf({ id: '0193e000-0000-7000-8000-00000000d003', label: 'Après l’atelier', created_at: '2026-11-29T09:00:00Z' });

/** The host: the milestones of a target state in a mixed order (a milestone, the origin, a later milestone), its reference and two photos. */
const ROUTES: FakeRoutes = {
  [`GET ${PROJECT}/milestones`]: { json: milestonesOf({ milestones: [BEFORE_WORKSHOP, ORIGIN, AFTER_WORKSHOP] }) },
  [`GET ${PROJECT}/snapshots`]: { json: snapshotsOf({ baseline: referenceOf(null), photos: [photoOf(), LATER_PHOTO] }) },
};

beforeAll(() => {
  // The texts of the lot, as the French file will carry them once its fragments are merged.
  for (const fragment of [t5fr, t7fr]) i18next.addResourceBundle('fr', 'translation', fragment, true, true);
});

beforeEach(async () => {
  await i18next.changeLanguage('fr');
  pending = null;
  vi.mocked(exportImprovementSheet).mockReset();
  vi.mocked(exportImprovementSheet).mockImplementation((_editor, ask, run) => new Promise<ImprovementSheetOutcome>((resolve) => {
    pending = { ask, run, end: resolve };
  }));
  sent = fakeApi(ROUTES);
});

const TITLE = 'Feuille de synthèse d’une amélioration';

/** The dialog opened from the File menu, its states before read. */
async function sheetDialog(storage: PreferenceStorage = memoryStorage()): Promise<{ editor: MapEditor; dialog: HTMLElement }> {
  const editor = createMapEditor({ source: sourceOf(sampleMap()), storage, admin: true });
  renderMapScreen({ mapId: MAP_ID, editor });
  await screen.findByTestId('map-canvas');
  act(() => {
    editor.floating.getState().open({ kind: 'menu', target: { kind: 'file' }, at: { x: 10, y: 40 } });
  });
  await chooseFileEntry('file.improvement-sheet');
  const dialog = screen.getByRole('dialog', { name: TITLE });
  await within(dialog).findByRole('option', { name: noneLabel() });
  return { editor, dialog };
}

const noneLabel = () => 'Aucun : proposition d’amélioration';
const select = (dialog: HTMLElement, name: string) => within(dialog).getByRole<HTMLSelectElement>('combobox', { name });
const rateOf = (dialog: HTMLElement) => within(dialog).getByRole<HTMLInputElement>('spinbutton', { name: 'Taux horaire' });
const effectOf = (dialog: HTMLElement) => within(dialog).getByRole<HTMLTextAreaElement>('textbox', { name: 'Effet qualitatif (facultatif)' });
const create = (dialog: HTMLElement) => userEvent.click(within(dialog).getByRole('button', { name: 'Créer le PDF' }));
const UNUSED = 'Taux non retenu : il doit être plus grand que zéro.';
const swiss = () => new Intl.DisplayNames(['fr'], { type: 'currency' }).of('CHF') ?? '';

describe('the entry of the File menu', () => {
  it('the command follows the PDF of the project in the Project group, for every member', async () => {
    const roles = (['facilitator', 'contributor', 'reader'] as const).map((role) => sampleMap({ rights: { structure: role === 'facilitator', role } }));
    for (const map of roles) {
      for (const shown of [true, false]) {
        const { editor } = await editorOf(map);
        // On the map and in the view in BPMN 2.0: no canvas is read.
        if (shown) editor.canvas.show({ element: document.createElement('div'), bounds: null });
        const items = menuItemsOf(MAP_COMMANDS, FILE_MENU, contextOf(editor, null) as MapContext);
        const ids = items.map((item) => item.id);
        expect(ids.indexOf('file.improvement-sheet') - ids.indexOf('file.project-pdf')).toBe(1);
        const entry = items.find((item) => item.id === 'file.improvement-sheet');
        expect([i18next.t(entry?.label ?? ''), entry?.disabled ?? false]).toEqual(['Feuille de synthèse…', false]);
      }
    }
  });

  it('opens the dialog with its help, A3 chosen, the sign-off block unticked and the effect empty', async () => {
    const { dialog } = await sheetDialog();
    expect(within(dialog).getByText('Une page qui résume l’amélioration : état des lieux, mesures, effet, suite.')).toBeInTheDocument();
    expect([within(dialog).getByRole('radio', { name: 'A3 paysage' }), within(dialog).getByRole('radio', { name: 'A4 paysage' })].map((radio) => (radio as HTMLInputElement).checked)).toEqual([true, false]);
    expect(within(dialog).getByRole<HTMLInputElement>('checkbox', { name: 'Avec un cartouche à signer' }).checked).toBe(false);
    expect(effectOf(dialog).value).toBe('');
  });
});

describe('the state before', () => {
  it('the before states come in order, the origin first and chosen by default, each with its date, under Milestones and Photos', async () => {
    const { dialog } = await sheetDialog();
    const list = select(dialog, 'État d’avant');
    const date = (at: string) => snapshotDate(at, 'fr');
    const groups = [...list.querySelectorAll('optgroup')].map((group) => [group.label, [...group.querySelectorAll('option')].map((option) => option.textContent)]);
    expect(groups).toEqual([
      ['Jalons', [`État d’origine du ${date(ORIGIN.created_at)}`, `Après l’atelier du ${date(AFTER_WORKSHOP.created_at)}`, `Avant l’atelier du ${date(BEFORE_WORKSHOP.created_at)}`]],
      ['Photos', [`Référence : « État de la source », ${date(referenceOf(null).created_at)}`, `Photo « Après l’atelier » du ${date(LATER_PHOTO.created_at)}`, `Photo « Avant l’atelier » du ${date(photoOf().created_at)}`]],
    ]);
    // None last, out of the groups, said under the list; the origin chosen.
    expect([...list.options].at(-1)?.textContent).toBe(noneLabel());
    expect(list.selectedOptions[0]?.textContent).toBe(`État d’origine du ${date(ORIGIN.created_at)}`);
    expect(within(dialog).getByText('Sans état d’avant, la feuille s’arrête aux mesures.')).toBeInTheDocument();
    await create(dialog);
    expect(pending?.ask.before).toEqual({ kind: 'milestone', id: ORIGIN.id });
  });

  it('without an origin the latest milestone is chosen; a photo chosen is asked as a photo', async () => {
    sent = fakeApi({ ...ROUTES, [`GET ${PROJECT}/milestones`]: { json: milestonesOf() } });
    const { dialog } = await sheetDialog();
    const list = select(dialog, 'État d’avant');
    expect(list.selectedOptions[0]?.textContent).toBe(`Après l’atelier du ${snapshotDate(AFTER_WORKSHOP.created_at, 'fr')}`);
    await userEvent.selectOptions(list, `photo:${LATER_PHOTO.id}`);
    await create(dialog);
    expect(pending?.ask.before).toEqual({ kind: 'photo', id: LATER_PHOTO.id });
  });

  it('says the states are read, then, when they cannot be, the error and none alone', async () => {
    const held = heldReply();
    sent = fakeApi({ ...ROUTES, [`GET ${PROJECT}/snapshots`]: held.reply });
    const editor = createMapEditor({ source: sourceOf(sampleMap()), storage: memoryStorage(), admin: true });
    renderMapScreen({ mapId: MAP_ID, editor });
    await screen.findByTestId('map-canvas');
    act(() => {
      editor.floating.getState().open({ kind: 'improvement-sheet' });
    });
    const dialog = screen.getByRole('dialog', { name: TITLE });
    expect(within(dialog).getByText('Lecture des états…')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Créer le PDF' })).toBeDisabled();
    await act(async () => {
      held.give({ refused: 403, code: 'ACCES_REFUSE', message: 'Accès refusé.' });
      await Promise.resolve();
    });
    await within(dialog).findByRole('alert');
    expect([...select(dialog, 'État d’avant').options].map((option) => option.textContent)).toEqual([noneLabel()]);
    await create(dialog);
    expect(pending?.ask.before).toEqual({ kind: 'none' });
  });
});

describe('the currency and the rate', () => {
  it('a rate is offered only with a currency', async () => {
    const { dialog } = await sheetDialog();
    const currency = select(dialog, 'Monnaie');
    expect([currency.options[0]?.textContent, currency.value, rateOf(dialog).disabled]).toEqual(['Aucune', '', true]);
    // The currencies of the browser, each named in the language of the interface.
    expect(currency.options.length).toBeGreaterThan(100);
    expect([...currency.options].find((option) => option.value === 'CHF')?.textContent).toBe(swiss());
    await userEvent.selectOptions(currency, 'CHF');
    expect(rateOf(dialog).disabled).toBe(false);
    await userEvent.selectOptions(currency, '');
    expect(rateOf(dialog).disabled).toBe(true);
    expect(within(dialog).queryByText(UNUSED)).toBeNull();
    await create(dialog);
    expect([pending?.ask.rate, pending?.ask.currency]).toEqual([null, null]);
  });

  it('a rate empty, zero or negative is said not used', async () => {
    const { dialog } = await sheetDialog();
    await userEvent.selectOptions(select(dialog, 'Monnaie'), 'CHF');
    expect(rateOf(dialog)).toHaveAccessibleDescription(expect.stringContaining(UNUSED));
    for (const typed of ['0', '-3']) {
      await userEvent.clear(rateOf(dialog));
      await userEvent.type(rateOf(dialog), typed);
      expect(within(dialog).getByText(UNUSED)).toBeInTheDocument();
    }
    await create(dialog);
    expect([pending?.ask.rate, pending?.ask.currency]).toEqual([null, 'CHF']);
    act(() => {
      pending?.end({ kind: 'done' });
    });
  });

  it('a rate above zero with a currency is used, nothing said under it', async () => {
    const { dialog } = await sheetDialog();
    await userEvent.selectOptions(select(dialog, 'Monnaie'), 'CHF');
    await userEvent.type(rateOf(dialog), '87.65');
    expect(within(dialog).queryByText(UNUSED)).toBeNull();
    await create(dialog);
    expect([pending?.ask.rate, pending?.ask.currency]).toEqual([87.65, 'CHF']);
  });

  it('the rate and the currency are kept by the browser and no request carries them', async () => {
    const storage = memoryStorage();
    const { editor, dialog } = await sheetDialog(storage);
    await userEvent.selectOptions(select(dialog, 'Monnaie'), 'CHF');
    await userEvent.type(rateOf(dialog), '87.65');
    await userEvent.click(within(dialog).getByRole('radio', { name: 'A4 paysage' }));
    await userEvent.click(within(dialog).getByRole('checkbox', { name: 'Avec un cartouche à signer' }));
    await userEvent.type(effectOf(dialog), 'Moins de relances.');
    await create(dialog);
    expect([storage.written.get('app.improvementRate'), storage.written.get('app.improvementCurrency')]).toEqual(['87.65', 'CHF']);
    expect(sent.map((call) => `${call.path}?${call.query.toString()} ${JSON.stringify(call.body ?? null)}`).filter((text) => /87|CHF/.test(text))).toEqual([]);
    await act(async () => {
      pending?.end({ kind: 'done' });
      await Promise.resolve();
    });
    // Read again at the opening; the paper, the sign-off block and the effect are not kept.
    act(() => {
      editor.floating.getState().open({ kind: 'improvement-sheet' });
    });
    const again = screen.getByRole('dialog', { name: TITLE });
    await within(again).findByRole('option', { name: noneLabel() });
    expect([select(again, 'Monnaie').value, rateOf(again).value, within(again).getByRole<HTMLInputElement>('radio', { name: 'A3 paysage' }).checked]).toEqual(['CHF', '87.65', true]);
    expect([within(again).getByRole<HTMLInputElement>('checkbox', { name: 'Avec un cartouche à signer' }).checked, effectOf(again).value]).toEqual([false, '']);
  });

  it('a rate and a currency kept before are shown at the opening and given to the task', async () => {
    const { dialog } = await sheetDialog(memoryStorage({ 'app.improvementRate': '50', 'app.improvementCurrency': 'EUR' }));
    expect([select(dialog, 'Monnaie').value, rateOf(dialog).value, rateOf(dialog).disabled]).toEqual(['EUR', '50', false]);
    await create(dialog);
    expect(pending?.ask).toEqual({ before: { kind: 'milestone', id: ORIGIN.id }, paper: 'a3', signoff: false, rate: 50, currency: 'EUR', qualitative: '' });
  });
});

describe('the qualitative effect', () => {
  it('the qualitative effect stops at four hundred characters and is greyed for none', async () => {
    const { dialog } = await sheetDialog();
    await userEvent.click(effectOf(dialog));
    await userEvent.paste('é'.repeat(410));
    expect(effectOf(dialog).value).toHaveLength(400);
    await userEvent.selectOptions(select(dialog, 'État d’avant'), 'none');
    expect(effectOf(dialog).disabled).toBe(true);
    await create(dialog);
    expect([pending?.ask.before, pending?.ask.qualitative]).toEqual([{ kind: 'none' }, '']);
  });
});

/** The host of the export run for real: the project and its milestones, the comparison held until the test gives it. */
function heldExport(): { readonly give: () => void } {
  const held = heldReply();
  sent = fakeApi({
    ...ROUTES, [`GET ${PROJECT}`]: { json: { ...SHEET_PROJECT, id: PROJECT_ID } }, [`GET ${PROJECT}/comparison`]: held.reply,
  });
  return { give: () => { held.give({ json: milestoneComparison() }); } };
}

describe('the task', () => {
  it('Create the PDF greys the fields and shows the progress and Cancel, then closes when the file is made', async () => {
    const { dialog } = await sheetDialog();
    await create(dialog);
    expect(within(dialog).queryByRole('button', { name: 'Créer le PDF' })).toBeNull();
    expect([...within(dialog).getAllByRole('combobox'), ...within(dialog).getAllByRole('radio'), within(dialog).getByRole('checkbox'), effectOf(dialog)].every((control) => (control as HTMLInputElement).disabled)).toBe(true);
    act(() => {
      pending?.run.progress('Lecture des états…');
    });
    expect([within(dialog).getByRole('progressbar', { name: 'Avancement' }), within(dialog).getByRole('status')].map((element) => element.textContent)).toEqual(['', 'Lecture des états…']);
    await act(async () => {
      pending?.end({ kind: 'done' });
      await Promise.resolve();
    });
    expect(screen.queryByRole('dialog', { name: TITLE })).toBeNull();
  });

  it('Escape and Cancel stop the task and nothing is saved', async () => {
    const { exportImprovementSheet: real } = await vi.importActual<typeof import('../state/actions/improvementSheet.ts')>('../state/actions/improvementSheet.ts');
    for (const stop of ['escape', 'cancel'] as const) {
      const downloads = captureDownloads();
      vi.mocked(exportImprovementSheet).mockImplementation(real);
      const host = heldExport();
      const { dialog } = await sheetDialog();
      await create(dialog);
      await vi.waitFor(() => {
        expect(sent.some((call) => call.path === `${PROJECT}/comparison`)).toBe(true);
      });
      const run = vi.mocked(exportImprovementSheet).mock.calls.at(-1)?.[2];
      if (stop === 'escape') await userEvent.keyboard('{Escape}');
      else await userEvent.click(within(dialog).getByRole('button', { name: 'Annuler' }));
      expect([run?.signal.aborted, screen.queryByRole('dialog', { name: TITLE })]).toEqual([true, null]);
      host.give();
      await expect(vi.mocked(exportImprovementSheet).mock.results.at(-1)?.value).resolves.toEqual({ kind: 'cancelled' });
      expect(downloads.files).toEqual([]);
      expect(sent.filter((call) => call.path.endsWith('/comparison/map'))).toEqual([]);
      downloads.restore();
      cleanup();
    }
  });

  it('Escape or Cancel with nothing running close without a task and keep nothing', async () => {
    for (const stop of ['escape', 'cancel'] as const) {
      const storage = memoryStorage();
      const { dialog } = await sheetDialog(storage);
      await userEvent.selectOptions(select(dialog, 'Monnaie'), 'CHF');
      if (stop === 'escape') await userEvent.keyboard('{Escape}');
      else await userEvent.click(within(dialog).getByRole('button', { name: 'Annuler' }));
      expect([screen.queryByRole('dialog', { name: TITLE }), [...storage.written.keys()]]).toEqual([null, []]);
      expect(exportImprovementSheet).not.toHaveBeenCalled();
      cleanup();
    }
  });

  it('another export running: the dialog says it, stays open and gives the fields back', async () => {
    const { dialog } = await sheetDialog();
    await create(dialog);
    await act(async () => {
      pending?.end({ kind: 'refused', message: 'Export en cours…' });
      await Promise.resolve();
    });
    expect(within(dialog).getByTestId('improvement-sheet-refusal')).toHaveTextContent('Export en cours…');
    expect(within(dialog).queryByRole('progressbar')).toBeNull();
    expect(within(dialog).getByRole('button', { name: 'Créer le PDF' })).toBeEnabled();
    expect(select(dialog, 'État d’avant').disabled).toBe(false);
  });
});

describe('the edges of the list of the states before', () => {
  it('a project without milestone, photo, reference or origin offers none alone, chosen, the effect greyed, nothing said wrong', async () => {
    sent = fakeApi({ [`GET ${PROJECT}/milestones`]: { json: milestonesOf({ milestones: [], count: 0 }) }, [`GET ${PROJECT}/snapshots`]: { json: snapshotsOf({ baseline: null, photos: [] }) } });
    const { dialog } = await sheetDialog();
    const list = select(dialog, 'État d’avant');
    expect([[...list.options].map((option) => option.textContent), list.querySelectorAll('optgroup').length, list.value]).toEqual([[noneLabel()], 0, 'none']);
    expect([effectOf(dialog).disabled, within(dialog).queryByRole('alert')]).toEqual([true, null]);
    await create(dialog);
    expect([pending?.ask.before, pending?.ask.qualitative]).toEqual([{ kind: 'none' }, '']);
  });

  it('Escape while the list is read abandons the reading, and nothing is shown after the closing', async () => {
    const held = heldReply();
    sent = fakeApi({ ...ROUTES, [`GET ${PROJECT}/snapshots`]: held.reply });
    const editor = createMapEditor({ source: sourceOf(sampleMap()), storage: memoryStorage(), admin: true });
    renderMapScreen({ mapId: MAP_ID, editor });
    await screen.findByTestId('map-canvas');
    act(() => {
      editor.floating.getState().open({ kind: 'improvement-sheet' });
    });
    const dialog = screen.getByRole('dialog', { name: TITLE });
    expect(within(dialog).getByText('Lecture des états…')).toBeInTheDocument();
    const reading = vi.mocked(beforeChoices).mock.calls.at(-1)?.[1];
    await userEvent.keyboard('{Escape}');
    expect([screen.queryByRole('dialog', { name: TITLE }), editor.floating.getState().floating, reading?.aborted]).toEqual([null, null, true]);
    const errors = vi.spyOn(console, 'error');
    await act(async () => {
      held.give({ json: snapshotsOf() });
      await Promise.resolve();
    });
    expect([screen.queryByRole('dialog', { name: TITLE }), screen.queryByText('Lecture des états…'), errors.mock.calls, exportImprovementSheet]).toEqual([null, null, [], expect.anything()]);
    expect(exportImprovementSheet).not.toHaveBeenCalled();
  });
});

describe('a rate typed in another form (what the field does today, the rule unchanged)', () => {
  it('a rate given with a comma or in wide digits is not used: the number field keeps no value it cannot read, said under the field, given as none, not kept', async () => {
    for (const typed of ['87,65', '８７']) {
      const storage = memoryStorage();
      const { dialog } = await sheetDialog(storage);
      await userEvent.selectOptions(select(dialog, 'Monnaie'), 'CHF');
      // The value given whole, as the browser gives it to the field; typed key by key in the tests, the comma would be dropped (87,65 read 8765).
      fireEvent.change(rateOf(dialog), { target: { value: typed } });
      expect([typed, rateOf(dialog).value, within(dialog).queryByText(UNUSED) !== null]).toEqual([typed, '', true]);
      await create(dialog);
      expect([pending?.ask.rate, pending?.ask.currency, storage.written.get('app.improvementRate'), storage.written.get('app.improvementCurrency')]).toEqual([null, 'CHF', '', 'CHF']);
      cleanup();
    }
  });
});
