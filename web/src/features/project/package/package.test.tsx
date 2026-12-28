// package.test.tsx
// The package of exchange: export without the people by default (S-5.4-25), with the milestones by default (contract D 2.8), import always through its preview (S-7.3-03), new project or replacement (spec 7.3), the addresses that reach another machine said first (audit CYB-02).

import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Schema } from '../../../api/client.ts';
import { PACKAGE_EXTENSION, i18next } from '../../../shared/i18n/i18n.ts';
import { KeyboardProvider } from '../../../shared/keyboard/KeyboardContext.tsx';
import { captureDownloads } from '../../../test/downloads.ts';
import { callsTo, fakeApi, type FakeReply, type FakeRoutes } from '../../../test/fakeApi.ts';
import { milestonesOf } from '../../../test/milestones.ts';
import { ExportPackageDialog } from './ExportPackageDialog.tsx';
import { ImportPackageDialog, type ReplacedProject } from './ImportPackageDialog.tsx';
import { PackagePreview } from './PackagePreview.tsx';

const preview = (overrides: Partial<Schema<'ImportPreview'>> = {}): Schema<'ImportPreview'> => ({
  package_code: 'VIS', project_code: 'VIS', code_state: 'free', with_people: true,
  counts: { maps: 2, lanes: 3, steps: 9, flows: 8, sheets: 4, documents: 5, pain_points: 1, translations: 6 },
  unknown_logins: [], members: 3, settlement: { importer_added: false, released_lanes: 0, released_steps: 0 }, trash_code: null, ...overrides,
});

const NO_MILESTONE: FakeReply = { json: milestonesOf({ milestones: [], count: 0, content_bytes: 0 }) };

const imported = { json: { id: 'p-new', code: 'VIS', root_map_id: 'm-new', trash_code: null, created_user_ids: [] }, status: 201 };
const packageFile = () => new File([new Uint8Array([80, 75, 3, 4])], `visites${PACKAGE_EXTENSION}`);

function openImport(routes: FakeRoutes, replaced?: ReplacedProject) {
  const sent = fakeApi(routes);
  render(<KeyboardProvider><ImportPackageDialog replaced={replaced} onClose={vi.fn()} /></KeyboardProvider>);
  return sent;
}

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('the export (S-5.4-24, S-5.4-25)', () => {
  it('« Sans les membres ni les auteurs » is ticked; the package is downloaded under the name of the project', async () => {
    const sent = fakeApi({ 'GET /api/projects/p-vis/milestones': NO_MILESTONE, 'POST /api/projects/p-vis/export': { blob: new Blob(['zip']) } });
    const capture = captureDownloads();
    try {
      render(<KeyboardProvider><ExportPackageDialog project={{ id: 'p-vis', code: 'VIS', name: 'Visites' }} onClose={vi.fn()} /></KeyboardProvider>);
      expect(screen.getByRole('checkbox', { name: 'Sans les membres ni les auteurs' })).toBeChecked();
      // What stays is said too, family by family (audit 3.2, then CONF-02: `peopleKept.test.tsx`).
      expect(screen.getByRole('checkbox', { name: 'Sans les membres ni les auteurs' })).toHaveAccessibleDescription(
        new RegExp('^Seuls les comptes des membres et les auteurs sont retirés ; les noms écrits dans le projet restent : responsable d’une action, .* Décocher pour garder l’équipe et les auteurs\\.$'));
      await userEvent.click(screen.getByRole('button', { name: 'Exporter' }));
      await waitFor(() => {
        expect(capture.files).toHaveLength(1);
      });
      expect(capture.files[0]?.name).toMatch(new RegExp(`^VIS_Visites_\\d{4}-\\d{2}-\\d{2}\\${PACKAGE_EXTENSION}$`));
      expect(callsTo(sent, 'POST', '/api/projects/p-vis/export')[0]?.body).toEqual({ without_people: true, with_milestones: true });
    } finally {
      capture.restore();
    }
  });

  it('the option can be unticked: the people go with the package', async () => {
    const sent = fakeApi({ 'GET /api/projects/p-vis/milestones': NO_MILESTONE, 'POST /api/projects/p-vis/export': { blob: new Blob(['zip']) } });
    const capture = captureDownloads();
    try {
      render(<KeyboardProvider><ExportPackageDialog project={{ id: 'p-vis', code: 'VIS', name: 'Visites' }} onClose={vi.fn()} /></KeyboardProvider>);
      await userEvent.click(screen.getByRole('checkbox', { name: 'Sans les membres ni les auteurs' }));
      await userEvent.click(screen.getByRole('button', { name: 'Exporter' }));
      await waitFor(() => {
        expect(callsTo(sent, 'POST', '/api/projects/p-vis/export')[0]?.body).toEqual({ without_people: false, with_milestones: true });
      });
    } finally {
      capture.restore();
    }
  });
});

