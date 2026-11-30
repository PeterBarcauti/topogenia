// sharingPeopleNote.test.tsx
// The group « Shared file » of the File menu says, before anything is written, what the shared file keeps of the people (neutral audit of the 3.5, CONF-02): its note shown under its entries and tied to its menu, no step added before the picker.

import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { CommandItem } from '../../../shared/commands/commands.ts';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { KeyboardProvider } from '../../../shared/keyboard/KeyboardContext.tsx';
import { Menu } from '../../../shared/ui/Menu.tsx';
import { FILE_SUBMENUS } from '../../map/state/commands/fileMenu.ts';

const NOTE = 'Sans les comptes des membres ni les auteurs. Les noms écrits dans le projet restent : responsable d’une action, fiches, chemins des documents, jalons.';

const item = (id: string, label: string): CommandItem => ({ id, label, icon: undefined, shortcut: undefined, disabled: false });

/** The File menu with the two entries of the group offered to a project not linked, and one export, whose group has no note. */
function open() {
  const onRun = vi.fn();
  const items = [item('file.png', 'file.png'), item('file.sharing_save_as', 'sharing.command.save_as'), item('file.sharing_open', 'sharing.command.open')];
  render(<KeyboardProvider><Menu label="menu.file" testId="menu-file" at={{ x: 40, y: 60 }} items={items} submenus={FILE_SUBMENUS} onRun={onRun} onClose={vi.fn()} /></KeyboardProvider>);
  return onRun;
}

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

describe('the note of the group « Shared file » (CONF-02)', () => {
  it('is shown under the entries of the group and describes its menu, the entries staying the only choices', async () => {
    const onRun = open();
    await userEvent.click(screen.getByTestId('menu-file-cascade-sharing'));

    const group = screen.getByRole('menu', { name: 'Fichier partagé' });
    expect(group).toHaveAccessibleDescription(NOTE);
    expect(within(group).getByText(NOTE)).toBeVisible();
    expect(within(group).getAllByRole('menuitem').map((entry) => entry.textContent)).toEqual(['Enregistrer sous…', 'Ouvrir un projet partagé…']);
    // « Save as… » runs at once: the note adds no step before the picker of the system.
    await userEvent.click(within(group).getByRole('menuitem', { name: 'Enregistrer sous…' }));
    expect(onRun).toHaveBeenCalledTimes(1);
  });

  it('is not on a group that has none', async () => {
    open();
    await userEvent.click(screen.getByTestId('menu-file-cascade-export'));

    const group = screen.getByRole('menu', { name: 'Exporter la carte' });
    expect(group).not.toHaveAccessibleDescription();
    expect(screen.queryByText(NOTE)).toBeNull();
  });
});
