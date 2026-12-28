// SharingDialogs.test.tsx
// The dialogs of the shared file (ADR 129 points 5 to 12): the conflict and its three choices, Cancel focused first; the preview of a reload and what it says, the addresses that reach another machine among it (audit CYB-02); the refusal of the languages; each fault saying that nothing was written; Escape; a gesture running, which Cancel and Escape do not cut short; the actions given in properties.

import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Schema } from '../../../api/client.ts';
import { PACKAGE_EXTENSION, i18next, loadLanguage } from '../../../shared/i18n/i18n.ts';
import { KeyboardProvider } from '../../../shared/keyboard/KeyboardContext.tsx';
import { trackUnsavedForm } from '../../../shared/state/pendingWrites.ts';
import type { FilePreview } from './model.ts';
import { SharingDialogs } from './SharingDialogs.tsx';
import { closeSharing, runSharing, sharingStore, showSharing, type SharingDialog } from './sharingStore.ts';

type ShownFault = Extract<SharingDialog, { kind: 'fault' }>['fault'];

const FILE = `CONGES_Conges${PACKAGE_EXTENSION}`;

const filePreview = (overrides: Partial<Schema<'ImportPreview'>> = {}): FilePreview => ({
  packageCode: 'CONGES', codeState: 'taken', contentSha256: 'a'.repeat(64), ignoredLanguages: [],
  preview: {
    package_code: 'CONGES', project_code: 'CONGES', code_state: 'taken', with_people: false,
    counts: { maps: 2, lanes: 3, steps: 9, flows: 8, sheets: 4, documents: 5, pain_points: 1, translations: 6 },
    unknown_logins: [], members: 3, settlement: { importer_added: false, released_lanes: 0, released_steps: 0 }, trash_code: 'CONGES~1', ...overrides,
  },
});

function actionsDouble() {
  const gesture = () => vi.fn<() => void>();
  return { saveAs: gesture(), reload: gesture(), confirmReload: gesture(), confirmOpen: gesture(), confirmLinkReplace: gesture(), unlink: gesture(), askPermission: gesture() };
}

function shown(actions = actionsDouble()) {
  render(<KeyboardProvider><button type="button">Before</button><SharingDialogs actions={actions} /></KeyboardProvider>);
  return actions;
}

/** The names of the buttons at the bottom of the dialog, in their order. */
const choices = () => [...screen.getByRole('dialog').querySelectorAll('.dialog-foot button')].map((button) => button.textContent);

beforeEach(async () => {
  await i18next.changeLanguage('fr');
  closeSharing();
});

