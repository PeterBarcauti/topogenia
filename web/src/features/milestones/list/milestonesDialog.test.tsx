// milestonesDialog.test.tsx
// The dialog of the milestones (contract D, lot 6 A3): the list and the usage of the bounds, set, renamed and deleted by a facilitator with the version of the milestone, the origin never deleted, each refusal where it belongs, a reader who compares only, the entry of the File menu; the keyboard in the rename and the deletion (the focus given and given back, Escape closing the form alone).

import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { menuItemsOf } from '../../../shared/commands/commands.ts';
import { i18next, loadLanguage } from '../../../shared/i18n/i18n.ts';
import { KeyboardProvider } from '../../../shared/keyboard/KeyboardContext.tsx';
import { memoryStorage } from '../../../test/editor.tsx';
import { callsTo, fakeApi, type FakeReply, type FakeRoutes } from '../../../test/fakeApi.ts';
import { mapOf, sampleMap } from '../../../test/maps.ts';
import {
  ACH_PROJECT_ID, AFTER_WORKSHOP, AFTER_WORKSHOP_ID, AUTHOR_ID, BEFORE_WORKSHOP, BEFORE_WORKSHOP_ID, ORIGIN_ID, milestoneOf, milestonesOf, targetMilestones,
} from '../../../test/milestones.ts';
import { createMapEditor } from '../../map/state/editor.ts';
import { runMapCommand } from '../../map/state/EditorContext.tsx';
import { contextOf } from '../../map/state/commands/context.ts';
import { fileGroupOf } from '../../map/state/commands/fileMenu.ts';
import { FILE_MENU, MAP_COMMANDS } from '../../map/state/commands/mapCommands.ts';
import { CURRENT_STATE } from '../api/milestonesApi.ts';
import { comparisonView } from '../comparisonView.ts';
import { MilestonesDialog } from './MilestonesDialog.tsx';

type Role = 'facilitator' | 'contributor' | 'reader';

const LIST = `/api/projects/${ACH_PROJECT_ID}/milestones`;
const ONE = (id: string) => `${LIST}/${id}`;
const MEMBERS: FakeReply = { json: { id: ACH_PROJECT_ID, members: [{ user_id: AUTHOR_ID, login: 'camille', display_name: 'Camille', role: 'facilitator' }] } };

const achMap = (role: Role) => mapOf({ project_id: ACH_PROJECT_ID, project_code: 'ACH', rights: { structure: role === 'facilitator', role } });

function openDialog(routes: FakeRoutes, role: Role = 'facilitator', admin = false) {
  const sent = fakeApi({ [`GET /api/projects/${ACH_PROJECT_ID}`]: MEMBERS, [`GET ${LIST}`]: { json: milestonesOf() }, ...routes });
  const close = vi.fn();
  render(<KeyboardProvider><MilestonesDialog map={achMap(role)} admin={admin} onClose={close} /></KeyboardProvider>);
  return { sent, close, dialog: screen.getByRole('dialog', { name: 'Jalons de ACH' }) };
}

const lineOf = (id: string) => screen.findByTestId(`milestone-${id}`);
const field = (form: HTMLElement, name: string) => within(form).getByRole('textbox', { name });

