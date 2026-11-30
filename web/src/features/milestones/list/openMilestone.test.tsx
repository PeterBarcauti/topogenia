// openMilestone.test.tsx
// Opening a milestone as a new project (contract D 2.5, lot 6 A4): only for an administrator, the code and the name sent, the root map opened, each refusal where it belongs.

import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { KeyboardProvider } from '../../../shared/keyboard/KeyboardContext.tsx';
import { callsTo, fakeApi, type FakeReply } from '../../../test/fakeApi.ts';
import { mapOf } from '../../../test/maps.ts';
import { ACH_PROJECT_ID, BEFORE_WORKSHOP, BEFORE_WORKSHOP_ID, milestonesOf } from '../../../test/milestones.ts';
import { MilestonesDialog } from './MilestonesDialog.tsx';
import { OpenMilestoneDialog } from './OpenMilestoneDialog.tsx';

const OPEN = `/api/projects/${ACH_PROJECT_ID}/milestones/${BEFORE_WORKSHOP_ID}/open`;
const CREATED: FakeReply = { json: { id: 'p-new', code: 'ACHAV', root_map_id: 'm-new', trash_code: null, created_user_ids: [] }, status: 201 };

const field = (name: string) => screen.getByRole('textbox', { name });

const openDialog = (reply: FakeReply) => {
  const sent = fakeApi({ [`POST ${OPEN}`]: reply });
  render(<KeyboardProvider><OpenMilestoneDialog projectId={ACH_PROJECT_ID} milestone={BEFORE_WORKSHOP} onClose={vi.fn()} /></KeyboardProvider>);
  return { sent, dialog: screen.getByRole('dialog', { name: 'Ouvrir « Avant l’atelier » en nouveau projet' }) };
};

const send = async (code: string) => {
  await userEvent.type(field('Code court'), code);
  await userEvent.click(screen.getByRole('button', { name: 'Ouvrir' }));
};

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('open a milestone as a new project (contract D 2.5)', () => {
  it('only an administrator is offered to open a milestone', async () => {
    for (const admin of [false, true]) {
      fakeApi({ [`GET /api/projects/${ACH_PROJECT_ID}`]: { refused: 404, code: 'INTROUVABLE' }, [`GET /api/projects/${ACH_PROJECT_ID}/milestones`]: { json: milestonesOf() } });
      const map = mapOf({ project_id: ACH_PROJECT_ID, project_code: 'ACH', rights: { structure: true, role: 'facilitator' } });
      const { unmount } = render(<KeyboardProvider><MilestonesDialog map={map} admin={admin} onClose={vi.fn()} /></KeyboardProvider>);
      const line = await screen.findByTestId(`milestone-${BEFORE_WORKSHOP_ID}`);
      expect([admin, within(line).queryByRole('button', { name: 'Ouvrir en nouveau projet : Avant l’atelier' }) !== null]).toEqual([admin, admin]);
      if (admin) {
        await userEvent.click(within(line).getByRole('button', { name: 'Ouvrir en nouveau projet : Avant l’atelier' }));
        expect(screen.getByRole('dialog', { name: 'Ouvrir « Avant l’atelier » en nouveau projet' })).toBeInTheDocument();
        expect(screen.queryByRole('dialog', { name: 'Jalons de ACH' })).toBeNull();
        await userEvent.click(screen.getByRole('button', { name: 'Annuler' }));
        expect(await screen.findByRole('dialog', { name: 'Jalons de ACH' })).toBeInTheDocument();
      }
      unmount();
      vi.unstubAllGlobals();
    }
  });

  it('sends the code and the name and opens the root map', async () => {
    const { sent, dialog } = openDialog(CREATED);
    expect(field('Nom du projet')).toHaveValue('Avant l’atelier');
    expect(dialog).toHaveTextContent('Le jalon et ce projet ne changent pas. Le nouveau projet n’a ni membres ni jalons ; vous en êtes l’animateur.');
    expect(within(dialog).getByRole('button', { name: 'Ouvrir' })).toBeDisabled();
    await userEvent.clear(field('Nom du projet'));
    await userEvent.type(field('Nom du projet'), 'Achats, avant l’atelier');
    await send('achav');
    await waitFor(() => {
      expect(window.location.pathname).toBe('/maps/m-new');
    });
    expect(callsTo(sent, 'POST', OPEN).map((call) => call.body)).toEqual([{ code: 'ACHAV', name: 'Achats, avant l’atelier' }]);
  });

  it('sends no name when the field is emptied, the host keeping the name of the milestone', async () => {
    const { sent } = openDialog(CREATED);
    await userEvent.clear(field('Nom du projet'));
    await send('achav');
    await waitFor(() => {
      expect(window.location.pathname).toBe('/maps/m-new');
    });
    expect(callsTo(sent, 'POST', OPEN)[0]?.body).toEqual({ code: 'ACHAV', name: null });
  });

  it('says a code taken under the field', async () => {
    const { dialog } = openDialog({ refused: 409, code: 'PROJET_CODE_EXISTANT', message: 'Le code ACHAV est déjà pris.', details: { code: 'ACHAV' } });
    await send('achav');
    expect(await screen.findByText('Le code ACHAV est déjà pris.')).toBeInTheDocument();
    expect(field('Code court')).toHaveAttribute('aria-invalid', 'true');
    expect(field('Nom du projet')).toHaveAttribute('aria-invalid', 'false');
    expect(within(dialog).queryByTestId('milestone-open-error')).toBeNull();
    expect(window.location.pathname).toBe('/');
  });

  it('says a refusal of the name under its field', async () => {
    openDialog({ refused: 400, code: 'TEXTE_TROP_LONG', message: 'Le nom dépasse 200 caractères.', details: { field: 'name', max: 200 } });
    await send('achav');
    expect(await screen.findByText('Le nom dépasse 200 caractères.')).toBeInTheDocument();
    expect(field('Nom du projet')).toHaveAttribute('aria-invalid', 'true');
  });

  it.each([
    ['LANGUE_INVALIDE', 'La langue d’origine de ce jalon n’est plus offerte.'],
    ['JALON_ILLISIBLE', 'Le contenu de ce jalon ne peut pas être relu : il a peut-être été abîmé. Les autres jalons restent utilisables.'],
  ])('says %s in the dialog', async (code, message) => {
    const { dialog } = openDialog({ refused: code === 'LANGUE_INVALIDE' ? 400 : 409, code, message });
    await send('achav');
    expect(await within(dialog).findByTestId('milestone-open-error')).toHaveTextContent(message);
    expect([field('Code court'), field('Nom du projet')].map((input) => input.getAttribute('aria-invalid'))).toEqual(['false', 'false']);
    expect(within(dialog).getByRole('button', { name: 'Ouvrir' })).toBeEnabled();
    expect(window.location.pathname).toBe('/');
  });
});