describe('the export with its milestones (contract D 2.8)', () => {
  const EXPORT = '/api/projects/p-vis/export';

  async function exportWith(list: FakeReply, untick = false) {
    const sent = fakeApi({ 'GET /api/projects/p-vis/milestones': list, [`POST ${EXPORT}`]: { blob: new Blob(['zip']) } });
    const capture = captureDownloads();
    try {
      render(<KeyboardProvider><ExportPackageDialog project={{ id: 'p-vis', code: 'VIS', name: 'Visites' }} onClose={vi.fn()} /></KeyboardProvider>);
      await waitFor(() => {
        expect(callsTo(sent, 'GET', '/api/projects/p-vis/milestones')).toHaveLength(1);
      });
      if (untick) await userEvent.click(await screen.findByRole('checkbox', { name: 'Avec les jalons (2)' }));
      await userEvent.click(screen.getByRole('button', { name: 'Exporter' }));
      await waitFor(() => {
        expect(callsTo(sent, 'POST', EXPORT)).toHaveLength(1);
      });
      return callsTo(sent, 'POST', EXPORT)[0]?.body;
    } finally {
      capture.restore();
    }
  }

  it('shows « Avec les jalons (2) » ticked when the project has milestones', async () => {
    fakeApi({ 'GET /api/projects/p-vis/milestones': { json: milestonesOf() } });
    render(<KeyboardProvider><ExportPackageDialog project={{ id: 'p-vis', code: 'VIS', name: 'Visites' }} onClose={vi.fn()} /></KeyboardProvider>);
    const box = await screen.findByRole('checkbox', { name: 'Avec les jalons (2)' });
    expect(box).toBeChecked();
    expect(box).toHaveAccessibleDescription('Ils gardent des états passés du projet, y compris ce qui en a été retiré depuis.');
  });

  it('sends with_milestones false once unticked', async () => {
    expect(await exportWith({ json: milestonesOf() }, true)).toEqual({ without_people: true, with_milestones: false });
  });

  it('shows no box and sends with_milestones true without milestones', async () => {
    expect(await exportWith(NO_MILESTONE)).toEqual({ without_people: true, with_milestones: true });
    expect(screen.queryByTestId('export-package-with-milestones')).toBeNull();
  });

  it('shows the box without a number when the list cannot be read', async () => {
    fakeApi({ 'GET /api/projects/p-vis/milestones': { refused: 500, code: 'ERREUR_INTERNE', message: 'Erreur interne.' } });
    render(<KeyboardProvider><ExportPackageDialog project={{ id: 'p-vis', code: 'VIS', name: 'Visites' }} onClose={vi.fn()} /></KeyboardProvider>);
    expect(await screen.findByRole('checkbox', { name: 'Avec les jalons' })).toBeChecked();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('the import into a new project (S-7.3-03)', () => {
  it('goes through the preview: nothing to import before it, then what the package holds, then the import', async () => {
    const sent = openImport({ 'POST /api/projects/import/preview': { json: preview({ unknown_logins: ['FICTIF\\lea'], settlement: { importer_added: true, released_lanes: 1, released_steps: 2 } }) },
      'POST /api/projects/import': imported });
    const importButton = screen.getByRole('button', { name: 'Importer' });
    expect([screen.getByRole('button', { name: 'Vérifier le paquet' }), importButton].map((button) => button.hasAttribute('disabled'))).toEqual([true, true]);
    await userEvent.upload(screen.getByTestId('import-package-file'), packageFile());
    expect(importButton).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Vérifier le paquet' }));
    const shown = await screen.findByTestId('package-preview');
    expect(shown).toHaveTextContent('Cartes : 2 · Couloirs : 3 · Étapes : 9 · Liens : 8 · Fiches : 4 · Documents : 5 · Irritants : 1 · Traductions : 6');
    expect(shown).toHaveTextContent('Comptes inconnus, créés à l’import : FICTIF\\lea');
    expect(shown).toHaveTextContent('La personne qui importe en devient l’animateur.');
    expect(shown).toHaveTextContent('Couloirs dont l’acteur n’est pas membre : 1 · étapes dont la personne assignée n’est pas membre : 2');
    expect(within(shown).getByTestId('package-preview-code')).toHaveTextContent('Le projet prendra le code VIS.');
    await userEvent.click(importButton);
    await waitFor(() => {
      expect(window.location.pathname).toBe('/maps/m-new');
    });
    const [check, done] = [callsTo(sent, 'POST', '/api/projects/import/preview')[0], callsTo(sent, 'POST', '/api/projects/import')[0]];
    expect([check?.query.get('with_members'), done?.query.get('with_members'), done?.query.has('code'), done?.headers.get('Content-Type')]).toEqual(['false', 'false', false, 'application/octet-stream']);
  });

  it('a choice changed after the preview asks for a new one before the import', async () => {
    const sent = openImport({ 'POST /api/projects/import/preview': { json: preview() } });
    await userEvent.upload(screen.getByTestId('import-package-file'), packageFile());
    await userEvent.click(screen.getByRole('button', { name: 'Vérifier le paquet' }));
    await screen.findByTestId('package-preview');
    await userEvent.click(screen.getByRole('checkbox', { name: 'Reprendre les membres du paquet' }));
    expect(screen.queryByTestId('package-preview')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Importer' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Vérifier le paquet' }));
    await screen.findByTestId('package-preview');
    expect(callsTo(sent, 'POST', '/api/projects/import/preview').map((call) => call.query.get('with_members'))).toEqual(['false', 'true']);
  });

  it('a code taken asks for another code, checked again before the import', async () => {
    const sent = openImport({
      'POST /api/projects/import/preview': [{ json: preview({ code_state: 'taken' }) }, { json: preview({ project_code: 'VISB', code_state: 'free' }) }],
      'POST /api/projects/import': imported,
    });
    await userEvent.upload(screen.getByTestId('import-package-file'), packageFile());
    await userEvent.click(screen.getByRole('button', { name: 'Vérifier le paquet' }));
    expect(await screen.findByTestId('package-preview-code')).toHaveTextContent('Le code VIS est déjà celui d’un projet : en choisir un autre.');
    expect(screen.getByRole('button', { name: 'Importer' })).toBeDisabled();
    await userEvent.type(screen.getByRole('textbox', { name: 'Code du nouveau projet' }), 'visb');
    await userEvent.click(screen.getByRole('button', { name: 'Vérifier le paquet' }));
    expect(await screen.findByTestId('package-preview-code')).toHaveTextContent('Le projet prendra le code VISB.');
    await userEvent.click(screen.getByRole('button', { name: 'Importer' }));
    await waitFor(() => {
      expect(callsTo(sent, 'POST', '/api/projects/import')[0]?.query.get('code')).toBe('VISB');
    });
  });

  it('a refused package is said in the dialog', async () => {
    openImport({ 'POST /api/projects/import/preview': { refused: 400, code: 'PAQUET_INVALIDE', message: 'Le paquet est abîmé.' } });
    await userEvent.upload(screen.getByTestId('import-package-file'), packageFile());
    await userEvent.click(screen.getByRole('button', { name: 'Vérifier le paquet' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Le paquet est abîmé.');
  });
});

describe('the comments of presentation in the preview (F-146)', () => {
  /** The counts of a preview with its comments of presentation, which the contract of the API gains with this change. */
  const withComments = (comments: number, ignored: number): Schema<'ImportPreview'> =>
    preview({ counts: { ...preview().counts, presentation_comments: comments, ignored_comments: ignored } });

  it('a package of 3 comments, 1 in a language not configured here, says « 3, dont 1 écarté » and why', async () => {
    openImport({ 'POST /api/projects/import/preview': { json: withComments(3, 1) } });
    await userEvent.upload(screen.getByTestId('import-package-file'), packageFile());
    await userEvent.click(screen.getByRole('button', { name: 'Vérifier le paquet' }));
    expect(await screen.findByTestId('package-preview-comments')).toHaveTextContent('Commentaires de présentation : 3, dont 1 écarté : sa langue n’est pas configurée ici.');
  });

  it('says their number alone when all are kept, the plural of those left out, and nothing without a comment', () => {
    const { rerender } = render(<PackagePreview preview={withComments(2, 0)} replacing={false} />);
    expect(screen.getByTestId('package-preview-comments')).toHaveTextContent(/^Commentaires de présentation : 2$/);
    rerender(<PackagePreview preview={withComments(5, 2)} replacing={false} />);
    expect(screen.getByTestId('package-preview-comments')).toHaveTextContent('Commentaires de présentation : 5, dont 2 écartés : leur langue n’est pas configurée ici.');
    rerender(<PackagePreview preview={preview()} replacing={false} />);
    expect(screen.queryByTestId('package-preview-comments')).toBeNull();
  });
});

describe('the languages an import leaves out (ADR 129 point 12)', () => {
  const LEFT_OUT = 'Traductions écartées (langues non configurées ici) : allemand, polonais';
  const german = { json: preview({ ignored_languages: ['de', 'pl'] }) };

  async function check() {
    await userEvent.upload(screen.getByTestId('import-package-file'), packageFile());
    await userEvent.click(screen.getByRole('button', { name: 'Vérifier le paquet' }));
    return screen.findByTestId('package-preview');
  }

  it('are named before a new project is imported, and the import stays open', async () => {
    openImport({ 'POST /api/projects/import/preview': german });
    const said = within(await check()).getByTestId('package-preview-languages');
    expect(said).toHaveTextContent(LEFT_OUT);
    expect(said).toHaveClass('message-warning');
    expect(screen.getByRole('button', { name: 'Importer' })).toBeEnabled();
  });

  it('are named before a project is replaced by a package, and the replacement stays open', async () => {
    openImport({ 'POST /api/projects/p-vis/import/preview': german }, { id: 'p-vis', code: 'VIS', version: 9, retentionDays: 30 });
    expect(within(await check()).getByTestId('package-preview-languages')).toHaveTextContent(LEFT_OUT);
    expect(screen.getByRole('button', { name: 'Remplacer le projet' })).toBeEnabled();
  });

  it('say nothing when every language is configured, nor from a host that does not name them', () => {
    const { rerender } = render(<PackagePreview preview={preview({ ignored_languages: [] })} replacing={false} />);
    expect(screen.queryByTestId('package-preview-languages')).toBeNull();
    rerender(<PackagePreview preview={preview()} replacing />);
    expect(screen.queryByTestId('package-preview-languages')).toBeNull();
  });
});

describe('the addresses of documents that reach another machine (audit CYB-02)', () => {
  /** A preview that counts the remote addresses of the package, which the contract of the API gains with this change. */
  const withRemote = (count: number): Schema<'ImportPreview'> => {
    const reply = { ...preview(), remote_locations: count };
    return reply;
  };

  it('the import of a package says how many before the import, as the opening of a .pmap does', async () => {
    openImport({ 'POST /api/projects/import/preview': { json: withRemote(2) } });
    await userEvent.upload(screen.getByTestId('import-package-file'), packageFile());
    await userEvent.click(screen.getByRole('button', { name: 'Vérifier le paquet' }));
    const remote = await screen.findByTestId('package-preview-remote');
    expect(remote).toHaveTextContent('Adresses réseau ou web dans les fiches : 2, à vérifier avant d’ouvrir un document.');
    expect(remote).toHaveClass('message-warning');
  });

  it('a replacement says those the project does not carry yet; nothing without any, nor from a host that does not count them', () => {
    const { rerender } = render(<PackagePreview preview={withRemote(1)} replacing />);
    expect(screen.getByTestId('package-preview-remote')).toHaveTextContent('Nouvelles adresses réseau ou web dans les fiches : 1, à vérifier avant d’ouvrir un document.');
    rerender(<PackagePreview preview={withRemote(0)} replacing />);
    expect(screen.queryByTestId('package-preview-remote')).toBeNull();
    rerender(<PackagePreview preview={preview()} replacing={false} />);
    expect(screen.queryByTestId('package-preview-remote')).toBeNull();
  });
});

describe('the replacement of a project (spec 7.3)', () => {
  it('says the code the current project takes in the trash, and replaces with the version of the project', async () => {
    const sent = openImport({ 'POST /api/projects/p-vis/import/preview': { json: preview({ trash_code: 'VISA' }) }, 'POST /api/projects/p-vis/import': imported },
      { id: 'p-vis', code: 'VIS', version: 9, retentionDays: 30 });
    expect(screen.getByRole('dialog', { name: 'Remplacer le projet VIS' })).toHaveTextContent('restaurable pendant 30 jours');
    await userEvent.upload(screen.getByTestId('import-package-file'), packageFile());
    await userEvent.click(screen.getByRole('button', { name: 'Vérifier le paquet' }));
    expect(await screen.findByTestId('package-preview-trash')).toHaveTextContent('Le projet actuel part à la corbeille sous le code VISA.');
    await userEvent.click(screen.getByRole('button', { name: 'Remplacer le projet' }));
    await waitFor(() => {
      expect(callsTo(sent, 'POST', '/api/projects/p-vis/import')[0]?.headers.get('If-Match')).toBe('"9"');
    });
    expect(window.location.pathname).toBe('/maps/m-new');
  });

  it('says the classification after the replacement, the stricter of the two, and none for a new project', async () => {
    const classification = { replaced: 'internal', imported: 'confidential', kept: 'confidential', changed: true } as const;
    openImport({ 'POST /api/projects/p-vis/import/preview': { json: preview({ trash_code: 'VISA', classification }) } },
      { id: 'p-vis', code: 'VIS', version: 9, retentionDays: 30 });
    await userEvent.upload(screen.getByTestId('import-package-file'), packageFile());
    await userEvent.click(screen.getByRole('button', { name: 'Vérifier le paquet' }));
    expect(await screen.findByTestId('package-preview-classification'))
      .toHaveTextContent('Classification après le remplacement : Confidentiel (la plus stricte des deux).');
  });

  it('a new project says no classification after a replacement', async () => {
    const classification = { replaced: 'internal', imported: 'internal', kept: 'internal', changed: false } as const;
    openImport({ 'POST /api/projects/import/preview': { json: preview({ classification }) } });
    await userEvent.upload(screen.getByTestId('import-package-file'), packageFile());
    await userEvent.click(screen.getByRole('button', { name: 'Vérifier le paquet' }));
    await screen.findByTestId('package-preview');
    expect(screen.queryByTestId('package-preview-classification')).not.toBeInTheDocument();
  });
});