beforeEach(async () => {
  await i18next.changeLanguage('fr');
  comparisonView.getState().close();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the list of the milestones (contract D 2.1)', () => {
  it('lists the milestones with their date, author, weight and the usage of the bounds', async () => {
    const { dialog } = openDialog({});
    const first = await lineOf(BEFORE_WORKSHOP_ID);
    expect(within(dialog).getByTestId('milestones-usage')).toHaveTextContent('2 sur 30 jalons, 626 Ko sur 100 Mo');
    expect(first).toHaveTextContent('Avant l’atelier');
    await waitFor(() => {
      expect(within(first).getByTestId(`milestone-by-${BEFORE_WORKSHOP_ID}`)).toHaveTextContent('26 nov. 2026, par Camille · 305 Ko');
    });
    expect(within(first).getByTestId(`milestone-note-${BEFORE_WORKSHOP_ID}`)).toHaveTextContent('État du processus avant l’atelier d’amélioration.');
    const second = await lineOf(AFTER_WORKSHOP_ID);
    expect(within(second).queryByTestId(`milestone-note-${AFTER_WORKSHOP_ID}`)).toBeNull();
    expect(screen.getAllByRole('listitem').map((item) => item.dataset.testid)).toEqual([`milestone-${BEFORE_WORKSHOP_ID}`, `milestone-${AFTER_WORKSHOP_ID}`]);
  });

  it('says « someone » for an author who is not among the members, and the badge of the origin', async () => {
    openDialog({ [`GET ${LIST}`]: { json: targetMilestones() }, [`GET /api/projects/${ACH_PROJECT_ID}`]: { refused: 404, code: 'INTROUVABLE' } });
    const origin = await lineOf(ORIGIN_ID);
    expect(within(origin).getByTestId(`milestone-origin-${ORIGIN_ID}`)).toHaveTextContent('Origine');
    expect(within(origin).getByTestId(`milestone-by-${ORIGIN_ID}`)).toHaveTextContent('par quelqu’un');
    expect(within(await lineOf(BEFORE_WORKSHOP_ID)).queryByTestId(`milestone-origin-${BEFORE_WORKSHOP_ID}`)).toBeNull();
  });

  it('says there is none', async () => {
    openDialog({ [`GET ${LIST}`]: { json: milestonesOf({ milestones: [], count: 0, content_bytes: 0 }) } });
    expect(await screen.findByTestId('milestones-none')).toHaveTextContent('Aucun jalon.');
  });
});

/** The list as the host gives it to a reader or a contributor (contract D section 8): the weights null, or not written at all. */
function withoutWeights(how: 'null' | 'absent'): unknown {
  const drop = (view: object) => Object.fromEntries(Object.entries(view).filter(([name]) => !name.startsWith('content_bytes')));
  const empty = (view: object) => ({ ...view, ...Object.fromEntries(Object.keys(view).filter((name) => name.startsWith('content_bytes')).map((name) => [name, null])) });
  const strip = how === 'null' ? empty : drop;
  const list = milestonesOf();
  return { ...strip(list), milestones: list.milestones.map(strip) };
}

describe('the weights, shown to the facilitator and the administrator only (R6, contract D section 8)', () => {
  it.each([['reader', 'null'], ['contributor', 'absent']] as const)('a %s whose weights are %s sees the count and the bound only, neither zero nor dash', async (role, how) => {
    const { dialog } = openDialog({ [`GET ${LIST}`]: { json: withoutWeights(how) } }, role);
    const first = await lineOf(BEFORE_WORKSHOP_ID);
    expect(within(dialog).getByTestId('milestones-usage').textContent).toBe('2 sur 30 jalons');
    await waitFor(() => {
      expect(within(first).getByTestId(`milestone-by-${BEFORE_WORKSHOP_ID}`).textContent).toBe('26 nov. 2026, par Camille');
    });
    expect(within(await lineOf(AFTER_WORKSHOP_ID)).getByTestId(`milestone-by-${AFTER_WORKSHOP_ID}`).textContent).toBe('28 nov. 2026, par Camille');
  });

  it('an administrator who is no member reads the weights the host gives', async () => {
    const { dialog } = openDialog({}, 'reader', true);
    const first = await lineOf(BEFORE_WORKSHOP_ID);
    expect(within(dialog).getByTestId('milestones-usage').textContent).toBe('2 sur 30 jalons, 626 Ko sur 100 Mo');
    await waitFor(() => {
      expect(within(first).getByTestId(`milestone-by-${BEFORE_WORKSHOP_ID}`).textContent).toBe('26 nov. 2026, par Camille · 305 Ko');
    });
  });
});