describe('the conflict and the reload', () => {
  it('the conflict offers save as, reload and cancel, cancel focused first', async () => {
    const actions = shown();
    act(() => { showSharing({ kind: 'conflict', fileName: FILE }); });
    expect(screen.getByRole('dialog', { name: 'Le fichier a changé' })).toHaveTextContent(
      `${FILE} a été enregistré ailleurs depuis votre dernier échange, et votre projet a changé aussi. Rien n’a été écrit.`);
    expect(choices()).toEqual(['Annuler', 'Enregistrer sous…', 'Recharger la version du fichier']);
    expect(screen.getByRole('button', { name: 'Annuler' })).toHaveFocus();
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer sous…' }));
    await userEvent.click(screen.getByRole('button', { name: 'Recharger la version du fichier' }));
    expect([actions.saveAs.mock.calls.length, actions.reload.mock.calls.length]).toEqual([1, 1]);
    await userEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    // A file that differs at « Link to a file… » offers the same three choices, nothing linked.
    act(() => { showSharing({ kind: 'differs', fileName: FILE }); });
    expect(screen.getByRole('dialog', { name: 'Le fichier et le projet diffèrent' })).toHaveTextContent('Rien n’a été écrit ni relié.');
    expect(choices()).toEqual(['Annuler', 'Enregistrer sous…', 'Recharger la version du fichier']);
  });

  it('the file changed elsewhere offers to reload it or to cancel', async () => {
    const actions = shown();
    act(() => { showSharing({ kind: 'changed_elsewhere', fileName: FILE }); });
    expect(screen.getByRole('dialog', { name: 'Le fichier a été modifié ailleurs' })).toHaveTextContent('Votre projet n’a pas changé depuis le dernier enregistrement. Recharger la version du fichier ?');
    expect(choices()).toEqual(['Annuler', 'Recharger la version du fichier']);
    expect(screen.getByRole('button', { name: 'Annuler' })).toHaveFocus();
    await userEvent.click(screen.getByRole('button', { name: 'Recharger la version du fichier' }));
    expect(actions.reload).toHaveBeenCalledTimes(1);
  });

  it('the reload shows the preview and says the trash, the root map, the undo and the other tabs', async () => {
    const actions = shown();
    act(() => { showSharing({ kind: 'reload', fileName: FILE, preview: filePreview(), retentionDays: 30 }); });
    const dialog = screen.getByRole('dialog', { name: `Recharger ${FILE}` });
    expect(dialog).toContainElement(screen.getByTestId('package-preview'));
    expect(screen.getByTestId('package-preview-trash')).toHaveTextContent('CONGES~1');
    expect(screen.getByTestId('sharing-reload-effects')).toHaveTextContent(
      'Votre version actuelle part à la corbeille, restaurable 30 jours. Vous revenez à la carte principale, l’annulation repart de zéro, et les autres onglets de ce projet sont à rouvrir.');
    expect(choices()).toEqual(['Annuler', 'Recharger']);
    expect(screen.getByRole('button', { name: 'Annuler' })).toHaveFocus();
    await userEvent.click(screen.getByRole('button', { name: 'Recharger' }));
    expect(actions.confirmReload).toHaveBeenCalledTimes(1);
  });

  it('the reload says what a file without the people does not keep', () => {
    shown();
    const people = 'Le fichier ne porte pas les personnes : vous devenez l’auteur des créations, et les acteurs des couloirs et les assignés des étapes sont retirés.';
    act(() => { showSharing({ kind: 'reload', fileName: FILE, preview: filePreview(), retentionDays: 30 }); });
    expect(screen.getByTestId('sharing-reload-people')).toHaveTextContent(people);
    // « Link and replace » replaces the project the same way, and says so too.
    act(() => { showSharing({ kind: 'link_replace', code: 'CONGES', otherFile: null, preview: filePreview(), retentionDays: 30 }); });
    expect(screen.getByRole('dialog', { name: 'Relier et remplacer' })).toHaveTextContent(people);
  });

  it('the reload says, before it is confirmed, that what is typed in a form still open is lost', () => {
    shown();
    const lost = 'Un formulaire est encore ouvert : ce qui y est saisi sera perdu par le rechargement.';
    const release = trackUnsavedForm();
    try {
      act(() => { showSharing({ kind: 'reload', fileName: FILE, preview: filePreview(), retentionDays: 30 }); });
      expect(screen.getByTestId('sharing-reload-form')).toHaveTextContent(lost);
      act(() => { showSharing({ kind: 'link_replace', code: 'CONGES', otherFile: null, preview: filePreview(), retentionDays: 30 }); });
      expect(screen.getByTestId('sharing-reload-form')).toHaveTextContent(lost);
      // The form validated or given up: the warning goes.
      act(() => { release(); });
      expect(screen.queryByTestId('sharing-reload-form')).toBeNull();
    } finally {
      release();
    }
  });

  it('in English the reload and the trash say the recycle bin, never the trash', () => {
    shown();
    act(() => { void i18next.changeLanguage('en'); });
    act(() => { showSharing({ kind: 'reload', fileName: FILE, preview: filePreview(), retentionDays: 30 }); });
    expect(screen.getByTestId('sharing-reload-effects')).toHaveTextContent('Your current version goes to the recycle bin, restorable for 30 days.');
    act(() => { showSharing({ kind: 'in_trash', code: 'CONGES' }); });
    expect(screen.getByRole('alert')).toHaveTextContent('A project CONGES is in the recycle bin. Restore or erase it, then open the file again.');
    expect(document.body.textContent).not.toMatch(/trash/i);
  });
});

