// SharingStatus.test.tsx
// The status of a project linked to its shared file (ADR 129 point 14): the file, the time of the last save, its day when it is not today, « modified », « changed elsewhere », and its tooltip.

import { render, screen } from '@testing-library/react';
import { PACKAGE_EXTENSION, i18next, loadLanguage } from '../../../shared/i18n/i18n.ts';
import { SharingStatus } from './SharingStatus.tsx';

const FILE = `CONGES_Conges${PACKAGE_EXTENSION}`;
// Built from local parts, so that the time shown is 14:05 wherever the test runs.
const SAVED = new Date(2026, 10, 29, 14, 5).toISOString();
const NOW = new Date(2026, 10, 29, 16, 40);

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

describe('the status of the shared file', () => {
  it('the status shows the file, the time of the last save and modified', () => {
    const { rerender } = render(<SharingStatus fileName={FILE} savedAt={SAVED} modified={false} changedElsewhere={false} now={NOW} />);
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent(`${FILE} · enregistré à 14:05`);
    expect(status.textContent).toBe(`${FILE} · enregistré à 14:05`);
    expect(status).toHaveAttribute('title', 'Projet relié à un fichier partagé. Ctrl+S l’enregistre.');
    rerender(<SharingStatus fileName={FILE} savedAt={SAVED} modified changedElsewhere={false} now={NOW} />);
    expect(screen.getByRole('status').textContent).toBe(`${FILE} · enregistré à 14:05 · modifié`);
  });

  it('the status says changed elsewhere', () => {
    render(<SharingStatus fileName={FILE} savedAt={SAVED} modified changedElsewhere now={NOW} />);
    expect(screen.getByRole('status').textContent).toBe(`${FILE} · enregistré à 14:05 · modifié · changé ailleurs`);
    expect(screen.getByTestId('sharing-status-changed')).toHaveClass('message-warning');
  });

  it('a save of another day says its day too', () => {
    render(<SharingStatus fileName={FILE} savedAt={new Date(2026, 10, 28, 9, 30).toISOString()} modified={false} changedElsewhere={false} now={NOW} />);
    expect(screen.getByRole('status').textContent).toBe(`${FILE} · enregistré le 28/11/2026 à 09:30`);
  });

  it('in English the status says saved at, modified and changed elsewhere', async () => {
    await i18next.changeLanguage('en');
    render(<SharingStatus fileName={FILE} savedAt={SAVED} modified changedElsewhere now={NOW} />);
    expect(screen.getByRole('status')).toHaveTextContent(new RegExp(`^${FILE.replace('.', '\\.')} · saved at 0?2:05.PM · modified · changed elsewhere$`));
    expect(screen.getByRole('status')).toHaveAttribute('title', 'Project linked to a shared file. Ctrl+S saves it.');
  });
});

describe('modified and changed elsewhere in the status, by the language of the screen (task 2.22, reprise c)', () => {
  it('follow the time of the save after the Japanese middle dot without a space in Japanese', async () => {
    await loadLanguage('ja');
    await i18next.changeLanguage('ja');
    render(<SharingStatus fileName={FILE} savedAt={SAVED} modified changedElsewhere now={NOW} />);
    expect(screen.getByRole('status').textContent).toBe(`${FILE}・14:05 に保存・変更済み・別の場所で変更`);
  });
});