describe('set a milestone (contract D 2.2)', () => {
  it('sets a milestone with its name and note and shows the new list', async () => {
    const set = milestoneOf({ id: 'm-new', name: 'Fin de l’atelier', note: 'Après la revue.', version: 1, created_at: '2026-11-29T09:00:00Z' });
    const { sent } = openDialog({ [`POST ${LIST}`]: { json: milestonesOf({ milestones: [BEFORE_WORKSHOP, AFTER_WORKSHOP, set], count: 3 }) } });
    const form = await screen.findByTestId('milestone-set-form');
    expect(form).toHaveTextContent('Ctrl+Z ne l’annule pas.');
    expect(within(form).getByRole('button', { name: 'Poser un jalon' })).toBeDisabled();
    await userEvent.type(field(form, 'Nom'), '  Fin de l’atelier ');
    await userEvent.type(field(form, 'Note (facultative)'), 'Après la revue.');
    await userEvent.click(within(form).getByRole('button', { name: 'Poser un jalon' }));
    expect(await lineOf('m-new')).toHaveTextContent('Fin de l’atelier');
    expect(callsTo(sent, 'POST', LIST).map((call) => call.body)).toEqual([{ name: 'Fin de l’atelier', note: 'Après la revue.' }]);
    expect(callsTo(sent, 'GET', LIST)).toHaveLength(1);
    expect(field(form, 'Nom')).toHaveValue('');
  });

});

describe('rename and delete with the version (contract D 2.3, 2.4)', () => {
  it('renames with the version of the milestone, a note emptied sent as none', async () => {
    const renamed = milestoneOf({ name: 'Avant l’atelier de mars', note: null, version: 3 });
    const { sent } = openDialog({ [`PUT ${ONE(BEFORE_WORKSHOP_ID)}`]: { json: milestonesOf({ milestones: [renamed, AFTER_WORKSHOP] }) } });
    await userEvent.click(within(await lineOf(BEFORE_WORKSHOP_ID)).getByRole('button', { name: 'Renommer : Avant l’atelier' }));
    const form = screen.getByTestId('milestone-rename-form');
    expect([field(form, 'Nom'), field(form, 'Note (facultative)')].map((input) => (input as HTMLInputElement).value))
      .toEqual(['Avant l’atelier', 'État du processus avant l’atelier d’amélioration.']);
    await userEvent.clear(field(form, 'Nom'));
    await userEvent.type(field(form, 'Nom'), 'Avant l’atelier de mars');
    await userEvent.clear(field(form, 'Note (facultative)'));
    await userEvent.click(within(form).getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => {
      expect(screen.queryByTestId('milestone-rename-form')).toBeNull();
    });
    expect(await lineOf(BEFORE_WORKSHOP_ID)).toHaveTextContent('Avant l’atelier de mars');
    const call = callsTo(sent, 'PUT', ONE(BEFORE_WORKSHOP_ID))[0];
    expect([call?.headers.get('If-Match'), call?.body]).toEqual(['"2"', { name: 'Avant l’atelier de mars', note: null }]);
  });

  it('asks before deleting and says the data file does not shrink', async () => {
    const { sent } = openDialog({ [`DELETE ${ONE(AFTER_WORKSHOP_ID)}`]: { json: milestonesOf({ milestones: [BEFORE_WORKSHOP], count: 1 }) } });
    await userEvent.click(within(await lineOf(AFTER_WORKSHOP_ID)).getByRole('button', { name: 'Supprimer « Après l’atelier »' }));
    const question = screen.getByTestId(`milestone-delete-question-${AFTER_WORKSHOP_ID}`);
    expect(question).toHaveTextContent('Supprimer le jalon « Après l’atelier » ? Le fichier de données ne diminue pas tout de suite.');
    expect(callsTo(sent, 'DELETE', ONE(AFTER_WORKSHOP_ID))).toEqual([]);
    await userEvent.click(within(question).getByRole('button', { name: 'Supprimer' }));
    await waitFor(() => {
      expect(screen.queryByTestId(`milestone-${AFTER_WORKSHOP_ID}`)).toBeNull();
    });
    expect(callsTo(sent, 'DELETE', ONE(AFTER_WORKSHOP_ID))[0]?.headers.get('If-Match')).toBe('"1"');
  });

  it('never offers to delete the origin', async () => {
    openDialog({ [`GET ${LIST}`]: { json: targetMilestones() } });
    const origin = await lineOf(ORIGIN_ID);
    expect(within(origin).queryByTestId(`milestone-delete-${ORIGIN_ID}`)).toBeNull();
    expect(within(origin).getByRole('button', { name: 'Renommer : État d’origine' })).toBeInTheDocument();
    expect(within(await lineOf(BEFORE_WORKSHOP_ID)).getByTestId(`milestone-delete-${BEFORE_WORKSHOP_ID}`)).toBeInTheDocument();
  });

  it('says CONFLIT_VERSION and reloads, the name typed kept in the form and sent again with the new version (minor 9)', async () => {
    const changed = milestoneOf({ name: 'Avant l’atelier (relu)', version: 3 });
    const renamed = milestoneOf({ name: 'Avant l’atelier de mars', version: 4 });
    const { sent } = openDialog({
      [`GET ${LIST}`]: [{ json: milestonesOf() }, { json: milestonesOf({ milestones: [changed, AFTER_WORKSHOP] }) }],
      [`PUT ${ONE(BEFORE_WORKSHOP_ID)}`]: [
        { refused: 409, code: 'CONFLIT_VERSION', message: 'Ce jalon a été modifié entre-temps.', details: { object: 'milestone' } },
        { json: milestonesOf({ milestones: [renamed, AFTER_WORKSHOP] }) },
      ],
    });
    await userEvent.click(within(await lineOf(BEFORE_WORKSHOP_ID)).getByRole('button', { name: 'Renommer : Avant l’atelier' }));
    const form = screen.getByTestId('milestone-rename-form');
    await userEvent.clear(field(form, 'Nom'));
    await userEvent.type(field(form, 'Nom'), 'Avant l’atelier de mars');
    await userEvent.click(within(form).getByRole('button', { name: 'Enregistrer' }));
    const error = await screen.findByTestId('milestones-error');
    expect(error).toHaveTextContent('Ce jalon a été modifié entre-temps.');
    expect(field(screen.getByTestId('milestone-rename-form'), 'Nom')).toHaveValue('Avant l’atelier de mars');
    await userEvent.click(within(error).getByRole('button', { name: 'Recharger' }));
    await waitFor(() => {
      expect(callsTo(sent, 'GET', LIST)).toHaveLength(2);
    });
    expect(screen.queryByTestId('milestones-error')).toBeNull();
    expect(field(screen.getByTestId('milestone-rename-form'), 'Nom')).toHaveValue('Avant l’atelier de mars');
    await userEvent.click(within(screen.getByTestId('milestone-rename-form')).getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByText('Avant l’atelier de mars')).toBeInTheDocument();
    expect(screen.queryByTestId('milestone-rename-form')).toBeNull();
    expect(callsTo(sent, 'PUT', ONE(BEFORE_WORKSHOP_ID)).map((call) => call.headers.get('If-Match'))).toEqual(['"2"', '"3"']);
  });
});