describe('the opening and the link', () => {
  it('the opening shows the preview of a free code, then opens', async () => {
    const actions = shown();
    act(() => { showSharing({ kind: 'open', fileName: FILE, preview: filePreview({ code_state: 'free' }) }); });
    expect(screen.getByRole('dialog', { name: 'Ouvrir un projet partagé' })).toHaveTextContent(FILE);
    expect(screen.getByTestId('package-preview-code')).toBeInTheDocument();
    expect(choices()).toEqual(['Annuler', 'Ouvrir']);
    await userEvent.click(screen.getByRole('button', { name: 'Ouvrir' }));
    expect(actions.confirmOpen).toHaveBeenCalledTimes(1);
  });

  it('the opening, the reload and « Link and replace » say the addresses of documents that reach another machine (audit CYB-02)', () => {
    shown();
    /** A file whose preview counts remote addresses, which the contract of the API gains with this change. */
    const remoteFile = (count: number, overrides: Partial<Schema<'ImportPreview'>> = {}): FilePreview => {
      const file = filePreview(overrides);
      const counted = { ...file.preview, remote_locations: count };
      return { ...file, preview: counted };
    };
    act(() => { showSharing({ kind: 'open', fileName: FILE, preview: remoteFile(2, { code_state: 'free' }) }); });
    expect(screen.getByTestId('sharing-open')).toContainElement(screen.getByTestId('package-preview-remote'));
    expect(screen.getByTestId('package-preview-remote')).toHaveTextContent('Adresses réseau ou web dans les fiches : 2, à vérifier avant d’ouvrir un document.');
    // A replacement counts those the project does not carry yet: a reload of the same links says nothing.
    act(() => { showSharing({ kind: 'reload', fileName: FILE, preview: remoteFile(1), retentionDays: 30 }); });
    expect(screen.getByTestId('sharing-reload-preview')).toContainElement(screen.getByTestId('package-preview-remote'));
    expect(screen.getByTestId('package-preview-remote')).toHaveTextContent('Nouvelles adresses réseau ou web dans les fiches : 1, à vérifier avant d’ouvrir un document.');
    act(() => { showSharing({ kind: 'link_replace', code: 'CONGES', otherFile: null, preview: remoteFile(3), retentionDays: 30 }); });
    expect(screen.getByTestId('package-preview-remote')).toHaveTextContent('Nouvelles adresses réseau ou web dans les fiches : 3');
    act(() => { showSharing({ kind: 'reload', fileName: FILE, preview: remoteFile(0), retentionDays: 30 }); });
    expect(screen.queryByTestId('package-preview-remote')).toBeNull();
  });

  it('link and replace names the file the project is linked to, or says it is linked to none', async () => {
    const actions = shown();
    act(() => { showSharing({ kind: 'link_replace', code: 'CONGES', otherFile: null, preview: filePreview(), retentionDays: 30 }); });
    expect(screen.getByRole('dialog')).toHaveTextContent('Le projet CONGES existe déjà ici sans être relié à ce fichier. Le relier remplace votre version par celle du fichier.');
    act(() => { showSharing({ kind: 'link_replace', code: 'CONGES', otherFile: `CONGES_Ancien${PACKAGE_EXTENSION}`, preview: filePreview(), retentionDays: 30 }); });
    expect(screen.getByRole('dialog')).toHaveTextContent(`Le projet CONGES est relié à un autre fichier : CONGES_Ancien${PACKAGE_EXTENSION}.`);
    expect(choices()).toEqual(['Annuler', 'Relier et remplacer par le fichier']);
    await userEvent.click(screen.getByRole('button', { name: 'Relier et remplacer par le fichier' }));
    expect(actions.confirmLinkReplace).toHaveBeenCalledTimes(1);
  });

  it('the refusal names the languages to configure', async () => {
    const actions = shown();
    act(() => { showSharing({ kind: 'refuse_languages', languages: ['de', 'pt'], offerSaveAs: false }); });
    expect(screen.getByRole('dialog', { name: 'Langues non gardées ici' })).toHaveTextContent(
      'Ce fichier contient des textes en Allemand, portugais, que cette installation ne garde pas');
    // It says where the languages are really set, and that nothing was written; no setting that does not exist.
    expect(screen.getByRole('alert')).toHaveTextContent('Les langues gardées se règlent dans la configuration de l’installation, par son administrateur. Rien n’a été écrit.');
    expect(choices()).toEqual(['Fermer']);
    // The project changed: « Save as… » keeps its version in another file.
    act(() => { showSharing({ kind: 'refuse_languages', languages: ['de'], offerSaveAs: true }); });
    expect(choices()).toEqual(['Fermer', 'Enregistrer sous…']);
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer sous…' }));
    expect(actions.saveAs).toHaveBeenCalledTimes(1);
  });
});