describe('the keyboard in the rename and the deletion of a line (neutral audit ERGO-01)', () => {
  const renameButton = async () => within(await lineOf(BEFORE_WORKSHOP_ID)).getByRole('button', { name: 'Renommer : Avant l’atelier' });

  it('Renommer gives the focus to the field Nom; Escape there closes the form alone, the dialog kept, the focus back on Renommer', async () => {
    const { close, dialog } = openDialog({});
    await userEvent.click(await renameButton());
    const form = screen.getByTestId('milestone-rename-form');
    expect(document.activeElement).toBe(field(form, 'Nom'));
    await userEvent.keyboard('s{Escape}');
    expect([screen.queryByTestId('milestone-rename-form'), close.mock.calls.length, dialog.isConnected]).toEqual([null, 0, true]);
    expect(document.activeElement).toBe(await renameButton());
  });

  it('Escape in the field Note closes the form alone too', async () => {
    const { close } = openDialog({});
    await userEvent.click(await renameButton());
    await userEvent.click(field(screen.getByTestId('milestone-rename-form'), 'Note (facultative)'));
    await userEvent.keyboard('{Escape}');
    expect([screen.queryByTestId('milestone-rename-form'), close.mock.calls.length]).toEqual([null, 0]);
    expect(document.activeElement).toBe(await renameButton());
  });

  it('Escape in the field Nom of a new milestone still closes the dialog', async () => {
    const { close } = openDialog({});
    await userEvent.click(field(await screen.findByTestId('milestone-set-form'), 'Nom'));
    await userEvent.keyboard('{Escape}');
    expect(close).toHaveBeenCalledOnce();
  });

  it('Supprimer asks with the focus on Annuler; Escape there closes the question alone, the focus back on Supprimer', async () => {
    const { close, sent } = openDialog({});
    const remove = within(await lineOf(AFTER_WORKSHOP_ID)).getByRole('button', { name: 'Supprimer « Après l’atelier »' });
    await userEvent.click(remove);
    const question = screen.getByTestId(`milestone-delete-question-${AFTER_WORKSHOP_ID}`);
    expect(document.activeElement).toBe(within(question).getByRole('button', { name: 'Annuler' }));
    await userEvent.keyboard('{Escape}');
    expect([screen.queryByTestId(`milestone-delete-question-${AFTER_WORKSHOP_ID}`), close.mock.calls.length]).toEqual([null, 0]);
    expect(document.activeElement).toBe(remove);
    expect(callsTo(sent, 'DELETE', ONE(AFTER_WORKSHOP_ID))).toEqual([]);
  });

  it('once a milestone is deleted, its line gone with the focus, Escape still closes the dialog (neutral audit P2-WEB-02)', async () => {
    const { close } = openDialog({ [`DELETE ${ONE(AFTER_WORKSHOP_ID)}`]: { json: milestonesOf({ milestones: [BEFORE_WORKSHOP], count: 1 }) } });
    await userEvent.click(within(await lineOf(AFTER_WORKSHOP_ID)).getByRole('button', { name: 'Supprimer « Après l’atelier »' }));
    await userEvent.click(within(screen.getByTestId(`milestone-delete-question-${AFTER_WORKSHOP_ID}`)).getByRole('button', { name: 'Supprimer' }));
    await waitFor(() => {
      expect(screen.queryByTestId(`milestone-${AFTER_WORKSHOP_ID}`)).toBeNull();
    });
    expect(document.activeElement).toBe(document.body);
    await userEvent.keyboard('{Escape}');
    expect(close).toHaveBeenCalledOnce();
  });
});

describe('the buttons of a line (review of lots 5 and 6)', () => {
  it('names the milestone in each button of its line, for a screen reader (minor 8)', async () => {
    openDialog({}, 'facilitator', true);
    const line = await lineOf(BEFORE_WORKSHOP_ID);
    expect(within(line).getAllByRole('button').map((button) => button.getAttribute('aria-label') ?? button.textContent)).toEqual([
      'Comparer à l’état actuel : Avant l’atelier', 'Renommer : Avant l’atelier', 'Supprimer « Avant l’atelier »',
      'Ouvrir en nouveau projet : Avant l’atelier',
    ]);
    expect(within(await lineOf(AFTER_WORKSHOP_ID)).getByRole('button', { name: 'Renommer : Après l’atelier' })).toBeInTheDocument();
  });

});

describe('the bounds and the refusals of a set (contract D 5)', () => {
  it('disables Set at 30 milestones', async () => {
    openDialog({ [`GET ${LIST}`]: { json: milestonesOf({ count: 30 }) } });
    const form = await screen.findByTestId('milestone-set-form');
    await userEvent.type(field(form, 'Nom'), 'Encore un');
    const button = within(form).getByRole('button', { name: 'Poser un jalon' });
    expect([button.hasAttribute('disabled'), button.getAttribute('title')]).toEqual([true, 'Limite atteinte : supprimez un jalon.']);
  });

  it.each([
    ['JALONS_LIMITE', 'Ce projet a déjà 30 jalons. Supprimez-en un pour en poser un autre.'],
    ['JALONS_VOLUME', 'Les jalons de ce projet occupent trop de place. Supprimez-en un pour en poser un autre.'],
  ])('shows %s under the form, text of the host', async (code, message) => {
    openDialog({ [`POST ${LIST}`]: { refused: 409, code, message, details: { max: 30 } } });
    const form = await screen.findByTestId('milestone-set-form');
    await userEvent.type(field(form, 'Nom'), 'Encore un');
    await userEvent.click(within(form).getByRole('button', { name: 'Poser un jalon' }));
    expect(await within(form).findByTestId('milestone-set-form-error')).toHaveTextContent(message);
    expect(field(form, 'Nom')).toHaveValue('Encore un');
  });

  it('says a refusal of a field under that field', async () => {
    openDialog({ [`POST ${LIST}`]: { refused: 400, code: 'TEXTE_HTML_INTERDIT', message: 'La note ne peut pas contenir de balises.', details: { field: 'note' } } });
    const form = await screen.findByTestId('milestone-set-form');
    await userEvent.type(field(form, 'Nom'), 'Avec balise');
    await userEvent.click(within(form).getByRole('button', { name: 'Poser un jalon' }));
    await waitFor(() => {
      expect(field(form, 'Note (facultative)')).toHaveAttribute('aria-invalid', 'true');
    });
    expect([field(form, 'Nom').getAttribute('aria-invalid'), within(form).queryByTestId('milestone-set-form-error')]).toEqual(['false', null]);
  });
});