describe('the faults and the refusals', () => {
  it('each fault has its message and says that nothing was written', () => {
    shown();
    const faults: ShownFault[] = ['not_found', 'busy', 'unreadable', 'denied', 'blocked', 'full'];
    const said = faults.map((fault) => {
      act(() => { showSharing({ kind: 'fault', fault }); });
      return [fault, screen.getByTestId('sharing-fault-text').textContent, screen.getByRole('dialog').textContent.includes('Rien n’a été écrit.')];
    });
    expect(said.map(([fault, , nothing]) => [fault, nothing])).toEqual(faults.map((fault) => [fault, true]));
    expect(new Set(said.map(([, text]) => text)).size).toBe(faults.length);
    // Blocked: the two commands of the File menu, word for word as the menu shows them (the short labels of its submenu).
    act(() => { showSharing({ kind: 'fault', fault: 'blocked' }); });
    expect(screen.getByTestId('sharing-fault-text')).toHaveTextContent(
      `Utilisez « ${i18next.t('menu.file_short.export')} », puis « ${i18next.t('menu.file_short.replace')} ».`);
    expect(i18next.t('menu.file_short.export')).toBe('Exporter un paquet…');
  });

  it('a file not found offers to save it elsewhere or to unlink it; another fault only closes', async () => {
    const actions = shown();
    act(() => { showSharing({ kind: 'fault', fault: 'not_found' }); });
    expect(choices()).toEqual(['Fermer', 'Enregistrer sous…', 'Délier du fichier']);
    await userEvent.click(screen.getByRole('button', { name: 'Délier du fichier' }));
    expect(actions.unlink).toHaveBeenCalledTimes(1);
    act(() => { showSharing({ kind: 'fault', fault: 'busy' }); });
    expect(choices()).toEqual(['Fermer']);
  });

  it('another project, the trash, another tab and a refusal of the host say why, and nothing written', () => {
    shown();
    act(() => { showSharing({ kind: 'other_project', fileCode: 'ESSAI', code: 'CONGES', offerSaveAs: true }); });
    expect(screen.getByRole('alert')).toHaveTextContent('Ce fichier porte le projet ESSAI, pas CONGES. Rien n’a été écrit.');
    expect(choices()).toEqual(['Fermer', 'Enregistrer sous…']);
    act(() => { showSharing({ kind: 'in_trash', code: 'CONGES' }); });
    expect(screen.getByRole('alert')).toHaveTextContent('Un projet CONGES est à la corbeille. Restaurez-le ou effacez-le, puis rouvrez le fichier.');
    act(() => { showSharing({ kind: 'busy_other_tab' }); });
    expect(screen.getByRole('alert')).toHaveTextContent('Un enregistrement de ce projet est déjà en cours dans un autre onglet. Rien n’a été écrit.');
    act(() => { showSharing({ kind: 'host_refused', message: 'Le paquet est invalide.', offerSaveAs: false }); });
    expect(screen.getByRole('alert')).toHaveTextContent('Le paquet est invalide. Rien n’a été écrit.');
    expect(choices()).toEqual(['Fermer']);
    // The host refused the file and the project changed: « Save as… » keeps its version in another file (P0-1b).
    act(() => { showSharing({ kind: 'host_refused', message: 'Le paquet est invalide.', offerSaveAs: true }); });
    expect(choices()).toEqual(['Fermer', 'Enregistrer sous…']);
  });

  it('a permission to ask again is asked within the click on its button', async () => {
    const actions = shown();
    act(() => { showSharing({ kind: 'permission', fileName: FILE }); });
    expect(screen.getByRole('dialog', { name: 'Autorisation du navigateur' })).toHaveTextContent(`Le navigateur doit vous demander l’autorisation d’utiliser ${FILE}. Rien n’a été écrit.`);
    await userEvent.click(screen.getByRole('button', { name: 'Demander l’autorisation' }));
    expect(actions.askPermission).toHaveBeenCalledTimes(1);
  });
});