describe('the rights and the comparison (decision 127 point 8)', () => {
  it('a reader sees the list and Compare only', async () => {
    const { dialog } = openDialog({}, 'reader');
    const line = await lineOf(BEFORE_WORKSHOP_ID);
    expect(within(line).getAllByRole('button').map((button) => button.textContent)).toEqual(['Comparer à l’état actuel']);
    expect(within(dialog).queryByTestId('milestone-set-form')).toBeNull();
  });

  it('a contributor writes nothing either', async () => {
    openDialog({}, 'contributor');
    expect(within(await lineOf(BEFORE_WORKSHOP_ID)).getAllByRole('button')).toHaveLength(1);
  });

  it('Compare opens the comparison of the milestone with the current state', async () => {
    const { close } = openDialog({});
    await userEvent.click(within(await lineOf(AFTER_WORKSHOP_ID)).getByRole('button', { name: 'Comparer à l’état actuel : Après l’atelier' }));
    expect(comparisonView.getState().request).toEqual({ projectId: ACH_PROJECT_ID, before: AFTER_WORKSHOP_ID, after: CURRENT_STATE, mode: 'compare' });
    expect(close).toHaveBeenCalledOnce();
  });

  it('the origin opens « before and after »', async () => {
    openDialog({ [`GET ${LIST}`]: { json: targetMilestones() } }, 'reader');
    await userEvent.click(within(await lineOf(ORIGIN_ID)).getByRole('button', { name: 'Avant et après : État d’origine' }));
    expect(comparisonView.getState().request).toEqual({ projectId: ACH_PROJECT_ID, before: ORIGIN_ID, after: CURRENT_STATE, mode: 'before_after' });
  });

  it('« Jalons… » is in the group Project of the File menu for every member', async () => {
    expect(fileGroupOf('file.milestones')).toBe('project');
    for (const role of ['facilitator', 'contributor', 'reader'] as const) {
      const map = sampleMap({ rights: { structure: role === 'facilitator', role } });
      const editor = createMapEditor({ source: () => Promise.resolve({ map, history: { undo: [], redo: [] } }), storage: memoryStorage(), admin: false });
      await editor.store.getState().load(map.id);
      const context = contextOf(editor, null);
      if (context === null) throw new Error('No map.');
      const item = menuItemsOf(MAP_COMMANDS, FILE_MENU, context).find((entry) => entry.id === 'file.milestones');
      expect([role, item?.label, item?.disabled]).toEqual([role, 'files.milestones', false]);
      expect(runMapCommand(editor, 'file.milestones')).toBe(true);
      expect(editor.floating.getState().floating).toEqual({ kind: 'milestones' });
    }
  });
});

describe('the date, the author and the weight of a milestone, by the language of the screen (task 2.22, reprise c)', () => {
  it('put the Japanese middle dot without a space before the weight in Japanese', async () => {
    await loadLanguage('ja');
    await i18next.changeLanguage('ja');
    fakeApi({ [`GET /api/projects/${ACH_PROJECT_ID}`]: MEMBERS, [`GET ${LIST}`]: { json: milestonesOf() } });
    render(<KeyboardProvider><MilestonesDialog map={achMap('facilitator')} admin={false} onClose={vi.fn()} /></KeyboardProvider>);
    const first = await lineOf(BEFORE_WORKSHOP_ID);
    await waitFor(() => {
      expect(within(first).getByTestId(`milestone-by-${BEFORE_WORKSHOP_ID}`).textContent).toBe('2026/11/26、Camille・305 KB');
    });
  });
});