describe('the keyboard and the gestures running', () => {
  it('Escape closes and gives the focus back', async () => {
    shown();
    const before = screen.getByRole('button', { name: 'Before' });
    before.focus();
    act(() => { showSharing({ kind: 'conflict', fileName: FILE }); });
    expect(screen.getByRole('button', { name: 'Annuler' })).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    expect([screen.queryByRole('dialog'), sharingStore.getState().dialog]).toEqual([null, null]);
    expect(before).toHaveFocus();
  });

  it('a gesture running keeps the choices waiting until it ends, even when it fails', async () => {
    shown();
    act(() => { showSharing({ kind: 'conflict', fileName: FILE }); });
    let fail: (error: Error) => void = () => undefined;
    let running: Promise<void> = Promise.resolve();
    act(() => { running = runSharing(() => new Promise<void>((...settle) => { fail = settle[1]; })); });
    expect(screen.getByRole('button', { name: 'Enregistrer sous…' })).toBeDisabled();
    // A second gesture while one runs is not started.
    const second = vi.fn(() => Promise.resolve());
    await act(() => runSharing(second));
    expect(second).not.toHaveBeenCalled();
    await act(async () => { fail(new Error('host down')); await running.catch(() => undefined); });
    expect(screen.getByRole('button', { name: 'Enregistrer sous…' })).toBeEnabled();
  });

  it('a dialog shown by a gesture still running gives the focus to its safe button at once: Enter never overwrites (R6)', async () => {
    shown();
    const dialogs: [SharingDialog, string][] = [
      [{ kind: 'conflict', fileName: FILE }, 'sharing-conflict-cancel'],
      [{ kind: 'fault', fault: 'not_found' }, 'sharing-fault-cancel'],
      [{ kind: 'host_refused', message: 'Le paquet est invalide.', offerSaveAs: true }, 'sharing-host-refused-cancel'],
      [{ kind: 'permission', fileName: FILE }, 'sharing-permission-cancel'],
    ];
    for (const [dialog, safe] of dialogs) {
      let end: () => void = () => undefined;
      let running: Promise<void> = Promise.resolve();
      // The save shows its dialog from within the gesture, which ends just after: as the shared file does.
      act(() => { running = runSharing(() => new Promise<void>((resolve) => { showSharing(dialog); end = resolve; })); });
      expect([safe, document.activeElement?.getAttribute('data-testid')]).toEqual([safe, safe]);
      await act(async () => { end(); await running; });
      expect([safe, document.activeElement?.getAttribute('data-testid')]).toEqual([safe, safe]);
      act(() => { closeSharing(); });
    }
  });

  it('Cancel and Escape wait while the confirmation runs: it goes to its end, and Ctrl+S keeps waiting (review, minor 4)', async () => {
    shown();
    act(() => { showSharing({ kind: 'reload', fileName: FILE, preview: filePreview(), retentionDays: 30 }); });
    let end: () => void = () => undefined;
    let running: Promise<void> = Promise.resolve();
    act(() => { running = runSharing(() => new Promise<void>((resolve) => { end = resolve; })); });
    await userEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    await userEvent.keyboard('{Escape}');
    await userEvent.click(screen.getByTestId('sharing-reload-preview-close'));
    expect([screen.getByRole('dialog').dataset.testid, sharingStore.getState().busy]).toEqual(['sharing-reload-preview', true]);
    // The gesture itself closes its dialog or shows the next one: it still runs until it ends.
    act(() => { closeSharing(); });
    expect(sharingStore.getState().busy).toBe(true);
    act(() => { showSharing({ kind: 'conflict', fileName: FILE }); });
    expect(sharingStore.getState().busy).toBe(true);
    await act(async () => { end(); await running; });
    expect(screen.getByRole('button', { name: 'Annuler' })).toBeEnabled();
    await userEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('the refusals in Japanese, the sentences without a space between them (task 2.22)', () => {
  it('another project, another tab, a refusal of the host, the languages refused: each says that nothing was written', async () => {
    await loadLanguage('ja');
    await i18next.changeLanguage('ja');
    shown();
    act(() => { showSharing({ kind: 'other_project', fileCode: 'ESSAI', code: 'CONGES', offerSaveAs: false }); });
    expect(screen.getByRole('alert').textContent).toBe('このファイルのプロジェクトは ESSAI であり、CONGES ではありません。何も書き込まれませんでした。');
    act(() => { showSharing({ kind: 'busy_other_tab' }); });
    expect(screen.getByRole('alert').textContent).toBe('このプロジェクトの保存は、別のタブで既に進行中です。何も書き込まれませんでした。');
    act(() => { showSharing({ kind: 'host_refused', message: 'この操作を行う権限がありません。', offerSaveAs: false }); });
    expect(screen.getByRole('alert').textContent).toBe('この操作を行う権限がありません。何も書き込まれませんでした。');
    act(() => { showSharing({ kind: 'refuse_languages', languages: ['de', 'pt'], offerSaveAs: false }); });
    expect(screen.getByRole('alert').textContent).toMatch(/ドイツ語、ポルトガル語 のテキスト/);
  });
});
